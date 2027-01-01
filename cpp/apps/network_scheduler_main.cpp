#include "pc_v3/crypto_v3.hpp"
#include "pc_v3/license_engine.hpp"
#include "pc_v3/net_v3_transport.hpp"
#include "pc_v3/self_updater.hpp"
#include "pc_v3/win32_webview2_host.hpp"

#include <algorithm>
#include <atomic>
#include <chrono>
#include <cstdlib>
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

std::filesystem::path utf8RosterPath(const std::string& p) {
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

struct FleetHostRecord {
    std::string ip;
    uint16_t port = 9988;
    std::string seat_no;
    std::string mac;
    std::string hostname;
    std::string hwid;
    std::string group = "Default";
    std::string tags;
    int row = 1;
    int col = 1;
    std::string memo;
    bool is_self = false;
    std::string tier = "TRIAL";
    int rules_count = 0;
    double latency_ms = 0.0;
    bool timer_running = false;
    bool timer_paused = false;
    int remaining_seconds = 0;
    std::string active_mode;
    bool paired = false;
    bool same_pc_linked = false;
    bool session_connected = false;
    int queued_count = 0;
    int64_t last_seen_utc = 0;
    std::string status = "offline";
    std::string last_ack = "Saved";
    std::string last_error;
};

struct PendingCommandEntry {
    std::string queue_id;
    std::string target_ip;
    uint16_t target_port = 9988;
    std::string target_hwid;
    std::string kind = "power";   // power | rules_sync | profile | clear | timer_control
    std::string cmd;
    std::string summary_label;
    std::string payload_json;
    int64_t created_utc = 0;
    int64_t expires_utc = 0;      // 0 means never expires
    int attempts = 0;
    std::string status = "queued"; // queued | sending | delivered | expired | cancelled
    std::string last_error;
};

struct OutgoingPairingSession {
    std::string req_id;
    std::string target_ip;
    uint16_t target_port = 9988;
    std::string client_hwid;
    std::string client_hostname;
    std::string sas_code;
    std::string status = "awaiting_approval"; // awaiting_approval | completed | declined | error
    std::string message;
    pc_v3::EcdhKeyPair kp;
    int64_t created_utc = 0;
    int64_t expires_utc = 0;
};

struct SchedulerPrefs {
    bool boot_to_tray = false;
    bool minimize_to_tray = true;
    bool always_on_top = false;
    std::string lang;
};

struct FleetControlState {
    std::mutex roster_mtx;
    std::mutex queue_mtx;
    std::mutex pairing_mtx;
    std::mutex prefs_mtx;
    std::string roster_file = "fleet_roster_v3.json";
    std::string queue_file = "pending_queue_v3.json";
    std::string prefs_file = "scheduler_prefs_v3.json";
    SchedulerPrefs prefs;
    std::unordered_map<std::string, FleetHostRecord> hosts;
    std::unordered_map<std::string, std::string> cached_rules_by_ip;
    std::vector<PendingCommandEntry> queue;
    std::unordered_map<std::string, OutgoingPairingSession> pairing_sessions;
};

void saveSchedulerPrefs(const FleetControlState& state) {
    std::ofstream out(utf8RosterPath(state.prefs_file), std::ios::trunc);
    if (!out) return;
    out << "{\n"
        << "  \"boot_to_tray\": " << (state.prefs.boot_to_tray ? "true" : "false") << ",\n"
        << "  \"minimize_to_tray\": " << (state.prefs.minimize_to_tray ? "true" : "false") << ",\n"
        << "  \"always_on_top\": " << (state.prefs.always_on_top ? "true" : "false") << ",\n"
        << "  \"lang\": \"" << pc_v3::jsonEscape(state.prefs.lang) << "\"\n"
        << "}\n";
}

void loadSchedulerPrefs(FleetControlState& state) {
    std::ifstream in(utf8RosterPath(state.prefs_file));
    if (!in) return;
    std::ostringstream ss;
    ss << in.rdbuf();
    std::string content = ss.str();
    state.prefs.boot_to_tray = pc_v3::jsonExtractBool(content, "boot_to_tray").value_or(state.prefs.boot_to_tray);
    state.prefs.minimize_to_tray = pc_v3::jsonExtractBool(content, "minimize_to_tray").value_or(state.prefs.minimize_to_tray);
    state.prefs.always_on_top = false;
    if (auto lg = pc_v3::jsonExtractString(content, "lang")) {
        state.prefs.lang = *lg;
    }
}

std::string serializeHostJson(const FleetHostRecord& h) {
    std::ostringstream oss;
    oss << "{\"ip\": \"" << pc_v3::jsonEscape(h.ip)
        << "\", \"port\": " << h.port
        << ", \"seat_no\": \"" << pc_v3::jsonEscape(h.seat_no)
        << "\", \"mac\": \"" << pc_v3::jsonEscape(h.mac)
        << "\", \"hostname\": \"" << pc_v3::jsonEscape(h.hostname)
        << "\", \"hwid\": \"" << pc_v3::jsonEscape(h.hwid)
        << "\", \"group\": \"" << pc_v3::jsonEscape(h.group)
        << "\", \"tags\": \"" << pc_v3::jsonEscape(h.tags)
        << "\", \"row\": " << h.row
        << ", \"col\": " << h.col
        << ", \"memo\": \"" << pc_v3::jsonEscape(h.memo)
        << "\", \"is_self\": " << (h.is_self ? "true" : "false")
        << ", \"tier\": \"" << pc_v3::jsonEscape(h.tier)
        << "\", \"rules_count\": " << h.rules_count
        << ", \"latency_ms\": " << (h.status == "online" && h.latency_ms > 0.0 ? std::max(1, static_cast<int>(h.latency_ms + 0.5)) : 0)
        << ", \"timer_running\": " << (h.timer_running ? "true" : "false")
        << ", \"timer_paused\": " << (h.timer_paused ? "true" : "false")
        << ", \"remaining_seconds\": " << h.remaining_seconds
        << ", \"active_mode\": \"" << pc_v3::jsonEscape(h.active_mode)
        << "\", \"paired\": " << (h.paired ? "true" : "false")
        << ", \"same_pc_linked\": " << (h.same_pc_linked ? "true" : "false")
        << ", \"session_connected\": " << (h.session_connected ? "true" : "false")
        << ", \"queued_count\": " << h.queued_count
        << ", \"last_seen_utc\": " << h.last_seen_utc
        << ", \"status\": \"" << pc_v3::jsonEscape(h.status)
        << "\", \"last_ack\": \"" << pc_v3::jsonEscape(h.last_ack)
        << "\", \"last_error\": \"" << pc_v3::jsonEscape(h.last_error) << "\"}";
    return oss.str();
}

std::string serializeQueueEntryJson(const PendingCommandEntry& q) {
    std::ostringstream oss;
    oss << "{\"queue_id\": \"" << pc_v3::jsonEscape(q.queue_id)
        << "\", \"target_ip\": \"" << pc_v3::jsonEscape(q.target_ip)
        << "\", \"target_port\": " << q.target_port
        << ", \"target_hwid\": \"" << pc_v3::jsonEscape(q.target_hwid)
        << "\", \"kind\": \"" << pc_v3::jsonEscape(q.kind)
        << "\", \"cmd\": \"" << pc_v3::jsonEscape(q.cmd)
        << "\", \"summary_label\": \"" << pc_v3::jsonEscape(q.summary_label)
        << "\", \"payload_json\": \"" << pc_v3::jsonEscape(q.payload_json)
        << "\", \"created_utc\": " << q.created_utc
        << ", \"expires_utc\": " << q.expires_utc
        << ", \"attempts\": " << q.attempts
        << ", \"status\": \"" << pc_v3::jsonEscape(q.status)
        << "\", \"last_error\": \"" << pc_v3::jsonEscape(q.last_error) << "\"}";
    return oss.str();
}

void saveFleetRoster(const FleetControlState& state) {
    std::ofstream out(utf8RosterPath(state.roster_file), std::ios::trunc);
    if (!out) return;
    out << "[\n";
    size_t idx = 0;
    for (const auto& [ip, h] : state.hosts) {
        (void)ip;
        out << "  " << serializeHostJson(h);
        if (++idx < state.hosts.size()) out << ",";
        out << "\n";
    }
    out << "]\n";
}

void mergeHostnameField(std::string& current, const std::string& incoming_raw, const std::string& ip) {
    std::string clean = pc_v3::normalizeToUtf8(incoming_raw);
    if (!clean.empty()) {
        const bool current_weak = current.empty() || current == ip || pc_v3::containsUtf8ReplacementChar(current);
        const bool incoming_clean = clean != ip && !pc_v3::containsUtf8ReplacementChar(clean);
        if (incoming_clean || current_weak) {
            current = std::move(clean);
        }
    }
    if (current.empty()) {
        current = ip;
    }
}

int scoreHostIpForRoster(const std::string& ip, const std::vector<pc_v3::SubnetBroadcastInfo>& active_subnets) {
    if (ip.empty() || !pc_v3::NetV3Transport::isAllowedLanIpv4(ip, false)) return -1;
    if (ip.rfind("127.", 0) == 0) return 10;
    bool has_active_subnet = false;
    for (const auto& sn : active_subnets) {
        if (sn.interface_ip != "0.0.0.0" && sn.netmask != "0.0.0.0") {
            has_active_subnet = true;
            break;
        }
    }
    if (has_active_subnet) {
        if (pc_v3::NetV3Transport::isIpInActiveLanSubnets(ip, active_subnets)) {
            return (ip.rfind("192.168.", 0) == 0 || ip.rfind("10.", 0) == 0) ? 220 : 210;
        }
        return 30;
    }
    return (ip.rfind("192.168.", 0) == 0 || ip.rfind("10.", 0) == 0) ? 120 : 100;
}

void mergeHostMetadata(FleetHostRecord& dst, const FleetHostRecord& src) {
    if (dst.seat_no.empty() && !src.seat_no.empty()) dst.seat_no = src.seat_no;
    if ((dst.group.empty() || dst.group == "Default" || dst.group == "LAN") &&
        !src.group.empty() && src.group != "Default") {
        dst.group = src.group;
    }
    if (dst.tags.empty() && !src.tags.empty()) dst.tags = src.tags;
    if (dst.memo.empty() && !src.memo.empty()) dst.memo = src.memo;
    if (dst.mac.empty() && !src.mac.empty()) dst.mac = src.mac;
    if (dst.hwid.empty() && !src.hwid.empty()) dst.hwid = src.hwid;
    mergeHostnameField(dst.hostname, src.hostname, dst.ip);
    dst.paired = dst.paired || src.paired;
    dst.same_pc_linked = dst.same_pc_linked || src.same_pc_linked;
    dst.session_connected = dst.session_connected || src.session_connected;
    if (dst.rules_count == 0 && src.rules_count > 0) dst.rules_count = src.rules_count;
    if (src.last_seen_utc > dst.last_seen_utc) dst.last_seen_utc = src.last_seen_utc;
}

void deduplicateRosterByHwidLocked(
    FleetControlState& state,
    const std::vector<pc_v3::SubnetBroadcastInfo>& active_subnets,
    bool* removed_any = nullptr
) {
    if (removed_any) *removed_any = false;
    std::unordered_map<std::string, std::vector<std::string>> by_hwid;
    for (const auto& [ip, rec] : state.hosts) {
        if (!rec.hwid.empty()) {
            by_hwid[rec.hwid].push_back(ip);
        }
    }
    for (const auto& [hwid, ips] : by_hwid) {
        (void)hwid;
        if (ips.size() <= 1) continue;
        std::string winner_ip = ips[0];
        int best_score = -1;
        int64_t best_seen = -1;
        for (const auto& ip : ips) {
            const auto& rec = state.hosts.at(ip);
            int sc = scoreHostIpForRoster(ip, active_subnets) * 10 + (rec.status == "online" ? 5 : 0);
            if (sc > best_score || (sc == best_score && rec.last_seen_utc > best_seen)) {
                best_score = sc;
                best_seen = rec.last_seen_utc;
                winner_ip = ip;
            }
        }
        FleetHostRecord merged = state.hosts.at(winner_ip);
        for (const auto& ip : ips) {
            if (ip == winner_ip) continue;
            auto it = state.hosts.find(ip);
            if (it != state.hosts.end()) {
                mergeHostMetadata(merged, it->second);
                auto cit = state.cached_rules_by_ip.find(ip);
                if (cit != state.cached_rules_by_ip.end()) {
                    if (state.cached_rules_by_ip.find(winner_ip) == state.cached_rules_by_ip.end()) {
                        state.cached_rules_by_ip[winner_ip] = std::move(cit->second);
                    }
                    state.cached_rules_by_ip.erase(cit);
                }
                state.hosts.erase(it);
                if (removed_any) *removed_any = true;
            }
        }
        state.hosts[winner_ip] = std::move(merged);
    }
}

std::string resolveEffectiveIncomingIpLocked(
    FleetControlState& state,
    const std::string& peer_ip,
    const std::string& payload_ip,
    const std::string& hwid,
    const std::vector<pc_v3::SubnetBroadcastInfo>& active_subnets
) {
    std::string chosen = peer_ip;
    if (!payload_ip.empty() && pc_v3::NetV3Transport::isAllowedLanIpv4(payload_ip, false)) {
        if (scoreHostIpForRoster(payload_ip, active_subnets) > scoreHostIpForRoster(chosen, active_subnets)) {
            chosen = payload_ip;
        }
    }
    if (!hwid.empty()) {
        int chosen_score = scoreHostIpForRoster(chosen, active_subnets);
        for (const auto& [existing_ip, existing_rec] : state.hosts) {
            if (existing_rec.hwid == hwid && existing_ip != chosen) {
                int ex_score = scoreHostIpForRoster(existing_ip, active_subnets);
                if (ex_score > chosen_score) {
                    chosen = existing_ip;
                    chosen_score = ex_score;
                }
            }
        }
    }
    return chosen;
}

void absorbDuplicateHwidEntriesLocked(
    FleetControlState& state,
    const std::string& target_ip,
    const std::string& hwid,
    bool* removed_any = nullptr
) {
    if (removed_any) *removed_any = false;
    if (target_ip.empty() || hwid.empty()) return;
    std::vector<std::string> duplicates;
    for (const auto& [ip, rec] : state.hosts) {
        if (ip != target_ip && rec.hwid == hwid) {
            duplicates.push_back(ip);
        }
    }
    if (duplicates.empty()) return;
    auto& target_rec = state.hosts[target_ip];
    if (target_rec.ip.empty()) target_rec.ip = target_ip;
    for (const auto& old_ip : duplicates) {
        auto it = state.hosts.find(old_ip);
        if (it == state.hosts.end()) continue;
        mergeHostMetadata(target_rec, it->second);
        auto cit = state.cached_rules_by_ip.find(old_ip);
        if (cit != state.cached_rules_by_ip.end()) {
            if (state.cached_rules_by_ip.find(target_ip) == state.cached_rules_by_ip.end()) {
                state.cached_rules_by_ip[target_ip] = std::move(cit->second);
            }
            state.cached_rules_by_ip.erase(cit);
        }
        state.hosts.erase(it);
        if (removed_any) *removed_any = true;
    }
}

void loadFleetRoster(FleetControlState& state) {
    std::ifstream in(utf8RosterPath(state.roster_file));
    if (!in) return;
    std::string line;
    int seq = 0;
    while (std::getline(in, line)) {
        auto ip = pc_v3::jsonExtractString(line, "ip");
        if (!ip.has_value() || ip->empty()) continue;
        ++seq;
        FleetHostRecord rec;
        rec.ip = *ip;
        rec.port = static_cast<uint16_t>(pc_v3::jsonExtractInt64(line, "port").value_or(9988));
        rec.seat_no = pc_v3::normalizeToUtf8(pc_v3::jsonExtractString(line, "seat_no").value_or(std::to_string(seq)));
        rec.mac = pc_v3::jsonExtractString(line, "mac").value_or("");
        rec.hostname = pc_v3::normalizeToUtf8(pc_v3::jsonExtractString(line, "hostname").value_or(*ip));
        if (rec.hostname.empty()) rec.hostname = *ip;
        rec.hwid = pc_v3::jsonExtractString(line, "hwid").value_or("");
        rec.group = pc_v3::normalizeToUtf8(pc_v3::jsonExtractString(line, "group").value_or("Default"));
        rec.tags = pc_v3::normalizeToUtf8(pc_v3::jsonExtractString(line, "tags").value_or(""));
        rec.row = static_cast<int>(pc_v3::jsonExtractInt64(line, "row").value_or(1));
        rec.col = static_cast<int>(pc_v3::jsonExtractInt64(line, "col").value_or(seq));
        rec.memo = pc_v3::normalizeToUtf8(pc_v3::jsonExtractString(line, "memo").value_or(""));
        rec.is_self = pc_v3::jsonExtractBool(line, "is_self").value_or(false);
        rec.tier = pc_v3::jsonExtractString(line, "tier").value_or("TRIAL");
        rec.rules_count = static_cast<int>(pc_v3::jsonExtractInt64(line, "rules_count").value_or(0));
        rec.latency_ms = static_cast<double>(pc_v3::jsonExtractInt64(line, "latency_ms").value_or(0));
        rec.timer_running = pc_v3::jsonExtractBool(line, "timer_running").value_or(false);
        rec.timer_paused = pc_v3::jsonExtractBool(line, "timer_paused").value_or(false);
        rec.remaining_seconds = static_cast<int>(pc_v3::jsonExtractInt64(line, "remaining_seconds").value_or(0));
        rec.active_mode = pc_v3::jsonExtractString(line, "active_mode").value_or("");
        rec.paired = pc_v3::jsonExtractBool(line, "paired").value_or(false);
        rec.same_pc_linked = pc_v3::jsonExtractBool(line, "same_pc_linked").value_or(false);
        rec.session_connected = false;
        rec.queued_count = static_cast<int>(pc_v3::jsonExtractInt64(line, "queued_count").value_or(0));
        rec.last_seen_utc = pc_v3::jsonExtractInt64(line, "last_seen_utc").value_or(0);
        rec.status = pc_v3::jsonExtractString(line, "status").value_or("offline");
        rec.last_ack = pc_v3::jsonExtractString(line, "last_ack").value_or("Saved");
        rec.last_error = pc_v3::normalizeToUtf8(pc_v3::jsonExtractString(line, "last_error").value_or(""));
        state.hosts[rec.ip] = std::move(rec);
    }
    bool cleaned = false;
    deduplicateRosterByHwidLocked(state, pc_v3::NetV3Transport::enumerateSubnetBroadcasts(), &cleaned);
    if (cleaned) {
        saveFleetRoster(state);
    }
}

void savePendingQueue(const FleetControlState& state) {
    std::ofstream out(utf8RosterPath(state.queue_file), std::ios::trunc);
    if (!out) return;
    out << "[\n";
    for (size_t i = 0; i < state.queue.size(); ++i) {
        out << "  " << serializeQueueEntryJson(state.queue[i]);
        if (i + 1 < state.queue.size()) out << ",";
        out << "\n";
    }
    out << "]\n";
}

void loadPendingQueue(FleetControlState& state) {
    std::ifstream in(utf8RosterPath(state.queue_file));
    if (!in) return;
    std::string line;
    while (std::getline(in, line)) {
        auto qid = pc_v3::jsonExtractString(line, "queue_id");
        if (!qid.has_value() || qid->empty()) continue;
        PendingCommandEntry e;
        e.queue_id = *qid;
        e.target_ip = pc_v3::jsonExtractString(line, "target_ip").value_or("");
        e.target_port = static_cast<uint16_t>(pc_v3::jsonExtractInt64(line, "target_port").value_or(9988));
        e.target_hwid = pc_v3::jsonExtractString(line, "target_hwid").value_or("");
        e.kind = pc_v3::jsonExtractString(line, "kind").value_or("power");
        e.cmd = pc_v3::jsonExtractString(line, "cmd").value_or("");
        e.summary_label = pc_v3::jsonExtractString(line, "summary_label").value_or("");
        e.payload_json = pc_v3::jsonExtractString(line, "payload_json").value_or("");
        e.created_utc = pc_v3::jsonExtractInt64(line, "created_utc").value_or(0);
        e.expires_utc = pc_v3::jsonExtractInt64(line, "expires_utc").value_or(0);
        e.attempts = static_cast<int>(pc_v3::jsonExtractInt64(line, "attempts").value_or(0));
        e.status = pc_v3::jsonExtractString(line, "status").value_or("queued");
        e.last_error = pc_v3::jsonExtractString(line, "last_error").value_or("");
        if (!e.target_ip.empty() && !e.payload_json.empty()) {
            state.queue.push_back(std::move(e));
        }
    }
}

void refreshQueuedCounts(FleetControlState& state) {
    std::unordered_map<std::string, int> counts;
    {
        std::lock_guard<std::mutex> qlk(state.queue_mtx);
        int64_t now = pc_v3::CryptoV3::currentUtcSeconds();
        for (auto& q : state.queue) {
            if (q.status == "queued" && q.expires_utc > 0 && now > q.expires_utc) {
                q.status = "expired";
            }
            if (q.status == "queued") {
                counts[q.target_ip] += 1;
            }
        }
    }
    std::lock_guard<std::mutex> rlk(state.roster_mtx);
    for (auto& [ip, rec] : state.hosts) {
        auto it = counts.find(ip);
        rec.queued_count = (it != counts.end()) ? it->second : 0;
    }
}

std::vector<std::string> splitCsv(const std::string& csv) {
    std::vector<std::string> out;
    std::stringstream ss(csv);
    std::string item;
    while (std::getline(ss, item, ',')) {
        size_t s = item.find_first_not_of(" \t\r\n");
        size_t e = item.find_last_not_of(" \t\r\n");
        if (s != std::string::npos && e >= s) {
            out.push_back(item.substr(s, e - s + 1));
        }
    }
    return out;
}

std::vector<pc_v3::DispatchTarget> parseTargetsCsv(const std::string& csv, uint16_t default_port) {
    std::vector<pc_v3::DispatchTarget> targets;
    for (const auto& token : splitCsv(csv)) {
        pc_v3::DispatchTarget t;
        size_t colon = token.find(':');
        if (colon != std::string::npos) {
            t.ip = token.substr(0, colon);
            try {
                int p = std::stoi(token.substr(colon + 1));
                t.port = static_cast<uint16_t>(std::clamp(p, 1, 65535));
            } catch (...) {
                t.port = default_port;
            }
        } else {
            t.ip = token;
            t.port = default_port;
        }
        if (!t.ip.empty()) targets.push_back(std::move(t));
    }
    return targets;
}

int countJsonArrayObjects(const std::string& arr_json) {
    int count = 0;
    int depth = 0;
    bool in_str = false;
    bool esc = false;
    for (char c : arr_json) {
        if (esc) { esc = false; continue; }
        if (c == '\\' && in_str) { esc = true; continue; }
        if (c == '"') { in_str = !in_str; continue; }
        if (in_str) continue;
        if (c == '[' || c == '{') {
            if (c == '{' && depth == 1) ++count;
            ++depth;
        } else if (c == ']' || c == '}') {
            if (depth > 0) --depth;
        }
    }
    return count;
}

}  // namespace

