#include "pc_v3/win32_webview2_host.hpp"
#include "pc_v3/crypto_v3.hpp"
#include "pc_v3/self_updater.hpp"
#include "pc_v3/system_telemetry.hpp"

#include <algorithm>
#include <cstdint>
#include <sstream>
#include <string>
#include <thread>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>

namespace pc_v3 {
namespace {
// Must match WM_SELF_UPDATE_EXIT in win32_webview2_host.cpp
constexpr UINT WM_SELF_UPDATE_EXIT = WM_APP + 103;
}  // namespace
}  // namespace pc_v3
#endif

namespace pc_v3 {

std::string Win32WebView2Host::handleWebRpcMessage(const std::string& rpc_json) {
    std::string id = jsonExtractString(rpc_json, "id").value_or("0");
    std::string method = jsonExtractString(rpc_json, "method").value_or("");

    if (custom_rpc_cb_) {
        auto custom_resp = custom_rpc_cb_(method, id, rpc_json);
        if (custom_resp.has_value()) {
            return *custom_resp;
        }
    }

    if (method == "get_host_info") {
        auto lic = license_.currentLicense();
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
            << "\"role\": \"" << (config_.role == AppRole::NetworkScheduler ? "scheduler" : "client") << "\", "
            << "\"app_version\": \"" << jsonEscape(config_.app_version) << "\", "
            << "\"data_dir\": \"" << jsonEscape(dataDirName()) << "\", "
            << "\"virtual_host\": \"" << jsonEscape(virtualHostName()) << "\", "
            << "\"installer_prefix\": \"" << jsonEscape(installerPrefix()) << "\", "
            << "\"relaunch_exe\": \"" << jsonEscape(relaunchExeName()) << "\", "
            << "\"proto_ver\": \"3.0\", "
            << "\"tcp_port\": " << transport_.activeTcpPort() << ", "
            << "\"session_port\": " << transport_.activeSessionPort() << ", "
            << "\"udp_beacon_port\": " << transport_.activeUdpBeaconPort() << ", "
            << "\"udp_bypass_port\": " << transport_.activeUdpBypassPort() << ", "
            << "\"native_dlls\": " << hardware_.loadedDllCount() << ", "
            << "\"hwid\": \"" << jsonEscape(license_.deviceHwid()) << "\", "
            << "\"tier\": \"" << jsonEscape(lic.tier_name) << "\"}";
        return oss.str();
    }

    if (method == "get_license_state") {
        auto lic = license_.currentLicense();
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
            << "\"hwid\": \"" << jsonEscape(license_.deviceHwid()) << "\", "
            << "\"tier\": \"" << jsonEscape(lic.tier_name) << "\", "
            << "\"max_seats\": " << lic.max_seats << ", "
            << "\"expires_at\": \"" << jsonEscape(lic.expires_at) << "\", "
            << "\"license_key\": \"" << jsonEscape(lic.license_key) << "\", "
            << "\"valid\": " << (lic.valid ? "true" : "false") << ", "
            << "\"message\": \"" << jsonEscape(lic.status_message) << "\"}";
        return oss.str();
    }

    if (method == "activate_license") {
        std::string key = jsonExtractString(rpc_json, "license_key").value_or("");
        auto info = license_.activateLicenseKey(key);
        if (info.valid) {
            license_.saveToFile(config_.license_file);
        }
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": " << (info.valid ? "true" : "false") << ", "
            << "\"hwid\": \"" << jsonEscape(license_.deviceHwid()) << "\", "
            << "\"tier\": \"" << jsonEscape(info.tier_name) << "\", "
            << "\"max_seats\": " << info.max_seats << ", "
            << "\"expires_at\": \"" << jsonEscape(info.expires_at) << "\", "
            << "\"license_key\": \"" << jsonEscape(info.license_key) << "\", "
            << "\"message\": \"" << jsonEscape(info.status_message) << "\"}";
        return oss.str();
    }

    if (method == "reset_to_trial") {
        license_.resetToTrial();
        license_.saveToFile(config_.license_file);
        auto lic = license_.currentLicense();
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
            << "\"hwid\": \"" << jsonEscape(license_.deviceHwid()) << "\", "
            << "\"tier\": \"" << jsonEscape(lic.tier_name) << "\", "
            << "\"max_seats\": " << lic.max_seats << ", "
            << "\"expires_at\": \"" << jsonEscape(lic.expires_at) << "\", "
            << "\"message\": \"" << jsonEscape(lic.status_message) << "\"}";
        return oss.str();
    }

    if (method == "get_replay_metrics") {
        const auto& rg = transport_.replayGuard();
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
            << "\"proto_ver\": \"3.0\", "
            << "\"cached_nonces\": " << rg.cachedNonceCount() << ", "
            << "\"blocked_replays\": " << rg.blockedReplayCount() << ", "
            << "\"blocked_invalid_hmac\": " << rg.blockedInvalidHmacCount() << "}";
        return oss.str();
    }

    if (method == "get_system_telemetry") {
        auto s = collectSystemTelemetry();
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
            << "\"cpu_pct\": " << s.cpu_pct << ", "
            << "\"mem_total\": " << s.mem_total << ", "
            << "\"mem_free\": " << s.mem_free << ", "
            << "\"mem_used\": " << s.mem_used << ", "
            << "\"mem_pct\": " << s.mem_pct << ", "
            << "\"disk_total\": " << s.disk_total << ", "
            << "\"disk_free\": " << s.disk_free << ", "
            << "\"disk_used\": " << s.disk_used << ", "
            << "\"disk_pct\": " << s.disk_pct << ", "
            << "\"uptime_sec\": " << s.uptime_sec << ", "
            << "\"network_online\": " << (s.network_online ? "true" : "false") << ", "
            << "\"has_battery\": " << (s.has_battery ? "true" : "false") << ", "
            << "\"battery_level\": " << s.battery_level << ", "
            << "\"battery_charging\": " << (s.battery_charging ? "true" : "false") << ", "
            << "\"battery_status\": \"" << jsonEscape(s.battery_status) << "\", "
            << "\"active_processes\": [";
        for (size_t i = 0; i < s.active_processes.size(); ++i) {
            if (i > 0) oss << ", ";
            oss << "\"" << jsonEscape(s.active_processes[i]) << "\"";
        }
        oss << "], "
            << "\"net_io_kbps\": " << s.net_io_kbps << ", "
            << "\"disk_io_kbps\": " << s.disk_io_kbps << ", "
            << "\"platform\": \"" << jsonEscape(s.platform) << "\"}";
        return oss.str();
    }

    if (method == "get_site_secret_status") {
        std::string sec = transport_.siteSecret();
        std::string fp = CryptoV3::sha256Hex("fp:" + sec).substr(0, 12);
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
            << "\"configured\": " << (sec.size() >= 8 ? "true" : "false") << ", "
            << "\"secret_length\": " << sec.size() << ", "
            << "\"fingerprint\": \"" << jsonEscape(fp) << "\"}";
        return oss.str();
    }

    if (method == "set_site_secret") {
        std::string next_secret = jsonExtractString(rpc_json, "site_secret").value_or("");
        if (next_secret.size() < 8) {
            return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Site secret must be at least 8 characters\"}";
        }
        transport_.setSiteSecret(next_secret);
        transport_.disconnectAllSessions();
        saveSiteSecret(dataDirName(), next_secret);
        std::string fp = CryptoV3::sha256Hex("fp:" + next_secret).substr(0, 12);
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"fingerprint\": \"" + jsonEscape(fp) + "\", \"message\": \"Site secret updated\"}";
    }

    if (method == "get_auto_start") {
        bool enabled = getAutoStartEnabled(dataDirName());
#ifdef _WIN32
        bool supported = true;
#else
        bool supported = false;
#endif
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"enabled\": " +
               std::string(enabled ? "true" : "false") + ", \"supported\": " +
               std::string(supported ? "true" : "false") + "}";
    }

    if (method == "set_auto_start") {
        bool req_enabled = jsonExtractBool(rpc_json, "enabled").value_or(false);
        bool tray = jsonExtractBool(rpc_json, "start_in_tray").value_or(true);
        bool ok = setAutoStartEnabled(dataDirName(), req_enabled, tray);
        bool actual = getAutoStartEnabled(dataDirName());
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": " + std::string(ok ? "true" : "false") +
               ", \"enabled\": " + std::string(actual ? "true" : "false") + "}";
    }

    if (method == "lock_workstation") {
        bool ok = hardware_.lockWorkstation();
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": " + std::string(ok ? "true" : "false") + "}";
    }

    if (method == "get_system_idle_ms") {
        uint64_t idle_ms = hardware_.getSystemIdleMs();
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"idle_ms\": " +
               std::to_string(idle_ms) + "}";
    }

    if (method == "set_sleep_prevention") {
        bool prevent = jsonExtractBool(rpc_json, "prevent_sleep").value_or(true);
        bool keep_display = jsonExtractBool(rpc_json, "keep_display").value_or(false);
        bool ok = hardware_.setSleepPrevention(prevent, keep_display);
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": " + std::string(ok ? "true" : "false") +
               ", \"prevent_sleep\": " + std::string(prevent ? "true" : "false") + "}";
    }

    if (method == "window_action") {
        std::string action = jsonExtractString(rpc_json, "action").value_or("show");
#ifdef _WIN32
        if (active_hwnd_) {
            HWND hwnd = reinterpret_cast<HWND>(active_hwnd_);
            if (action == "minimize") {
                ShowWindow(hwnd, config_.minimize_to_tray ? SW_HIDE : SW_MINIMIZE);
            } else if (action == "hide_to_tray") {
                ShowWindow(hwnd, SW_HIDE);
            } else if (action == "maximize" || action == "toggle_maximize") {
                ShowWindow(hwnd, IsZoomed(hwnd) ? SW_RESTORE : SW_MAXIMIZE);
            } else if (action == "restore") {
                if (IsIconic(hwnd)) {
                    ShowWindow(hwnd, SW_RESTORE);
                } else {
                    ShowWindow(hwnd, SW_SHOW);
                }
                SetForegroundWindow(hwnd);
            } else {
                ShowWindow(hwnd, SW_SHOW);
                SetForegroundWindow(hwnd);
            }
        }
#else
        (void)action;
#endif
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true}";
    }

