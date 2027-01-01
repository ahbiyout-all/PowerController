#include "pc_v3/crypto_v3.hpp"
#include "pc_v3/license_engine.hpp"
#include "pc_v3/net_v3_transport.hpp"
#include "pc_v3/self_updater.hpp"
#include "pc_v3/system_telemetry.hpp"
#include "pc_v3/win32_webview2_host.hpp"

#include <algorithm>
#include <atomic>
#include <cctype>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <ctime>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <mutex>
#include <sstream>
#include <string>
#include <thread>
#include <unordered_map>
#include <vector>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#endif

namespace {

std::filesystem::path utf8RulePath(const std::string& p) {
#ifdef _WIN32
    if (p.empty()) return {};
    int n = MultiByteToWideChar(CP_UTF8, 0, p.c_str(), static_cast<int>(p.size()), nullptr, 0);
    if (n > 0) {
        std::wstring w(static_cast<size_t>(n), L'\0');
        MultiByteToWideChar(CP_UTF8, 0, p.c_str(), static_cast<int>(p.size()), w.data(), n);
        return std::filesystem::path(w);
    }
#endif
    return std::filesystem::path(p);
}

bool resolveTrayKoreanLang(const std::string& lang_pref) {
    if (lang_pref == "en" || lang_pref == "EN") return false;
    if (lang_pref == "ko" || lang_pref == "KO") return true;
#ifdef _WIN32
    return PRIMARYLANGID(GetUserDefaultUILanguage()) == LANG_KOREAN;
#else
    return true;
#endif
}

struct ClientRule {
    std::string id;
    std::string rule_name;
    std::string cmd = "alarm";
    std::string schedule_time = "00:00";
    std::string days_csv = "0,1,2,3,4,5,6";
    bool enabled = true;
    bool force_close = true;
};

struct AgentPrefs {
    bool boot_to_tray = false;
    bool minimize_to_tray = true;
    bool always_on_top = false;
    bool force_close = true;
    bool receiver_enabled = true;
    std::string lang; // "ko", "en", or "" (auto OS locale)
};

struct PendingPairRequest {
    bool active = false;
    std::string req_id;
    std::string scheduler_ip;
    uint16_t scheduler_port = 9990;
    uint16_t scheduler_session_port = 9989;
    std::string scheduler_hwid;
    std::string scheduler_hostname;
    std::string peer_pubkey_hex;
    std::string sas_code;
    pc_v3::EcdhKeyPair client_kp;
    std::string shared_x_hex;
    int64_t expires_utc = 0;
};

struct PairingRecord {
    bool paired = false;
    bool same_pc_linked = false;
    bool allow_same_pc_auto = true;
    std::string scheduler_ip;
    uint16_t scheduler_port = 9990;
    uint16_t scheduler_session_port = 9989;
    std::string scheduler_hwid;
    std::string scheduler_hostname;
    PendingPairRequest pending;
};

struct ScheduleException {
    std::string id;
    std::string label;
    std::string start_date; // YYYY-MM-DD
    std::string end_date;   // YYYY-MM-DD
    std::string mode = "skip"; // "skip" or "only"
};

struct PreShutdownGuardConfig {
    bool enabled = true;
    bool cpu_guard_enabled = false;
    int cpu_threshold_pct = 70;
    bool network_guard_enabled = false;
    int network_threshold_kbps = 500;
    bool disk_guard_enabled = false;
    int disk_threshold_kbps = 1024;
    bool process_guard_enabled = true;
    std::vector<std::string> protected_apps;
    int auto_defer_minutes = 5;
    int max_auto_defers = 3;
};

struct ClientAgentState {
    std::mutex mtx;
    AgentPrefs prefs;
    PairingRecord pairing;
    bool timer_running = false;
    bool timer_paused = false;
    int remaining_seconds = 0;
    int64_t timer_deadline_utc = 0;
    std::string active_mode = "shutdown";
    std::string rules_file = "power_scheduler_rules.json";
    std::string prefs_file = "agent_prefs.json";
    std::string pairing_file = "pairing_state_v3.json";
    std::string exceptions_file = "schedule_exceptions.json";
    std::string guards_file = "pre_shutdown_guards.json";
    bool has_exceptions_file = false;
    bool has_guard_file = false;
    int guard_defers_used = 0;
    PreShutdownGuardConfig guard_cfg;
    std::vector<ScheduleException> exceptions;
    std::vector<ClientRule> rules;
};

std::string serializeRuleJson(const ClientRule& r) {
    std::ostringstream oss;
    oss << "{\"id\": \"" << pc_v3::jsonEscape(r.id)
        << "\", \"name\": \"" << pc_v3::jsonEscape(r.rule_name)
        << "\", \"rule_name\": \"" << pc_v3::jsonEscape(r.rule_name)
        << "\", \"cmd\": \"" << pc_v3::jsonEscape(r.cmd)
        << "\", \"time\": \"" << pc_v3::jsonEscape(r.schedule_time)
        << "\", \"schedule_time\": \"" << pc_v3::jsonEscape(r.schedule_time)
        << "\", \"days_csv\": \"" << pc_v3::jsonEscape(r.days_csv)
        << "\", \"enabled\": " << (r.enabled ? "true" : "false")
        << ", \"force_close\": " << (r.force_close ? "true" : "false") << "}";
    return oss.str();
}

std::string serializeRulesArrayJson(const std::vector<ClientRule>& rules) {
    std::ostringstream oss;
    oss << "[";
    for (size_t i = 0; i < rules.size(); ++i) {
        oss << serializeRuleJson(rules[i]);
        if (i + 1 < rules.size()) oss << ",";
    }
    oss << "]";
    return oss.str();
}

std::optional<std::vector<ClientRule>> parseRulesArray(const std::string& json_str, const std::string& key_name = "rules") {
    size_t scan_start = std::string::npos;
    if (!key_name.empty()) {
        std::string needle = "\"" + key_name + "\"";
        size_t pos = json_str.find(needle);
        if (pos != std::string::npos) {
            size_t bracket = json_str.find('[', pos + needle.size());
            if (bracket != std::string::npos) scan_start = bracket + 1;
        }
    }
    if (scan_start == std::string::npos) {
        size_t first_ws = json_str.find_first_not_of(" \t\r\n");
        if (first_ws != std::string::npos && json_str[first_ws] == '[') {
            scan_start = first_ws + 1;
        }
    }
    if (scan_start == std::string::npos) {
        return std::nullopt;
    }

    std::vector<ClientRule> parsed;
    bool in_str = false;
    int obj_depth = 0;
    size_t obj_start = 0;

    for (size_t i = scan_start; i < json_str.size(); ++i) {
        char c = json_str[i];
        if (in_str) {
            if (c == '\\') {
                ++i;
            } else if (c == '\"') {
                in_str = false;
            }
            continue;
        }
        if (c == '\"') {
            in_str = true;
            continue;
        }
        if (c == ']' && obj_depth == 0) {
            break;
        }
        if (c == '{') {
            if (obj_depth == 0) obj_start = i;
            ++obj_depth;
        } else if (c == '}') {
            if (obj_depth > 0) {
                --obj_depth;
                if (obj_depth == 0) {
                    std::string obj = json_str.substr(obj_start, i - obj_start + 1);
                    auto rname = pc_v3::jsonExtractString(obj, "name")
                                     .value_or(pc_v3::jsonExtractString(obj, "rule_name").value_or(""));
                    if (!rname.empty()) {
                        ClientRule r;
                        r.id = pc_v3::jsonExtractString(obj, "id")
                                   .value_or("rule-" + std::to_string(parsed.size() + 1) + "-" + pc_v3::CryptoV3::generateNonceHex(4));
                        r.rule_name = std::move(rname);
                        r.cmd = pc_v3::jsonExtractString(obj, "cmd")
                                    .value_or(pc_v3::jsonExtractString(obj, "mode").value_or("alarm"));
                        r.schedule_time = pc_v3::jsonExtractString(obj, "time")
                                              .value_or(pc_v3::jsonExtractString(obj, "schedule_time").value_or("00:00"));
                        r.days_csv = pc_v3::jsonExtractString(obj, "days_csv").value_or("0,1,2,3,4,5,6");
                        r.enabled = pc_v3::jsonExtractBool(obj, "enabled").value_or(true);
                        r.force_close = pc_v3::jsonExtractBool(obj, "force_close").value_or(true);
                        parsed.push_back(std::move(r));
                    }
                }
            }
        }
    }
    return parsed;
}

void saveRulesToFile(const ClientAgentState& state) {
    std::ofstream out(utf8RulePath(state.rules_file), std::ios::trunc);
    if (!out) return;
    out << "[\n";
    for (size_t i = 0; i < state.rules.size(); ++i) {
        out << "  " << serializeRuleJson(state.rules[i]);
        if (i + 1 < state.rules.size()) out << ",";
        out << "\n";
    }
    out << "]\n";
}

void loadRulesFromFile(ClientAgentState& state) {
    std::ifstream in(utf8RulePath(state.rules_file));
    if (!in) return;
    std::ostringstream ss;
    ss << in.rdbuf();
    std::string content = ss.str();
    if (auto arr = parseRulesArray(content, ""); arr.has_value()) {
        state.rules = std::move(*arr);
    }
}

bool isValidIsoDateCpp(const std::string& v) {
    if (v.size() != 10 || v[4] != '-' || v[7] != '-') return false;
    for (size_t i = 0; i < 10; ++i) {
        if (i == 4 || i == 7) continue;
        if (!std::isdigit(static_cast<unsigned char>(v[i]))) return false;
    }
    int y = std::stoi(v.substr(0, 4));
    int m = std::stoi(v.substr(5, 2));
    int d = std::stoi(v.substr(8, 2));
    if (m < 1 || m > 12 || d < 1) return false;
    static const int mdays[12] = {31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
    int maxd = mdays[m - 1];
    if (m == 2 && ((y % 4 == 0 && y % 100 != 0) || (y % 400 == 0))) maxd = 29;
    return d <= maxd;
}

std::string serializeScheduleExceptionJson(const ScheduleException& e) {
    std::ostringstream oss;
    oss << "{\"id\": \"" << pc_v3::jsonEscape(e.id)
        << "\", \"label\": \"" << pc_v3::jsonEscape(e.label)
        << "\", \"startDate\": \"" << pc_v3::jsonEscape(e.start_date)
        << "\", \"endDate\": \"" << pc_v3::jsonEscape(e.end_date)
        << "\", \"mode\": \"" << pc_v3::jsonEscape(e.mode) << "\"}";
    return oss.str();
}

std::string serializeScheduleExceptionsArrayJson(const std::vector<ScheduleException>& list) {
    std::ostringstream oss;
    oss << "[";
    for (size_t i = 0; i < list.size(); ++i) {
        oss << serializeScheduleExceptionJson(list[i]);
        if (i + 1 < list.size()) oss << ",";
    }
    oss << "]";
    return oss.str();
}

std::optional<std::vector<ScheduleException>> parseScheduleExceptionsArray(
    const std::string& json_str,
    const std::string& key_name = "exceptions"
) {
    size_t scan_start = std::string::npos;
    if (!key_name.empty()) {
        std::string needle = "\"" + key_name + "\"";
        size_t pos = json_str.find(needle);
        if (pos != std::string::npos) {
            size_t bracket = json_str.find('[', pos + needle.size());
            if (bracket != std::string::npos) scan_start = bracket + 1;
        }
    } else {
        size_t first_ws = json_str.find_first_not_of(" \t\r\n");
        if (first_ws != std::string::npos && json_str[first_ws] == '[') {
            scan_start = first_ws + 1;
        }
    }
    if (scan_start == std::string::npos) return std::nullopt;

    std::vector<ScheduleException> parsed;
    bool in_str = false;
    int obj_depth = 0;
    size_t obj_start = 0;

    for (size_t i = scan_start; i < json_str.size(); ++i) {
        char c = json_str[i];
        if (in_str) {
            if (c == '\\') ++i;
            else if (c == '\"') in_str = false;
            continue;
        }
        if (c == '\"') {
            in_str = true;
            continue;
        }
        if (c == ']' && obj_depth == 0) break;
        if (c == '{') {
            if (obj_depth == 0) obj_start = i;
            ++obj_depth;
        } else if (c == '}') {
            if (obj_depth > 0) {
                --obj_depth;
                if (obj_depth == 0 && parsed.size() < 64) {
                    std::string obj = json_str.substr(obj_start, i - obj_start + 1);
                    std::string sd = pc_v3::jsonExtractString(obj, "startDate")
                        .value_or(pc_v3::jsonExtractString(obj, "start_date").value_or(""));
                    if (isValidIsoDateCpp(sd)) {
                        std::string ed = pc_v3::jsonExtractString(obj, "endDate")
                            .value_or(pc_v3::jsonExtractString(obj, "end_date").value_or(sd));
                        if (!isValidIsoDateCpp(ed) || ed < sd) ed = sd;
                        std::string mode = pc_v3::jsonExtractString(obj, "mode").value_or("skip");
                        mode = (mode == "only") ? "only" : "skip";
                        std::string lbl = pc_v3::jsonExtractString(obj, "label").value_or(sd);
                        if (lbl.size() > 48) lbl.resize(48);
                        std::string eid = pc_v3::jsonExtractString(obj, "id")
                            .value_or("exc-" + sd + "-" + ed + "-" + mode);
                        if (eid.size() > 40) eid.resize(40);
                        ScheduleException ex;
                        ex.id = std::move(eid);
                        ex.label = lbl.empty() ? sd : std::move(lbl);
                        ex.start_date = std::move(sd);
                        ex.end_date = std::move(ed);
                        ex.mode = std::move(mode);
                        parsed.push_back(std::move(ex));
                    }
                }
            }
        }
    }
    return parsed;
}

void saveScheduleExceptionsToFile(ClientAgentState& state) {
    std::ofstream out(utf8RulePath(state.exceptions_file), std::ios::trunc);
    if (!out) return;
    out << serializeScheduleExceptionsArrayJson(state.exceptions) << "\n";
    state.has_exceptions_file = true;
}

void loadScheduleExceptionsFromFile(ClientAgentState& state) {
    std::ifstream in(utf8RulePath(state.exceptions_file));
    if (!in) return;
    std::ostringstream ss;
    ss << in.rdbuf();
    if (auto arr = parseScheduleExceptionsArray(ss.str(), ""); arr.has_value()) {
        state.exceptions = std::move(*arr);
        state.has_exceptions_file = true;
    }
}

bool evaluateScheduleDateException(
    const std::string& today_iso,
    const std::vector<ScheduleException>& exceptions,
    std::string* out_reason = nullptr
) {
    if (exceptions.empty() || !isValidIsoDateCpp(today_iso)) return true;
    for (const auto& ex : exceptions) {
        if (ex.mode == "skip" && today_iso >= ex.start_date && today_iso <= ex.end_date) {
            if (out_reason) *out_reason = ex.label;
            return false;
        }
    }
    bool has_only = false;
    bool covered = false;
    for (const auto& ex : exceptions) {
        if (ex.mode == "only") {
            has_only = true;
            if (today_iso >= ex.start_date && today_iso <= ex.end_date) {
                covered = true;
                break;
            }
        }
    }
    if (has_only && !covered) {
        if (out_reason) *out_reason = "outside_only_window";
        return false;
    }
    return true;
}

std::optional<std::string> extractJsonSubObject(const std::string& json_str, const std::string& key_name) {
    std::string needle = "\"" + key_name + "\"";
    size_t pos = json_str.find(needle);
    if (pos == std::string::npos) return std::nullopt;
    size_t colon = json_str.find(':', pos + needle.size());
    if (colon == std::string::npos) return std::nullopt;
    size_t brace = json_str.find_first_not_of(" \t\r\n", colon + 1);
    if (brace == std::string::npos || json_str[brace] != '{') return std::nullopt;
    bool in_str = false;
    int depth = 0;
    for (size_t i = brace; i < json_str.size(); ++i) {
        char c = json_str[i];
        if (in_str) {
            if (c == '\\') ++i;
            else if (c == '\"') in_str = false;
            continue;
        }
        if (c == '\"') {
            in_str = true;
            continue;
        }
        if (c == '{') ++depth;
        else if (c == '}') {
            --depth;
            if (depth == 0) return json_str.substr(brace, i - brace + 1);
        }
    }
    return std::nullopt;
}

std::vector<std::string> parseJsonStringArray(const std::string& json_str, const std::string& key_name, size_t max_items = 24) {
    std::vector<std::string> out;
    std::string needle = "\"" + key_name + "\"";
    size_t pos = json_str.find(needle);
    if (pos == std::string::npos) return out;
    size_t bracket = json_str.find('[', pos + needle.size());
    if (bracket == std::string::npos) return out;
    bool in_str = false;
    std::string cur;
    for (size_t i = bracket + 1; i < json_str.size(); ++i) {
        char c = json_str[i];
        if (!in_str) {
            if (c == ']') break;
            if (c == '\"') {
                in_str = true;
                cur.clear();
            }
            continue;
        }
        if (c == '\\' && i + 1 < json_str.size()) {
            char nxt = json_str[++i];
            if (nxt == '\"' || nxt == '\\' || nxt == '/') cur.push_back(nxt);
            else if (nxt == 't') cur.push_back(' ');
            continue;
        }
        if (c == '\"') {
            in_str = false;
            size_t s = cur.find_first_not_of(" \t\r\n");
            if (s != std::string::npos) {
                size_t e = cur.find_last_not_of(" \t\r\n");
                std::string tok = cur.substr(s, e - s + 1);
                if (tok.size() > 64) tok.resize(64);
                if (!tok.empty() && out.size() < max_items) out.push_back(tok);
            }
            continue;
        }
        if (static_cast<unsigned char>(c) >= 32 && c != 127) cur.push_back(c);
    }
    return out;
}

bool parsePreShutdownGuardConfig(const std::string& json_str, PreShutdownGuardConfig& out) {
    std::string obj = extractJsonSubObject(json_str, "guards").value_or(json_str);
    auto b = [&](const char* k1, const char* k2, bool def) {
        return pc_v3::jsonExtractBool(obj, k1).value_or(pc_v3::jsonExtractBool(obj, k2).value_or(def));
    };
    auto num = [&](const char* k1, const char* k2, int lo, int hi, int def) {
        int64_t v = pc_v3::jsonExtractInt64(obj, k1).value_or(pc_v3::jsonExtractInt64(obj, k2).value_or(def));
        return static_cast<int>(std::clamp<int64_t>(v, lo, hi));
    };
    out.enabled = b("enabled", "enabled", out.enabled);
    out.cpu_guard_enabled = b("cpuGuardEnabled", "cpu_guard_enabled", out.cpu_guard_enabled);
    out.cpu_threshold_pct = num("cpuThresholdPct", "cpu_threshold_pct", 10, 95, out.cpu_threshold_pct);
    out.network_guard_enabled = b("networkGuardEnabled", "network_guard_enabled", out.network_guard_enabled);
    out.network_threshold_kbps = num("networkThresholdKBps", "network_threshold_kbps", 50, 100000, out.network_threshold_kbps);
    out.disk_guard_enabled = b("diskGuardEnabled", "disk_guard_enabled", out.disk_guard_enabled);
    out.disk_threshold_kbps = num("diskThresholdKBps", "disk_threshold_kbps", 100, 500000, out.disk_threshold_kbps);
    out.process_guard_enabled = b("processGuardEnabled", "process_guard_enabled", out.process_guard_enabled);
    out.auto_defer_minutes = num("autoDeferMinutes", "auto_defer_minutes", 1, 60, out.auto_defer_minutes);
    out.max_auto_defers = num("maxAutoDefers", "max_auto_defers", 0, 10, out.max_auto_defers);
    if (obj.find("\"protectedApps\"") != std::string::npos) {
        out.protected_apps = parseJsonStringArray(obj, "protectedApps", 24);
    } else if (obj.find("\"protected_apps\"") != std::string::npos) {
        out.protected_apps = parseJsonStringArray(obj, "protected_apps", 24);
    }
    return true;
}

std::string serializePreShutdownGuardJson(const PreShutdownGuardConfig& g) {
    std::ostringstream oss;
    oss << "{\"enabled\": " << (g.enabled ? "true" : "false")
        << ", \"cpuGuardEnabled\": " << (g.cpu_guard_enabled ? "true" : "false")
        << ", \"cpuThresholdPct\": " << g.cpu_threshold_pct
        << ", \"networkGuardEnabled\": " << (g.network_guard_enabled ? "true" : "false")
        << ", \"networkThresholdKBps\": " << g.network_threshold_kbps
        << ", \"diskGuardEnabled\": " << (g.disk_guard_enabled ? "true" : "false")
        << ", \"diskThresholdKBps\": " << g.disk_threshold_kbps
        << ", \"processGuardEnabled\": " << (g.process_guard_enabled ? "true" : "false")
        << ", \"protectedApps\": [";
    for (size_t i = 0; i < g.protected_apps.size(); ++i) {
        oss << "\"" << pc_v3::jsonEscape(g.protected_apps[i]) << "\"";
        if (i + 1 < g.protected_apps.size()) oss << ", ";
    }
    oss << "], \"autoDeferMinutes\": " << g.auto_defer_minutes
        << ", \"maxAutoDefers\": " << g.max_auto_defers << "}";
    return oss.str();
}

void savePreShutdownGuardsToFile(ClientAgentState& state) {
    std::ofstream out(utf8RulePath(state.guards_file), std::ios::trunc);
    if (!out) return;
    out << serializePreShutdownGuardJson(state.guard_cfg) << "\n";
    state.has_guard_file = true;
}

void loadPreShutdownGuardsFromFile(ClientAgentState& state) {
    std::ifstream in(utf8RulePath(state.guards_file));
    if (!in) return;
    std::ostringstream ss;
    ss << in.rdbuf();
    std::string content = ss.str();
    if (!content.empty()) {
        parsePreShutdownGuardConfig(content, state.guard_cfg);
        state.has_guard_file = true;
    }
}

bool isGuardApplicableMode(const std::string& mode) {
    std::string m = mode;
    std::transform(m.begin(), m.end(), m.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    return m == "shutdown" || m == "restart" || m == "reboot" || m == "sleep" || m == "logout";
}

std::string normalizeExeStemLower(const std::string& s) {
    size_t st = s.find_first_not_of(" \t\r\n");
    if (st == std::string::npos) return "";
    size_t en = s.find_last_not_of(" \t\r\n");
    std::string low = s.substr(st, en - st + 1);
    std::transform(low.begin(), low.end(), low.begin(), [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
    if (low.size() > 4 && low.compare(low.size() - 4, 4, ".exe") == 0) {
        low.resize(low.size() - 4);
    }
    return low;
}

bool doesProcessMatchRuleCpp(const std::string& active, const std::string& rule) {
    std::string a = normalizeExeStemLower(active);
    std::string r = normalizeExeStemLower(rule);
    if (a.empty() || r.empty()) return false;
    return a == r || (r.size() >= 3 && a.find(r) != std::string::npos);
}

struct GuardEvalResultCpp {
    bool blocked = false;
    std::string reason_ko;
    std::string reason_en;
};

GuardEvalResultCpp evaluateGuardTelemetryCpp(
    const PreShutdownGuardConfig& g,
    const pc_v3::SystemTelemetrySnapshot& snap
) {
    GuardEvalResultCpp res;
    if (!g.enabled) return res;

    std::vector<std::string> ko_parts;
    std::vector<std::string> en_parts;

    if (g.cpu_guard_enabled && snap.cpu_pct >= g.cpu_threshold_pct) {
        res.blocked = true;
        std::string s = "CPU " + std::to_string(snap.cpu_pct) + "% >= " + std::to_string(g.cpu_threshold_pct) + "%";
        ko_parts.push_back(s);
        en_parts.push_back(s);
    }
    if (g.network_guard_enabled && snap.net_io_kbps >= 0.0 && snap.net_io_kbps >= static_cast<double>(g.network_threshold_kbps)) {
        res.blocked = true;
        int cur = static_cast<int>(snap.net_io_kbps + 0.5);
        ko_parts.push_back("네트워크 " + std::to_string(cur) + " KB/s");
        en_parts.push_back("NET " + std::to_string(cur) + " KB/s");
    }
    if (g.disk_guard_enabled && snap.disk_io_kbps >= 0.0 && snap.disk_io_kbps >= static_cast<double>(g.disk_threshold_kbps)) {
        res.blocked = true;
        int cur = static_cast<int>(snap.disk_io_kbps + 0.5);
        ko_parts.push_back("디스크 " + std::to_string(cur) + " KB/s");
        en_parts.push_back("Disk " + std::to_string(cur) + " KB/s");
    }
    if (g.process_guard_enabled && !g.protected_apps.empty()) {
        std::vector<std::string> matched;
        for (const auto& proc : snap.active_processes) {
            for (const auto& rule : g.protected_apps) {
                if (doesProcessMatchRuleCpp(proc, rule)) {
                    matched.push_back(proc);
                    break;
                }
            }
            if (matched.size() >= 3) break;
        }
        if (!matched.empty()) {
            res.blocked = true;
            std::string apps;
            for (size_t i = 0; i < matched.size(); ++i) {
                if (i > 0) apps += ", ";
                apps += matched[i];
            }
            ko_parts.push_back("실행 중 앱: " + apps);
            en_parts.push_back("Active apps: " + apps);
        }
    }

    for (size_t i = 0; i < ko_parts.size(); ++i) {
        if (i > 0) {
            res.reason_ko += " / ";
            res.reason_en += " / ";
        }
        res.reason_ko += ko_parts[i];
        res.reason_en += en_parts[i];
    }
    return res;
}

void savePrefsToFile(const ClientAgentState& state) {
    std::ofstream out(utf8RulePath(state.prefs_file), std::ios::trunc);
    if (!out) return;
    out << "{\n"
        << "  \"boot_to_tray\": " << (state.prefs.boot_to_tray ? "true" : "false") << ",\n"
        << "  \"minimize_to_tray\": " << (state.prefs.minimize_to_tray ? "true" : "false") << ",\n"
        << "  \"always_on_top\": " << (state.prefs.always_on_top ? "true" : "false") << ",\n"
        << "  \"force_close\": " << (state.prefs.force_close ? "true" : "false") << ",\n"
        << "  \"receiver_enabled\": " << (state.prefs.receiver_enabled ? "true" : "false") << ",\n"
        << "  \"lang\": \"" << pc_v3::jsonEscape(state.prefs.lang) << "\"\n"
        << "}\n";
}

void loadPrefsFromFile(ClientAgentState& state) {
    std::ifstream in(utf8RulePath(state.prefs_file));
    if (!in) return;
    std::ostringstream ss;
    ss << in.rdbuf();
    std::string content = ss.str();
    state.prefs.boot_to_tray = pc_v3::jsonExtractBool(content, "boot_to_tray").value_or(state.prefs.boot_to_tray);
    state.prefs.minimize_to_tray = pc_v3::jsonExtractBool(content, "minimize_to_tray").value_or(state.prefs.minimize_to_tray);
    state.prefs.always_on_top = false;
    state.prefs.force_close = pc_v3::jsonExtractBool(content, "force_close").value_or(state.prefs.force_close);
    state.prefs.receiver_enabled = pc_v3::jsonExtractBool(content, "receiver_enabled").value_or(state.prefs.receiver_enabled);
    if (auto lg = pc_v3::jsonExtractString(content, "lang")) {
        state.prefs.lang = *lg;
    }
}

void savePairingToFile(const ClientAgentState& state) {
    std::ofstream out(utf8RulePath(state.pairing_file), std::ios::trunc);
    if (!out) return;
    out << "{\n"
        << "  \"paired\": " << (state.pairing.paired ? "true" : "false") << ",\n"
        << "  \"same_pc_linked\": " << (state.pairing.same_pc_linked ? "true" : "false") << ",\n"
        << "  \"allow_same_pc_auto\": " << (state.pairing.allow_same_pc_auto ? "true" : "false") << ",\n"
        << "  \"scheduler_ip\": \"" << pc_v3::jsonEscape(state.pairing.scheduler_ip) << "\",\n"
        << "  \"scheduler_port\": " << state.pairing.scheduler_port << ",\n"
        << "  \"scheduler_session_port\": " << state.pairing.scheduler_session_port << ",\n"
        << "  \"scheduler_hwid\": \"" << pc_v3::jsonEscape(state.pairing.scheduler_hwid) << "\",\n"
        << "  \"scheduler_hostname\": \"" << pc_v3::jsonEscape(state.pairing.scheduler_hostname) << "\"\n"
        << "}\n";
}

void loadPairingFromFile(ClientAgentState& state) {
    std::ifstream in(utf8RulePath(state.pairing_file));
    if (!in) return;
    std::ostringstream ss;
    ss << in.rdbuf();
    std::string content = ss.str();
    state.pairing.paired = pc_v3::jsonExtractBool(content, "paired").value_or(false);
    state.pairing.same_pc_linked = pc_v3::jsonExtractBool(content, "same_pc_linked").value_or(false);
    state.pairing.allow_same_pc_auto = pc_v3::jsonExtractBool(content, "allow_same_pc_auto").value_or(true);
    state.pairing.scheduler_ip = pc_v3::jsonExtractString(content, "scheduler_ip").value_or("");
    state.pairing.scheduler_port = static_cast<uint16_t>(pc_v3::jsonExtractInt64(content, "scheduler_port").value_or(9990));
    state.pairing.scheduler_session_port = static_cast<uint16_t>(pc_v3::jsonExtractInt64(content, "scheduler_session_port").value_or(9989));
    state.pairing.scheduler_hwid = pc_v3::jsonExtractString(content, "scheduler_hwid").value_or("");
    state.pairing.scheduler_hostname = pc_v3::jsonExtractString(content, "scheduler_hostname").value_or("");
}

std::string buildPairingStateJson(
    const ClientAgentState& state,
    const pc_v3::NetV3Transport& transport,
    const std::string& rpc_id,
    bool is_event = false
) {
    int64_t now = pc_v3::CryptoV3::currentUtcSeconds();
    bool has_pending = state.pairing.pending.active && now <= state.pairing.pending.expires_utc;
    std::ostringstream oss;
    oss << "{";
    if (is_event) {
        oss << "\"event\": \"pairing_state\", ";
    } else {
        oss << "\"id\": \"" << pc_v3::jsonEscape(rpc_id) << "\", \"ok\": true, ";
    }
    oss << "\"paired\": " << (state.pairing.paired ? "true" : "false") << ", "
        << "\"same_pc_linked\": " << (state.pairing.same_pc_linked ? "true" : "false") << ", "
        << "\"session_connected\": " << (transport.isSessionConnected() ? "true" : "false") << ", "
        << "\"scheduler_ip\": \"" << pc_v3::jsonEscape(state.pairing.scheduler_ip) << "\", "
        << "\"scheduler_port\": " << state.pairing.scheduler_port << ", "
        << "\"scheduler_session_port\": " << state.pairing.scheduler_session_port << ", "
        << "\"scheduler_hwid\": \"" << pc_v3::jsonEscape(state.pairing.scheduler_hwid) << "\", "
        << "\"scheduler_hostname\": \"" << pc_v3::jsonEscape(state.pairing.scheduler_hostname) << "\", "
        << "\"receiver_enabled\": " << (state.prefs.receiver_enabled ? "true" : "false") << ", ";
    if (has_pending) {
        oss << "\"pending_request\": {"
            << "\"active\": true, "
            << "\"req_id\": \"" << pc_v3::jsonEscape(state.pairing.pending.req_id) << "\", "
            << "\"scheduler_ip\": \"" << pc_v3::jsonEscape(state.pairing.pending.scheduler_ip) << "\", "
            << "\"scheduler_port\": " << state.pairing.pending.scheduler_port << ", "
            << "\"scheduler_session_port\": " << state.pairing.pending.scheduler_session_port << ", "
            << "\"scheduler_hwid\": \"" << pc_v3::jsonEscape(state.pairing.pending.scheduler_hwid) << "\", "
            << "\"scheduler_hostname\": \"" << pc_v3::jsonEscape(state.pairing.pending.scheduler_hostname) << "\", "
            << "\"sas_code\": \"" << pc_v3::jsonEscape(state.pairing.pending.sas_code) << "\", "
            << "\"expires_utc\": " << state.pairing.pending.expires_utc << "}";
    } else {
        oss << "\"pending_request\": null";
    }
    oss << "}";
    return oss.str();
}

bool dayMatchesCsv(const std::string& days_csv, int wday) {
    if (days_csv.empty()) return true;
    std::stringstream ss(days_csv);
    std::string tok;
    while (std::getline(ss, tok, ',')) {
        size_t s = tok.find_first_not_of(" \t\r\n");
        if (s == std::string::npos) continue;
        size_t e = tok.find_last_not_of(" \t\r\n");
        std::string clean = tok.substr(s, e - s + 1);
        std::string lower = clean;
        std::transform(lower.begin(), lower.end(), lower.begin(),
                       [](unsigned char c) { return static_cast<char>(std::tolower(c)); });
        if (lower == "*" || lower == "daily" || lower == "everyday" || clean == "매일") return true;
        if (lower == "weekdays" || clean == "평일") {
            if (wday >= 1 && wday <= 5) return true;
            continue;
        }
        if (lower == "weekends" || clean == "주말") {
            if (wday == 0 || wday == 6) return true;
            continue;
        }
        if (lower == "sun" || lower == "sunday" || clean == "일") { if (wday == 0) return true; continue; }
        if (lower == "mon" || lower == "monday" || clean == "월") { if (wday == 1) return true; continue; }
        if (lower == "tue" || lower == "tuesday" || clean == "화") { if (wday == 2) return true; continue; }
        if (lower == "wed" || lower == "wednesday" || clean == "수") { if (wday == 3) return true; continue; }
        if (lower == "thu" || lower == "thursday" || clean == "목") { if (wday == 4) return true; continue; }
        if (lower == "fri" || lower == "friday" || clean == "금") { if (wday == 5) return true; continue; }
        if (lower == "sat" || lower == "saturday" || clean == "토") { if (wday == 6) return true; continue; }
        try {
            if (std::stoi(clean) == wday) return true;
        } catch (...) {
        }
    }
    return false;
}

std::string buildStatusJson(
    const ClientAgentState& state,
    const pc_v3::LicenseEngine& license,
    const pc_v3::NetV3Transport& transport,
    const pc_v3::NativeHardwareSuite& hardware,
    const std::string& rpc_id
) {
    auto lic = license.currentLicense();
    const auto& rg = transport.replayGuard();
    auto nic = pc_v3::NetV3Transport::detectPrimaryInterface();
    std::ostringstream oss;
    oss << "{\"id\": \"" << pc_v3::jsonEscape(rpc_id) << "\", \"ok\": true, "
        << "\"proto_ver\": \"3.0\", "
        << "\"hwid\": \"" << pc_v3::jsonEscape(license.deviceHwid()) << "\", "
        << "\"hostname\": \"" << pc_v3::jsonEscape(nic.hostname) << "\", "
        << "\"mac\": \"" << pc_v3::jsonEscape(nic.mac) << "\", "
        << "\"ip\": \"" << pc_v3::jsonEscape(nic.ip) << "\", "
        << "\"tier\": \"" << pc_v3::jsonEscape(lic.tier_name) << "\", "
        << "\"max_seats\": " << lic.max_seats << ", "
        << "\"receiver_enabled\": " << (state.prefs.receiver_enabled ? "true" : "false") << ", "
        << "\"paired\": " << (state.pairing.paired ? "true" : "false") << ", "
        << "\"same_pc_linked\": " << (state.pairing.same_pc_linked ? "true" : "false") << ", "
        << "\"session_connected\": " << (transport.isSessionConnected() ? "true" : "false") << ", "
        << "\"scheduler_ip\": \"" << pc_v3::jsonEscape(state.pairing.scheduler_ip) << "\", "
        << "\"scheduler_hostname\": \"" << pc_v3::jsonEscape(state.pairing.scheduler_hostname) << "\", "
        << "\"timer_running\": " << (state.timer_running ? "true" : "false") << ", "
        << "\"timer_paused\": " << (state.timer_paused ? "true" : "false") << ", "
        << "\"remaining_seconds\": " << state.remaining_seconds << ", "
        << "\"active_mode\": \"" << pc_v3::jsonEscape(state.active_mode) << "\", "
        << "\"guard_defers_used\": " << state.guard_defers_used << ", "
        << "\"rules_count\": " << state.rules.size() << ", "
        << "\"native_dlls\": " << hardware.loadedDllCount() << ", "
        << "\"blocked_replays\": " << rg.blockedReplayCount() << ", "
        << "\"blocked_hmacs\": " << rg.blockedInvalidHmacCount() << "}";
    return oss.str();
}

}  // namespace

int main(int argc, char** argv) {
    using namespace pc_v3;

    bool start_tray = false;
    bool headless = false;
    bool check_update = false;
    std::string scheduler_ip = "255.255.255.255";
    std::string cli_secret;

    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--tray" || arg == "--startup") start_tray = true;
        else if (arg == "--headless") headless = true;
        else if (arg == "--check-update") check_update = true;
        else if (arg == "--scheduler" && i + 1 < argc) scheduler_ip = argv[++i];
        else if (arg == "--secret" && i + 1 < argc) cli_secret = argv[++i];
    }

    if (check_update) {
        auto rel = SelfUpdater::checkLatestRelease(
            "AhBiYout-all", "PowerController", "3.6.3", "PowerController_Setup_"
        );
        if (rel.ok && rel.update_available) {
            if (SelfUpdater::promptWin32UserConfirmation(
                    nullptr, rel.current_version, rel.latest_tag, rel.installer_filename, rel.body)) {
                SelfUpdateRequest req;
                req.tag_name = rel.latest_tag;
                req.download_url = rel.download_url;
                req.installer_filename = rel.installer_filename;
                req.expected_sha256 = rel.expected_sha256;
                req.asset_prefix = "PowerController_Setup_";
                req.current_version = "3.6.3";
                req.relaunch_app = "PowerController.exe";
                req.user_confirmed = true;
                req.silent_install = true;
                auto upd = SelfUpdater::performSelfUpdate(
                    req, Win32WebView2Host::writableDataPath("updates", "PowerController")
                );
                std::cout << "[SelfUpdate] " << upd.message << std::endl;
                return upd.ok ? 0 : 1;
            }
            return 0;
        }
        std::cout << "[SelfUpdate] " << (rel.ok ? "Up to date (v3.6.3)" : rel.error_message) << std::endl;
        return 0;
    }

    if (!headless && !Win32WebView2Host::acquireSingleInstanceMutex("Global\\PowerControllerV3AgentMutex")) {
        std::cerr << "[PowerController v3.0] Another instance is already active.\n";
        return 0;
    }

    ClientAgentState state;
    state.rules_file = Win32WebView2Host::writableDataPath("power_scheduler_rules.json", "PowerController");
    state.prefs_file = Win32WebView2Host::writableDataPath("agent_prefs.json", "PowerController");
    state.pairing_file = Win32WebView2Host::writableDataPath("pairing_state_v3.json", "PowerController");
    state.exceptions_file = Win32WebView2Host::writableDataPath("schedule_exceptions.json", "PowerController");
    state.guards_file = Win32WebView2Host::writableDataPath("pre_shutdown_guards.json", "PowerController");
    loadRulesFromFile(state);
    loadPrefsFromFile(state);
    loadPairingFromFile(state);
    loadScheduleExceptionsFromFile(state);
    loadPreShutdownGuardsFromFile(state);

    // Same-PC auto-linking unless explicitly paired remotely or user clicked disconnect
    bool same_pc_linked_now = false;
    std::string site_secret = (!state.pairing.paired && state.pairing.allow_same_pc_auto)
        ? Win32WebView2Host::resolveSamePcSiteSecret("PowerController", cli_secret, true, &same_pc_linked_now)
        : Win32WebView2Host::loadOrCreateSiteSecret("PowerController", cli_secret);

    if (same_pc_linked_now) {
        state.pairing.same_pc_linked = true;
        if (state.pairing.scheduler_ip.empty()) {
            state.pairing.scheduler_ip = "127.0.0.1";
            state.pairing.scheduler_hostname = "이 PC (자동 연동)";
            state.pairing.scheduler_port = 9990;
            state.pairing.scheduler_session_port = 9989;
        }
        savePairingToFile(state);
    }

    const std::string lic_path = Win32WebView2Host::writableDataPath("powercontroller_v3.lic", "PowerController");
    LicenseEngine license;
    license.loadFromFile(lic_path);

    NativeHardwareSuite hardware;
    hardware.loadAvailableDlls();
    hardware.ensureFirewallPorts(9988, 9985, 9986);

    TransportConfig cfg;
    cfg.tcp_port = 9988;
    cfg.session_port = 9989;
    cfg.udp_bypass_port = 9985;
    cfg.udp_beacon_port = 9986;

    NetV3Transport transport(license, site_secret, cfg);

    std::mutex host_ptr_mtx;
    Win32WebView2Host* active_host_ptr = nullptr;
    auto pushWebEvent = [&](const std::string& json_ev) {
        std::lock_guard<std::mutex> lk(host_ptr_mtx);
        if (active_host_ptr) {
            active_host_ptr->postEventToWebView(json_ev);
        }
    };
    auto syncTrayState = [&]() {
        TrayStatus ts;
        {
            std::lock_guard<std::mutex> lk(state.mtx);
            ts.lang = state.prefs.lang;
            ts.timer_running = state.timer_running;
            ts.timer_paused = state.timer_paused;
            ts.remaining_seconds = state.remaining_seconds;
            ts.active_mode = state.active_mode.empty() ? "shutdown" : state.active_mode;
            ts.rules_count = static_cast<int>(state.rules.size());
            ts.receiver_enabled = state.prefs.receiver_enabled;
        }
        std::lock_guard<std::mutex> hlk(host_ptr_mtx);
        if (active_host_ptr) {
            active_host_ptr->updateTrayStatus(ts);
        }
    };

    auto buildTelemetryPayload = [&]() -> std::string {
        auto lic = license.currentLicense();
        auto nic = NetV3Transport::detectPrimaryInterface();
        size_t rcount = 0;
        bool trun = false;
        bool tpause = false;
        int rem = 0;
        std::string amode;
        bool is_paired = false;
        bool is_same_pc = false;
        {
            std::lock_guard<std::mutex> lk(state.mtx);
            rcount = state.rules.size();
            trun = state.timer_running;
            tpause = state.timer_paused;
            rem = state.remaining_seconds;
            amode = state.active_mode;
            is_paired = state.pairing.paired;
            is_same_pc = state.pairing.same_pc_linked;
        }
        return "{\"type\": \"beacon\", \"proto_ver\": \"3.0\", "
               "\"hwid\": \"" + jsonEscape(license.deviceHwid()) + "\", "
               "\"hostname\": \"" + jsonEscape(nic.hostname) + "\", "
               "\"mac\": \"" + jsonEscape(nic.mac) + "\", "
               "\"ip\": \"" + jsonEscape(nic.ip) + "\", "
               "\"tier\": \"" + jsonEscape(lic.tier_name) + "\", "
               "\"paired\": " + std::string((is_paired || is_same_pc) ? "true" : "false") + ", "
               "\"same_pc_linked\": " + std::string(is_same_pc ? "true" : "false") + ", "
               "\"session_connected\": " + std::string(transport.isSessionConnected() ? "true" : "false") + ", "
               "\"rules_count\": " + std::to_string(rcount) + ", "
               "\"timer_running\": " + std::string(trun ? "true" : "false") + ", "
               "\"timer_paused\": " + std::string(tpause ? "true" : "false") + ", "
               "\"remaining_seconds\": " + std::to_string(rem) + ", "
               "\"active_mode\": \"" + jsonEscape(amode) + "\", "
               "\"port\": " + std::to_string(transport.activeTcpPort()) + "}";
    };

    auto pushSessionRulesSnapshot = [&]() {
        if (!transport.isSessionConnected()) return;
        std::string arr_json;
        {
            std::lock_guard<std::mutex> lk(state.mtx);
            arr_json = serializeRulesArrayJson(state.rules);
        }
        transport.sendClientSessionFrame(
            "{\"type\":\"rules_list\",\"hwid\":\"" + jsonEscape(license.deviceHwid()) +
            "\",\"rules\":" + arr_json + "}"
        );
    };

    auto handleIncoming = [&](const std::string& plaintext_json, const EnvelopeV3& env, const std::string& peer_ip) -> std::string {
        auto cmd_type = jsonExtractString(plaintext_json, "type")
                            .value_or(jsonExtractString(plaintext_json, "kind").value_or("command"));
        auto action = jsonExtractString(plaintext_json, "cmd")
                          .value_or(jsonExtractString(plaintext_json, "action").value_or("alarm"));
        auto rule_name = jsonExtractString(plaintext_json, "rule_name")
                             .value_or(jsonExtractString(plaintext_json, "name").value_or("Network Scheduled Rule"));
        auto sched_time = jsonExtractString(plaintext_json, "time")
                              .value_or(jsonExtractString(plaintext_json, "schedule_time").value_or("00:00"));
        auto days_csv = jsonExtractString(plaintext_json, "days_csv").value_or("0,1,2,3,4,5,6");
        bool force_close = jsonExtractBool(plaintext_json, "force_close").value_or(true);
        int grace_sec = static_cast<int>(jsonExtractInt64(plaintext_json, "grace_sec").value_or(0));

        if (cmd_type == "query_status" || cmd_type == "poll" || cmd_type == "session_auth_ack") {
            std::lock_guard<std::mutex> lk(state.mtx);
            return buildStatusJson(state, license, transport, hardware, "tcp");
        }

        if (cmd_type == "rules_query" || cmd_type == "get_rules") {
            std::string rules_arr;
            {
                std::lock_guard<std::mutex> lk(state.mtx);
                rules_arr = serializeRulesArrayJson(state.rules);
            }
            return "{\"ok\": true, \"type\": \"rules_list\", \"hwid\": \"" +
                   jsonEscape(license.deviceHwid()) + "\", \"rules\": " + rules_arr + "}";
        }

        {
            std::lock_guard<std::mutex> lk(state.mtx);
            if (!state.prefs.receiver_enabled) {
                return "{\"ok\": false, \"message\": \"Remote receiver disabled by local policy\"}";
            }
        }

        if (cmd_type == "clear_rules" || cmd_type == "clear") {
            {
                std::lock_guard<std::mutex> lk(state.mtx);
                state.rules.clear();
                saveRulesToFile(state);
            }
            pushWebEvent("{\"event\":\"rules_synced\",\"rules\":[]}");
            syncTrayState();
            pushSessionRulesSnapshot();
            return "{\"ok\": true, \"rules_count\": 0, \"message\": \"Scheduled rules cleared\"}";
        }

        if (cmd_type == "rules_sync") {
            std::string op = jsonExtractString(plaintext_json, "op").value_or("replace");
            std::string target_rule_id = jsonExtractString(plaintext_json, "rule_id").value_or("");
            std::string updated_rules_json;
            size_t count = 0;
            {
                std::lock_guard<std::mutex> lk(state.mtx);
                if (op == "replace") {
                    if (auto arr = parseRulesArray(plaintext_json, "rules")) {
                        state.rules = std::move(*arr);
                    }
                } else if (op == "toggle") {
                    bool en = jsonExtractBool(plaintext_json, "enabled").value_or(true);
                    for (auto& r : state.rules) {
                        if (r.id == target_rule_id) r.enabled = en;
                    }
                } else if (op == "delete") {
                    state.rules.erase(
                        std::remove_if(state.rules.begin(), state.rules.end(),
                                       [&](const ClientRule& r) { return r.id == target_rule_id; }),
                        state.rules.end()
                    );
                } else if (op == "upsert") {
                    if (auto arr = parseRulesArray(plaintext_json, "rules"); arr && !arr->empty()) {
                        for (const auto& nr : *arr) {
                            bool replaced = false;
                            for (auto& er : state.rules) {
                                if (er.id == nr.id || (er.rule_name == nr.rule_name && er.schedule_time == nr.schedule_time)) {
                                    er = nr;
                                    replaced = true;
                                    break;
                                }
                            }
                            if (!replaced) state.rules.push_back(nr);
                        }
                    } else {
                        ClientRule r;
                        r.id = target_rule_id.empty() ? ("net-" + CryptoV3::generateNonceHex(5)) : target_rule_id;
                        r.rule_name = rule_name;
                        r.cmd = action;
                        r.schedule_time = sched_time;
                        r.days_csv = days_csv;
                        r.enabled = jsonExtractBool(plaintext_json, "enabled").value_or(true);
                        r.force_close = force_close;
                        bool replaced = false;
                        for (auto& er : state.rules) {
                            if ((!target_rule_id.empty() && er.id == r.id) ||
                                (!r.rule_name.empty() && er.rule_name == r.rule_name && er.schedule_time == r.schedule_time)) {
                                er = r;
                                replaced = true;
                                break;
                            }
                        }
                        if (!replaced) {
                            state.rules.push_back(std::move(r));
                        }
                    }
                }
                saveRulesToFile(state);
                count = state.rules.size();
                updated_rules_json = serializeRulesArrayJson(state.rules);
            }
            pushWebEvent("{\"event\":\"rules_synced\",\"rules\":" + updated_rules_json + "}");
            syncTrayState();
            pushSessionRulesSnapshot();
            return "{\"ok\": true, \"rules_count\": " + std::to_string(count) +
                   ", \"rules\": " + updated_rules_json + ", \"message\": \"Rules synced over v3.0\"}";
        }

        if (cmd_type == "add_rules" || cmd_type == "profile") {
            std::string updated_rules_json;
            size_t count = 0;
            {
                std::lock_guard<std::mutex> lk(state.mtx);
                auto structured = parseRulesArray(plaintext_json, "rules");
                if (structured.has_value() && !structured->empty()) {
                    for (const auto& nr : *structured) {
                        bool updated = false;
                        for (auto& er : state.rules) {
                            if ((!nr.id.empty() && er.id == nr.id) ||
                                (er.rule_name == nr.rule_name && er.schedule_time == nr.schedule_time)) {
                                er = nr;
                                updated = true;
                                break;
                            }
                        }
                        if (!updated) state.rules.push_back(nr);
                    }
                } else {
                    ClientRule r;
                    r.id = "net-" + CryptoV3::generateNonceHex(6);
                    r.rule_name = rule_name;
                    r.cmd = action;
                    r.schedule_time = sched_time;
                    r.days_csv = days_csv;
                    r.enabled = true;
                    r.force_close = force_close;
                    state.rules.push_back(std::move(r));
                }
                saveRulesToFile(state);
                count = state.rules.size();
                updated_rules_json = serializeRulesArrayJson(state.rules);
            }
            pushWebEvent("{\"event\":\"rules_synced\",\"rules\":" + updated_rules_json + "}");
            syncTrayState();
            pushSessionRulesSnapshot();
            return "{\"ok\": true, \"rules_count\": " + std::to_string(count) +
                   ", \"message\": \"Rules synced over v3.0\"}";
        }

        if (cmd_type == "timer_control") {
            std::string t_act = jsonExtractString(plaintext_json, "action").value_or("cancel");
            std::string ev_json;
            bool canceled_power = false;
            int64_t now_utc = CryptoV3::currentUtcSeconds();
            {
                std::lock_guard<std::mutex> lk(state.mtx);
                if (t_act == "pause") {
                    if (state.timer_running) {
                        if (state.timer_deadline_utc > now_utc) {
                            state.remaining_seconds = static_cast<int>(state.timer_deadline_utc - now_utc);
                        }
                        state.timer_paused = true;
                        state.timer_deadline_utc = 0;
                    }
                } else if (t_act == "resume") {
                    if (state.timer_running) {
                        state.timer_paused = false;
                        state.timer_deadline_utc = now_utc + std::max(0, state.remaining_seconds);
                    }
                } else if (t_act == "cancel") {
                    state.timer_running = false;
                    state.timer_paused = false;
                    state.remaining_seconds = 0;
                    state.timer_deadline_utc = 0;
                    state.guard_defers_used = 0;
                    canceled_power = true;
                } else if (t_act == "start") {
                    int mins = static_cast<int>(std::clamp<int64_t>(jsonExtractInt64(plaintext_json, "minutes").value_or(10), 1, 1440));
                    state.timer_running = true;
                    state.timer_paused = false;
                    state.remaining_seconds = mins * 60;
                    state.timer_deadline_utc = now_utc + state.remaining_seconds;
                    state.guard_defers_used = 0;
                    if (auto cm = jsonExtractString(plaintext_json, "cmd")) state.active_mode = *cm;
                }
                std::ostringstream ev;
                ev << "{\"event\":\"timer_control\",\"action\":\"" << jsonEscape(t_act) << "\","
                   << "\"timer_running\":" << (state.timer_running ? "true" : "false") << ","
                   << "\"timer_paused\":" << (state.timer_paused ? "true" : "false") << ","
                   << "\"remaining_seconds\":" << state.remaining_seconds << ","
                   << "\"active_mode\":\"" << jsonEscape(state.active_mode) << "\"}";
                ev_json = ev.str();
            }
            if (canceled_power) {
                hardware.cancelScheduledPower();
            }
            pushWebEvent(ev_json);
            syncTrayState();
            if (transport.isSessionConnected()) {
                transport.sendClientSessionFrame(buildTelemetryPayload());
            }
            return "{\"ok\": true, \"action\": \"" + jsonEscape(t_act) + "\", \"message\": \"Timer control applied\"}";
        }

        if (cmd_type == "cancel_power" || ((cmd_type == "command" || cmd_type == "power") && action == "cancel")) {
            hardware.cancelScheduledPower();
            {
                std::lock_guard<std::mutex> lk(state.mtx);
                state.timer_running = false;
                state.timer_paused = false;
                state.remaining_seconds = 0;
                state.timer_deadline_utc = 0;
                state.guard_defers_used = 0;
            }
            pushWebEvent("{\"event\":\"timer_control\",\"action\":\"cancel\",\"timer_running\":false,\"timer_paused\":false,\"remaining_seconds\":0}");
            syncTrayState();
            return "{\"ok\": true, \"message\": \"Scheduled shutdown cancelled\"}";
        }

        if (cmd_type == "announce" || action == "announce") {
            std::string notice = jsonExtractString(plaintext_json, "message").value_or(rule_name);
            if (notice.empty()) notice = "Notice from Network Control Tower";
            int dur_sec = static_cast<int>(std::clamp<int64_t>(
                jsonExtractInt64(plaintext_json, "duration_sec").value_or(30), 5, 300
            ));
            Win32WebView2Host::showRuleNotificationModal30s(notice, "announce", dur_sec);
        } else if (cmd_type == "rule_alert" || action == "alarm") {
            Win32WebView2Host::showRuleNotificationModal30s(rule_name, action, 30);
        } else if (cmd_type == "command" || cmd_type == "power") {
            hardware.executePowerAction(action, grace_sec, force_close);
        }

        {
            std::ostringstream ev;
            ev << "{\"event\":\"remote_command\","
               << "\"cmd_type\":\"" << jsonEscape(cmd_type) << "\","
               << "\"action\":\"" << jsonEscape(action) << "\","
               << "\"rule_name\":\"" << jsonEscape(rule_name) << "\","
               << "\"peer_ip\":\"" << jsonEscape(peer_ip) << "\","
               << "\"sender_hwid\":\"" << jsonEscape(env.sender_hwid) << "\"}";
            pushWebEvent(ev.str());
        }

        std::cout << "[PowerController v3.0] Verified command from " << peer_ip
                  << " | sender=" << env.sender_hwid << " | action=" << action << std::endl;
        return "{\"ok\": true, \"message\": \"Verified v3.0 ACK (" + jsonEscape(action) + ")\"}";
    };

    // Pre-pairing discovery / ECDH approval handler (strictly never executes privileged commands)
    transport.setPairingHandler([&](const std::string& raw_json, const std::string& peer_ip) -> std::string {
        std::string op = jsonExtractString(raw_json, "pairing_op").value_or("");
        auto nic = NetV3Transport::detectPrimaryInterface();
        if (op == "lan_discover") {
            std::lock_guard<std::mutex> lk(state.mtx);
            std::ostringstream oss;
            oss << "{\"ok\": true, \"proto_ver\": \"3.0\", \"pairing_op\": \"lan_discover_ack\", "
                << "\"app_role\": \"client\", "
                << "\"hwid\": \"" << jsonEscape(license.deviceHwid()) << "\", "
                << "\"hostname\": \"" << jsonEscape(nic.hostname) << "\", "
                << "\"mac\": \"" << jsonEscape(nic.mac) << "\", "
                << "\"ip\": \"" << jsonEscape(nic.ip) << "\", "
                << "\"tcp_port\": " << transport.activeTcpPort() << ", "
                << "\"paired\": " << (state.pairing.paired ? "true" : "false") << ", "
                << "\"same_pc_linked\": " << (state.pairing.same_pc_linked ? "true" : "false") << ", "
                << "\"receiver_enabled\": " << (state.prefs.receiver_enabled ? "true" : "false") << "}";
            return oss.str();
        }
        if (op == "pair_request") {
            std::string req_id = jsonExtractString(raw_json, "req_id").value_or("");
            std::string sched_ip = jsonExtractString(raw_json, "scheduler_ip").value_or(peer_ip);
            uint16_t sched_port = static_cast<uint16_t>(std::clamp<int64_t>(jsonExtractInt64(raw_json, "scheduler_port").value_or(9990), 1, 65535));
            uint16_t sched_sess_port = static_cast<uint16_t>(std::clamp<int64_t>(jsonExtractInt64(raw_json, "scheduler_session_port").value_or(9989), 1, 65535));
            std::string sched_hwid = jsonExtractString(raw_json, "scheduler_hwid").value_or("");
            std::string sched_host = jsonExtractString(raw_json, "scheduler_hostname").value_or(sched_ip);
            std::string peer_pub = jsonExtractString(raw_json, "pubkey_hex").value_or("");

            if (req_id.empty() || sched_hwid.empty() || !NetV3Transport::isAllowedLanIpv4(sched_ip, false)) {
                return "{\"ok\": false, \"message\": \"Invalid pairing parameters\"}";
            }
            auto kp = CryptoV3::generateEcdhP256KeyPair();
            auto shared_x = CryptoV3::computeEcdhP256SharedSecretHex(kp.private_key_hex, peer_pub);
            if (!shared_x.has_value()) {
                return "{\"ok\": false, \"message\": \"Invalid peer ECDH P-256 public key\"}";
            }
            std::string sas = CryptoV3::computePairingSasCode(
                peer_pub, kp.public_key_hex, sched_hwid, license.deviceHwid()
            );
            int64_t expires_utc = CryptoV3::currentUtcSeconds() + 180;

            std::string pending_ev;
            {
                std::lock_guard<std::mutex> lk(state.mtx);
                state.pairing.pending.active = true;
                state.pairing.pending.req_id = req_id;
                state.pairing.pending.scheduler_ip = sched_ip;
                state.pairing.pending.scheduler_port = sched_port;
                state.pairing.pending.scheduler_session_port = sched_sess_port;
                state.pairing.pending.scheduler_hwid = sched_hwid;
                state.pairing.pending.scheduler_hostname = sched_host;
                state.pairing.pending.peer_pubkey_hex = peer_pub;
                state.pairing.pending.sas_code = sas;
                state.pairing.pending.client_kp = kp;
                state.pairing.pending.shared_x_hex = *shared_x;
                state.pairing.pending.expires_utc = expires_utc;

                std::ostringstream ev;
                ev << "{\"event\": \"pairing_request\", "
                   << "\"req_id\": \"" << jsonEscape(req_id) << "\", "
                   << "\"scheduler_ip\": \"" << jsonEscape(sched_ip) << "\", "
                   << "\"scheduler_hwid\": \"" << jsonEscape(sched_hwid) << "\", "
                   << "\"scheduler_hostname\": \"" << jsonEscape(sched_host) << "\", "
                   << "\"sas_code\": \"" << jsonEscape(sas) << "\", "
                   << "\"expires_utc\": " << expires_utc << "}";
                pending_ev = ev.str();
            }
            pushWebEvent(pending_ev);

            std::ostringstream resp;
            resp << "{\"ok\": true, \"pairing_op\": \"pair_challenge\", "
                 << "\"req_id\": \"" << jsonEscape(req_id) << "\", "
                 << "\"client_hwid\": \"" << jsonEscape(license.deviceHwid()) << "\", "
                 << "\"client_hostname\": \"" << jsonEscape(nic.hostname) << "\", "
                 << "\"client_pubkey_hex\": \"" << jsonEscape(kp.public_key_hex) << "\", "
                 << "\"sas_code\": \"" << jsonEscape(sas) << "\", "
                 << "\"status\": \"pending_approval\"}";
            return resp.str();
        }
        return "{\"ok\": false, \"message\": \"Unsupported pairing_op\"}";
    });

    auto startClientSessionForPairing = [&]() {
        std::string target_ip;
        uint16_t target_sess_port = 9989;
        bool should_connect = false;
        {
            std::lock_guard<std::mutex> lk(state.mtx);
            if ((state.pairing.paired || state.pairing.same_pc_linked) &&
                !state.pairing.scheduler_ip.empty() &&
                NetV3Transport::isAllowedLanIpv4(state.pairing.scheduler_ip, false)) {
                should_connect = true;
                target_ip = state.pairing.scheduler_ip;
                target_sess_port = state.pairing.scheduler_session_port > 0 ? state.pairing.scheduler_session_port : 9989;
            }
        }
        if (!should_connect) return;

        auto nic = NetV3Transport::detectPrimaryInterface();
        transport.startSessionClient(
            target_ip,
            target_sess_port,
            nic.hostname,
            [&](const std::string& plaintext_json, const EnvelopeV3& env) {
                std::string ftype = jsonExtractString(plaintext_json, "type").value_or("");
                if (ftype == "session_auth_ack" || ftype == "heartbeat" || ftype == "ack") {
                    return;
                }
                std::string reply = handleIncoming(plaintext_json, env, target_ip);
                if (!reply.empty()) {
                    transport.sendClientSessionFrame(reply);
                }
            },
            [&](bool connected, const std::string&) {
                if (connected) {
                    transport.sendClientSessionFrame(buildTelemetryPayload());
                    pushSessionRulesSnapshot();
                }
                std::lock_guard<std::mutex> lk(state.mtx);
                pushWebEvent(buildPairingStateJson(state, transport, "0", true));
            }
        );
    };

    transport.startTcpServer(handleIncoming, cfg.tcp_port);
    transport.startUdpBypassListener(handleIncoming, cfg.udp_bypass_port);
    startClientSessionForPairing();

    // 2.0s Signed UDP Beacon (multi-NIC subnet broadcast or linked unicast) + 1s Local Schedule Evaluator
    std::atomic<bool> bg_alive{true};
    std::thread beacon_thread([&]() {
        while (bg_alive.load()) {
            std::string telemetry = buildTelemetryPayload();
            std::string paired_ip;
            bool is_same_pc = false;
            {
                std::lock_guard<std::mutex> lk(state.mtx);
                if (state.pairing.paired) paired_ip = state.pairing.scheduler_ip;
                is_same_pc = state.pairing.same_pc_linked;
            }

            if (!paired_ip.empty() && NetV3Transport::isAllowedLanIpv4(paired_ip, false)) {
                transport.sendUdpBeaconV3(paired_ip, cfg.udp_beacon_port, telemetry);
            } else if (scheduler_ip != "255.255.255.255") {
                transport.sendUdpBeaconV3(scheduler_ip, cfg.udp_beacon_port, telemetry);
            } else {
                auto nic = NetV3Transport::detectPrimaryInterface();
                auto subnets = NetV3Transport::enumerateSubnetBroadcasts();
                if (is_same_pc) {
                    if (!nic.ip.empty() && nic.ip != "127.0.0.1") {
                        transport.sendUdpBeaconV3(nic.ip, cfg.udp_beacon_port, telemetry);
                    } else {
                        transport.sendUdpBeaconV3("127.0.0.1", cfg.udp_beacon_port, telemetry);
                    }
                }
                for (const auto& s : subnets) {
                    transport.sendUdpBeaconV3(s.broadcast_ip, cfg.udp_beacon_port, telemetry);
                }
            }
            for (int step = 0; step < 20 && bg_alive.load(); ++step) {
                std::this_thread::sleep_for(std::chrono::milliseconds(100));
            }
        }
    });

    std::thread scheduler_thread([&]() {
        std::unordered_map<std::string, std::string> last_fired;
        bool sleep_prevented = false;
        while (bg_alive.load()) {
            std::time_t now_t = std::time(nullptr);
            std::tm tm_now{};
#ifdef _WIN32
            localtime_s(&tm_now, &now_t);
#else
            localtime_r(&now_t, &tm_now);
#endif
            char date_buf[16]{};
            char hhmm[16]{};
            char minute_key[64]{};
            std::snprintf(date_buf, sizeof(date_buf), "%04d-%02d-%02d",
                          tm_now.tm_year + 1900, tm_now.tm_mon + 1, tm_now.tm_mday);
            std::snprintf(hhmm, sizeof(hhmm), "%02d:%02d", tm_now.tm_hour, tm_now.tm_min);
            std::snprintf(minute_key, sizeof(minute_key), "%s %s", date_buf, hhmm);
            std::string cur_date(date_buf);
            std::string cur_hhmm(hhmm);
            std::string cur_min(minute_key);

            bool has_ui = false;
            bool win_visible = false;
            bool wv_ready = false;
            {
                std::lock_guard<std::mutex> hlk(host_ptr_mtx);
                if (active_host_ptr) {
                    has_ui = true;
                    win_visible = active_host_ptr->isWindowVisible();
                    wv_ready = active_host_ptr->isWebViewReady();
                }
            }
            const bool host_owns_countdown = (!has_ui || !win_visible || !wv_ready);
            const int64_t now_utc = static_cast<int64_t>(now_t);

            std::vector<ClientRule> to_trigger;
            std::string headless_timer_action;
            bool headless_force_close = true;
            bool tray_tick_needed = false;
            bool want_sleep_prevent = false;
            bool need_timer_guard_check = false;
            std::string pending_timer_mode;
            bool pending_timer_force_close = true;
            PreShutdownGuardConfig guard_cfg_snap;
            std::string lang_pref_snap;
            {
                std::lock_guard<std::mutex> lk(state.mtx);
                lang_pref_snap = state.prefs.lang;
                guard_cfg_snap = state.guard_cfg;
                const bool date_allowed = evaluateScheduleDateException(cur_date, state.exceptions);
                std::unordered_map<std::string, int> seen_in_pass;
                for (size_t idx = 0; date_allowed && idx < state.rules.size(); ++idx) {
                    const auto& r = state.rules[idx];
                    if (!r.enabled) continue;
                    if (r.schedule_time != cur_hhmm) continue;
                    if (!dayMatchesCsv(r.days_csv, tm_now.tm_wday)) continue;
                    std::string base_key = r.id + "|" + r.rule_name + "|" + r.cmd + "@" + r.schedule_time;
                    int dup_ord = seen_in_pass[base_key]++;
                    std::string rkey = (dup_ord == 0) ? base_key : (base_key + "#" + std::to_string(dup_ord));
                    auto it = last_fired.find(rkey);
                    if (it != last_fired.end() && it->second == cur_min) continue;
                    last_fired[rkey] = cur_min;
                    to_trigger.push_back(r);
                }
                std::stable_sort(to_trigger.begin(), to_trigger.end(), [](const ClientRule& a, const ClientRule& b) {
                    const bool a_non_dest = (a.cmd == "alarm" || a.cmd == "notify");
                    const bool b_non_dest = (b.cmd == "alarm" || b.cmd == "notify");
                    return a_non_dest && !b_non_dest;
                });
                if (state.timer_running && !state.timer_paused) {
                    if (state.timer_deadline_utc <= 0 && state.remaining_seconds > 0) {
                        state.timer_deadline_utc = now_utc + state.remaining_seconds;
                    }
                    if (state.timer_deadline_utc > now_utc) {
                        state.remaining_seconds = static_cast<int>(state.timer_deadline_utc - now_utc);
                        tray_tick_needed = true;
                        want_sleep_prevent = true;
                    } else if (host_owns_countdown) {
                        std::string candidate_mode = state.active_mode.empty() ? "alarm" : state.active_mode;
                        if (state.guard_cfg.enabled &&
                            isGuardApplicableMode(candidate_mode) &&
                            state.guard_defers_used < state.guard_cfg.max_auto_defers) {
                            need_timer_guard_check = true;
                            pending_timer_mode = candidate_mode;
                            pending_timer_force_close = state.prefs.force_close;
                            want_sleep_prevent = true;
                        } else {
                            state.remaining_seconds = 0;
                            state.timer_running = false;
                            state.timer_paused = false;
                            state.timer_deadline_utc = 0;
                            state.guard_defers_used = 0;
                            headless_timer_action = candidate_mode;
                            headless_force_close = state.prefs.force_close;
                            tray_tick_needed = true;
                        }
                    }
                }
            }

            bool any_rule_needs_guard = false;
            if (guard_cfg_snap.enabled) {
                for (const auto& r : to_trigger) {
                    if (isGuardApplicableMode(r.cmd)) {
                        any_rule_needs_guard = true;
                        break;
                    }
                }
            }

            std::optional<GuardEvalResultCpp> guard_eval_opt;
            if (need_timer_guard_check || any_rule_needs_guard) {
                auto snap = collectSystemTelemetry();
                guard_eval_opt = evaluateGuardTelemetryCpp(guard_cfg_snap, snap);
            }

            if (need_timer_guard_check) {
                bool timer_deferred = false;
                int deferred_sec = 0;
                int defer_num = 0;
                int defer_max = 0;
                std::string deferred_mode;
                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    if (state.timer_running && !state.timer_paused && state.timer_deadline_utc <= now_utc) {
                        if (guard_eval_opt.has_value() &&
                            guard_eval_opt->blocked &&
                            state.guard_defers_used < state.guard_cfg.max_auto_defers) {
                            state.guard_defers_used += 1;
                            deferred_sec = std::max(1, state.guard_cfg.auto_defer_minutes) * 60;
                            state.remaining_seconds = deferred_sec;
                            state.timer_deadline_utc = now_utc + deferred_sec;
                            defer_num = state.guard_defers_used;
                            defer_max = state.guard_cfg.max_auto_defers;
                            deferred_mode = state.active_mode.empty() ? "shutdown" : state.active_mode;
                            tray_tick_needed = true;
                            timer_deferred = true;
                        } else {
                            state.remaining_seconds = 0;
                            state.timer_running = false;
                            state.timer_paused = false;
                            state.timer_deadline_utc = 0;
                            state.guard_defers_used = 0;
                            headless_timer_action = pending_timer_mode;
                            headless_force_close = pending_timer_force_close;
                            tray_tick_needed = true;
                        }
                    }
                }
                if (timer_deferred && guard_eval_opt.has_value()) {
                    int mins = deferred_sec / 60;
                    std::ostringstream ev;
                    ev << "{\"event\":\"timer_control\",\"action\":\"resume\","
                       << "\"timer_running\":true,\"timer_paused\":false,"
                       << "\"remaining_seconds\":" << deferred_sec << ","
                       << "\"active_mode\":\"" << jsonEscape(deferred_mode) << "\","
                       << "\"guard_defers_used\":" << defer_num << ","
                       << "\"max_auto_defers\":" << defer_max << ","
                       << "\"auto_defer_minutes\":" << mins << ","
                       << "\"defer_source\":\"timer\","
                       << "\"reason_ko\":\"" << jsonEscape(guard_eval_opt->reason_ko) << "\","
                       << "\"reason_en\":\"" << jsonEscape(guard_eval_opt->reason_en) << "\"}";
                    pushWebEvent(ev.str());
                    const bool ko = resolveTrayKoreanLang(lang_pref_snap);
                    std::lock_guard<std::mutex> hlk(host_ptr_mtx);
                    if (active_host_ptr) {
                        active_host_ptr->showTrayNotification(
                            "PowerController Smart Guard",
                            ko ? ("[안전 가드 " + std::to_string(defer_num) + "/" + std::to_string(defer_max) + "] " +
                                  guard_eval_opt->reason_ko + " 감지로 +" + std::to_string(mins) + "분 자동 연기됨")
                               : ("[Smart Guard " + std::to_string(defer_num) + "/" + std::to_string(defer_max) + "] Deferred +" +
                                  std::to_string(mins) + "m (" + guard_eval_opt->reason_en + ")"),
                            true
                        );
                    }
                }
            }

            if (want_sleep_prevent != sleep_prevented) {
                hardware.setSleepPrevention(want_sleep_prevent, false);
                sleep_prevented = want_sleep_prevent;
            }

            if (tray_tick_needed) {
                syncTrayState();
            }

            for (const auto& r : to_trigger) {
                if (isGuardApplicableMode(r.cmd) &&
                    guard_eval_opt.has_value() &&
                    guard_eval_opt->blocked) {
                    bool deferred_rule = false;
                    int deferred_sec = 0;
                    int defer_num = 0;
                    int defer_max = 0;
                    {
                        std::lock_guard<std::mutex> lk(state.mtx);
                        if (state.guard_cfg.enabled &&
                            state.guard_defers_used < state.guard_cfg.max_auto_defers) {
                            state.guard_defers_used += 1;
                            deferred_sec = std::max(1, state.guard_cfg.auto_defer_minutes) * 60;
                            state.timer_running = true;
                            state.timer_paused = false;
                            state.remaining_seconds = deferred_sec;
                            state.timer_deadline_utc = now_utc + deferred_sec;
                            state.active_mode = r.cmd;
                            defer_num = state.guard_defers_used;
                            defer_max = state.guard_cfg.max_auto_defers;
                            deferred_rule = true;
                        }
                    }
                    if (deferred_rule) {
                        int mins = deferred_sec / 60;
                        std::ostringstream ev;
                        ev << "{\"event\":\"timer_control\",\"action\":\"start\","
                           << "\"timer_running\":true,\"timer_paused\":false,"
                           << "\"remaining_seconds\":" << deferred_sec << ","
                           << "\"active_mode\":\"" << jsonEscape(r.cmd) << "\","
                           << "\"guard_defers_used\":" << defer_num << ","
                           << "\"max_auto_defers\":" << defer_max << ","
                           << "\"auto_defer_minutes\":" << mins << ","
                           << "\"defer_source\":\"rule\","
                           << "\"rule_name\":\"" << jsonEscape(r.rule_name) << "\","
                           << "\"reason_ko\":\"" << jsonEscape(guard_eval_opt->reason_ko) << "\","
                           << "\"reason_en\":\"" << jsonEscape(guard_eval_opt->reason_en) << "\"}";
                        pushWebEvent(ev.str());
                        syncTrayState();
                        const bool ko = resolveTrayKoreanLang(lang_pref_snap);
                        std::lock_guard<std::mutex> hlk(host_ptr_mtx);
                        if (active_host_ptr) {
                            active_host_ptr->showTrayNotification(
                                "PowerController Smart Guard",
                                ko ? ("[안전 가드 " + std::to_string(defer_num) + "/" + std::to_string(defer_max) + "] 규칙 '" +
                                      r.rule_name + "' +" + std::to_string(mins) + "분 연기 (" + guard_eval_opt->reason_ko + ")")
                                   : ("[Smart Guard " + std::to_string(defer_num) + "/" + std::to_string(defer_max) + "] Rule '" +
                                      r.rule_name + "' deferred +" + std::to_string(mins) + "m (" + guard_eval_opt->reason_en + ")"),
                                true
                            );
                        }
                        continue;
                    }
                }

                pushWebEvent(
                    "{\"event\":\"rule_triggered\",\"id\":\"" + jsonEscape(r.id) +
                    "\",\"rule_name\":\"" + jsonEscape(r.rule_name) +
                    "\",\"cmd\":\"" + jsonEscape(r.cmd) +
                    "\",\"time\":\"" + jsonEscape(r.schedule_time) + "\"}"
                );
                if (r.cmd == "alarm" || r.cmd == "notify") {
                    Win32WebView2Host::showRuleNotificationModal30s(r.rule_name, r.cmd, 30);
                } else {
                    const bool is_shutdown_action = (r.cmd == "shutdown" || r.cmd == "restart" || r.cmd == "reboot");
                    int grace = is_shutdown_action ? 15 : 0;
                    Win32WebView2Host::showRuleNotificationModal30s(r.rule_name, r.cmd, 15, is_shutdown_action);
                    hardware.executePowerAction(r.cmd, grace, r.force_close);
                }
            }

            if (!headless_timer_action.empty()) {
                pushWebEvent("{\"event\":\"timer_control\",\"action\":\"cancel\",\"timer_running\":false,\"timer_paused\":false,\"remaining_seconds\":0}");
                if (headless_timer_action == "alarm" || headless_timer_action == "notify") {
                    Win32WebView2Host::showRuleNotificationModal30s("Countdown Timer", headless_timer_action, 30);
                } else {
                    const bool is_shutdown_action =
                        (headless_timer_action == "shutdown" || headless_timer_action == "restart" || headless_timer_action == "reboot");
                    int grace = is_shutdown_action ? 15 : 0;
                    if (is_shutdown_action) {
                        Win32WebView2Host::showRuleNotificationModal30s("Countdown Timer", headless_timer_action, 15, true);
                    }
                    hardware.executePowerAction(headless_timer_action, grace, headless_force_close);
                }
                if (transport.isSessionConnected()) {
                    transport.sendClientSessionFrame(buildTelemetryPayload());
                }
            }

            for (int step = 0; step < 10 && bg_alive.load(); ++step) {
                std::this_thread::sleep_for(std::chrono::milliseconds(100));
            }
        }
        if (sleep_prevented) {
            hardware.setSleepPrevention(false, false);
        }
    });

    WebHostConfig host_cfg;
    host_cfg.role = AppRole::ClientAgent;
    host_cfg.app_title = "PowerController v3.0 Commercial Agent";
    host_cfg.app_version = "3.6.3";
    host_cfg.license_file = lic_path;
    host_cfg.site_secret = site_secret;
    host_cfg.data_dir_name = "PowerController";
    host_cfg.virtual_host = "powercontroller.local";
    host_cfg.installer_prefix = "PowerController_Setup_";
    host_cfg.start_minimized_to_tray = start_tray || state.prefs.boot_to_tray;
    host_cfg.minimize_to_tray = state.prefs.minimize_to_tray;
    host_cfg.always_on_top = false;
    host_cfg.initial_width = 860;
    host_cfg.initial_height = 630;
    host_cfg.min_width = 760;
    host_cfg.min_height = 560;

    int exit_code = 0;
    if (!headless) {
        Win32WebView2Host host(host_cfg, license, transport, hardware);
        {
            std::lock_guard<std::mutex> lk(host_ptr_mtx);
            active_host_ptr = &host;
        }
        host.setCustomRpcHandler([&](const std::string& method, const std::string& id, const std::string& rpc_json) -> std::optional<std::string> {
            if (method == "query_host_status") {
                std::lock_guard<std::mutex> lk(state.mtx);
                return buildStatusJson(state, license, transport, hardware, id);
            }
            if (method == "get_pairing_state") {
                std::lock_guard<std::mutex> lk(state.mtx);
                return buildPairingStateJson(state, transport, id, false);
            }
            if (method == "approve_pairing") {
                std::string req_id = jsonExtractString(rpc_json, "req_id").value_or("");
                PendingPairRequest req_copy;
                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    int64_t now = CryptoV3::currentUtcSeconds();
                    if (!state.pairing.pending.active || now > state.pairing.pending.expires_utc) {
                        state.pairing.pending.active = false;
                        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"No active pairing request or request expired\"}";
                    }
                    if (!req_id.empty() && req_id != state.pairing.pending.req_id) {
                        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Pairing request ID mismatch\"}";
                    }
                    req_copy = state.pairing.pending;
                }

                std::string wrap_key = CryptoV3::derivePairingWrapKey(
                    req_copy.shared_x_hex, req_copy.scheduler_hwid, license.deviceHwid()
                );
                std::string proof_hmac = CryptoV3::hmacSha256Hex(wrap_key, "APPROVE:" + req_copy.req_id);
                std::ostringstream confirm_ss;
                confirm_ss << "{\"proto_ver\":\"3.0\",\"pairing_op\":\"pair_confirm\","
                           << "\"req_id\":\"" << jsonEscape(req_copy.req_id) << "\","
                           << "\"approved\":true,"
                           << "\"client_hwid\":\"" << jsonEscape(license.deviceHwid()) << "\","
                           << "\"client_pubkey_hex\":\"" << jsonEscape(req_copy.client_kp.public_key_hex) << "\","
                           << "\"proof_hmac\":\"" << jsonEscape(proof_hmac) << "\"}";

                auto res = NetV3Transport::sendRawTcpJson(
                    req_copy.scheduler_ip, req_copy.scheduler_port, confirm_ss.str(), 1500, 3000
                );
                if (!res.ok) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"" +
                           jsonEscape("Scheduler pairing confirmation failed: " + res.message) + "\"}";
                }
                auto sealed_opt = jsonExtractString(res.ack_plain_json, "sealed_secret");
                if (!sealed_opt.has_value()) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Scheduler did not return wrapped secret\"}";
                }
                auto unwrapped = CryptoV3::unsealPayload(*sealed_opt, wrap_key);
                if (!unwrapped.has_value() || unwrapped->size() < 8) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Failed to unwrap site secret with ECDH wrap key\"}";
                }

                uint16_t sess_port = static_cast<uint16_t>(
                    jsonExtractInt64(res.ack_plain_json, "scheduler_session_port").value_or(req_copy.scheduler_session_port)
                );
                Win32WebView2Host::saveSiteSecret("PowerController", *unwrapped);
                transport.setSiteSecret(*unwrapped);

                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    state.pairing.paired = true;
                    state.pairing.same_pc_linked = false;
                    state.pairing.scheduler_ip = req_copy.scheduler_ip;
                    state.pairing.scheduler_port = req_copy.scheduler_port;
                    state.pairing.scheduler_session_port = sess_port;
                    state.pairing.scheduler_hwid = req_copy.scheduler_hwid;
                    state.pairing.scheduler_hostname = req_copy.scheduler_hostname;
                    state.pairing.pending = PendingPairRequest{};
                    savePairingToFile(state);
                }

                startClientSessionForPairing();
                std::lock_guard<std::mutex> lk(state.mtx);
                return buildPairingStateJson(state, transport, id, false);
            }
            if (method == "decline_pairing") {
                PendingPairRequest req_copy;
                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    req_copy = state.pairing.pending;
                    state.pairing.pending = PendingPairRequest{};
                }
                if (req_copy.active && !req_copy.scheduler_ip.empty()) {
                    std::string decl_json = "{\"proto_ver\":\"3.0\",\"pairing_op\":\"pair_confirm\",\"req_id\":\"" +
                        jsonEscape(req_copy.req_id) + "\",\"approved\":false,\"client_hwid\":\"" +
                        jsonEscape(license.deviceHwid()) + "\"}";
                    NetV3Transport::sendRawTcpJson(req_copy.scheduler_ip, req_copy.scheduler_port, decl_json, 900, 1500);
                }
                std::lock_guard<std::mutex> lk(state.mtx);
                return buildPairingStateJson(state, transport, id, false);
            }
            if (method == "disconnect_pairing") {
                transport.stopSessionClient();
                std::string rotated = CryptoV3::generateNonceHex(24);
                Win32WebView2Host::saveSiteSecret("PowerController", rotated);
                transport.setSiteSecret(rotated);
                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    state.pairing.paired = false;
                    state.pairing.same_pc_linked = false;
                    state.pairing.allow_same_pc_auto = false;
                    state.pairing.scheduler_ip.clear();
                    state.pairing.scheduler_hwid.clear();
                    state.pairing.scheduler_hostname.clear();
                    state.pairing.pending = PendingPairRequest{};
                    savePairingToFile(state);
                    return buildPairingStateJson(state, transport, id, false);
                }
            }
            if (method == "get_rules") {
                std::lock_guard<std::mutex> lk(state.mtx);
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"rules\": " +
                       serializeRulesArrayJson(state.rules) + "}";
            }
            if (method == "save_rules") {
                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    auto parsed = parseRulesArray(rpc_json, "rules");
                    if (parsed.has_value()) {
                        state.rules = std::move(*parsed);
                        saveRulesToFile(state);
                    }
                    if (auto exc = parseScheduleExceptionsArray(rpc_json, "exceptions"); exc.has_value()) {
                        state.exceptions = std::move(*exc);
                        saveScheduleExceptionsToFile(state);
                    }
                }
                syncTrayState();
                pushSessionRulesSnapshot();
                std::lock_guard<std::mutex> lk(state.mtx);
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"rules_count\": " +
                       std::to_string(state.rules.size()) + "}";
            }
            if (method == "sync_rules" || method == "add_rules") {
                size_t cnt = 0;
                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    auto structured = parseRulesArray(rpc_json, "rules");
                    if (structured.has_value() && !structured->empty()) {
                        for (auto& nr : *structured) {
                            bool updated = false;
                            for (auto& er : state.rules) {
                                if ((!nr.id.empty() && er.id == nr.id) ||
                                    (er.rule_name == nr.rule_name && er.schedule_time == nr.schedule_time)) {
                                    er = nr;
                                    updated = true;
                                    break;
                                }
                            }
                            if (!updated) state.rules.push_back(std::move(nr));
                        }
                    } else {
                        ClientRule r{
                            jsonExtractString(rpc_json, "rule_id").value_or("local-" + CryptoV3::generateNonceHex(4)),
                            jsonExtractString(rpc_json, "rule_name").value_or("Local Rule"),
                            jsonExtractString(rpc_json, "cmd").value_or("alarm"),
                            jsonExtractString(rpc_json, "time").value_or("18:00"),
                            jsonExtractString(rpc_json, "days_csv").value_or("0,1,2,3,4,5,6"),
                            jsonExtractBool(rpc_json, "enabled").value_or(true),
                            jsonExtractBool(rpc_json, "force_close").value_or(true)
                        };
                        state.rules.push_back(std::move(r));
                    }
                    saveRulesToFile(state);
                    cnt = state.rules.size();
                }
                syncTrayState();
                pushSessionRulesSnapshot();
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"rules_count\": " +
                       std::to_string(cnt) + "}";
            }
            if (method == "clear_rules") {
                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    state.rules.clear();
                    saveRulesToFile(state);
                }
                syncTrayState();
                pushSessionRulesSnapshot();
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"rules_count\": 0}";
            }
            if (method == "sync_timer_state") {
                bool timer_running = false;
                bool timer_paused = false;
                int remaining_seconds = 0;
                std::string active_mode = "shutdown";
                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    if (auto run = jsonExtractBool(rpc_json, "timer_running")) {
                        if (*run && !state.timer_running) state.guard_defers_used = 0;
                        state.timer_running = *run;
                    }
                    if (auto paused = jsonExtractBool(rpc_json, "timer_paused")) state.timer_paused = *paused;
                    if (auto rem = jsonExtractInt64(rpc_json, "remaining_seconds")) state.remaining_seconds = static_cast<int>(*rem);
                    if (auto md = jsonExtractString(rpc_json, "active_mode")) state.active_mode = *md;
                    int64_t now_utc = CryptoV3::currentUtcSeconds();
                    if (state.timer_running && !state.timer_paused && state.remaining_seconds > 0) {
                        state.timer_deadline_utc = now_utc + state.remaining_seconds;
                    } else {
                        state.timer_deadline_utc = 0;
                        if (!state.timer_running) state.guard_defers_used = 0;
                    }
                    if (auto du = jsonExtractInt64(rpc_json, "guard_defers_used")) {
                        state.guard_defers_used = std::max(0, std::min(100, static_cast<int>(*du)));
                    }
                    timer_running = state.timer_running;
                    timer_paused = state.timer_paused;
                    remaining_seconds = state.remaining_seconds;
                    active_mode = state.active_mode;
                }
                DesktopClockConfig clk = host.desktopClockSnapshot();
                clk.timer_running = timer_running;
                clk.timer_paused = timer_paused;
                clk.remaining_seconds = std::max(0, remaining_seconds);
                clk.active_mode = active_mode;
                host.updateDesktopClock(clk);
                syncTrayState();
                if (transport.isSessionConnected()) {
                    transport.sendClientSessionFrame(buildTelemetryPayload());
                }
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true}";
            }
            if (method == "get_agent_prefs") {
                std::lock_guard<std::mutex> lk(state.mtx);
                bool auto_start = Win32WebView2Host::getAutoStartEnabled("PowerController");
                std::ostringstream oss;
                oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
                    << "\"boot_to_tray\": " << (state.prefs.boot_to_tray ? "true" : "false") << ", "
                    << "\"minimize_to_tray\": " << (state.prefs.minimize_to_tray ? "true" : "false") << ", "
                    << "\"always_on_top\": " << (state.prefs.always_on_top ? "true" : "false") << ", "
                    << "\"force_close\": " << (state.prefs.force_close ? "true" : "false") << ", "
                    << "\"receiver_enabled\": " << (state.prefs.receiver_enabled ? "true" : "false") << ", "
                    << "\"lang\": \"" << jsonEscape(state.prefs.lang) << "\", "
                    << "\"auto_start\": " << (auto_start ? "true" : "false") << "}";
                return oss.str();
            }
            if (method == "save_agent_prefs") {
                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    if (auto v = jsonExtractBool(rpc_json, "boot_to_tray")) state.prefs.boot_to_tray = *v;
                    if (auto v = jsonExtractBool(rpc_json, "minimize_to_tray")) {
                        state.prefs.minimize_to_tray = *v;
                        host.setMinimizeToTray(*v);
                    }
                    state.prefs.always_on_top = false;
                    host.setAlwaysOnTop(false);
                    if (auto v = jsonExtractBool(rpc_json, "force_close")) state.prefs.force_close = *v;
                    if (auto v = jsonExtractBool(rpc_json, "receiver_enabled")) state.prefs.receiver_enabled = *v;
                    if (auto v = jsonExtractString(rpc_json, "lang")) {
                        if (*v == "ko" || *v == "en" || v->empty()) {
                            state.prefs.lang = *v;
                        }
                    }
                    if (auto v = jsonExtractBool(rpc_json, "auto_start")) {
                        Win32WebView2Host::setAutoStartEnabled("PowerController", *v, state.prefs.boot_to_tray);
                    } else if (jsonExtractBool(rpc_json, "boot_to_tray").has_value() &&
                               Win32WebView2Host::getAutoStartEnabled("PowerController")) {
                        Win32WebView2Host::setAutoStartEnabled("PowerController", true, state.prefs.boot_to_tray);
                    }
                    savePrefsToFile(state);
                }
                syncTrayState();
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true}";
            }
            if (method == "set_receiver_enabled") {
                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    state.prefs.receiver_enabled = jsonExtractBool(rpc_json, "enabled").value_or(true);
                    savePrefsToFile(state);
                }
                syncTrayState();
                std::lock_guard<std::mutex> lk(state.mtx);
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"receiver_enabled\": " +
                       std::string(state.prefs.receiver_enabled ? "true" : "false") + "}";
            }
            if (method == "get_schedule_exceptions") {
                std::lock_guard<std::mutex> lk(state.mtx);
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"has_file\": " +
                       std::string(state.has_exceptions_file ? "true" : "false") + ", \"exceptions\": " +
                       serializeScheduleExceptionsArrayJson(state.exceptions) + "}";
            }
            if (method == "save_schedule_exceptions") {
                size_t cnt = 0;
                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    if (auto exc = parseScheduleExceptionsArray(rpc_json, "exceptions"); exc.has_value()) {
                        state.exceptions = std::move(*exc);
                        saveScheduleExceptionsToFile(state);
                    }
                    cnt = state.exceptions.size();
                }
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"count\": " + std::to_string(cnt) + "}";
            }
            if (method == "get_pre_shutdown_guards") {
                std::lock_guard<std::mutex> lk(state.mtx);
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"has_file\": " +
                       std::string(state.has_guard_file ? "true" : "false") + ", \"guards\": " +
                       serializePreShutdownGuardJson(state.guard_cfg) + "}";
            }
            if (method == "save_pre_shutdown_guards") {
                std::string serialized;
                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    parsePreShutdownGuardConfig(rpc_json, state.guard_cfg);
                    savePreShutdownGuardsToFile(state);
                    serialized = serializePreShutdownGuardJson(state.guard_cfg);
                }
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"guards\": " + serialized + "}";
            }
            return std::nullopt;
        });

        host.setTrayActionHandler([&](const TrayActionEvent& ev) {
            const int64_t now_utc = CryptoV3::currentUtcSeconds();
            if (ev.action == "quick_timer") {
                std::string mode = ev.mode.empty() ? "shutdown" : ev.mode;
                int sec = std::max(60, ev.seconds);
                std::string lang_pref;
                std::string ev_json;
                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    state.timer_running = true;
                    state.timer_paused = false;
                    state.remaining_seconds = sec;
                    state.timer_deadline_utc = now_utc + sec;
                    state.active_mode = mode;
                    state.guard_defers_used = 0;
                    lang_pref = state.prefs.lang;
                    std::ostringstream os;
                    os << "{\"event\":\"timer_control\",\"action\":\"start\","
                       << "\"timer_running\":true,\"timer_paused\":false,"
                       << "\"remaining_seconds\":" << sec << ","
                       << "\"active_mode\":\"" << jsonEscape(mode) << "\"}";
                    ev_json = os.str();
                }
                pushWebEvent(ev_json);
                syncTrayState();
                const bool ko = resolveTrayKoreanLang(lang_pref);
                int mins = sec / 60;
                std::string action_lbl = (mode == "reboot" || mode == "restart")
                    ? (ko ? "재시작" : "Restart")
                    : (ko ? "종료" : "Shutdown");
                host.showTrayNotification(
                    "PowerController v3.0",
                    ko ? (std::to_string(mins) + "분 후 " + action_lbl + " 타이머가 시작되었습니다.")
                       : (action_lbl + " timer started for " + std::to_string(mins) + " min."),
                    false
                );
                if (transport.isSessionConnected()) {
                    transport.sendClientSessionFrame(buildTelemetryPayload());
                }
            } else if (ev.action == "toggle_pause") {
                bool paused_now = false;
                bool active_now = false;
                int rem = 0;
                std::string mode;
                std::string ev_json;
                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    if (state.timer_running) {
                        active_now = true;
                        if (!state.timer_paused) {
                            if (state.timer_deadline_utc > now_utc) {
                                state.remaining_seconds = static_cast<int>(state.timer_deadline_utc - now_utc);
                            }
                            state.timer_paused = true;
                            state.timer_deadline_utc = 0;
                        } else {
                            state.timer_paused = false;
                            state.timer_deadline_utc = now_utc + std::max(0, state.remaining_seconds);
                        }
                        paused_now = state.timer_paused;
                        rem = state.remaining_seconds;
                        mode = state.active_mode;
                        std::ostringstream os;
                        os << "{\"event\":\"timer_control\",\"action\":\"" << (paused_now ? "pause" : "resume") << "\","
                           << "\"timer_running\":true,\"timer_paused\":" << (paused_now ? "true" : "false") << ","
                           << "\"remaining_seconds\":" << rem << ","
                           << "\"active_mode\":\"" << jsonEscape(mode) << "\"}";
                        ev_json = os.str();
                    }
                }
                if (active_now) {
                    pushWebEvent(ev_json);
                    syncTrayState();
                    if (transport.isSessionConnected()) {
                        transport.sendClientSessionFrame(buildTelemetryPayload());
                    }
                }
            } else if (ev.action == "cancel_timer") {
                std::string lang_pref;
                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    state.timer_running = false;
                    state.timer_paused = false;
                    state.remaining_seconds = 0;
                    state.timer_deadline_utc = 0;
                    state.guard_defers_used = 0;
                    lang_pref = state.prefs.lang;
                }
                hardware.cancelScheduledPower();
                pushWebEvent("{\"event\":\"timer_control\",\"action\":\"cancel\",\"timer_running\":false,\"timer_paused\":false,\"remaining_seconds\":0}");
                syncTrayState();
                const bool ko = resolveTrayKoreanLang(lang_pref);
                host.showTrayNotification(
                    "PowerController v3.0",
                    ko ? "진행 중인 타이머 및 전원 예약이 취소되었습니다." : "Active timer and power schedule cancelled.",
                    false
                );
                if (transport.isSessionConnected()) {
                    transport.sendClientSessionFrame(buildTelemetryPayload());
                }
            } else if (ev.action == "lock") {
                hardware.lockWorkstation();
            } else if (ev.action == "immediate_power") {
                std::string act = ev.mode.empty() ? "sleep" : ev.mode;
                bool fc = true;
                {
                    std::lock_guard<std::mutex> lk(state.mtx);
                    fc = state.prefs.force_close;
                }
                int grace = (act == "shutdown" || act == "reboot" || act == "restart") ? 5 : 0;
                hardware.executePowerAction(act, grace, fc);
            }
        });

        syncTrayState();
        exit_code = host.runDesktopAppLoop();
        {
            std::lock_guard<std::mutex> lk(host_ptr_mtx);
            active_host_ptr = nullptr;
        }
    }

    bg_alive.store(false);
    if (beacon_thread.joinable()) beacon_thread.join();
    if (scheduler_thread.joinable()) scheduler_thread.join();
    transport.stopAll();
    Win32WebView2Host::releaseSingleInstanceMutex();
    return exit_code;
}

