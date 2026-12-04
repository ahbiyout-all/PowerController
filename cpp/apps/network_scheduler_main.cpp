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
    std::string mac;
    std::string hostname;
    std::string hwid;
    std::string tier = "TRIAL";
    int rules_count = 0;
    int64_t last_seen_utc = 0;
    std::string status = "online";
    std::string last_ack = "Ready";
};

struct FleetControlState {
    std::mutex roster_mtx;
    std::string roster_file = "fleet_roster_v3.json";
    std::unordered_map<std::string, FleetHostRecord> hosts;
};

void saveFleetRoster(const FleetControlState& state) {
    std::ofstream out(utf8RosterPath(state.roster_file), std::ios::trunc);
    if (!out) return;
    out << "[\n";
    size_t idx = 0;
    for (const auto& [ip, h] : state.hosts) {
        out << "  {\"ip\": \"" << pc_v3::jsonEscape(ip)
            << "\", \"port\": " << h.port
            << ", \"mac\": \"" << pc_v3::jsonEscape(h.mac)
            << "\", \"hostname\": \"" << pc_v3::jsonEscape(h.hostname)
            << "\", \"hwid\": \"" << pc_v3::jsonEscape(h.hwid)
            << "\", \"tier\": \"" << pc_v3::jsonEscape(h.tier)
            << "\", \"rules_count\": " << h.rules_count
            << ", \"last_seen_utc\": " << h.last_seen_utc
            << ", \"status\": \"" << pc_v3::jsonEscape(h.status)
            << "\", \"last_ack\": \"" << pc_v3::jsonEscape(h.last_ack) << "\"}";
        if (++idx < state.hosts.size()) out << ",";
        out << "\n";
    }
    out << "]\n";
}

