#pragma once

#include "pc_v3/license_engine.hpp"
#include "pc_v3/net_v3_transport.hpp"

#include <atomic>
#include <functional>
#include <mutex>
#include <optional>
#include <string>

namespace pc_v3 {

enum class AppRole {
    ClientAgent = 0,       // PowerController.exe
    NetworkScheduler = 1   // PowerNetworkScheduler.exe
};

struct WebHostConfig {
    AppRole role = AppRole::ClientAgent;
    std::string app_title = "PowerController v3.0 Commercial";
    std::string app_version = "3.6.0";
    std::string ui_url = "dist/index.html";
    std::string license_file = "powercontroller_v3.lic";
    std::string site_secret;
    std::string data_dir_name;
    std::string virtual_host;
    std::string installer_prefix;
    uint16_t tcp_port = 9988;
    uint16_t session_port = 9989;
    uint16_t udp_beacon_port = 9986;
    uint16_t udp_bypass_port = 9985;
    bool start_minimized_to_tray = false;
    bool minimize_to_tray = true;
    bool always_on_top = false;
    int initial_width = 860;
    int initial_height = 630;
    int min_width = 760;
    int min_height = 560;
};

// Optional custom RPC extension hook registered by ClientAgent or NetworkScheduler
using CustomRpcCallback = std::function<std::optional<std::string>(
    const std::string& method,
    const std::string& id,
    const std::string& rpc_json
)>;

struct TrayStatus {
    std::string lang = "ko";           // "ko", "en", or "" (auto-detect OS UI language)
    bool timer_running = false;
    bool timer_paused = false;
    int remaining_seconds = 0;
    std::string active_mode = "shutdown";
    int rules_count = 0;
    int online_hosts = 0;
    int total_hosts = 0;
    int active_sessions = 0;
    bool receiver_enabled = true;
};

struct TrayActionEvent {
    std::string action;   // "quick_timer", "toggle_pause", "cancel_timer", "immediate_power", "lock", "sleep"
    std::string mode;     // "shutdown", "reboot", "sleep", "lock"
    int seconds = 0;
};

using TrayActionCallback = std::function<void(const TrayActionEvent& ev)>;

struct DesktopClockConfig {
    bool enabled = true;
    std::string position = "top-center";      // "top-center" | "top-left" | "top-right" | "bottom-left" | "bottom-right"
    std::string display_mode = "desktop-top"; // "desktop-top" | "floating" | "docked"
    bool use_24_hour = true;
    bool show_seconds = true;
    bool show_date = true;
    bool show_countdown = true;
    bool show_next_alarm = true;
    std::string size = "md";                  // "sm" | "md" | "lg"
    int opacity = 95;                         // 45..100
    bool alarm_flash = true;
    bool is_light = true;
    std::string lang = "ko";                  // "ko" | "en"
    bool timer_running = false;
    bool timer_paused = false;
    int remaining_seconds = 0;
    std::string active_mode = "shutdown";
    std::string next_alarm_text;
    std::string next_alarm_label;
    int64_t synced_steady_ms = 0;
};

// Dynamic loader for existing /native/*.dll suite (PowerCoreNative, FirewallNative, SysPowerHook, etc.)
class NativeHardwareSuite {
public:
    NativeHardwareSuite() = default;
    ~NativeHardwareSuite();

    void loadAvailableDlls();
    bool preShutdownSync();
    uint64_t getSystemIdleMs();
    bool setSleepPrevention(bool prevent_sleep, bool keep_display = false);
    bool executePowerAction(const std::string& action, int grace_sec = 0, bool force_close = true);
    bool cancelScheduledPower();
    bool lockWorkstation();
    bool ensureFirewallPorts(
        uint16_t tcp_port = 9988,
        uint16_t udp_bypass = 9985,
        uint16_t udp_beacon = 9986,
        const std::string& app_version = "3.6.0"
    );
    int loadedDllCount() const { return loaded_count_; }

private:
    int loaded_count_ = 0;
#ifdef _WIN32
    void* h_power_core_ = nullptr;
    void* h_firewall_ = nullptr;
    void* h_sys_hook_ = nullptr;
    void* h_power_exec_ = nullptr;
    void* h_net_beacon_ = nullptr;
    void* h_sched_crypto_ = nullptr;
    void* h_idle_input_ = nullptr;
    void* h_tcp_dispatch_ = nullptr;
    void* h_ping_scan_ = nullptr;
#endif
};

class Win32WebView2Host {
public:
    Win32WebView2Host(
        WebHostConfig config,
        LicenseEngine& license,
        NetV3Transport& transport,
        NativeHardwareSuite& hardware
    );
    ~Win32WebView2Host();

