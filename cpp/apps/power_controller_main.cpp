#include "pc_v3/crypto_v3.hpp"
#include "pc_v3/license_engine.hpp"
#include "pc_v3/net_v3_transport.hpp"
#include "pc_v3/self_updater.hpp"
#include "pc_v3/win32_webview2_host.hpp"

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

struct ClientRule {
    std::string rule_name;
    std::string cmd;
    std::string schedule_time;
};

struct ClientAgentState {
    std::mutex mtx;
    bool receiver_enabled = true;
    bool timer_running = false;
    int remaining_seconds = 0;
    std::string active_mode = "shutdown";
    std::string rules_file = "power_scheduler_rules.json";
    std::vector<ClientRule> rules;
};

void saveRulesToFile(const ClientAgentState& state) {
    std::ofstream out(utf8RulePath(state.rules_file), std::ios::trunc);
    if (!out) return;
    out << "[\n";
    for (size_t i = 0; i < state.rules.size(); ++i) {
        const auto& r = state.rules[i];
        out << "  {\"rule_name\": \"" << pc_v3::jsonEscape(r.rule_name)
            << "\", \"cmd\": \"" << pc_v3::jsonEscape(r.cmd)
            << "\", \"time\": \"" << pc_v3::jsonEscape(r.schedule_time) << "\"}";
        if (i + 1 < state.rules.size()) out << ",";
        out << "\n";
    }
    out << "]\n";
}

