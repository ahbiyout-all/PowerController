#include "pc_v3/crypto_v3.hpp"
#include "pc_v3/license_engine.hpp"
#include "pc_v3/net_v3_transport.hpp"
#include "pc_v3/self_updater.hpp"
#include "pc_v3/win32_webview2_host.hpp"

#include <algorithm>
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
    int row = 1;
    int col = 1;
    std::string memo;
    bool is_self = false;
    std::string tier = "TRIAL";
    int rules_count = 0;
    double latency_ms = 0.0;
    bool timer_running = false;
    int remaining_seconds = 0;
    std::string active_mode;
    int64_t last_seen_utc = 0;
    std::string status = "offline";
    std::string last_ack = "Saved";
    std::string last_error;
};

struct FleetControlState {
    std::mutex roster_mtx;
    std::string roster_file = "fleet_roster_v3.json";
    std::unordered_map<std::string, FleetHostRecord> hosts;
};

std::string serializeHostJson(const FleetHostRecord& h) {
    std::ostringstream oss;
    oss << "{\"ip\": \"" << pc_v3::jsonEscape(h.ip)
        << "\", \"port\": " << h.port
        << ", \"seat_no\": \"" << pc_v3::jsonEscape(h.seat_no)
        << "\", \"mac\": \"" << pc_v3::jsonEscape(h.mac)
        << "\", \"hostname\": \"" << pc_v3::jsonEscape(h.hostname)
        << "\", \"hwid\": \"" << pc_v3::jsonEscape(h.hwid)
        << "\", \"group\": \"" << pc_v3::jsonEscape(h.group)
        << "\", \"row\": " << h.row
        << ", \"col\": " << h.col
        << ", \"memo\": \"" << pc_v3::jsonEscape(h.memo)
        << "\", \"is_self\": " << (h.is_self ? "true" : "false")
        << ", \"tier\": \"" << pc_v3::jsonEscape(h.tier)
        << "\", \"rules_count\": " << h.rules_count
        << ", \"latency_ms\": " << (h.status == "online" ? std::max(1, static_cast<int>(h.latency_ms + 0.5)) : 0)
        << ", \"timer_running\": " << (h.timer_running ? "true" : "false")
        << ", \"remaining_seconds\": " << h.remaining_seconds
        << ", \"active_mode\": \"" << pc_v3::jsonEscape(h.active_mode)
        << "\", \"last_seen_utc\": " << h.last_seen_utc
        << ", \"status\": \"" << pc_v3::jsonEscape(h.status)
        << "\", \"last_ack\": \"" << pc_v3::jsonEscape(h.last_ack)
        << "\", \"last_error\": \"" << pc_v3::jsonEscape(h.last_error) << "\"}";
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
        rec.seat_no = pc_v3::jsonExtractString(line, "seat_no").value_or(std::to_string(seq));
        rec.mac = pc_v3::jsonExtractString(line, "mac").value_or("");
        rec.hostname = pc_v3::jsonExtractString(line, "hostname").value_or(*ip);
        rec.hwid = pc_v3::jsonExtractString(line, "hwid").value_or("");
        rec.group = pc_v3::jsonExtractString(line, "group").value_or("Default");
        rec.row = static_cast<int>(pc_v3::jsonExtractInt64(line, "row").value_or(1));
        rec.col = static_cast<int>(pc_v3::jsonExtractInt64(line, "col").value_or(seq));
        rec.memo = pc_v3::jsonExtractString(line, "memo").value_or("");
        rec.is_self = pc_v3::jsonExtractBool(line, "is_self").value_or(false);
        rec.tier = pc_v3::jsonExtractString(line, "tier").value_or("TRIAL");
        rec.rules_count = static_cast<int>(pc_v3::jsonExtractInt64(line, "rules_count").value_or(0));
        rec.latency_ms = static_cast<double>(pc_v3::jsonExtractInt64(line, "latency_ms").value_or(0));
        rec.timer_running = pc_v3::jsonExtractBool(line, "timer_running").value_or(false);
        rec.remaining_seconds = static_cast<int>(pc_v3::jsonExtractInt64(line, "remaining_seconds").value_or(0));
        rec.active_mode = pc_v3::jsonExtractString(line, "active_mode").value_or("");
        rec.last_seen_utc = pc_v3::jsonExtractInt64(line, "last_seen_utc").value_or(0);
        rec.status = pc_v3::jsonExtractString(line, "status").value_or("offline");
        rec.last_ack = pc_v3::jsonExtractString(line, "last_ack").value_or("Saved");
        rec.last_error = pc_v3::jsonExtractString(line, "last_error").value_or("");
        state.hosts[rec.ip] = std::move(rec);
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

    std::string site_secret = Win32WebView2Host::loadOrCreateSiteSecret("PowerNetworkScheduler", cli_secret);

    if (check_update) {
        auto rel = SelfUpdater::checkLatestRelease(
            "AhBiYout-all", "PowerController", "3.0.0", "PowerNetworkScheduler_Setup_"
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
                req.current_version = "3.0.0";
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
        std::cout << "[SelfUpdate] " << (rel.ok ? "Up to date (v3.0.0)" : rel.error_message) << std::endl;
        return 0;
    }

    if (!headless && !Win32WebView2Host::acquireSingleInstanceMutex("Global\\PowerNetworkSchedulerV3Mutex")) {
        std::cerr << "[PowerNetworkScheduler v3.0] Another instance is already active.\n";
        return 0;
    }

    const std::string lic_path = Win32WebView2Host::writableDataPath("scheduler_v3.lic", "PowerNetworkScheduler");
    LicenseEngine license;
    license.loadFromFile(lic_path);

    NativeHardwareSuite hardware;
    hardware.loadAvailableDlls();
    hardware.ensureFirewallPorts(9988, 9985, 9986);

    FleetControlState fleet;
    fleet.roster_file = Win32WebView2Host::writableDataPath("fleet_roster_v3.json", "PowerNetworkScheduler");
    loadFleetRoster(fleet);

    TransportConfig cfg;
    cfg.tcp_port = 9988;
    cfg.udp_bypass_port = 9985;
    cfg.udp_beacon_port = 9986;

    NetV3Transport transport(license, site_secret, cfg);

    transport.startUdpBeaconListener([&](const std::string& telemetry_json, const EnvelopeV3& env, const std::string& peer_ip) {
        std::string resolved_mac = jsonExtractString(telemetry_json, "mac").value_or("");
        if (resolved_mac.empty()) {
            resolved_mac = NetV3Transport::lookupArpMac(peer_ip);
        }
        std::lock_guard<std::mutex> lk(fleet.roster_mtx);
        bool is_new = fleet.hosts.find(peer_ip) == fleet.hosts.end();
        auto& rec = fleet.hosts[peer_ip];
        rec.ip = peer_ip;
        rec.port = static_cast<uint16_t>(jsonExtractInt64(telemetry_json, "port").value_or(9988));
        rec.hwid = jsonExtractString(telemetry_json, "hwid").value_or(env.sender_hwid);
        rec.tier = jsonExtractString(telemetry_json, "tier").value_or("TRIAL");
        if (!resolved_mac.empty()) rec.mac = resolved_mac;
        auto hn = jsonExtractString(telemetry_json, "hostname");
        if (hn.has_value() && !hn->empty()) {
            rec.hostname = *hn;
        } else if (rec.hostname.empty()) {
            rec.hostname = peer_ip;
        }
        if (rec.seat_no.empty()) {
            rec.seat_no = "PC-" + std::to_string(fleet.hosts.size());
        }
        rec.rules_count = static_cast<int>(jsonExtractInt64(telemetry_json, "rules_count").value_or(rec.rules_count));
        rec.timer_running = jsonExtractBool(telemetry_json, "timer_running").value_or(rec.timer_running);
        rec.remaining_seconds = static_cast<int>(jsonExtractInt64(telemetry_json, "remaining_seconds").value_or(rec.remaining_seconds));
        rec.active_mode = jsonExtractString(telemetry_json, "active_mode").value_or(rec.active_mode);
        rec.last_seen_utc = CryptoV3::currentUtcSeconds();
        rec.status = "online";
        rec.last_ack = "Beacon v3.0";
        rec.last_error.clear();
        if (is_new) {
            saveFleetRoster(fleet);
        }
    }, cfg.udp_beacon_port);

    WebHostConfig host_cfg;
    host_cfg.role = AppRole::NetworkScheduler;
    host_cfg.app_title = "PowerNetworkScheduler v3.0 Commercial Control Tower";
    host_cfg.app_version = "3.0.0";
    host_cfg.license_file = lic_path;
    host_cfg.site_secret = site_secret;
    host_cfg.data_dir_name = "PowerNetworkScheduler";
    host_cfg.virtual_host = "powernetworkscheduler.local";
    host_cfg.installer_prefix = "PowerNetworkScheduler_Setup_";
    host_cfg.start_minimized_to_tray = start_tray;
    host_cfg.initial_width = 1280;
    host_cfg.initial_height = 820;
    host_cfg.min_width = 1024;
    host_cfg.min_height = 680;

    int exit_code = 0;
    if (!headless) {
        Win32WebView2Host host(host_cfg, license, transport, hardware);
        host.setCustomRpcHandler([&](const std::string& method, const std::string& id, const std::string& rpc_json) -> std::optional<std::string> {
            if (method == "get_fleet_roster") {
                auto nic = NetV3Transport::detectPrimaryInterface();
                std::lock_guard<std::mutex> lk(fleet.roster_mtx);
                std::ostringstream oss;
                oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
                    << "\"count\": " << fleet.hosts.size() << ", "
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

            if (method == "upsert_fleet_host") {
                std::string ip = jsonExtractString(rpc_json, "ip").value_or("");
                if (ip.empty() || !NetV3Transport::isValidIpv4(ip)) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Invalid or missing IPv4 address\"}";
                }
                std::lock_guard<std::mutex> lk(fleet.roster_mtx);
                auto& rec = fleet.hosts[ip];
                rec.ip = ip;
                rec.port = static_cast<uint16_t>(std::clamp<int64_t>(jsonExtractInt64(rpc_json, "port").value_or(9988), 1, 65535));
                std::string req_mac = jsonExtractString(rpc_json, "mac").value_or("");
                if (!req_mac.empty()) rec.mac = req_mac;
                else if (rec.mac.empty()) rec.mac = NetV3Transport::lookupArpMac(ip);
                std::string req_host = jsonExtractString(rpc_json, "hostname").value_or("");
                if (!req_host.empty()) rec.hostname = req_host;
                else if (rec.hostname.empty()) rec.hostname = ip;
                std::string req_seat = jsonExtractString(rpc_json, "seat_no").value_or("");
                if (!req_seat.empty()) rec.seat_no = req_seat;
                else if (rec.seat_no.empty()) rec.seat_no = "PC-" + std::to_string(fleet.hosts.size());
                std::string req_group = jsonExtractString(rpc_json, "group").value_or("");
                if (!req_group.empty()) rec.group = req_group;
                rec.row = static_cast<int>(jsonExtractInt64(rpc_json, "row").value_or(rec.row > 0 ? rec.row : 1));
                rec.col = static_cast<int>(jsonExtractInt64(rpc_json, "col").value_or(rec.col > 0 ? rec.col : static_cast<int>(fleet.hosts.size())));
                if (auto m = jsonExtractString(rpc_json, "memo")) rec.memo = *m;
                if (auto s = jsonExtractBool(rpc_json, "is_self")) rec.is_self = *s;
                saveFleetRoster(fleet);
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"count\": " + std::to_string(fleet.hosts.size()) + "}";
            }

            if (method == "remove_fleet_host") {
                std::string ips_csv = jsonExtractString(rpc_json, "ips_csv")
                                          .value_or(jsonExtractString(rpc_json, "ip").value_or(""));
                auto tokens = splitCsv(ips_csv);
                std::lock_guard<std::mutex> lk(fleet.roster_mtx);
                size_t removed = 0;
                for (const auto& ip : tokens) {
                    removed += fleet.hosts.erase(ip);
                }
                saveFleetRoster(fleet);
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"removed\": " +
                       std::to_string(removed) + ", \"count\": " + std::to_string(fleet.hosts.size()) + "}";
            }

            if (method == "clear_fleet_roster") {
                std::lock_guard<std::mutex> lk(fleet.roster_mtx);
                fleet.hosts.clear();
                saveFleetRoster(fleet);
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

                if (!NetV3Transport::isValidIpv4(start_ip) || !NetV3Transport::isValidIpv4(end_ip)) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Invalid start/end IPv4\"}";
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
                            if (auto hn = jsonExtractString(qres.ack_plain_json, "hostname"); hn && !hn->empty()) rec.hostname = *hn;
                            if (auto mc = jsonExtractString(qres.ack_plain_json, "mac"); mc && !mc->empty()) rec.mac = *mc;
                            rec.rules_count = static_cast<int>(jsonExtractInt64(qres.ack_plain_json, "rules_count").value_or(0));
                            rec.timer_running = jsonExtractBool(qres.ack_plain_json, "timer_running").value_or(false);
                            rec.remaining_seconds = static_cast<int>(jsonExtractInt64(qres.ack_plain_json, "remaining_seconds").value_or(0));
                            rec.active_mode = jsonExtractString(qres.ack_plain_json, "active_mode").value_or("");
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

                {
                    std::lock_guard<std::mutex> lk(fleet.roster_mtx);
                    for (const auto& rec : scanned_records) {
                        auto it = fleet.hosts.find(rec.ip);
                        if (it != fleet.hosts.end()) {
                            auto merged = rec;
                            if (merged.mac.empty()) merged.mac = it->second.mac;
                            if (merged.hostname == merged.ip && !it->second.hostname.empty()) merged.hostname = it->second.hostname;
                            fleet.hosts[rec.ip] = std::move(merged);
                        } else {
                            fleet.hosts[rec.ip] = rec;
                        }
                    }
                    saveFleetRoster(fleet);
                }

                std::ostringstream oss;
                oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
                    << "\"scanned\": " << probes.size() << ", "
                    << "\"online\": " << online_count << ", "
                    << "\"offline\": " << offline_count << ", "
                    << "\"hosts\": [";
                for (size_t i = 0; i < scanned_records.size(); ++i) {
                    oss << serializeHostJson(scanned_records[i]);
                    if (i + 1 < scanned_records.size()) oss << ",";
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

                std::string wire_type = "command";
                if (kind == "poll") wire_type = "query_status";
                else if (kind == "profile") wire_type = "add_rules";
                else if (kind == "clear") wire_type = "clear_rules";

                auto targets = parseTargetsCsv(targets_csv, cfg.tcp_port);
                std::ostringstream payload_ss;
                payload_ss << "{\"type\": \"" << jsonEscape(wire_type) << "\", "
                           << "\"cmd\": \"" << jsonEscape(cmd) << "\", "
                           << "\"rule_name\": \"" << jsonEscape(rule_name) << "\", "
                           << "\"rules_added\": " << rules_added << "}";
                auto summary = transport.dispatchBatchV3(targets, payload_ss.str());

                {
                    std::lock_guard<std::mutex> lk(fleet.roster_mtx);
                    for (const auto& item : summary.items) {
                        auto& rec = fleet.hosts[item.ip];
                        rec.ip = item.ip;
                        if (item.ok) {
                            bool powers_off = (kind == "power" && (cmd == "shutdown" || cmd == "sleep"));
                            rec.status = powers_off ? "offline" : "online";
                            rec.latency_ms = powers_off ? 0.0 : item.elapsed_ms;
                            rec.last_error.clear();
                            rec.last_seen_utc = CryptoV3::currentUtcSeconds();
                            rec.last_ack = item.message;
                            if (!item.ack_plain_json.empty()) {
                                if (auto rc = jsonExtractInt64(item.ack_plain_json, "rules_count")) rec.rules_count = static_cast<int>(*rc);
                                if (auto tr = jsonExtractBool(item.ack_plain_json, "timer_running")) rec.timer_running = *tr;
                                if (auto rem = jsonExtractInt64(item.ack_plain_json, "remaining_seconds")) rec.remaining_seconds = static_cast<int>(*rem);
                                if (auto am = jsonExtractString(item.ack_plain_json, "active_mode")) rec.active_mode = *am;
                                if (auto hn = jsonExtractString(item.ack_plain_json, "hostname"); hn && !hn->empty()) rec.hostname = *hn;
                                if (auto mc = jsonExtractString(item.ack_plain_json, "mac"); mc && !mc->empty()) rec.mac = *mc;
                                if (auto hw = jsonExtractString(item.ack_plain_json, "hwid"); hw && !hw->empty()) rec.hwid = *hw;
                            }
                            if (powers_off) {
                                rec.timer_running = false;
                                rec.remaining_seconds = 0;
                            }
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

                std::ostringstream res_csv;
                std::ostringstream res_arr;
                res_arr << "[";
                for (size_t i = 0; i < summary.items.size(); ++i) {
                    const auto& it = summary.items[i];
                    res_csv << it.ip << "=" << (it.ok ? "OK" : "ERR");
                    res_arr << "{\"ip\": \"" << jsonEscape(it.ip) << "\", "
                            << "\"ok\": " << (it.ok ? "true" : "false") << ", "
                            << "\"latency_ms\": " << static_cast<int>(it.elapsed_ms + 0.5) << ", "
                            << "\"message\": \"" << jsonEscape(it.message) << "\"";
                    if (!it.ack_plain_json.empty()) {
                        if (auto rc = jsonExtractInt64(it.ack_plain_json, "rules_count")) res_arr << ", \"rules_count\": " << *rc;
                        if (auto tr = jsonExtractBool(it.ack_plain_json, "timer_running")) res_arr << ", \"timer_running\": " << (*tr ? "true" : "false");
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
                size_t sent = 0;
                std::ostringstream per_mac;
                per_mac << "[";
                for (size_t i = 0; i < macs.size(); ++i) {
                    bool ok_wol = NetV3Transport::sendWolMagicPacket(macs[i]);
                    if (ok_wol) ++sent;
                    per_mac << "{\"mac\": \"" << jsonEscape(macs[i]) << "\", \"ok\": " << (ok_wol ? "true" : "false") << "}";
                    if (i + 1 < macs.size()) {
                        per_mac << ",";
                        std::this_thread::sleep_for(std::chrono::milliseconds(step_ms));
                    }
                }
                per_mac << "]";
                std::ostringstream oss;
                oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
                    << "\"total\": " << macs.size() << ", \"sent\": " << sent
                    << ", \"step_ms\": " << step_ms << ", \"results\": " << per_mac.str() << "}";
                return oss.str();
            }

            return std::nullopt;
        });
        exit_code = host.runDesktopAppLoop();
    }

    transport.stopAll();
    Win32WebView2Host::releaseSingleInstanceMutex();
    return exit_code;
}