    void setCustomRpcHandler(CustomRpcCallback cb);
    void setTrayActionHandler(TrayActionCallback cb);
    void updateTrayStatus(const TrayStatus& status);
    TrayStatus trayStatusSnapshot() const;
    void dispatchTrayAction(const TrayActionEvent& ev);
    void updateDesktopClock(const DesktopClockConfig& config);
    DesktopClockConfig desktopClockSnapshot() const;
    void showTrayNotification(const std::string& title, const std::string& message, bool is_warning = false);
    void setMinimizeToTray(bool enabled);
    void setAlwaysOnTop(bool enabled);
    bool isAlwaysOnTop() const { return config_.always_on_top; }
    bool isMinimizeToTray() const { return config_.minimize_to_tray; }
    void setAutoUpdateCheckEnabled(bool enabled) { auto_update_check_enabled_.store(enabled); }
    bool isAutoUpdateCheckEnabled() const { return auto_update_check_enabled_.load(); }
    bool isSelfUpdateInProgress() const { return self_update_in_progress_.load(); }
    void triggerUpdateCheck(bool manual_from_tray);
    bool isWebViewReady() const { return webview_ready_.load(); }
    void setWebViewReady(bool ready) { webview_ready_.store(ready); }
    bool isWindowVisible() const;

    // Role-scoped identity helpers (ClientAgent vs NetworkScheduler)
    static std::string defaultDataDirForRole(AppRole role);
    static std::string defaultVirtualHostForRole(AppRole role);
    static std::string defaultInstallerPrefixForRole(AppRole role);
    static std::string defaultRelaunchExeForRole(AppRole role);

    std::string dataDirName() const;
    std::string virtualHostName() const;
    std::string installerPrefix() const;
    std::string relaunchExeName() const;

    // Single-instance named mutex guard (returns false if another instance is already running)
    static bool acquireSingleInstanceMutex(const std::string& mutex_name);
    static void releaseSingleInstanceMutex();

    // Executable directory & UAC-safe role-isolated writable data path (%LOCALAPPDATA%\<app_folder>)
    static std::string executableDirectory();
    static std::string writableDataPath(
        const std::string& filename,
        const std::string& app_folder = "PowerController"
    );

    // Shared same-PC Suite anchor path (%LOCALAPPDATA%\PowerControllerSuite\<filename> or ~/.config/PowerControllerSuite)
    static std::string sharedSuiteDataPath(const std::string& filename);

    // Resolves/persists per-install CSPRNG site secret in %LOCALAPPDATA%\<app_folder>\site_secret.dat
    static std::string loadOrCreateSiteSecret(
        const std::string& app_folder = "PowerController",
        const std::string& preferred_secret = ""
    );
    // Same-PC auto-linking resolver: links Client & Scheduler on same PC cleanly unless remotely paired/detached
    static std::string resolveSamePcSiteSecret(
        const std::string& app_folder,
        const std::string& preferred_secret,
        bool allow_same_pc_anchor,
        bool* out_same_pc_linked = nullptr
    );
    static bool saveSiteSecret(
        const std::string& app_folder,
        const std::string& secret
    );

    // Real Windows/Linux Startup (HKCU Run) registration helpers
    static bool getAutoStartEnabled(const std::string& reg_value_name);
    static bool setAutoStartEnabled(const std::string& reg_value_name, bool enabled, bool start_in_tray = true);

    // Resolves local dist/index.html path to a file:/// URI or keeps http(s):// URLs intact
    static std::string resolveUiTargetUri(
        const std::string& configured_ui_url,
        const std::string& app_exe_name = "PowerController.exe"
    );

    // JSON-RPC bridge handler shared between WebView2 postMessage and unit tests
    std::string handleWebRpcMessage(const std::string& rpc_json);

    // Thread-safe unsolicited push event from native background threads to WebView2 UI
    void postEventToWebView(const std::string& event_json);

    // True once perform_self_update launched the setup binary and requested clean exit
    bool updateExitRequested() const { return update_exit_requested_; }

    // Win32 native auto-closing 30-second rule notification modal
    static void showRuleNotificationModal30s(
        const std::string& rule_name,
        const std::string& action_mode,
        int countdown_seconds = 30,
        bool allow_cancel_shutdown = false
    );

    // Enters Win32 + Microsoft Edge WebView2 message loop on Windows
    int runDesktopAppLoop();

private:
    WebHostConfig config_;
    LicenseEngine& license_;
    NetV3Transport& transport_;
    NativeHardwareSuite& hardware_;
    CustomRpcCallback custom_rpc_cb_;
    TrayActionCallback tray_action_cb_;
    mutable std::mutex tray_mutex_;
    TrayStatus tray_status_;
    std::atomic<bool> webview_ready_{false};
    std::atomic<bool> auto_update_check_enabled_{true};
    std::atomic<bool> self_update_in_progress_{false};
    std::atomic<bool> update_check_in_progress_{false};
    mutable std::mutex update_cache_mutex_;
    std::string cached_update_event_json_;
    mutable std::mutex desktop_clock_mutex_;
    DesktopClockConfig desktop_clock_cfg_;
    bool update_exit_requested_ = false;
#ifdef _WIN32
    void* active_hwnd_ = nullptr;
    void* desktop_clock_hwnd_ = nullptr;
#endif
};

}  // namespace pc_v3