    if (method == "show_tray_notification") {
        std::string title = jsonExtractString(rpc_json, "title").value_or(config_.app_title);
        std::string msg = jsonExtractString(rpc_json, "message").value_or("");
        bool warn = jsonExtractBool(rpc_json, "warning").value_or(false);
        if (!msg.empty()) {
            showTrayNotification(title, msg, warn);
        }
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true}";
    }

    if (method == "sync_desktop_clock") {
        DesktopClockConfig cfg = desktopClockSnapshot();
        if (auto v = jsonExtractBool(rpc_json, "enabled")) cfg.enabled = *v;
        if (auto v = jsonExtractString(rpc_json, "position")) cfg.position = *v;
        if (auto v = jsonExtractString(rpc_json, "display_mode")) cfg.display_mode = *v;
        if (auto v = jsonExtractBool(rpc_json, "use_24_hour")) cfg.use_24_hour = *v;
        if (auto v = jsonExtractBool(rpc_json, "show_seconds")) cfg.show_seconds = *v;
        if (auto v = jsonExtractBool(rpc_json, "show_date")) cfg.show_date = *v;
        if (auto v = jsonExtractBool(rpc_json, "show_countdown")) cfg.show_countdown = *v;
        if (auto v = jsonExtractBool(rpc_json, "show_next_alarm")) cfg.show_next_alarm = *v;
        if (auto v = jsonExtractString(rpc_json, "size")) cfg.size = *v;
        if (auto v = jsonExtractInt64(rpc_json, "opacity")) cfg.opacity = static_cast<int>(*v);
        if (auto v = jsonExtractBool(rpc_json, "alarm_flash")) cfg.alarm_flash = *v;
        if (auto v = jsonExtractBool(rpc_json, "is_light")) cfg.is_light = *v;
        if (auto v = jsonExtractString(rpc_json, "lang")) cfg.lang = *v;
        if (auto v = jsonExtractBool(rpc_json, "timer_running")) cfg.timer_running = *v;
        if (auto v = jsonExtractBool(rpc_json, "timer_paused")) cfg.timer_paused = *v;
        if (auto v = jsonExtractInt64(rpc_json, "remaining_seconds")) cfg.remaining_seconds = static_cast<int>(*v);
        if (auto v = jsonExtractString(rpc_json, "active_mode")) cfg.active_mode = *v;
        if (auto v = jsonExtractString(rpc_json, "next_alarm_text")) cfg.next_alarm_text = *v;
        if (auto v = jsonExtractString(rpc_json, "next_alarm_label")) cfg.next_alarm_label = *v;

        updateDesktopClock(cfg);
        DesktopClockConfig saved = desktopClockSnapshot();
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
            << "\"enabled\": " << (saved.enabled ? "true" : "false") << ", "
            << "\"position\": \"" << jsonEscape(saved.position) << "\", "
            << "\"display_mode\": \"" << jsonEscape(saved.display_mode) << "\", "
            << "\"size\": \"" << jsonEscape(saved.size) << "\", "
            << "\"opacity\": " << saved.opacity << "}";
        return oss.str();
    }

    if (method == "get_desktop_clock") {
        DesktopClockConfig saved = desktopClockSnapshot();
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": true, "
            << "\"enabled\": " << (saved.enabled ? "true" : "false") << ", "
            << "\"position\": \"" << jsonEscape(saved.position) << "\", "
            << "\"display_mode\": \"" << jsonEscape(saved.display_mode) << "\", "
            << "\"use_24_hour\": " << (saved.use_24_hour ? "true" : "false") << ", "
            << "\"show_seconds\": " << (saved.show_seconds ? "true" : "false") << ", "
            << "\"show_date\": " << (saved.show_date ? "true" : "false") << ", "
            << "\"show_countdown\": " << (saved.show_countdown ? "true" : "false") << ", "
            << "\"show_next_alarm\": " << (saved.show_next_alarm ? "true" : "false") << ", "
            << "\"size\": \"" << jsonEscape(saved.size) << "\", "
            << "\"opacity\": " << saved.opacity << ", "
            << "\"alarm_flash\": " << (saved.alarm_flash ? "true" : "false") << ", "
            << "\"is_light\": " << (saved.is_light ? "true" : "false") << ", "
            << "\"lang\": \"" << jsonEscape(saved.lang) << "\", "
            << "\"timer_running\": " << (saved.timer_running ? "true" : "false") << ", "
            << "\"timer_paused\": " << (saved.timer_paused ? "true" : "false") << ", "
            << "\"remaining_seconds\": " << saved.remaining_seconds << ", "
            << "\"active_mode\": \"" << jsonEscape(saved.active_mode) << "\", "
            << "\"next_alarm_text\": \"" << jsonEscape(saved.next_alarm_text) << "\", "
            << "\"next_alarm_label\": \"" << jsonEscape(saved.next_alarm_label) << "\"}";
        return oss.str();
    }

    if (method == "send_v3_command") {
        std::string target_ip = jsonExtractString(rpc_json, "target_ip").value_or("127.0.0.1");
        uint16_t port = static_cast<uint16_t>(jsonExtractInt64(rpc_json, "port").value_or(config_.tcp_port));
        std::string action = jsonExtractString(rpc_json, "action").value_or("alarm");

        auto quota = license_.enforceSeatQuota(1);
        if (!quota.allowed) {
            return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"" + jsonEscape(quota.reason) + "\"}";
        }

        std::string payload = "{\"type\": \"command\", \"cmd\": \"" + jsonEscape(action) + "\"}";
        auto res = transport_.sendTcpCommandV3(target_ip, port, payload);
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", \"ok\": " << (res.ok ? "true" : "false") << ", "
            << "\"ip\": \"" << jsonEscape(res.ip) << "\", "
            << "\"elapsed_ms\": " << res.elapsed_ms << ", "
            << "\"message\": \"" << jsonEscape(res.message) << "\"}";
        return oss.str();
    }

    if (method == "wol_staggered") {
        std::string mac = jsonExtractString(rpc_json, "mac").value_or("");
        bool ok = NetV3Transport::sendWolMagicPacket(mac);
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": " + (ok ? "true" : "false") +
               ", \"message\": \"" + (ok ? "WOL 102B magic packet transmitted" : "Invalid MAC or socket error") + "\"}";
    }

    if (method == "show_rule_modal_30s") {
        std::string rule = jsonExtractString(rpc_json, "rule_name").value_or("Scheduled Rule");
        std::string mode = jsonExtractString(rpc_json, "action_mode").value_or("alarm");
        showRuleNotificationModal30s(rule, mode, 30);
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"message\": \"30s notification modal dispatched\"}";
    }

    if (method == "native_power_action") {
        std::string action = jsonExtractString(rpc_json, "action").value_or("alarm");
        int grace = static_cast<int>(jsonExtractInt64(rpc_json, "grace_sec").value_or(0));
        bool force_close = jsonExtractBool(rpc_json, "force_close").value_or(true);
        bool ok = (action == "cancel")
            ? hardware_.cancelScheduledPower()
            : hardware_.executePowerAction(action, grace, force_close);
        return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": " + (ok ? "true" : "false") + "}";
    }

    if (method == "set_auto_update_check") {
        bool enabled = jsonExtractBool(rpc_json, "enabled").value_or(true);
        setAutoUpdateCheckEnabled(enabled);
        return std::string("{\"id\": \"") + jsonEscape(id) + "\", \"ok\": true, \"enabled\": " +
               (enabled ? "true" : "false") + "}";
    }

    if (method == "get_auto_update_check") {
        return std::string("{\"id\": \"") + jsonEscape(id) + "\", \"ok\": true, \"enabled\": " +
               (isAutoUpdateCheckEnabled() ? "true" : "false") +
               ", \"update_in_progress\": " + (isSelfUpdateInProgress() ? "true" : "false") + "}";
    }

    if (method == "check_for_updates") {
        auto rel = SelfUpdater::checkLatestRelease(
            "AhBiYout-all", "PowerController", config_.app_version, installerPrefix()
        );
        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", "
            << "\"ok\": " << (rel.ok ? "true" : "false") << ", "
            << "\"update_available\": " << (rel.update_available ? "true" : "false") << ", "
            << "\"role\": \"" << (config_.role == AppRole::NetworkScheduler ? "scheduler" : "client") << "\", "
            << "\"asset_prefix\": \"" << jsonEscape(installerPrefix()) << "\", "
            << "\"current_version\": \"" << jsonEscape(rel.current_version) << "\", "
            << "\"latest_tag\": \"" << jsonEscape(rel.latest_tag) << "\", "
            << "\"release_name\": \"" << jsonEscape(rel.release_name) << "\", "
            << "\"published_at\": \"" << jsonEscape(rel.published_at) << "\", "
            << "\"html_url\": \"" << jsonEscape(rel.html_url) << "\", "
            << "\"download_url\": \"" << jsonEscape(rel.download_url) << "\", "
            << "\"installer_filename\": \"" << jsonEscape(rel.installer_filename) << "\", "
            << "\"expected_sha256\": \"" << jsonEscape(rel.expected_sha256) << "\", "
            << "\"body\": \"" << jsonEscape(rel.body) << "\", "
            << "\"message\": \"" << jsonEscape(rel.error_message) << "\"}";
        return oss.str();
    }

    if (method == "perform_self_update") {
        SelfUpdateRequest req;
        req.tag_name = jsonExtractString(rpc_json, "tag_name").value_or("v" + config_.app_version);
        req.download_url = jsonExtractString(rpc_json, "download_url").value_or("");
        req.installer_filename = jsonExtractString(rpc_json, "installer_filename").value_or("");
        req.expected_sha256 = jsonExtractString(rpc_json, "expected_sha256").value_or("");
        req.asset_prefix = installerPrefix();
        req.current_version = config_.app_version;
        req.relaunch_app = relaunchExeName();
        req.user_confirmed = jsonExtractBool(rpc_json, "user_confirmed").value_or(false);
        req.silent_install = jsonExtractBool(rpc_json, "silent_install").value_or(true);
        req.show_native_confirm = jsonExtractBool(rpc_json, "show_native_confirm").value_or(false);
        req.skip_launch_for_test = false;

        void* parent_hwnd = nullptr;
#ifdef _WIN32
        parent_hwnd = active_hwnd_;
#endif

        // Enforce explicit user confirmation BEFORE spawning background download
        if (!req.user_confirmed) {
            if (req.show_native_confirm) {
                std::string safe_name = SelfUpdater::sanitizeInstallerFilename(
                    req.installer_filename, req.tag_name, req.asset_prefix
                );
                req.user_confirmed = SelfUpdater::promptWin32UserConfirmation(
                    parent_hwnd, req.current_version, req.tag_name, safe_name
                );
                req.show_native_confirm = false;
            }
            if (!req.user_confirmed) {
                return "{\"id\": \"" + jsonEscape(id) + "\", "
                       "\"ok\": false, "
                       "\"user_declined\": true, "
                       "\"restarted_to_installer\": false, "
                       "\"stage\": \"confirm\", "
                       "\"message\": \"Self-update cancelled: explicit user confirmation is required.\"}";
            }
        }

        if (!SelfUpdater::isTrustedReleaseUrl(req.download_url)) {
            return "{\"id\": \"" + jsonEscape(id) + "\", "
                   "\"ok\": false, "
                   "\"user_declined\": false, "
                   "\"restarted_to_installer\": false, "
                   "\"stage\": \"validate\", "
                   "\"message\": \"Rejected untrusted update download URL (HTTPS GitHub Releases only).\"}";
        }

        if (self_update_in_progress_.exchange(true)) {
            return "{\"id\": \"" + jsonEscape(id) + "\", "
                   "\"ok\": false, "
                   "\"user_declined\": false, "
                   "\"restarted_to_installer\": false, "
                   "\"stage\": \"busy\", "
                   "\"message\": \"Self-update is already in progress.\"}";
        }

        const std::string updates_dir = writableDataPath("updates", dataDirName());

#ifdef _WIN32
        if (parent_hwnd && IsWindow(reinterpret_cast<HWND>(parent_hwnd))) {
            std::thread([this, req, updates_dir, parent_hwnd]() {
                struct ResetGuard {
                    std::atomic<bool>& flag;
                    ~ResetGuard() { flag.store(false); }
                } guard{self_update_in_progress_};

                auto res = SelfUpdater::performSelfUpdate(
                    req,
                    updates_dir,
                    parent_hwnd,
                    [this](const SelfUpdateProgressEvent& ev) {
                        std::ostringstream ev_json;
                        ev_json << "{\"event\": \"self_update_progress\", "
                                << "\"stage\": \"" << jsonEscape(ev.stage) << "\", "
                                << "\"percent\": " << ev.percent << ", "
                                << "\"bytes_downloaded\": " << ev.bytes_downloaded << ", "
                                << "\"total_bytes\": " << ev.total_bytes << ", "
                                << "\"message\": \"" << jsonEscape(ev.message) << "\"}";
                        postEventToWebView(ev_json.str());
                    }
                );

                std::ostringstream fin;
                fin << "{\"event\": \"self_update_finished\", "
                    << "\"ok\": " << (res.ok ? "true" : "false") << ", "
                    << "\"user_declined\": " << (res.user_declined ? "true" : "false") << ", "
                    << "\"restarted_to_installer\": " << (res.restarted_to_installer ? "true" : "false") << ", "
                    << "\"stage\": \"" << jsonEscape(res.stage) << "\", "
                    << "\"downloaded_path\": \"" << jsonEscape(res.downloaded_path) << "\", "
                    << "\"sha256_hex\": \"" << jsonEscape(res.sha256_hex) << "\", "
                    << "\"message\": \"" << jsonEscape(res.message) << "\"}";
                postEventToWebView(fin.str());

                if (res.restarted_to_installer) {
                    update_exit_requested_ = true;
                    HWND hw = reinterpret_cast<HWND>(active_hwnd_);
                    if (hw && IsWindow(hw)) {
                        PostMessageW(hw, WM_SELF_UPDATE_EXIT, 0, 0);
                    }
                }
            }).detach();

            return "{\"id\": \"" + jsonEscape(id) + "\", "
                   "\"ok\": true, "
                   "\"async_started\": true, "
                   "\"user_declined\": false, "
                   "\"restarted_to_installer\": false, "
                   "\"stage\": \"download\", "
                   "\"message\": \"Self-update download started after user confirmation.\"}";
        }
#endif

        auto res = SelfUpdater::performSelfUpdate(req, updates_dir, parent_hwnd);
        self_update_in_progress_.store(false);
        if (res.restarted_to_installer) {
            update_exit_requested_ = true;
#ifdef _WIN32
            if (active_hwnd_) {
                PostMessageW(reinterpret_cast<HWND>(active_hwnd_), WM_SELF_UPDATE_EXIT, 0, 0);
            }
#endif
        }

        std::ostringstream oss;
        oss << "{\"id\": \"" << jsonEscape(id) << "\", "
            << "\"ok\": " << (res.ok ? "true" : "false") << ", "
            << "\"user_declined\": " << (res.user_declined ? "true" : "false") << ", "
            << "\"restarted_to_installer\": " << (res.restarted_to_installer ? "true" : "false") << ", "
            << "\"stage\": \"" << jsonEscape(res.stage) << "\", "
            << "\"downloaded_path\": \"" << jsonEscape(res.downloaded_path) << "\", "
            << "\"sha256_hex\": \"" << jsonEscape(res.sha256_hex) << "\", "
            << "\"message\": \"" << jsonEscape(res.message) << "\"}";
        return oss.str();
    }

    return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": false, \"message\": \"Unknown RPC method: " +
           jsonEscape(method) + "\"}";
}

}  // namespace pc_v3