void loadRulesFromFile(ClientAgentState& state) {
    std::ifstream in(utf8RulePath(state.rules_file));
    if (!in) return;
    std::string line;
    while (std::getline(in, line)) {
        auto name = pc_v3::jsonExtractString(line, "rule_name");
        if (!name.has_value()) continue;
        ClientRule r;
        r.rule_name = *name;
        r.cmd = pc_v3::jsonExtractString(line, "cmd").value_or("alarm");
        r.schedule_time = pc_v3::jsonExtractString(line, "time").value_or("00:00");
        state.rules.push_back(std::move(r));
    }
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
        << "\"receiver_enabled\": " << (state.receiver_enabled ? "true" : "false") << ", "
        << "\"timer_running\": " << (state.timer_running ? "true" : "false") << ", "
        << "\"remaining_seconds\": " << state.remaining_seconds << ", "
        << "\"active_mode\": \"" << pc_v3::jsonEscape(state.active_mode) << "\", "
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

    std::string site_secret = Win32WebView2Host::loadOrCreateSiteSecret("PowerController", cli_secret);

    if (check_update) {
        auto rel = SelfUpdater::checkLatestRelease(
            "AhBiYout-all", "PowerController", "3.0.0", "PowerController_Setup_"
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
                req.current_version = "3.0.0";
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
        std::cout << "[SelfUpdate] " << (rel.ok ? "Up to date (v3.0.0)" : rel.error_message) << std::endl;
        return 0;
    }

    if (!headless && !Win32WebView2Host::acquireSingleInstanceMutex("Global\\PowerControllerV3AgentMutex")) {
        std::cerr << "[PowerController v3.0] Another instance is already active.\n";
        return 0;
    }

    const std::string lic_path = Win32WebView2Host::writableDataPath("powercontroller_v3.lic", "PowerController");
    LicenseEngine license;
    license.loadFromFile(lic_path);

    NativeHardwareSuite hardware;
    hardware.loadAvailableDlls();
    hardware.ensureFirewallPorts(9988, 9985, 9986);

    ClientAgentState state;
    state.rules_file = Win32WebView2Host::writableDataPath("power_scheduler_rules.json", "PowerController");
    loadRulesFromFile(state);

    TransportConfig cfg;
    cfg.tcp_port = 9988;
    cfg.udp_bypass_port = 9985;
    cfg.udp_beacon_port = 9986;

    NetV3Transport transport(license, site_secret, cfg);

    auto handleIncoming = [&](const std::string& plaintext_json, const EnvelopeV3& env, const std::string& peer_ip) -> std::string {
        auto cmd_type = jsonExtractString(plaintext_json, "type")
                            .value_or(jsonExtractString(plaintext_json, "kind").value_or("command"));
        auto action = jsonExtractString(plaintext_json, "cmd").value_or("alarm");
        auto rule_name = jsonExtractString(plaintext_json, "rule_name").value_or("Network Scheduled Rule");
        auto sched_time = jsonExtractString(plaintext_json, "time").value_or("00:00");
        int grace_sec = static_cast<int>(jsonExtractInt64(plaintext_json, "grace_sec").value_or(0));

        if (cmd_type == "query_status" || cmd_type == "poll") {
            std::lock_guard<std::mutex> lk(state.mtx);
            return buildStatusJson(state, license, transport, hardware, "tcp");
        }

        if (cmd_type == "clear_rules" || cmd_type == "clear") {
            std::lock_guard<std::mutex> lk(state.mtx);
            state.rules.clear();
            saveRulesToFile(state);
            return "{\"ok\": true, \"rules_count\": 0, \"message\": \"Scheduled rules cleared\"}";
        }

        if (cmd_type == "add_rules" || cmd_type == "profile") {
            std::lock_guard<std::mutex> lk(state.mtx);
            int count_to_add = static_cast<int>(std::clamp<int64_t>(
                jsonExtractInt64(plaintext_json, "rules_added").value_or(1), 1, 20));
            for (int idx = 0; idx < count_to_add; ++idx) {
                std::string suffix = count_to_add > 1 ? (" #" + std::to_string(idx + 1)) : "";
                state.rules.push_back(ClientRule{rule_name + suffix, action, sched_time});
            }
            saveRulesToFile(state);
            return "{\"ok\": true, \"rules_count\": " + std::to_string(state.rules.size()) +
                   ", \"message\": \"Rule synced over v3.0\"}";
        }

        {
            std::lock_guard<std::mutex> lk(state.mtx);
            if (!state.receiver_enabled) {
                return "{\"ok\": false, \"message\": \"Remote receiver disabled by local policy\"}";
            }
        }

        if (cmd_type == "cancel_power") {
            hardware.cancelScheduledPower();
            return "{\"ok\": true, \"message\": \"Scheduled shutdown cancelled\"}";
        }

        if (cmd_type == "rule_alert" || action == "alarm") {
            Win32WebView2Host::showRuleNotificationModal30s(rule_name, action, 30);
        } else if (cmd_type == "command" || cmd_type == "power") {
            hardware.executePowerAction(action, grace_sec, true);
        }

        std::cout << "[PowerController v3.0] Verified command from " << peer_ip
                  << " | sender=" << env.sender_hwid << " | action=" << action << std::endl;
        return "{\"ok\": true, \"message\": \"Verified v3.0 ACK (" + jsonEscape(action) + ")\"}";
    };

    transport.startTcpServer(handleIncoming, cfg.tcp_port);
    transport.startUdpBypassListener(handleIncoming, cfg.udp_bypass_port);

    // 2.0s Outbound UDP 9986 signed beacon heartbeat
    std::atomic<bool> beacon_alive{true};
    std::thread beacon_thread([&]() {
        while (beacon_alive.load()) {
            auto lic = license.currentLicense();
            auto nic = NetV3Transport::detectPrimaryInterface();
            size_t rcount = 0;
            bool trun = false;
            int rem = 0;
            std::string amode;
            {
                std::lock_guard<std::mutex> lk(state.mtx);
                rcount = state.rules.size();
                trun = state.timer_running;
                rem = state.remaining_seconds;
                amode = state.active_mode;
            }
            std::string telemetry = "{\"type\": \"beacon\", \"proto_ver\": \"3.0\", "
                                    "\"hwid\": \"" + jsonEscape(license.deviceHwid()) + "\", "
                                    "\"hostname\": \"" + jsonEscape(nic.hostname) + "\", "
                                    "\"mac\": \"" + jsonEscape(nic.mac) + "\", "
                                    "\"ip\": \"" + jsonEscape(nic.ip) + "\", "
                                    "\"tier\": \"" + jsonEscape(lic.tier_name) + "\", "
                                    "\"rules_count\": " + std::to_string(rcount) + ", "
                                    "\"timer_running\": " + std::string(trun ? "true" : "false") + ", "
                                    "\"remaining_seconds\": " + std::to_string(rem) + ", "
                                    "\"active_mode\": \"" + jsonEscape(amode) + "\", "
                                    "\"port\": " + std::to_string(transport.activeTcpPort()) + "}";
            transport.sendUdpBeaconV3(scheduler_ip, cfg.udp_beacon_port, telemetry);
            for (int step = 0; step < 20 && beacon_alive.load(); ++step) {
                std::this_thread::sleep_for(std::chrono::milliseconds(100));
            }
        }
    });

    WebHostConfig host_cfg;
    host_cfg.role = AppRole::ClientAgent;
    host_cfg.app_title = "PowerController v3.0 Commercial Agent";
    host_cfg.app_version = "3.0.0";
    host_cfg.license_file = lic_path;
    host_cfg.site_secret = site_secret;
    host_cfg.data_dir_name = "PowerController";
    host_cfg.virtual_host = "powercontroller.local";
    host_cfg.installer_prefix = "PowerController_Setup_";
    host_cfg.start_minimized_to_tray = start_tray;
    host_cfg.initial_width = 860;
    host_cfg.initial_height = 630;
    host_cfg.min_width = 760;
    host_cfg.min_height = 560;

    int exit_code = 0;
    if (!headless) {
        Win32WebView2Host host(host_cfg, license, transport, hardware);
        host.setCustomRpcHandler([&](const std::string& method, const std::string& id, const std::string& rpc_json) -> std::optional<std::string> {
            if (method == "query_host_status") {
                std::lock_guard<std::mutex> lk(state.mtx);
                return buildStatusJson(state, license, transport, hardware, id);
            }
            if (method == "sync_rules" || method == "add_rules") {
                std::lock_guard<std::mutex> lk(state.mtx);
                ClientRule r{
                    jsonExtractString(rpc_json, "rule_name").value_or("Local Rule"),
                    jsonExtractString(rpc_json, "cmd").value_or("alarm"),
                    jsonExtractString(rpc_json, "time").value_or("18:00")
                };
                state.rules.push_back(std::move(r));
                saveRulesToFile(state);
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"rules_count\": " +
                       std::to_string(state.rules.size()) + "}";
            }
            if (method == "clear_rules") {
                std::lock_guard<std::mutex> lk(state.mtx);
                state.rules.clear();
                saveRulesToFile(state);
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"rules_count\": 0}";
            }
            if (method == "set_receiver_enabled") {
                std::lock_guard<std::mutex> lk(state.mtx);
                state.receiver_enabled = jsonExtractBool(rpc_json, "enabled").value_or(true);
                return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"receiver_enabled\": " +
                       std::string(state.receiver_enabled ? "true" : "false") + "}";
            }
            return std::nullopt;
        });
        exit_code = host.runDesktopAppLoop();
    }

    beacon_alive.store(false);
    if (beacon_thread.joinable()) beacon_thread.join();
    transport.stopAll();
    Win32WebView2Host::releaseSingleInstanceMutex();
    return exit_code;
}