void loadFleetRoster(FleetControlState& state) {
    std::ifstream in(utf8RosterPath(state.roster_file));
    if (!in) return;
    std::string line;
    while (std::getline(in, line)) {
        auto ip = pc_v3::jsonExtractString(line, "ip");
        if (!ip.has_value() || ip->empty()) continue;
        FleetHostRecord rec;
        rec.ip = *ip;
        rec.port = static_cast<uint16_t>(pc_v3::jsonExtractInt64(line, "port").value_or(9988));
        rec.mac = pc_v3::jsonExtractString(line, "mac").value_or("");
        rec.hostname = pc_v3::jsonExtractString(line, "hostname").value_or(*ip);
        rec.hwid = pc_v3::jsonExtractString(line, "hwid").value_or("");
        rec.tier = pc_v3::jsonExtractString(line, "tier").value_or("TRIAL");
        rec.rules_count = static_cast<int>(pc_v3::jsonExtractInt64(line, "rules_count").value_or(0));
        rec.last_seen_utc = pc_v3::jsonExtractInt64(line, "last_seen_utc").value_or(0);
        rec.status = pc_v3::jsonExtractString(line, "status").value_or("offline");
        rec.last_ack = pc_v3::jsonExtractString(line, "last_ack").value_or("Saved");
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
    std::string site_secret = "CisnetMasterToken2026";
    if (const char* env_sec = std::getenv("POWERCONTROLLER_SITE_SECRET")) {
        if (env_sec[0] != '\0') site_secret = env_sec;
    }

    for (int i = 1; i < argc; ++i) {
        std::string arg = argv[i];
        if (arg == "--tray" || arg == "--startup") start_tray = true;
        else if (arg == "--headless") headless = true;
        else if (arg == "--check-update") check_update = true;
        else if (arg == "--secret" && i + 1 < argc) site_secret = argv[++i];
    }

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
        std::lock_guard<std::mutex> lk(fleet.roster_mtx);
        auto& rec = fleet.hosts[peer_ip];
        rec.ip = peer_ip;
        rec.port = static_cast<uint16_t>(jsonExtractInt64(telemetry_json, "port").value_or(9988));
        rec.hwid = jsonExtractString(telemetry_json, "hwid").value_or(env.sender_hwid);
        rec.tier = jsonExtractString(telemetry_json, "tier").value_or("TRIAL");
        rec.rules_count = static_cast<int>(jsonExtractInt64(telemetry_json, "rules_count").value_or(rec.rules_count));
        if (rec.hostname.empty()) rec.hostname = peer_ip;
        rec.last_seen_utc = CryptoV3::currentUtcSeconds();
        rec.status = "online";
        rec.last_ack = "Beacon v3.0";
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

    int exit_code = 0;
    if (!headless) {
        Win32WebView2Host host(host_cfg, license, transport, hardware);
        host.setCustomRpcHandler([&](const std::string& method, const std::string& id, const std::string& rpc_json) -> std::optional<std::string> {
            if (method == "get_fleet_roster") {
                std::lock_guard<std::mutex> lk(fleet.roster_mtx);
                std::ostringstream oss;
                oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
                    << "\"count\": " << fleet.hosts.size() << ", \"hosts\": [";
                size_t idx = 0;
                for (const auto& [ip, h] : fleet.hosts) {
                    oss << "{\"ip\": \"" << jsonEscape(ip) << "\", "
                        << "\"port\": " << h.port << ", "
                        << "\"mac\": \"" << jsonEscape(h.mac) << "\", "
                        << "\"hostname\": \"" << jsonEscape(h.hostname) << "\", "
                        << "\"hwid\": \"" << jsonEscape(h.hwid) << "\", "
                        << "\"tier\": \"" << jsonEscape(h.tier) << "\", "
                        << "\"rules_count\": " << h.rules_count << ", "
                        << "\"last_seen_utc\": " << h.last_seen_utc << ", "
                        << "\"status\": \"" << jsonEscape(h.status) << "\", "
                        << "\"last_ack\": \"" << jsonEscape(h.last_ack) << "\"}";
                    if (++idx < fleet.hosts.size()) oss << ",";
                }
                oss << "]}";
                return oss.str();
            }

            if (method == "upsert_fleet_host") {
                std::string ip = jsonExtractString(rpc_json, "ip").value_or("");
                if (ip.empty()) {
                    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Missing host IP\"}";
                }
                std::lock_guard<std::mutex> lk(fleet.roster_mtx);
                auto& rec = fleet.hosts[ip];
                rec.ip = ip;
                rec.port = static_cast<uint16_t>(jsonExtractInt64(rpc_json, "port").value_or(9988));
                rec.mac = jsonExtractString(rpc_json, "mac").value_or(rec.mac);
                rec.hostname = jsonExtractString(rpc_json, "hostname").value_or(ip);
                saveFleetRoster(fleet);
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"count\": " + std::to_string(fleet.hosts.size()) + "}";
            }

            if (method == "dispatch_fleet_batch") {
                std::string targets_csv = jsonExtractString(rpc_json, "targets_csv").value_or("");
                std::string cmd = jsonExtractString(rpc_json, "cmd").value_or("alarm");
                std::string kind = jsonExtractString(rpc_json, "kind").value_or("power");
                std::string rule_name = jsonExtractString(rpc_json, "rule_name").value_or("Fleet Command");

                auto targets = parseTargetsCsv(targets_csv, cfg.tcp_port);
                std::string payload = "{\"type\": \"" + jsonEscape(kind) + "\", "
                                      "\"cmd\": \"" + jsonEscape(cmd) + "\", "
                                      "\"rule_name\": \"" + jsonEscape(rule_name) + "\"}";
                auto summary = transport.dispatchBatchV3(targets, payload);

                {
                    std::lock_guard<std::mutex> lk(fleet.roster_mtx);
                    for (const auto& item : summary.items) {
                        auto& rec = fleet.hosts[item.ip];
                        rec.ip = item.ip;
                        rec.status = item.ok ? "online" : "failed";
                        rec.last_ack = item.message;
                        if (item.ok) rec.last_seen_utc = CryptoV3::currentUtcSeconds();
                    }
                    saveFleetRoster(fleet);
                }

                std::ostringstream res_csv;
                for (size_t i = 0; i < summary.items.size(); ++i) {
                    res_csv << summary.items[i].ip << "=" << (summary.items[i].ok ? "OK" : "ERR");
                    if (i + 1 < summary.items.size()) res_csv << ",";
                }

                std::ostringstream oss;
                oss << "{\"id\": \"" << jsonEscape(id) << "\", "
                    << "\"ok\": " << (summary.quota_allowed ? "true" : "false") << ", "
                    << "\"quota_allowed\": " << (summary.quota_allowed ? "true" : "false") << ", "
                    << "\"quota_reason\": \"" << jsonEscape(summary.quota_reason) << "\", "
                    << "\"total\": " << summary.total_targets << ", "
                    << "\"succeeded\": " << summary.succeeded << ", "
                    << "\"failed\": " << summary.failed << ", "
                    << "\"results_csv\": \"" << jsonEscape(res_csv.str()) << "\"}";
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
                for (size_t i = 0; i < macs.size(); ++i) {
                    if (NetV3Transport::sendWolMagicPacket(macs[i])) {
                        ++sent;
                    }
                    if (i + 1 < macs.size()) {
                        std::this_thread::sleep_for(std::chrono::milliseconds(step_ms));
                    }
                }
                std::ostringstream oss;
                oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
                    << "\"total\": " << macs.size() << ", \"sent\": " << sent << ", \"step_ms\": " << step_ms << "}";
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