int main(int argc, char** argv) {
    using namespace pc_v3;

    bool start_tray = false;
    bool headless = false;
    bool check_update = false;
    std::string cli_secret;

    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--tray" || arg == "--startup") start_tray = true;
        else if (arg == "--headless") headless = true;
        else if (arg == "--check-update") check_update = true;
        else if (arg == "--secret" && i + 1 < argc) cli_secret = argv[++i];
    }

    if (check_update) {
        auto rel = SelfUpdater::checkLatestRelease(
            "AhBiYout-all", "PowerController", "3.6.3", "PowerNetworkScheduler_Setup_"
        );
        if (rel.ok && rel.update_available) {
            if (SelfUpdater::promptWin32UserConfirmation(
                    nullptr, rel.current_version, rel.latest_tag, rel.installer_filename, rel.body)) {
                SelfUpdateRequest req;
                req.tag_name = rel.latest_tag;
                req.download_url = rel.download_url;
                req.installer_filename = rel.installer_filename;
                req.expected_sha256 = rel.expected_sha256;
                req.asset_prefix = "PowerNetworkScheduler_Setup_";
                req.current_version = "3.6.3";
                req.relaunch_app = "PowerNetworkScheduler.exe";
                req.user_confirmed = true;
                req.silent_install = true;
                auto upd = SelfUpdater::performSelfUpdate(
                    req, Win32WebView2Host::writableDataPath("updates", "PowerNetworkScheduler")
                );
                std::cout << "[SelfUpdate] " << upd.message << std::endl;
                return upd.ok ? 0 : 1;
            }
            return 0;
        }
        std::cout << "[SelfUpdate] " << (rel.ok ? "Up to date (v3.6.3)" : rel.error_message) << std::endl;
        return 0;
    }

    if (!headless && !Win32WebView2Host::acquireSingleInstanceMutex("Global\\PowerNetworkSchedulerV3Mutex")) {
        std::cerr << "[PowerNetworkScheduler v3.0] Another instance is already active.\n";
        return 0;
    }

    // Same-PC shared anchor auto-linking
    std::string site_secret = Win32WebView2Host::resolveSamePcSiteSecret(
        "PowerNetworkScheduler", cli_secret, true, nullptr
    );

    const std::string lic_path = Win32WebView2Host::writableDataPath("scheduler_v3.lic", "PowerNetworkScheduler");
    LicenseEngine license;
    license.loadFromFile(lic_path);

    NativeHardwareSuite hardware;
    hardware.loadAvailableDlls();
    hardware.ensureFirewallPorts(9988, 9985, 9986);

    FleetControlState fleet;
    fleet.roster_file = Win32WebView2Host::writableDataPath("fleet_roster_v3.json", "PowerNetworkScheduler");
    fleet.queue_file = Win32WebView2Host::writableDataPath("pending_queue_v3.json", "PowerNetworkScheduler");
    fleet.prefs_file = Win32WebView2Host::writableDataPath("scheduler_prefs_v3.json", "PowerNetworkScheduler");
    loadFleetRoster(fleet);
    loadPendingQueue(fleet);
    loadSchedulerPrefs(fleet);
    refreshQueuedCounts(fleet);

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
    auto syncSchedulerTray = [&]() {
        TrayStatus ts;
        {
            std::lock_guard<std::mutex> plk(fleet.prefs_mtx);
            ts.lang = fleet.prefs.lang;
        }
        {
            std::lock_guard<std::mutex> rlk(fleet.roster_mtx);
            ts.total_hosts = static_cast<int>(fleet.hosts.size());
            int online_cnt = 0;
            for (const auto& [ip, rec] : fleet.hosts) {
                (void)ip;
                if (rec.status == "online") ++online_cnt;
            }
            ts.online_hosts = online_cnt;
        }
        ts.active_sessions = static_cast<int>(transport.connectedSessionCount());
        std::lock_guard<std::mutex> hlk(host_ptr_mtx);
        if (active_host_ptr) {
            active_host_ptr->updateTrayStatus(ts);
        }
    };

    auto buildQueueEventJson = [&]() -> std::string {
        std::lock_guard<std::mutex> qlk(fleet.queue_mtx);
        std::ostringstream oss;
        oss << "{\"event\":\"pending_queue_update\",\"items\":[";
        for (size_t i = 0; i < fleet.queue.size(); ++i) {
            oss << serializeQueueEntryJson(fleet.queue[i]);
            if (i + 1 < fleet.queue.size()) oss << ",";
        }
        oss << "]}";
        return oss.str();
    };

    auto enqueueCommand = [&](
        const std::string& target_ip,
        uint16_t target_port,
        const std::string& target_hwid,
        const std::string& kind,
        const std::string& cmd,
        const std::string& summary_label,
        const std::string& payload_json,
        int64_t override_ttl_sec = -1
    ) -> std::string {
        int64_t now = CryptoV3::currentUtcSeconds();
        int64_t ttl = override_ttl_sec;
        if (ttl < 0) {
            ttl = (kind == "power") ? 1800 : 604800; // 30m default for immediate power; 7d for rules/sync
        }
        PendingCommandEntry e;
        e.queue_id = "q-" + CryptoV3::generateNonceHex(6);
        e.target_ip = target_ip;
        e.target_port = target_port > 0 ? target_port : cfg.tcp_port;
        e.target_hwid = target_hwid;
        e.kind = kind;
        e.cmd = cmd;
        e.summary_label = summary_label;
        e.payload_json = payload_json;
        e.created_utc = now;
        e.expires_utc = (ttl > 0) ? (now + ttl) : 0;
        e.status = "queued";

        {
            std::lock_guard<std::mutex> qlk(fleet.queue_mtx);
            fleet.queue.push_back(e);
            if (fleet.queue.size() > 500) {
                fleet.queue.erase(fleet.queue.begin());
            }
            savePendingQueue(fleet);
        }
        refreshQueuedCounts(fleet);
        pushWebEvent(buildQueueEventJson());
        return e.queue_id;
    };

    std::atomic<bool> shutting_down{false};
    std::atomic<int> active_bg_workers{0};
    struct BgWorkerGuard {
        std::atomic<int>& cnt;
        explicit BgWorkerGuard(std::atomic<int>& c, bool pre_incremented = false) : cnt(c) {
            if (!pre_incremented) cnt.fetch_add(1);
        }
        ~BgWorkerGuard() { cnt.fetch_sub(1); }
    };

    std::mutex flush_mtx;
    auto flushPendingQueueForHost = [&](const std::string& target_ip, const std::string& target_hwid) {
        if (shutting_down.load()) {
            return;
        }
        BgWorkerGuard worker_guard(active_bg_workers);
        std::lock_guard<std::mutex> flk(flush_mtx);
        if (shutting_down.load()) {
            return;
        }
        std::vector<PendingCommandEntry> candidates;
        int64_t now = CryptoV3::currentUtcSeconds();
        bool changed = false;
        {
            std::lock_guard<std::mutex> qlk(fleet.queue_mtx);
            for (auto& q : fleet.queue) {
                if (q.status != "queued") continue;
                bool match = (!target_ip.empty() && q.target_ip == target_ip) ||
                             (!target_hwid.empty() && !q.target_hwid.empty() && q.target_hwid == target_hwid);
                if (!match) continue;
                if (q.expires_utc > 0 && now > q.expires_utc) {
                    q.status = "expired";
                    changed = true;
                    continue;
                }
                q.status = "sending";
                candidates.push_back(q);
            }
            if (changed) savePendingQueue(fleet);
        }

        for (size_t idx = 0; idx < candidates.size(); ++idx) {
            const auto& item = candidates[idx];
            if (shutting_down.load()) {
                std::lock_guard<std::mutex> qlk(fleet.queue_mtx);
                for (size_t rem_i = idx; rem_i < candidates.size(); ++rem_i) {
                    for (auto& q : fleet.queue) {
                        if (q.queue_id == candidates[rem_i].queue_id && q.status == "sending") {
                            q.status = "queued";
                            break;
                        }
                    }
                }
                savePendingQueue(fleet);
                break;
            }
            const std::string dest_ip = !target_ip.empty() ? target_ip : item.target_ip;
            bool delivered = false;
            std::string err_msg;
            if (!item.target_hwid.empty() && transport.sendSessionFrame(item.target_hwid, item.payload_json)) {
                delivered = true;
            } else if (transport.sendSessionFrame(dest_ip, item.payload_json)) {
                delivered = true;
            } else {
                auto tcp_res = transport.sendTcpCommandV3(dest_ip, item.target_port, item.payload_json);
                delivered = tcp_res.ok;
                err_msg = tcp_res.message;
            }

            std::string flushed_label;
            {
                std::lock_guard<std::mutex> qlk(fleet.queue_mtx);
                for (auto& q : fleet.queue) {
                    if (q.queue_id == item.queue_id) {
                        q.attempts += 1;
                        if (!dest_ip.empty() && q.target_ip != dest_ip) {
                            q.target_ip = dest_ip;
                        }
                        flushed_label = q.summary_label;
                        if (delivered) {
                            q.status = "delivered";
                            q.last_error.clear();
                        } else {
                            q.status = "queued";
                            q.last_error = err_msg;
                        }
                        break;
                    }
                }
                savePendingQueue(fleet);
            }
            {
                std::lock_guard<std::mutex> rlk(fleet.roster_mtx);
                auto it = fleet.hosts.find(target_ip);
                if (it == fleet.hosts.end()) {
                    it = fleet.hosts.find(item.target_ip);
                }
                if (it == fleet.hosts.end() && !item.target_hwid.empty()) {
                    for (auto fit = fleet.hosts.begin(); fit != fleet.hosts.end(); ++fit) {
                        if (fit->second.hwid == item.target_hwid) {
                            it = fit;
                            break;
                        }
                    }
                }
                if (it != fleet.hosts.end()) {
                    if (delivered) {
                        it->second.status = "online";
                        it->second.last_ack = "Queued Sent (" + flushed_label + ")";
                        it->second.last_error.clear();
                        it->second.last_seen_utc = CryptoV3::currentUtcSeconds();
                    } else if (!err_msg.empty()) {
                        it->second.last_error = err_msg;
                    }
                    saveFleetRoster(fleet);
                }
            }
            changed = true;
        }

        if (changed) {
            refreshQueuedCounts(fleet);
            pushWebEvent(buildQueueEventJson());
            pushWebEvent("{\"event\":\"fleet_update\"}");
        }
    };

    // Scheduler pairing confirmation handler on dedicated TCP 9990
    transport.setPairingHandler([&](const std::string& raw_json, const std::string& peer_ip) -> std::string {
        std::string op = jsonExtractString(raw_json, "pairing_op").value_or("");
        if (op != "pair_confirm") {
            return "{\"ok\": false, \"message\": \"Unsupported scheduler pairing_op\"}";
        }
        std::string req_id = jsonExtractString(raw_json, "req_id").value_or("");
        bool approved = jsonExtractBool(raw_json, "approved").value_or(false);
        std::string client_hwid = jsonExtractString(raw_json, "client_hwid").value_or("");
        std::string client_pub = jsonExtractString(raw_json, "client_pubkey_hex").value_or("");
        std::string proof_hmac = jsonExtractString(raw_json, "proof_hmac").value_or("");

        OutgoingPairingSession sess_copy;
        {
            std::lock_guard<std::mutex> plk(fleet.pairing_mtx);
            auto it = fleet.pairing_sessions.find(req_id);
            if (it == fleet.pairing_sessions.end()) {
                return "{\"ok\": false, \"message\": \"Unknown pairing request ID\"}";
            }
            if (it->second.status != "awaiting_approval") {
                return "{\"ok\": false, \"status\": \"" + jsonEscape(it->second.status) +
                    "\", \"message\": \"Pairing request is no longer awaiting approval\"}";
            }
            const int64_t now_utc = CryptoV3::currentUtcSeconds();
            if (it->second.expires_utc > 0 && now_utc > it->second.expires_utc) {
                it->second.status = "expired";
                it->second.message = "Pairing request expired";
                std::string ev = "{\"event\":\"pairing_update\",\"req_id\":\"" + jsonEscape(req_id) +
                    "\",\"target_ip\":\"" + jsonEscape(it->second.target_ip) +
                    "\",\"status\":\"expired\"}";
                pushWebEvent(ev);
                return "{\"ok\": false, \"status\": \"expired\", \"message\": \"Pairing request expired\"}";
            }
            if (!it->second.client_hwid.empty() && client_hwid != it->second.client_hwid) {
                return "{\"ok\": false, \"message\": \"Client HWID mismatch for pairing request\"}";
            }
            if (!approved) {
                it->second.status = "declined";
                it->second.message = "Client declined pairing";
                std::string ev = "{\"event\":\"pairing_update\",\"req_id\":\"" + jsonEscape(req_id) +
                    "\",\"target_ip\":\"" + jsonEscape(it->second.target_ip) +
                    "\",\"status\":\"declined\"}";
                pushWebEvent(ev);
                return "{\"ok\": true, \"status\": \"declined\"}";
            }
            sess_copy = it->second;
        }

        auto shared_x = CryptoV3::computeEcdhP256SharedSecretHex(sess_copy.kp.private_key_hex, client_pub);
        if (!shared_x.has_value()) {
            return "{\"ok\": false, \"message\": \"ECDH shared secret derivation failed\"}";
        }
        std::string wrap_key = CryptoV3::derivePairingWrapKey(*shared_x, license.deviceHwid(), client_hwid);
        std::string expected_proof = CryptoV3::hmacSha256Hex(wrap_key, "APPROVE:" + req_id);
        if (!CryptoV3::constantTimeEquals(proof_hmac, expected_proof)) {
            return "{\"ok\": false, \"message\": \"Invalid pairing proof HMAC\"}";
        }

        {
            std::lock_guard<std::mutex> plk(fleet.pairing_mtx);
            auto it = fleet.pairing_sessions.find(req_id);
            if (it == fleet.pairing_sessions.end() || it->second.status != "awaiting_approval") {
                return "{\"ok\": false, \"message\": \"Pairing request is no longer awaiting approval\"}";
            }
            if (it->second.expires_utc > 0 && CryptoV3::currentUtcSeconds() > it->second.expires_utc) {
                it->second.status = "expired";
                it->second.message = "Pairing request expired";
                return "{\"ok\": false, \"status\": \"expired\", \"message\": \"Pairing request expired\"}";
            }
            it->second.status = "completed";
            it->second.message = "Paired securely via ECDH P-256";
            it->second.client_hwid = client_hwid;
        }
        std::string sealed_secret = CryptoV3::sealPayload(transport.siteSecret(), wrap_key);
        {
            auto active_subnets = NetV3Transport::enumerateSubnetBroadcasts();
            std::lock_guard<std::mutex> rlk(fleet.roster_mtx);
            const std::string target_key = sess_copy.target_ip.empty() ? peer_ip : sess_copy.target_ip;
            const std::string effective_ip = resolveEffectiveIncomingIpLocked(fleet, target_key, "", client_hwid, active_subnets);
            auto& rec = fleet.hosts[effective_ip];
            rec.ip = effective_ip;
            rec.port = sess_copy.target_port;
            if (!client_hwid.empty()) rec.hwid = client_hwid;
            mergeHostnameField(rec.hostname, sess_copy.client_hostname, rec.ip);
            rec.paired = true;
            rec.status = "online";
            rec.last_ack = "Paired v3.0";
            rec.last_seen_utc = CryptoV3::currentUtcSeconds();
            if (!client_hwid.empty()) {
                absorbDuplicateHwidEntriesLocked(fleet, rec.ip, client_hwid);
            }
            saveFleetRoster(fleet);
        }
        pushWebEvent("{\"event\":\"pairing_update\",\"req_id\":\"" + jsonEscape(req_id) +
                     "\",\"target_ip\":\"" + jsonEscape(sess_copy.target_ip) +
                     "\",\"status\":\"completed\"}");
        pushWebEvent("{\"event\":\"fleet_update\"}");

        std::ostringstream oss;
        oss << "{\"ok\": true, \"status\": \"completed\", "
            << "\"scheduler_hwid\": \"" << jsonEscape(license.deviceHwid()) << "\", "
            << "\"scheduler_session_port\": " << transport.activeSessionPort() << ", "
            << "\"sealed_secret\": \"" << jsonEscape(sealed_secret) << "\"}";
        return oss.str();
    });

    // Persistent Bidirectional TCP 9989 Session Hub
    transport.startSessionServer(
        [&](const std::string& session_id, const std::string& peer_ip, const std::string& peer_hwid, const std::string& pt_json) {
            (void)session_id;
            std::string ftype = jsonExtractString(pt_json, "type").value_or("heartbeat");
            std::string payload_ip = jsonExtractString(pt_json, "ip").value_or("");
            auto active_subnets = NetV3Transport::enumerateSubnetBroadcasts();

            if (ftype == "rules_list") {
                std::string rules_raw = jsonExtractArrayRaw(pt_json, "rules").value_or("[]");
                int rules_cnt = countJsonArrayObjects(rules_raw);
                std::string effective_ip = peer_ip;
                {
                    std::lock_guard<std::mutex> rlk(fleet.roster_mtx);
                    effective_ip = resolveEffectiveIncomingIpLocked(fleet, peer_ip, payload_ip, peer_hwid, active_subnets);
                    bool removed_dups = false;
                    absorbDuplicateHwidEntriesLocked(fleet, effective_ip, peer_hwid, &removed_dups);
                    fleet.cached_rules_by_ip[effective_ip] = rules_raw;
                    auto it = fleet.hosts.find(effective_ip);
                    if (it != fleet.hosts.end()) {
                        it->second.rules_count = rules_cnt;
                        it->second.session_connected = true;
                        it->second.last_seen_utc = CryptoV3::currentUtcSeconds();
                        saveFleetRoster(fleet);
                    } else if (removed_dups) {
                        saveFleetRoster(fleet);
                    }
                }
                pushWebEvent("{\"event\":\"device_rules\",\"ip\":\"" + jsonEscape(effective_ip) +
                             "\",\"rules\":" + rules_raw + "}");
                pushWebEvent("{\"event\":\"fleet_update\"}");
                return;
            }

            std::string effective_ip = peer_ip;
            {
                std::lock_guard<std::mutex> rlk(fleet.roster_mtx);
                effective_ip = resolveEffectiveIncomingIpLocked(fleet, peer_ip, payload_ip, peer_hwid, active_subnets);
                bool is_new = (fleet.hosts.find(effective_ip) == fleet.hosts.end());
                bool removed_dups = false;
                absorbDuplicateHwidEntriesLocked(fleet, effective_ip, peer_hwid, &removed_dups);
                auto& rec = fleet.hosts[effective_ip];
                std::string prev_hostname = rec.hostname;
                rec.ip = effective_ip;
                if (!peer_hwid.empty()) rec.hwid = peer_hwid;
                if (auto hn = jsonExtractString(pt_json, "hostname"); hn && !hn->empty()) {
                    mergeHostnameField(rec.hostname, *hn, effective_ip);
                } else if (rec.hostname.empty()) {
                    rec.hostname = effective_ip;
                }
                bool hostname_changed = (!is_new && prev_hostname != rec.hostname);
                if (auto mc = jsonExtractString(pt_json, "mac"); mc && !mc->empty()) rec.mac = *mc;
                if (auto tp = jsonExtractInt64(pt_json, "tcp_port")) rec.port = static_cast<uint16_t>(*tp);
                if (auto tr = jsonExtractString(pt_json, "tier")) rec.tier = *tr;
                if (auto rc = jsonExtractInt64(pt_json, "rules_count")) rec.rules_count = static_cast<int>(*rc);
                if (auto run = jsonExtractBool(pt_json, "timer_running")) rec.timer_running = *run;
                if (auto pau = jsonExtractBool(pt_json, "timer_paused")) rec.timer_paused = *pau;
                if (auto rem = jsonExtractInt64(pt_json, "remaining_seconds")) rec.remaining_seconds = static_cast<int>(*rem);
                if (auto am = jsonExtractString(pt_json, "active_mode")) rec.active_mode = *am;
                if (auto pr = jsonExtractBool(pt_json, "paired")) rec.paired = *pr;
                if (auto sp = jsonExtractBool(pt_json, "same_pc_linked")) rec.same_pc_linked = *sp;
                rec.session_connected = true;
                rec.status = "online";
                rec.last_seen_utc = CryptoV3::currentUtcSeconds();
                rec.last_ack = (ftype == "session_auth") ? "Session Active" : "Session Telemetry";
                rec.last_error.clear();
                if (rec.seat_no.empty()) rec.seat_no = "PC-" + std::to_string(fleet.hosts.size());
                if (is_new || removed_dups || hostname_changed) saveFleetRoster(fleet);
            }
            pushWebEvent("{\"event\":\"fleet_update\"}");
            syncSchedulerTray();
            if (ftype == "session_auth" && !shutting_down.load()) {
                active_bg_workers.fetch_add(1);
                std::thread([&, effective_ip, peer_hwid]() {
                    BgWorkerGuard g(active_bg_workers, true);
                    flushPendingQueueForHost(effective_ip, peer_hwid);
                }).detach();
            }
        },
        [&](const std::string&, const std::string& peer_ip, const std::string& peer_hwid, bool connected) {
            bool still_active = false;
            if (!connected) {
                // Query active sessions before acquiring fleet.roster_mtx to avoid lock-order inversion
                auto active = transport.connectedSessions();
                for (const auto& s : active) {
                    if ((!peer_hwid.empty() && s.peer_hwid == peer_hwid) || s.peer_ip == peer_ip) {
                        still_active = true;
                        break;
                    }
                }
            }
            {
                std::lock_guard<std::mutex> rlk(fleet.roster_mtx);
                auto it = fleet.hosts.end();
                if (!peer_hwid.empty()) {
                    for (auto candidate = fleet.hosts.begin(); candidate != fleet.hosts.end(); ++candidate) {
                        if (candidate->second.hwid == peer_hwid) {
                            it = candidate;
                            break;
                        }
                    }
                }
                if (it == fleet.hosts.end()) {
                    it = fleet.hosts.find(peer_ip);
                }
                if (it != fleet.hosts.end()) {
                    if (connected) {
                        it->second.session_connected = true;
                    } else if (!still_active) {
                        it->second.session_connected = false;
                        if (it->second.last_ack.rfind("Session", 0) == 0) {
                            it->second.last_ack = "Session Closed";
                        }
                    }
                }
            }
            pushWebEvent("{\"event\":\"fleet_update\"}");
            syncSchedulerTray();
            if (connected && !shutting_down.load()) {
                active_bg_workers.fetch_add(1);
                std::thread([&, peer_ip, peer_hwid]() {
                    BgWorkerGuard g(active_bg_workers, true);
                    flushPendingQueueForHost(peer_ip, peer_hwid);
                }).detach();
            }
        },
        cfg.session_port
    );

    constexpr uint16_t kSchedulerPairingPort = 9990;
    auto pairingAckHandler = [&](const std::string& pt, const EnvelopeV3&, const std::string&) {
        return "{\"ok\": true, \"app_role\": \"scheduler\", \"role\": \"scheduler\", \"message\": \"" +
               jsonEscape("ACK " + jsonExtractString(pt, "type").value_or("ping")) + "\"}";
    };
    if (!transport.startTcpServer(pairingAckHandler, kSchedulerPairingPort)) {
        transport.startTcpServer(pairingAckHandler, 0);
    }

    transport.startUdpBeaconListener([&](const std::string& telemetry_json, const EnvelopeV3& env, const std::string& peer_ip) {
        std::string incoming_hwid = jsonExtractString(telemetry_json, "hwid").value_or(env.sender_hwid);
        std::string payload_ip = jsonExtractString(telemetry_json, "ip").value_or("");
        auto active_subnets = NetV3Transport::enumerateSubnetBroadcasts();
        std::string resolved_mac = jsonExtractString(telemetry_json, "mac").value_or("");
        if (resolved_mac.empty()) {
            resolved_mac = NetV3Transport::lookupArpMac(peer_ip);
        }
        std::string peer_hwid;
        std::string effective_ip = peer_ip;
        bool tray_update_needed = false;
        {
            std::lock_guard<std::mutex> lk(fleet.roster_mtx);
            effective_ip = resolveEffectiveIncomingIpLocked(fleet, peer_ip, payload_ip, incoming_hwid, active_subnets);
            if (resolved_mac.empty() && effective_ip != peer_ip) {
                resolved_mac = NetV3Transport::lookupArpMac(effective_ip);
            }
            bool is_new = fleet.hosts.find(effective_ip) == fleet.hosts.end();
            bool removed_dups = false;
            absorbDuplicateHwidEntriesLocked(fleet, effective_ip, incoming_hwid, &removed_dups);
            auto& rec = fleet.hosts[effective_ip];
            std::string prev_status = rec.status;
            std::string prev_hostname = rec.hostname;
            rec.ip = effective_ip;
            rec.port = static_cast<uint16_t>(jsonExtractInt64(telemetry_json, "port").value_or(9988));
            if (!incoming_hwid.empty()) rec.hwid = incoming_hwid;
            peer_hwid = rec.hwid;
            rec.tier = jsonExtractString(telemetry_json, "tier").value_or("TRIAL");
            if (!resolved_mac.empty()) rec.mac = resolved_mac;
            auto hn = jsonExtractString(telemetry_json, "hostname");
            if (hn.has_value() && !hn->empty()) {
                mergeHostnameField(rec.hostname, *hn, effective_ip);
            } else if (rec.hostname.empty()) {
                rec.hostname = effective_ip;
            }
            bool hostname_changed = (!is_new && prev_hostname != rec.hostname);
            if (rec.seat_no.empty()) {
                rec.seat_no = "PC-" + std::to_string(fleet.hosts.size());
            }
            rec.rules_count = static_cast<int>(jsonExtractInt64(telemetry_json, "rules_count").value_or(rec.rules_count));
            rec.timer_running = jsonExtractBool(telemetry_json, "timer_running").value_or(rec.timer_running);
            rec.timer_paused = jsonExtractBool(telemetry_json, "timer_paused").value_or(rec.timer_paused);
            rec.remaining_seconds = static_cast<int>(jsonExtractInt64(telemetry_json, "remaining_seconds").value_or(rec.remaining_seconds));
            rec.active_mode = jsonExtractString(telemetry_json, "active_mode").value_or(rec.active_mode);
            rec.paired = jsonExtractBool(telemetry_json, "paired").value_or(rec.paired);
            rec.same_pc_linked = jsonExtractBool(telemetry_json, "same_pc_linked").value_or(rec.same_pc_linked);
            rec.session_connected = jsonExtractBool(telemetry_json, "session_connected").value_or(rec.session_connected);
            rec.last_seen_utc = CryptoV3::currentUtcSeconds();
            rec.status = "online";
            rec.last_ack = "Beacon v3.0";
            rec.last_error.clear();
            if (is_new || prev_status != "online") {
                tray_update_needed = true;
            }
            if (is_new || removed_dups || hostname_changed) {
                saveFleetRoster(fleet);
            }
        }
        if (tray_update_needed) {
            syncSchedulerTray();
        }
        // Flush any queued offline commands for this freshly seen PC
        bool has_q = false;
        {
            std::lock_guard<std::mutex> qlk(fleet.queue_mtx);
            for (const auto& q : fleet.queue) {
                if (q.status == "queued" &&
                    (q.target_ip == effective_ip || (!peer_hwid.empty() && q.target_hwid == peer_hwid))) {
                    has_q = true;
                    break;
                }
            }
        }
        if (has_q && !shutting_down.load()) {
            active_bg_workers.fetch_add(1);
            std::thread([&, effective_ip, peer_hwid]() {
                BgWorkerGuard g(active_bg_workers, true);
                flushPendingQueueForHost(effective_ip, peer_hwid);
            }).detach();
        }
    }, cfg.udp_beacon_port);

    // Periodically transition stale online hosts (no session, >25s silent) to offline
    std::thread stale_reaper_thread([&]() {
        while (!shutting_down.load()) {
            for (int step = 0; step < 10 && !shutting_down.load(); ++step) {
                std::this_thread::sleep_for(std::chrono::milliseconds(500));
            }
            if (shutting_down.load()) break;
            int64_t now = CryptoV3::currentUtcSeconds();
            bool any_expired = false;
            {
                std::lock_guard<std::mutex> rlk(fleet.roster_mtx);
                for (auto& [ip, rec] : fleet.hosts) {
                    (void)ip;
                    if (!rec.session_connected && rec.status == "online" && rec.last_seen_utc > 0 &&
                        (now - rec.last_seen_utc) > 25) {
                        rec.status = "offline";
                        rec.latency_ms = 0.0;
                        rec.last_ack = "Heartbeat Timeout";
                        any_expired = true;
                    }
                }
                if (any_expired) {
                    saveFleetRoster(fleet);
                }
            }
            if (any_expired) {
                pushWebEvent("{\"event\":\"fleet_update\"}");
                syncSchedulerTray();
            }
        }
    });

    WebHostConfig host_cfg;
    host_cfg.role = AppRole::NetworkScheduler;
    host_cfg.app_title = "PowerNetworkScheduler v3.0 Commercial Control Tower";
    host_cfg.app_version = "3.6.3";
    host_cfg.license_file = lic_path;
    host_cfg.site_secret = site_secret;
    host_cfg.data_dir_name = "PowerNetworkScheduler";
    host_cfg.virtual_host = "powernetworkscheduler.local";
    host_cfg.installer_prefix = "PowerNetworkScheduler_Setup_";
    host_cfg.start_minimized_to_tray = start_tray || fleet.prefs.boot_to_tray;
    host_cfg.minimize_to_tray = fleet.prefs.minimize_to_tray;
    host_cfg.always_on_top = false;
    host_cfg.initial_width = 1280;
    host_cfg.initial_height = 820;
    host_cfg.min_width = 1024;
    host_cfg.min_height = 680;

    int exit_code = 0;
    if (!headless) {
        Win32WebView2Host host(host_cfg, license, transport, hardware);
        {
            std::lock_guard<std::mutex> lk(host_ptr_mtx);
            active_host_ptr = &host;
        }
        host.setCustomRpcHandler([&](const std::string& method, const std::string& id, const std::string& rpc_json) -> std::optional<std::string> {
            if (method == "get_fleet_roster") {
                auto nic = NetV3Transport::detectPrimaryInterface();
                bool beacon_up = (transport.activeUdpBeaconPort() > 0);
                refreshQueuedCounts(fleet);
                std::lock_guard<std::mutex> lk(fleet.roster_mtx);
                std::ostringstream oss;
                oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
                    << "\"count\": " << fleet.hosts.size() << ", "
                    << "\"session_count\": " << transport.connectedSessionCount() << ", "
                    << "\"session_port\": " << transport.activeSessionPort() << ", "
                    << "\"beacon_active\": " << (beacon_up ? "true" : "false") << ", "
                    << "\"local_interface\": {\"ip\": \"" << jsonEscape(nic.ip)
                    << "\", \"mac\": \"" << jsonEscape(nic.mac)
                    << "\", \"hostname\": \"" << jsonEscape(nic.hostname) << "\"}, "
                    << "\"hosts\": [";
                size_t idx = 0;
                for (const auto& [ip, h] : fleet.hosts) {
                    (void)ip;
                    oss << serializeHostJson(h);
                    if (++idx < fleet.hosts.size()) oss << ",";
                }
                oss << "]}";
                return oss.str();
            }

            if (method == "discover_lan_agents") {
                auto subnets = NetV3Transport::enumerateSubnetBroadcasts();
                auto nic = NetV3Transport::detectPrimaryInterface();
                std::string probe_json = "{\"proto_ver\":\"3.0\",\"pairing_op\":\"lan_discover\",\"scheduler_ip\":\"" +
                    jsonEscape(nic.ip) + "\",\"scheduler_hwid\":\"" + jsonEscape(license.deviceHwid()) + "\"}";

                struct DiscoveredEntry {
                    std::string ip;
                    std::string hwid;
                    std::string json;
                    int score = 0;
                };
                std::mutex disc_mtx;
                std::vector<DiscoveredEntry> raw_discovered;

                auto recordDiscoverAck = [&](const std::string& ack_json, const std::string& peer_ip, const std::string& fallback_mac, int latency_ms) {
                    if (jsonExtractString(ack_json, "pairing_op").value_or("") != "lan_discover_ack") return;
                    std::string app_role = jsonExtractString(ack_json, "app_role").value_or("");
                    std::string hwid = jsonExtractString(ack_json, "hwid").value_or("");
                    // Skip Control Tower endpoints while retaining same-PC client agent
                    if (app_role == "scheduler") return;
                    if (app_role != "client" && hwid == license.deviceHwid() && peer_ip != "127.0.0.1") return;
                    std::string ack_ip = jsonExtractString(ack_json, "ip").value_or(peer_ip);
                    std::string display_ip = peer_ip;
                    if (scoreHostIpForRoster(ack_ip, subnets) > scoreHostIpForRoster(peer_ip, subnets)) {
                        display_ip = ack_ip;
                    }
                    std::string hname = normalizeToUtf8(jsonExtractString(ack_json, "hostname").value_or(display_ip));
                    if (hname.empty() || containsUtf8ReplacementChar(hname)) hname = display_ip;
                    std::string mac = jsonExtractString(ack_json, "mac").value_or(fallback_mac);
                    if (mac.empty()) mac = NetV3Transport::lookupArpMac(display_ip);
                    bool paired = jsonExtractBool(ack_json, "paired").value_or(false);
                    bool same_pc = jsonExtractBool(ack_json, "same_pc_linked").value_or(false);
                    int64_t tport = jsonExtractInt64(ack_json, "tcp_port").value_or(cfg.tcp_port);

                    std::ostringstream item;
                    item << "{\"ip\": \"" << jsonEscape(display_ip) << "\", "
                         << "\"port\": " << tport << ", "
                         << "\"hwid\": \"" << jsonEscape(hwid) << "\", "
                         << "\"hostname\": \"" << jsonEscape(hname) << "\", "
                         << "\"mac\": \"" << jsonEscape(mac) << "\", "
                         << "\"paired\": " << (paired ? "true" : "false") << ", "
                         << "\"same_pc_linked\": " << (same_pc ? "true" : "false") << ", "
                         << "\"latency_ms\": " << latency_ms << "}";
                    std::lock_guard<std::mutex> dlk(disc_mtx);
                    raw_discovered.push_back(DiscoveredEntry{display_ip, hwid, item.str(), scoreHostIpForRoster(display_ip, subnets)});
                };

                // Broadcast UDP discovery across active subnets and collect lan_discover_ack replies
                std::vector<std::string> bcast_ips;
                bcast_ips.reserve(subnets.size());
                for (const auto& sn : subnets) bcast_ips.push_back(sn.broadcast_ip);
                auto udp_replies = NetV3Transport::discoverUdpRaw(bcast_ips, cfg.udp_beacon_port, probe_json, 320);
                for (const auto& ur : udp_replies) {
                    recordDiscoverAck(ur.payload, ur.sender_ip, "", 1);
                }

                std::vector<std::string> candidate_ips;
                auto addCandidate = [&](const std::string& ip) {
                    if (!NetV3Transport::isAllowedLanIpv4(ip, false)) return;
                    if (std::find(candidate_ips.begin(), candidate_ips.end(), ip) == candidate_ips.end()) {
                        candidate_ips.push_back(ip);
                    }
                };
                const bool has_non_loopback_nic = !nic.ip.empty() && nic.ip != "127.0.0.1";
                if (has_non_loopback_nic) {
                    size_t last_dot = nic.ip.rfind('.');
                    if (last_dot != std::string::npos) {
                        std::string prefix = nic.ip.substr(0, last_dot + 1);
                        auto range = NetV3Transport::expandIpv4Range(prefix + "1", prefix + "254", 254);
                        for (const auto& ip : range) addCandidate(ip);
                    }
                } else {
                    addCandidate("127.0.0.1");
                }
                {
                    std::lock_guard<std::mutex> lk(fleet.roster_mtx);
                    for (const auto& [ip, h] : fleet.hosts) {
                        (void)h;
                        if (has_non_loopback_nic && scoreHostIpForRoster(ip, subnets) <= 30) continue;
                        addCandidate(ip);
                    }
                }

                std::atomic<size_t> next_i{0};
                size_t workers_n = std::min<size_t>(32, std::max<size_t>(1, candidate_ips.size()));
                std::vector<std::thread> ths;
                for (size_t w = 0; w < workers_n; ++w) {
                    ths.emplace_back([&]() {
                        while (true) {
                            size_t i = next_i.fetch_add(1);
                            if (i >= candidate_ips.size()) break;
                            const std::string& ip = candidate_ips[i];
                            auto pr = NetV3Transport::probeTcpHost(ip, cfg.tcp_port, 280);
                            if (!pr.reachable) continue;
                            auto dres = NetV3Transport::sendRawTcpJson(ip, cfg.tcp_port, probe_json, 450, 900);
                            if (dres.ok) {
                                recordDiscoverAck(dres.ack_plain_json, ip, pr.mac, static_cast<int>(pr.latency_ms + 0.5));
                            }
                        }
                    });
                }
                for (auto& t : ths) t.join();

                // Deduplicate discovered agents by non-empty HWID (prefer active physical LAN IP)
                std::vector<DiscoveredEntry> deduped;
                for (const auto& entry : raw_discovered) {
                    if (entry.hwid.empty()) {
                        bool dup_ip = false;
                        for (const auto& d : deduped) {
                            if (d.ip == entry.ip) { dup_ip = true; break; }
                        }
                        if (!dup_ip) deduped.push_back(entry);
                        continue;
                    }
                    bool found_hwid = false;
                    for (auto& d : deduped) {
                        if (d.hwid == entry.hwid) {
                            found_hwid = true;
                            if (entry.score > d.score) d = entry;
                            break;
                        }
                    }
                    if (!found_hwid) deduped.push_back(entry);
                }

                std::ostringstream oss;
                oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, \"agents\": [";
                for (size_t i = 0; i < deduped.size(); ++i) {
                    oss << deduped[i].json;
                    if (i + 1 < deduped.size()) oss << ",";
                }
                oss << "]}";
                return oss.str();
            }

            if (method == "send_pair_request") {
                std::string target_ip = jsonExtractString(rpc_json, "target_ip")
                    .value_or(jsonExtractString(rpc_json, "ip").value_or(""));
                uint16_t port = static_cast<uint16_t>(std::clamp<int64_t>(jsonExtractInt64(rpc_json, "port").value_or(cfg.tcp_port), 1, 65535));
                if (!NetV3Transport::isAllowedLanIpv4(target_ip, false)) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Invalid or non-LAN IPv4 target\"}";
                }
                auto nic = NetV3Transport::detectPrimaryInterface();
                std::string adv_ip = (target_ip == "127.0.0.1") ? "127.0.0.1" : nic.ip;
                auto kp = CryptoV3::generateEcdhP256KeyPair();
                std::string req_id = "pair-" + CryptoV3::generateNonceHex(8);

                std::ostringstream req_ss;
                req_ss << "{\"proto_ver\":\"3.0\",\"pairing_op\":\"pair_request\","
                       << "\"req_id\":\"" << jsonEscape(req_id) << "\","
                       << "\"scheduler_ip\":\"" << jsonEscape(adv_ip) << "\","
                       << "\"scheduler_port\":" << transport.activeTcpPort() << ","
                       << "\"scheduler_session_port\":" << transport.activeSessionPort() << ","
                       << "\"scheduler_hwid\":\"" << jsonEscape(license.deviceHwid()) << "\","
                       << "\"scheduler_hostname\":\"" << jsonEscape(nic.hostname) << "\","
                       << "\"pubkey_hex\":\"" << jsonEscape(kp.public_key_hex) << "\"}";

                auto r = NetV3Transport::sendRawTcpJson(target_ip, port, req_ss.str(), 1200, 3000);
                if (!r.ok) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"" +
                           jsonEscape(r.message) + "\"}";
                }
                std::string client_pub = jsonExtractString(r.ack_plain_json, "client_pubkey_hex").value_or("");
                std::string client_hwid = jsonExtractString(r.ack_plain_json, "client_hwid").value_or("");
                std::string client_host = jsonExtractString(r.ack_plain_json, "client_hostname").value_or(target_ip);
                auto shared_x = CryptoV3::computeEcdhP256SharedSecretHex(kp.private_key_hex, client_pub);
                if (!shared_x.has_value() || client_hwid.empty()) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Invalid client ECDH challenge response\"}";
                }
                std::string sas = CryptoV3::computePairingSasCode(
                    kp.public_key_hex, client_pub, license.deviceHwid(), client_hwid
                );

                {
                    std::lock_guard<std::mutex> plk(fleet.pairing_mtx);
                    OutgoingPairingSession sess;
                    sess.req_id = req_id;
                    sess.target_ip = target_ip;
                    sess.target_port = port;
                    sess.client_hwid = client_hwid;
                    sess.client_hostname = client_host;
                    sess.sas_code = sas;
                    sess.status = "awaiting_approval";
                    sess.kp = kp;
                    sess.created_utc = CryptoV3::currentUtcSeconds();
                    sess.expires_utc = sess.created_utc + 180;
                    fleet.pairing_sessions[req_id] = std::move(sess);
                }

                std::ostringstream oss;
                oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
                    << "\"req_id\": \"" << jsonEscape(req_id) << "\", "
                    << "\"target_ip\": \"" << jsonEscape(target_ip) << "\", "
                    << "\"client_hwid\": \"" << jsonEscape(client_hwid) << "\", "
                    << "\"client_hostname\": \"" << jsonEscape(client_host) << "\", "
                    << "\"sas_code\": \"" << jsonEscape(sas) << "\", "
                    << "\"status\": \"awaiting_approval\"}";
                return oss.str();
            }

            if (method == "get_pairing_requests") {
                std::lock_guard<std::mutex> plk(fleet.pairing_mtx);
                int64_t now = CryptoV3::currentUtcSeconds();
                std::ostringstream oss;
                oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, \"sessions\": [";
                bool first = true;
                for (const auto& [rid, s] : fleet.pairing_sessions) {
                    (void)rid;
                    if (s.status == "awaiting_approval" && now > s.expires_utc) continue;
                    if (!first) oss << ",";
                    first = false;
                    oss << "{\"req_id\": \"" << jsonEscape(s.req_id) << "\", "
                        << "\"target_ip\": \"" << jsonEscape(s.target_ip) << "\", "
                        << "\"client_hwid\": \"" << jsonEscape(s.client_hwid) << "\", "
                        << "\"client_hostname\": \"" << jsonEscape(s.client_hostname) << "\", "
                        << "\"sas_code\": \"" << jsonEscape(s.sas_code) << "\", "
                        << "\"status\": \"" << jsonEscape(s.status) << "\"}";
                }
                oss << "]}";
                return oss.str();
            }

            if (method == "query_device_rules") {
                std::string ip = jsonExtractString(rpc_json, "ip").value_or("");
                uint16_t port = static_cast<uint16_t>(std::clamp<int64_t>(jsonExtractInt64(rpc_json, "port").value_or(cfg.tcp_port), 1, 65535));
                if (!NetV3Transport::isAllowedLanIpv4(ip, false)) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Invalid LAN IPv4\"}";
                }
                auto qres = transport.sendTcpCommandV3(ip, port, "{\"type\":\"rules_query\"}");
                if (qres.ok && !qres.ack_plain_json.empty()) {
                    std::string rules_arr = jsonExtractArrayRaw(qres.ack_plain_json, "rules").value_or("[]");
                    {
                        std::lock_guard<std::mutex> rlk(fleet.roster_mtx);
                        fleet.cached_rules_by_ip[ip] = rules_arr;
                    }
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"ip\": \"" +
                           jsonEscape(ip) + "\", \"via\": \"tcp\", \"rules\": " + rules_arr + "}";
                }
                std::string cached = "[]";
                {
                    std::lock_guard<std::mutex> rlk(fleet.roster_mtx);
                    auto it = fleet.cached_rules_by_ip.find(ip);
                    if (it != fleet.cached_rules_by_ip.end()) cached = it->second;
                }
                if (transport.sendSessionFrame(ip, "{\"type\":\"rules_query\"}")) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"ip\": \"" +
                           jsonEscape(ip) + "\", \"via\": \"session\", \"pending_refresh\": true, \"rules\": " + cached + "}";
                }
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"offline\": true, \"ip\": \"" +
                       jsonEscape(ip) + "\", \"rules\": " + cached + ", \"message\": \"" +
                       jsonEscape(qres.message) + "\"}";
            }

            if (method == "sync_device_rules") {
                std::string ip = jsonExtractString(rpc_json, "ip").value_or("");
                uint16_t port = static_cast<uint16_t>(std::clamp<int64_t>(jsonExtractInt64(rpc_json, "port").value_or(cfg.tcp_port), 1, 65535));
                std::string op = jsonExtractString(rpc_json, "op").value_or("replace");
                std::string rule_id = jsonExtractString(rpc_json, "rule_id").value_or("");
                bool enabled = jsonExtractBool(rpc_json, "enabled").value_or(true);
                bool queue_if_offline = jsonExtractBool(rpc_json, "queue_if_offline").value_or(true);
                auto rules_arr = jsonExtractArrayRaw(rpc_json, "rules");

                if (!NetV3Transport::isAllowedLanIpv4(ip, false)) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Invalid LAN IPv4\"}";
                }

                std::ostringstream payload;
                payload << "{\"type\":\"rules_sync\",\"op\":\"" << jsonEscape(op) << "\"";
                if (!rule_id.empty()) payload << ",\"rule_id\":\"" << jsonEscape(rule_id) << "\"";
                payload << ",\"enabled\":" << (enabled ? "true" : "false");
                if (rules_arr.has_value()) payload << ",\"rules\":" << *rules_arr;
                if (auto rn = jsonExtractString(rpc_json, "rule_name")) payload << ",\"rule_name\":\"" << jsonEscape(*rn) << "\"";
                if (auto cm = jsonExtractString(rpc_json, "cmd")) payload << ",\"cmd\":\"" << jsonEscape(*cm) << "\"";
                if (auto tm = jsonExtractString(rpc_json, "time")) payload << ",\"time\":\"" << jsonEscape(*tm) << "\"";
                if (auto dc = jsonExtractString(rpc_json, "days_csv")) payload << ",\"days_csv\":\"" << jsonEscape(*dc) << "\"";
                if (auto fc = jsonExtractBool(rpc_json, "force_close")) payload << ",\"force_close\":" << (*fc ? "true" : "false");
                payload << "}";

                std::string p_str = payload.str();
                bool sent_session = transport.sendSessionFrame(ip, p_str);
                if (sent_session) {
                    {
                        std::lock_guard<std::mutex> rlk(fleet.roster_mtx);
                        if (op == "replace" && rules_arr.has_value()) {
                            fleet.cached_rules_by_ip[ip] = *rules_arr;
                        }
                        auto it = fleet.hosts.find(ip);
                        if (it != fleet.hosts.end()) {
                            if (op == "replace" && rules_arr.has_value()) {
                                it->second.rules_count = countJsonArrayObjects(*rules_arr);
                            }
                            it->second.last_ack = "Rules Synced (" + op + ", Session)";
                            saveFleetRoster(fleet);
                        }
                    }
                    if (op == "replace" && rules_arr.has_value()) {
                        pushWebEvent("{\"event\":\"device_rules\",\"ip\":\"" + jsonEscape(ip) + "\",\"rules\":" + *rules_arr + "}");
                    }
                    pushWebEvent("{\"event\":\"fleet_update\"}");
                    if (op == "replace" && rules_arr.has_value()) {
                        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"queued\": false, \"via\": \"session\", \"rules\": " + *rules_arr + "}";
                    }
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"queued\": false, \"via\": \"session\"}";
                }
                auto r = transport.sendTcpCommandV3(ip, port, p_str);
                if (r.ok) {
                    std::string out_rules = jsonExtractArrayRaw(r.ack_plain_json, "rules").value_or("[]");
                    {
                        std::lock_guard<std::mutex> rlk(fleet.roster_mtx);
                        if (!out_rules.empty() && (out_rules != "[]" || op == "replace" || op == "delete")) {
                            fleet.cached_rules_by_ip[ip] = out_rules;
                        } else if (op == "replace" && rules_arr.has_value()) {
                            fleet.cached_rules_by_ip[ip] = *rules_arr;
                        }
                        auto it = fleet.hosts.find(ip);
                        if (it != fleet.hosts.end()) {
                            if (auto rc = jsonExtractInt64(r.ack_plain_json, "rules_count")) {
                                it->second.rules_count = static_cast<int>(*rc);
                            } else if (!out_rules.empty() && (out_rules != "[]" || op == "replace" || op == "delete")) {
                                it->second.rules_count = countJsonArrayObjects(out_rules);
                            }
                            it->second.last_ack = "Rules Synced (" + op + ")";
                            saveFleetRoster(fleet);
                        }
                    }
                    pushWebEvent("{\"event\":\"fleet_update\"}");
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"queued\": false, \"via\": \"tcp\", \"rules\": " + out_rules + "}";
                }
                if (queue_if_offline) {
                    std::string hwid;
                    {
                        std::lock_guard<std::mutex> rlk(fleet.roster_mtx);
                        auto it = fleet.hosts.find(ip);
                        if (it != fleet.hosts.end()) hwid = it->second.hwid;
                    }
                    std::string qid = enqueueCommand(ip, port, hwid, "rules_sync", op, "규칙 동기화 (" + op + ")", p_str);
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"queued\": true, \"queue_id\": \"" +
                           jsonEscape(qid) + "\", \"message\": \"오프라인 대기열에 규칙 동기화가 예약되었습니다.\"}";
                }
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"" + jsonEscape(r.message) + "\"}";
            }

            if (method == "control_device_timer") {
                std::string ips_csv = jsonExtractString(rpc_json, "ips_csv")
                    .value_or(jsonExtractString(rpc_json, "ip").value_or(""));
                std::string action = jsonExtractString(rpc_json, "action").value_or("pause");
                int64_t minutes = jsonExtractInt64(rpc_json, "minutes").value_or(0);
                std::string cmd = jsonExtractString(rpc_json, "cmd").value_or("shutdown");
                bool queue_if_offline = jsonExtractBool(rpc_json, "queue_if_offline").value_or(false);

                auto targets = parseTargetsCsv(ips_csv, cfg.tcp_port);
                std::ostringstream payload;
                payload << "{\"type\":\"timer_control\",\"action\":\"" << jsonEscape(action) << "\"";
                if (minutes > 0) payload << ",\"minutes\":" << minutes;
                if (!cmd.empty()) payload << ",\"cmd\":\"" << jsonEscape(cmd) << "\"";
                payload << "}";
                std::string p_str = payload.str();

                size_t delivered = 0;
                size_t queued = 0;
                for (const auto& t : targets) {
                    bool ok_deliv = transport.sendSessionFrame(t.ip, p_str);
                    if (!ok_deliv) {
                        auto r = transport.sendTcpCommandV3(t.ip, t.port, p_str);
                        ok_deliv = r.ok;
                    }
                    if (ok_deliv) {
                        ++delivered;
                        std::lock_guard<std::mutex> rlk(fleet.roster_mtx);
                        auto it = fleet.hosts.find(t.ip);
                        if (it != fleet.hosts.end()) {
                            if (action == "pause") {
                                it->second.timer_paused = true;
                            } else if (action == "resume") {
                                it->second.timer_paused = false;
                            } else if (action == "cancel") {
                                it->second.timer_running = false;
                                it->second.timer_paused = false;
                                it->second.remaining_seconds = 0;
                            } else if (action == "start" && minutes > 0) {
                                it->second.timer_running = true;
                                it->second.timer_paused = false;
                                it->second.remaining_seconds = static_cast<int>(minutes * 60);
                                it->second.active_mode = cmd;
                            }
                            it->second.last_ack = "Timer " + action;
                            saveFleetRoster(fleet);
                        }
                    } else if (queue_if_offline) {
                        std::string thwid;
                        {
                            std::lock_guard<std::mutex> rlk(fleet.roster_mtx);
                            auto it = fleet.hosts.find(t.ip);
                            if (it != fleet.hosts.end()) thwid = it->second.hwid;
                        }
                        enqueueCommand(t.ip, t.port, thwid, "timer_control", action, "타이머 제어 (" + action + ")", p_str, 1800);
                        ++queued;
                    }
                }
                if (delivered > 0 || queued > 0) {
                    pushWebEvent("{\"event\":\"fleet_update\"}");
                }
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"delivered\": " +
                       std::to_string(delivered) + ", \"queued\": " + std::to_string(queued) + "}";
            }

            if (method == "get_pending_queue") {
                refreshQueuedCounts(fleet);
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"items\": " +
                       jsonExtractArrayRaw(buildQueueEventJson(), "items").value_or("[]") + "}";
            }

            if (method == "cancel_pending_command") {
                std::string qid = jsonExtractString(rpc_json, "queue_id").value_or("");
                bool removed = false;
                {
                    std::lock_guard<std::mutex> qlk(fleet.queue_mtx);
                    size_t before = fleet.queue.size();
                    fleet.queue.erase(
                        std::remove_if(fleet.queue.begin(), fleet.queue.end(),
                                       [&](const PendingCommandEntry& e) { return e.queue_id == qid; }),
                        fleet.queue.end()
                    );
                    removed = fleet.queue.size() != before;
                    if (removed) savePendingQueue(fleet);
                }
                refreshQueuedCounts(fleet);
                pushWebEvent(buildQueueEventJson());
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": " + std::string(removed ? "true" : "false") + "}";
            }

            if (method == "upsert_fleet_host") {
                std::string ip = jsonExtractString(rpc_json, "ip").value_or("");
                if (ip.empty() || !NetV3Transport::isAllowedLanIpv4(ip, false)) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Invalid or non-LAN IPv4 address\"}";
                }
                size_t total_hosts = 0;
                {
                    std::lock_guard<std::mutex> lk(fleet.roster_mtx);
                    auto& rec = fleet.hosts[ip];
                    rec.ip = ip;
                    rec.port = static_cast<uint16_t>(std::clamp<int64_t>(
                        jsonExtractInt64(rpc_json, "port").value_or(rec.port > 0 ? rec.port : 9988), 1, 65535));
                    std::string req_mac = jsonExtractString(rpc_json, "mac").value_or("");
                    if (!req_mac.empty()) rec.mac = req_mac;
                    else if (rec.mac.empty()) rec.mac = NetV3Transport::lookupArpMac(ip);
                    std::string req_host = jsonExtractString(rpc_json, "hostname").value_or("");
                    if (!req_host.empty()) mergeHostnameField(rec.hostname, req_host, ip);
                    else if (rec.hostname.empty()) rec.hostname = ip;
                    std::string req_seat = jsonExtractString(rpc_json, "seat_no").value_or("");
                    if (!req_seat.empty()) rec.seat_no = req_seat;
                    else if (rec.seat_no.empty()) rec.seat_no = "PC-" + std::to_string(fleet.hosts.size());
                    std::string req_group = jsonExtractString(rpc_json, "group").value_or("");
                    if (!req_group.empty()) rec.group = req_group;
                    if (auto req_tags = jsonExtractString(rpc_json, "tags")) rec.tags = *req_tags;
                    rec.row = static_cast<int>(jsonExtractInt64(rpc_json, "row").value_or(rec.row > 0 ? rec.row : 1));
                    rec.col = static_cast<int>(jsonExtractInt64(rpc_json, "col").value_or(rec.col > 0 ? rec.col : static_cast<int>(fleet.hosts.size())));
                    if (auto m = jsonExtractString(rpc_json, "memo")) rec.memo = *m;
                    if (auto s = jsonExtractBool(rpc_json, "is_self")) rec.is_self = *s;
                    saveFleetRoster(fleet);
                    total_hosts = fleet.hosts.size();
                }
                pushWebEvent("{\"event\":\"fleet_update\"}");
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"count\": " + std::to_string(total_hosts) + "}";
            }

            if (method == "remove_fleet_host") {
                std::string ips_csv = jsonExtractString(rpc_json, "ips_csv")
                                          .value_or(jsonExtractString(rpc_json, "ip").value_or(""));
                auto tokens = splitCsv(ips_csv);
                size_t removed = 0;
                size_t total_hosts = 0;
                {
                    std::lock_guard<std::mutex> lk(fleet.roster_mtx);
                    for (const auto& ip : tokens) {
                        removed += fleet.hosts.erase(ip);
                        fleet.cached_rules_by_ip.erase(ip);
                    }
                    saveFleetRoster(fleet);
                    total_hosts = fleet.hosts.size();
                }
                pushWebEvent("{\"event\":\"fleet_update\"}");
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"removed\": " +
                       std::to_string(removed) + ", \"count\": " + std::to_string(total_hosts) + "}";
            }

            if (method == "clear_fleet_roster") {
                {
                    std::lock_guard<std::mutex> lk(fleet.roster_mtx);
                    fleet.hosts.clear();
                    fleet.cached_rules_by_ip.clear();
                    saveFleetRoster(fleet);
                }
                pushWebEvent("{\"event\":\"fleet_update\"}");
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"count\": 0}";
            }

            if (method == "scan_ip_range") {
                std::string start_ip = jsonExtractString(rpc_json, "start_ip").value_or("");
                std::string end_ip = jsonExtractString(rpc_json, "end_ip").value_or("");
                uint16_t port = static_cast<uint16_t>(std::clamp<int64_t>(jsonExtractInt64(rpc_json, "port").value_or(cfg.tcp_port), 1, 65535));
                std::string seat_prefix = jsonExtractString(rpc_json, "seat_prefix").value_or("PC-");
                std::string group = jsonExtractString(rpc_json, "group").value_or("LAN");
                int cols = static_cast<int>(std::clamp<int64_t>(jsonExtractInt64(rpc_json, "cols").value_or(10), 1, 20));
                bool register_all = jsonExtractBool(rpc_json, "register_all").value_or(true);

                if (!NetV3Transport::isAllowedLanIpv4(start_ip, false) || !NetV3Transport::isAllowedLanIpv4(end_ip, false)) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Invalid or non-LAN start/end IPv4\"}";
                }
                auto ips = NetV3Transport::expandIpv4Range(start_ip, end_ip, 254);
                if (ips.empty()) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Empty or inverted IPv4 range\"}";
                }
                auto quota = license.enforceSeatQuota(ips.size());
                if (!quota.allowed) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"quota_allowed\": false, \"message\": \"" +
                           jsonEscape(quota.reason) + "\"}";
                }

                auto probes = NetV3Transport::scanIpv4Range(start_ip, end_ip, port, 350, 32);
                int online_count = 0;
                int offline_count = 0;
                std::vector<FleetHostRecord> scanned_records;
                scanned_records.reserve(probes.size());

                for (size_t i = 0; i < probes.size(); ++i) {
                    const auto& pr = probes[i];
                    FleetHostRecord rec;
                    rec.ip = pr.ip;
                    rec.port = port;
                    rec.seat_no = seat_prefix + std::to_string(i + 1);
                    rec.mac = pr.mac;
                    rec.hostname = pr.hostname.empty() ? pr.ip : pr.hostname;
                    rec.group = group;
                    rec.row = static_cast<int>(i / static_cast<size_t>(cols)) + 1;
                    rec.col = static_cast<int>(i % static_cast<size_t>(cols)) + 1;

                    if (pr.reachable) {
                        ++online_count;
                        rec.status = "online";
                        rec.latency_ms = pr.latency_ms;
                        rec.last_seen_utc = CryptoV3::currentUtcSeconds();
                        rec.last_ack = "TCP " + std::to_string(port) + " Open";
                        auto qres = transport.sendTcpCommandV3(pr.ip, port, "{\"type\": \"query_status\"}");
                        if (qres.ok && !qres.ack_plain_json.empty()) {
                            rec.hwid = jsonExtractString(qres.ack_plain_json, "hwid").value_or("");
                            rec.tier = jsonExtractString(qres.ack_plain_json, "tier").value_or("TRIAL");
                            if (auto hn = jsonExtractString(qres.ack_plain_json, "hostname"); hn && !hn->empty()) {
                                mergeHostnameField(rec.hostname, *hn, pr.ip);
                            }
                            if (auto mc = jsonExtractString(qres.ack_plain_json, "mac"); mc && !mc->empty()) rec.mac = *mc;
                            rec.rules_count = static_cast<int>(jsonExtractInt64(qres.ack_plain_json, "rules_count").value_or(0));
                            rec.timer_running = jsonExtractBool(qres.ack_plain_json, "timer_running").value_or(false);
                            rec.timer_paused = jsonExtractBool(qres.ack_plain_json, "timer_paused").value_or(false);
                            rec.remaining_seconds = static_cast<int>(jsonExtractInt64(qres.ack_plain_json, "remaining_seconds").value_or(0));
                            rec.active_mode = jsonExtractString(qres.ack_plain_json, "active_mode").value_or("");
                            rec.paired = jsonExtractBool(qres.ack_plain_json, "paired").value_or(false);
                            rec.same_pc_linked = jsonExtractBool(qres.ack_plain_json, "same_pc_linked").value_or(false);
                            rec.session_connected = jsonExtractBool(qres.ack_plain_json, "session_connected").value_or(false);
                            rec.last_ack = "Agent v3.0 Ready";
                        }
                    } else {
                        ++offline_count;
                        rec.status = "offline";
                        rec.last_ack = "Unreachable";
                    }

                    if (register_all || pr.reachable || !rec.mac.empty()) {
                        scanned_records.push_back(std::move(rec));
                    }
                }

                std::vector<FleetHostRecord> deduped_hosts;
                {
                    auto active_subnets = NetV3Transport::enumerateSubnetBroadcasts();
                    std::vector<std::string> touched_ips;
                    std::lock_guard<std::mutex> lk(fleet.roster_mtx);
                    for (const auto& rec : scanned_records) {
                        std::string effective_ip = resolveEffectiveIncomingIpLocked(fleet, rec.ip, "", rec.hwid, active_subnets);
                        auto it = fleet.hosts.find(effective_ip);
                        if (it != fleet.hosts.end()) {
                            auto merged = (effective_ip == rec.ip || rec.status == "online") ? rec : it->second;
                            merged.ip = effective_ip;
                            if (!it->second.seat_no.empty()) merged.seat_no = it->second.seat_no;
                            if (!it->second.group.empty() && it->second.group != "Default") merged.group = it->second.group;
                            if (merged.tags.empty()) merged.tags = it->second.tags;
                            if (it->second.row > 0) merged.row = it->second.row;
                            if (it->second.col > 0) merged.col = it->second.col;
                            if (!it->second.memo.empty()) merged.memo = it->second.memo;
                            merged.is_self = it->second.is_self;
                            merged.paired = merged.paired || it->second.paired;
                            merged.same_pc_linked = merged.same_pc_linked || it->second.same_pc_linked;
                            merged.session_connected = merged.session_connected || it->second.session_connected;
                            merged.queued_count = it->second.queued_count;
                            if (merged.mac.empty()) merged.mac = it->second.mac;
                            if (merged.hwid.empty()) merged.hwid = it->second.hwid;
                            if (merged.rules_count == 0 && it->second.rules_count > 0 && rec.status != "online") {
                                merged.rules_count = it->second.rules_count;
                            }
                            mergeHostnameField(merged.hostname, it->second.hostname, effective_ip);
                            mergeHostnameField(merged.hostname, rec.hostname, effective_ip);
                            fleet.hosts[effective_ip] = std::move(merged);
                        } else {
                            auto copy = rec;
                            copy.ip = effective_ip;
                            fleet.hosts[effective_ip] = std::move(copy);
                        }
                        if (!rec.hwid.empty()) {
                            absorbDuplicateHwidEntriesLocked(fleet, effective_ip, rec.hwid);
                        }
                        if (std::find(touched_ips.begin(), touched_ips.end(), effective_ip) == touched_ips.end()) {
                            touched_ips.push_back(effective_ip);
                        }
                    }
                    deduplicateRosterByHwidLocked(fleet, active_subnets);
                    saveFleetRoster(fleet);
                    for (const auto& eip : touched_ips) {
                        auto hit = fleet.hosts.find(eip);
                        if (hit != fleet.hosts.end()) {
                            deduped_hosts.push_back(hit->second);
                        }
                    }
                }
                pushWebEvent("{\"event\":\"fleet_update\"}");

                std::ostringstream oss;
                oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
                    << "\"scanned\": " << probes.size() << ", "
                    << "\"online\": " << online_count << ", "
                    << "\"offline\": " << offline_count << ", "
                    << "\"hosts\": [";
                for (size_t i = 0; i < deduped_hosts.size(); ++i) {
                    oss << serializeHostJson(deduped_hosts[i]);
                    if (i + 1 < deduped_hosts.size()) oss << ",";
                }
                oss << "]}";
                return oss.str();
            }

            if (method == "dispatch_fleet_batch") {
                std::string targets_csv = jsonExtractString(rpc_json, "targets_csv").value_or("");
                std::string cmd = jsonExtractString(rpc_json, "cmd").value_or("alarm");
                std::string kind = jsonExtractString(rpc_json, "kind").value_or("power");
                std::string rule_name = jsonExtractString(rpc_json, "rule_name").value_or("Fleet Command");
                int rules_added = static_cast<int>(std::clamp<int64_t>(jsonExtractInt64(rpc_json, "rules_added").value_or(1), 1, 20));
                bool queue_if_offline = jsonExtractBool(rpc_json, "queue_if_offline").value_or(kind != "poll");
                int64_t ttl_sec = jsonExtractInt64(rpc_json, "ttl_sec").value_or(-1);

                std::string wire_type = "command";
                if (kind == "poll") wire_type = "query_status";
                else if (kind == "profile") wire_type = "add_rules";
                else if (kind == "clear") wire_type = "clear_rules";
                else if (kind == "timer_control") wire_type = "timer_control";
                else if (kind == "announce") wire_type = "announce";

                std::string announce_msg = jsonExtractString(rpc_json, "message").value_or("");
                int duration_sec = static_cast<int>(std::clamp<int64_t>(
                    jsonExtractInt64(rpc_json, "duration_sec").value_or(30), 5, 300));
                if (kind == "announce" && announce_msg.empty()) {
                    announce_msg = rule_name;
                }

                auto targets = parseTargetsCsv(targets_csv, cfg.tcp_port);
                auto rules_arr = jsonExtractArrayRaw(rpc_json, "rules");
                std::ostringstream payload_ss;
                payload_ss << "{\"type\": \"" << jsonEscape(wire_type) << "\", "
                           << "\"cmd\": \"" << jsonEscape(cmd) << "\", "
                           << "\"action\": \"" << jsonEscape(cmd) << "\", "
                           << "\"rule_name\": \"" << jsonEscape(rule_name) << "\", "
                           << "\"rules_added\": " << rules_added;
                if (kind == "announce") {
                    payload_ss << ", \"message\": \"" << jsonEscape(announce_msg) << "\""
                               << ", \"duration_sec\": " << duration_sec;
                }
                if (rules_arr.has_value()) {
                    payload_ss << ", \"rules\": " << *rules_arr;
                }
                payload_ss << "}";
                std::string payload_str = payload_ss.str();

                auto summary = transport.dispatchBatchV3(targets, payload_str);
                if (summary.quota_allowed) {
                    for (auto& item : summary.items) {
                        if (item.ok) continue;
                        std::string thwid;
                        {
                            std::lock_guard<std::mutex> rlk(fleet.roster_mtx);
                            auto it = fleet.hosts.find(item.ip);
                            if (it != fleet.hosts.end()) thwid = it->second.hwid;
                        }
                        if (transport.sendSessionFrame(item.ip, payload_str) ||
                            (!thwid.empty() && transport.sendSessionFrame(thwid, payload_str))) {
                            item.ok = true;
                            item.message = "Delivered via Session v3.0";
                            summary.succeeded += 1;
                            if (summary.failed > 0) summary.failed -= 1;
                        }
                    }
                }

                size_t queued_count = 0;
                std::unordered_map<std::string, bool> queued_ips;

                // Queue failed/offline non-poll targets when requested
                if (queue_if_offline && summary.quota_allowed && kind != "poll") {
                    for (const auto& item : summary.items) {
                        if (!item.ok) {
                            uint16_t tport = cfg.tcp_port;
                            std::string thwid;
                            for (const auto& t : targets) {
                                if (t.ip == item.ip) { tport = t.port; break; }
                            }
                            {
                                std::lock_guard<std::mutex> rlk(fleet.roster_mtx);
                                auto it = fleet.hosts.find(item.ip);
                                if (it != fleet.hosts.end()) thwid = it->second.hwid;
                            }
                            enqueueCommand(item.ip, tport, thwid, kind, cmd, rule_name + " (" + cmd + ")", payload_str, ttl_sec);
                            queued_ips[item.ip] = true;
                            ++queued_count;
                        }
                    }
                }

                {
                    auto active_subnets = NetV3Transport::enumerateSubnetBroadcasts();
                    std::lock_guard<std::mutex> lk(fleet.roster_mtx);
                    for (const auto& item : summary.items) {
                        std::string item_hwid;
                        if (item.ok && !item.ack_plain_json.empty()) {
                            if (auto hw = jsonExtractString(item.ack_plain_json, "hwid"); hw && !hw->empty()) {
                                item_hwid = *hw;
                            }
                        }
                        if (item_hwid.empty()) {
                            auto ex = fleet.hosts.find(item.ip);
                            if (ex != fleet.hosts.end()) item_hwid = ex->second.hwid;
                        }
                        const std::string effective_ip = resolveEffectiveIncomingIpLocked(
                            fleet, item.ip, "", item_hwid, active_subnets);
                        auto& rec = fleet.hosts[effective_ip];
                        rec.ip = effective_ip;
                        if (item.ok) {
                            bool powers_off = (kind == "power" && (cmd == "shutdown" || cmd == "sleep" || cmd == "hibernate"));
                            rec.status = powers_off ? "offline" : "online";
                            rec.latency_ms = powers_off ? 0.0 : item.elapsed_ms;
                            rec.last_error.clear();
                            rec.last_seen_utc = CryptoV3::currentUtcSeconds();
                            rec.last_ack = item.message;
                            bool ack_has_rules_count = false;
                            if (!item.ack_plain_json.empty()) {
                                if (auto rc = jsonExtractInt64(item.ack_plain_json, "rules_count")) {
                                    rec.rules_count = static_cast<int>(*rc);
                                    ack_has_rules_count = true;
                                }
                                if (auto tr = jsonExtractBool(item.ack_plain_json, "timer_running")) rec.timer_running = *tr;
                                if (auto tp = jsonExtractBool(item.ack_plain_json, "timer_paused")) rec.timer_paused = *tp;
                                if (auto rem = jsonExtractInt64(item.ack_plain_json, "remaining_seconds")) rec.remaining_seconds = static_cast<int>(*rem);
                                if (auto am = jsonExtractString(item.ack_plain_json, "active_mode")) rec.active_mode = *am;
                                if (auto hn = jsonExtractString(item.ack_plain_json, "hostname"); hn && !hn->empty()) {
                                    mergeHostnameField(rec.hostname, *hn, effective_ip);
                                }
                                if (auto mc = jsonExtractString(item.ack_plain_json, "mac"); mc && !mc->empty()) rec.mac = *mc;
                                if (!item_hwid.empty()) {
                                    rec.hwid = item_hwid;
                                    absorbDuplicateHwidEntriesLocked(fleet, effective_ip, item_hwid);
                                }
                            }
                            if (kind == "clear") {
                                rec.rules_count = 0;
                                fleet.cached_rules_by_ip[effective_ip] = "[]";
                            } else if (kind == "profile" && !ack_has_rules_count) {
                                int added_n = rules_arr.has_value() ? std::max(rules_added, countJsonArrayObjects(*rules_arr)) : rules_added;
                                rec.rules_count += added_n;
                            }
                            if (powers_off) {
                                rec.timer_running = false;
                                rec.timer_paused = false;
                                rec.remaining_seconds = 0;
                            }
                        } else if (queued_ips[item.ip]) {
                            rec.latency_ms = 0.0;
                            rec.status = "offline";
                            rec.last_ack = "Queued";
                            rec.last_error = "Offline (Queued for boot auto-delivery)";
                        } else {
                            rec.latency_ms = 0.0;
                            rec.last_error = item.message;
                            if (kind == "poll") {
                                rec.status = "offline";
                                rec.last_ack = "Offline";
                            } else {
                                rec.status = "failed";
                                rec.last_ack = "ERR";
                            }
                        }
                    }
                    saveFleetRoster(fleet);
                }
                pushWebEvent("{\"event\":\"fleet_update\"}");

                std::ostringstream res_csv;
                std::ostringstream res_arr;
                res_arr << "[";
                for (size_t i = 0; i < summary.items.size(); ++i) {
                    const auto& it = summary.items[i];
                    bool was_q = queued_ips[it.ip];
                    res_csv << it.ip << "=" << (it.ok ? "OK" : (was_q ? "QUEUED" : "ERR"));
                    res_arr << "{\"ip\": \"" << jsonEscape(it.ip) << "\", "
                            << "\"ok\": " << (it.ok ? "true" : "false") << ", "
                            << "\"queued\": " << (was_q ? "true" : "false") << ", "
                            << "\"latency_ms\": " << static_cast<int>(it.elapsed_ms + 0.5) << ", "
                            << "\"message\": \"" << jsonEscape(was_q ? "Offline queued for auto-flush" : it.message) << "\"";
                    if (!it.ack_plain_json.empty()) {
                        if (auto rc = jsonExtractInt64(it.ack_plain_json, "rules_count")) res_arr << ", \"rules_count\": " << *rc;
                        if (auto tr = jsonExtractBool(it.ack_plain_json, "timer_running")) res_arr << ", \"timer_running\": " << (*tr ? "true" : "false");
                        if (auto tp = jsonExtractBool(it.ack_plain_json, "timer_paused")) res_arr << ", \"timer_paused\": " << (*tp ? "true" : "false");
                        if (auto rem = jsonExtractInt64(it.ack_plain_json, "remaining_seconds")) res_arr << ", \"remaining_seconds\": " << *rem;
                        if (auto am = jsonExtractString(it.ack_plain_json, "active_mode")) res_arr << ", \"active_mode\": \"" << jsonEscape(*am) << "\"";
                        if (auto hn = jsonExtractString(it.ack_plain_json, "hostname"); hn && !hn->empty()) res_arr << ", \"hostname\": \"" << jsonEscape(*hn) << "\"";
                        if (auto mc = jsonExtractString(it.ack_plain_json, "mac"); mc && !mc->empty()) res_arr << ", \"mac\": \"" << jsonEscape(*mc) << "\"";
                    }
                    res_arr << "}";
                    if (i + 1 < summary.items.size()) {
                        res_csv << ",";
                        res_arr << ",";
                    }
                }
                res_arr << "]";

                std::ostringstream oss;
                oss << "{\"id\": \"" << jsonEscape(id) << "\", "
                    << "\"ok\": " << (summary.quota_allowed ? "true" : "false") << ", "
                    << "\"quota_allowed\": " << (summary.quota_allowed ? "true" : "false") << ", "
                    << "\"quota_reason\": \"" << jsonEscape(summary.quota_reason) << "\", "
                    << "\"total\": " << summary.total_targets << ", "
                    << "\"succeeded\": " << summary.succeeded << ", "
                    << "\"failed\": " << summary.failed << ", "
                    << "\"queued\": " << queued_count << ", "
                    << "\"results_csv\": \"" << jsonEscape(res_csv.str()) << "\", "
                    << "\"results\": " << res_arr.str() << "}";
                return oss.str();
            }

            if (method == "dispatch_wol_batch") {
                std::string macs_csv = jsonExtractString(rpc_json, "macs_csv").value_or("");
                int step_ms = static_cast<int>(std::clamp<int64_t>(jsonExtractInt64(rpc_json, "step_ms").value_or(200), 100, 1000));
                auto macs = splitCsv(macs_csv);
                auto quota = license.enforceSeatQuota(macs.size());
                if (!quota.allowed) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"quota_allowed\": false, \"message\": \"" +
                           jsonEscape(quota.reason) + "\"}";
                }
                auto subnets = NetV3Transport::enumerateSubnetBroadcasts();
                size_t sent = 0;
                std::ostringstream per_mac;
                per_mac << "[";
                for (size_t i = 0; i < macs.size(); ++i) {
                    bool ok_wol = false;
                    for (const auto& sn : subnets) {
                        if (NetV3Transport::sendWolMagicPacket(macs[i], sn.broadcast_ip, 9)) {
                            ok_wol = true;
                        }
                    }
                    if (ok_wol) ++sent;
                    per_mac << "{\"mac\": \"" << jsonEscape(macs[i]) << "\", \"ok\": " << (ok_wol ? "true" : "false") << "}";
                    if (i + 1 < macs.size()) {
                        per_mac << ",";
                        std::this_thread::sleep_for(std::chrono::milliseconds(step_ms));
                    }
                }
                per_mac << "]";
                pushWebEvent("{\"event\":\"fleet_update\"}");
                syncSchedulerTray();
                std::ostringstream oss;
                oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
                    << "\"total\": " << macs.size() << ", \"sent\": " << sent
                    << ", \"step_ms\": " << step_ms << ", \"results\": " << per_mac.str() << "}";
                return oss.str();
            }

            if (method == "get_agent_prefs") {
                std::lock_guard<std::mutex> lk(fleet.prefs_mtx);
                bool auto_start = Win32WebView2Host::getAutoStartEnabled("PowerNetworkScheduler");
                std::ostringstream oss;
                oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
                    << "\"boot_to_tray\": " << (fleet.prefs.boot_to_tray ? "true" : "false") << ", "
                    << "\"minimize_to_tray\": " << (fleet.prefs.minimize_to_tray ? "true" : "false") << ", "
                    << "\"always_on_top\": " << (fleet.prefs.always_on_top ? "true" : "false") << ", "
                    << "\"lang\": \"" << jsonEscape(fleet.prefs.lang) << "\", "
                    << "\"auto_start\": " << (auto_start ? "true" : "false") << "}";
                return oss.str();
            }

            if (method == "save_agent_prefs") {
                {
                    std::lock_guard<std::mutex> lk(fleet.prefs_mtx);
                    if (auto v = jsonExtractBool(rpc_json, "boot_to_tray")) fleet.prefs.boot_to_tray = *v;
                    if (auto v = jsonExtractBool(rpc_json, "minimize_to_tray")) {
                        fleet.prefs.minimize_to_tray = *v;
                        host.setMinimizeToTray(*v);
                    }
                    fleet.prefs.always_on_top = false;
                    host.setAlwaysOnTop(false);
                    if (auto v = jsonExtractString(rpc_json, "lang")) {
                        if (*v == "ko" || *v == "en" || v->empty()) {
                            fleet.prefs.lang = *v;
                        }
                    }
                    if (auto v = jsonExtractBool(rpc_json, "auto_start")) {
                        Win32WebView2Host::setAutoStartEnabled("PowerNetworkScheduler", *v, fleet.prefs.boot_to_tray);
                    } else if (jsonExtractBool(rpc_json, "boot_to_tray").has_value() &&
                               Win32WebView2Host::getAutoStartEnabled("PowerNetworkScheduler")) {
                        Win32WebView2Host::setAutoStartEnabled("PowerNetworkScheduler", true, fleet.prefs.boot_to_tray);
                    }
                    saveSchedulerPrefs(fleet);
                }
                syncSchedulerTray();
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true}";
            }

            return std::nullopt;
        });
        syncSchedulerTray();
        exit_code = host.runDesktopAppLoop();
        {
            std::lock_guard<std::mutex> lk(host_ptr_mtx);
            active_host_ptr = nullptr;
        }
    }

    shutting_down.store(true);
    transport.stopAll();
    if (stale_reaper_thread.joinable()) stale_reaper_thread.join();
    auto wait_start = std::chrono::steady_clock::now();
    while (active_bg_workers.load() > 0 &&
           std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - wait_start).count() < 2500) {
        std::this_thread::sleep_for(std::chrono::milliseconds(15));
    }
    Win32WebView2Host::releaseSingleInstanceMutex();
    return exit_code;
}
