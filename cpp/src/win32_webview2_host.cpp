#include "pc_v3/win32_webview2_host.hpp"
#include "pc_v3/crypto_v3.hpp"
#include "pc_v3/self_updater.hpp"
#include "pc_v3/system_telemetry.hpp"
#include "pc_v3/tray_formatter.hpp"

#include <algorithm>
#include <atomic>
#include <cstdio>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <memory>
#include <mutex>
#include <sstream>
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
#include <shellapi.h>
#include <objbase.h>
#include <winreg.h>
#if __has_include(<WebView2.h>)
#include <WebView2.h>
#define PC_HAS_WEBVIEW2_HEADER 1
#else
#define PC_HAS_WEBVIEW2_HEADER 0
#endif
#pragma comment(lib, "user32.lib")
#pragma comment(lib, "shell32.lib")
#pragma comment(lib, "ole32.lib")
#pragma comment(lib, "advapi32.lib")
#else
#include <sys/statvfs.h>
#endif

namespace pc_v3 {

namespace {
std::mutex g_mutex_lock;
#ifdef _WIN32
HANDLE g_single_instance_mutex = nullptr;

std::wstring toWide(const std::string& utf8) {
    if (utf8.empty()) return L"";
    int n = MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), static_cast<int>(utf8.size()), nullptr, 0);
    if (n <= 0) return L"";
    std::wstring w(static_cast<size_t>(n), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), static_cast<int>(utf8.size()), w.data(), n);
    return w;
}

std::string toUtf8(const wchar_t* wide) {
    if (!wide || wide[0] == L'\0') return "";
    int n = WideCharToMultiByte(CP_UTF8, 0, wide, -1, nullptr, 0, nullptr, nullptr);
    if (n <= 1) return "";
    std::string out(static_cast<size_t>(n - 1), '\0');
    WideCharToMultiByte(CP_UTF8, 0, wide, -1, out.data(), n, nullptr, nullptr);
    return out;
}

std::filesystem::path fsPathFromUtf8(const std::string& utf8) {
    return std::filesystem::path(toWide(utf8));
}

std::string fsPathToUtf8(const std::filesystem::path& p) {
    return toUtf8(p.c_str());
}
#endif
}  // namespace

// NativeHardwareSuite 12-DLL dynamic loader & hardware controls live in native_hardware_suite.cpp.

#ifdef _WIN32
namespace {

constexpr UINT WM_TRAY_CALLBACK = WM_APP + 101;
constexpr UINT WM_WEBVIEW2_FALLBACK = WM_APP + 102;
constexpr UINT WM_SELF_UPDATE_EXIT = WM_APP + 103;
constexpr UINT WM_FALLBACK_UPDATE_PROMPT = WM_APP + 104;
constexpr UINT WM_POST_WEB_EVENT = WM_APP + 105;
constexpr UINT WM_UPDATE_TRAY_STATUS = WM_APP + 106;
constexpr UINT WM_SHOW_TRAY_BALLOON = WM_APP + 107;
constexpr UINT WM_TRAY_UPDATE_EVENT = WM_APP + 108;
constexpr UINT IDM_TRAY_STATUS = 6000;
constexpr UINT IDM_TRAY_OPEN = 6001;
constexpr UINT IDM_TRAY_EXIT = 6002;
constexpr UINT IDM_TRAY_PAUSE_RESUME = 6003;
constexpr UINT IDM_TRAY_CANCEL_TIMER = 6004;
constexpr UINT IDM_TRAY_LOCK_NOW = 6005;
constexpr UINT IDM_TRAY_SLEEP_NOW = 6006;
constexpr UINT IDM_TRAY_SHUTDOWN_NOW = 6007;
constexpr UINT IDM_TRAY_RESTART_NOW = 6008;
constexpr UINT IDM_TRAY_HIDE = 6009;
constexpr UINT IDM_TRAY_CHECK_UPDATE = 6010;
constexpr UINT IDM_TRAY_SHUTDOWN_BASE = 6100; // +1..+6
constexpr UINT IDM_TRAY_RESTART_BASE = 6200;  // +1..+6
constexpr UINT ID_RULE_MODAL_TIMER = 5001;
constexpr UINT ID_SELF_UPDATE_EXIT_TIMER = 5003;
constexpr UINT ID_AUTO_UPDATE_TIMER = 5004;
constexpr int IDC_RULE_CLOSE_BTN = 5002;
constexpr int IDC_RULE_CANCEL_BTN = 5005;

constexpr int kQuickTimerPresetsSec[6] = {60, 300, 600, 900, 1800, 3600};

struct TrayBalloonPayload {
    std::wstring title;
    std::wstring message;
    bool is_warning = false;
};

bool isTrayKoreanLang(const TrayStatus& st) {
    if (st.lang == "en" || st.lang == "EN") return false;
    if (st.lang == "ko" || st.lang == "KO") return true;
    return PRIMARYLANGID(GetUserDefaultUILanguage()) == LANG_KOREAN;
}

std::wstring buildTrayHeaderOrTipText(AppRole role, const std::string& app_title, const TrayStatus& st) {
    (void)app_title;
    return buildTrayHeaderOrTipTextForLang(role, st, isTrayKoreanLang(st));
}

struct RuleModalState {
    int remaining = 30;
    std::wstring rule_name;
    std::wstring mode_name;
    bool allow_cancel_shutdown = false;
    HWND label_hwnd = nullptr;
    HWND btn_hwnd = nullptr;
    HWND cancel_btn_hwnd = nullptr;
};

#if PC_HAS_WEBVIEW2_HEADER
struct WebViewRuntimeState {
    HWND hwnd = nullptr;
    Win32WebView2Host* host = nullptr;
    std::wstring target_uri;
    std::wstring virtual_host = L"powercontroller.local";
    AppRole role = AppRole::ClientAgent;
    ICoreWebView2Controller* controller = nullptr;
    ICoreWebView2* webview = nullptr;
    std::atomic<bool> window_destroyed{false};
    bool initialized = false;
};

class WebMessageHandler final : public ICoreWebView2WebMessageReceivedEventHandler {
public:
    explicit WebMessageHandler(WebViewRuntimeState* state) : state_(state) {}

    ULONG __stdcall AddRef() override { return ++ref_; }
    ULONG __stdcall Release() override {
        ULONG c = --ref_;
        if (c == 0) delete this;
        return c;
    }
    HRESULT __stdcall QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (IsEqualIID(riid, IID_IUnknown) || IsEqualIID(riid, IID_ICoreWebView2WebMessageReceivedEventHandler)) {
            *ppv = static_cast<ICoreWebView2WebMessageReceivedEventHandler*>(this);
            AddRef();
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }

    HRESULT __stdcall Invoke(ICoreWebView2* sender, ICoreWebView2WebMessageReceivedEventArgs* args) override {
        if (!sender || !args || !state_ || state_->window_destroyed.load() || !state_->host) return S_OK;
        LPWSTR raw_msg = nullptr;
        HRESULT hr = args->TryGetWebMessageAsString(&raw_msg);
        if (FAILED(hr) || !raw_msg) {
            hr = args->get_WebMessageAsJson(&raw_msg);
        }
        if (SUCCEEDED(hr) && raw_msg) {
            std::string req_utf8 = toUtf8(raw_msg);
            CoTaskMemFree(raw_msg);
            std::string resp_utf8 = state_->host->handleWebRpcMessage(req_utf8);
            std::wstring resp_wide = toWide(resp_utf8);
            sender->PostWebMessageAsJson(resp_wide.c_str());
        }
        return S_OK;
    }

private:
    std::atomic<ULONG> ref_{1};
    WebViewRuntimeState* state_;
};

class ControllerCompletedHandler final : public ICoreWebView2CreateCoreWebView2ControllerCompletedHandler {
public:
    explicit ControllerCompletedHandler(WebViewRuntimeState* state) : state_(state) {}

    ULONG __stdcall AddRef() override { return ++ref_; }
    ULONG __stdcall Release() override {
        ULONG c = --ref_;
        if (c == 0) delete this;
        return c;
    }
    HRESULT __stdcall QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (IsEqualIID(riid, IID_IUnknown) ||
            IsEqualIID(riid, IID_ICoreWebView2CreateCoreWebView2ControllerCompletedHandler)) {
            *ppv = static_cast<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler*>(this);
            AddRef();
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }

    HRESULT __stdcall Invoke(HRESULT result, ICoreWebView2Controller* controller) override {
        if (!state_ || state_->window_destroyed.load() || !IsWindow(state_->hwnd)) {
            if (controller) controller->Close();
            return S_OK;
        }
        if (FAILED(result) || !controller) {
            PostMessageW(state_->hwnd, WM_WEBVIEW2_FALLBACK, 0, 0);
            return result;
        }
        state_->controller = controller;
        state_->controller->AddRef();

        ICoreWebView2* wv = nullptr;
        if (SUCCEEDED(controller->get_CoreWebView2(&wv)) && wv) {
            state_->webview = wv;
            state_->initialized = true;

            const std::wstring w_vhost = state_->virtual_host.empty()
                ? L"powercontroller.local"
                : state_->virtual_host;
            const std::string vhost_utf8 = toUtf8(w_vhost.c_str());
            const std::string app_query = (state_->role == AppRole::NetworkScheduler)
                ? "app=network"
                : "app=client";

            ICoreWebView2_3* wv3 = nullptr;
            if (SUCCEEDED(wv->QueryInterface(IID_PPV_ARGS(&wv3))) && wv3) {
                std::string exe_dir = Win32WebView2Host::executableDirectory();
                std::filesystem::path dist_path = fsPathFromUtf8(exe_dir) / L"dist";
                std::error_code ec;
                if (!std::filesystem::exists(dist_path, ec)) {
                    dist_path = fsPathFromUtf8(exe_dir);
                }
                std::wstring wdist = dist_path.wstring();
                wv3->SetVirtualHostNameToFolderMapping(
                    w_vhost.c_str(),
                    wdist.c_str(),
                    COREWEBVIEW2_HOST_RESOURCE_ACCESS_KIND_ALLOW
                );
                wv3->Release();
            }

            std::string nav_uri = toUtf8(state_->target_uri.c_str());
            if (nav_uri.rfind("file://", 0) == 0) {
                size_t idx = nav_uri.find("dist/");
                if (idx != std::string::npos) {
                    std::string rel = nav_uri.substr(idx + 5);
                    nav_uri = "http://" + vhost_utf8 + "/" + rel;
                } else {
                    size_t last_slash = nav_uri.find_last_of("/\\");
                    if (last_slash != std::string::npos) {
                        std::string fname = nav_uri.substr(last_slash + 1);
                        nav_uri = "http://" + vhost_utf8 + "/" + fname;
                    } else {
                        nav_uri = "http://" + vhost_utf8 + "/index.html";
                    }
                }
            }
            if (nav_uri.rfind("http://", 0) == 0 || nav_uri.rfind("https://", 0) == 0) {
                if (nav_uri.find("app=") == std::string::npos) {
                    nav_uri += (nav_uri.find('?') == std::string::npos ? "?" : "&") + app_query;
                }
            }

            ICoreWebView2Settings* settings = nullptr;
            if (SUCCEEDED(wv->get_Settings(&settings)) && settings) {
                settings->put_AreDefaultContextMenusEnabled(FALSE);
                settings->put_AreDevToolsEnabled(FALSE);
                settings->put_IsStatusBarEnabled(FALSE);
                settings->Release();
            }

            RECT bounds{};
            GetClientRect(state_->hwnd, &bounds);
            controller->put_Bounds(bounds);
            controller->put_IsVisible(TRUE);

            EventRegistrationToken tok{};
            auto* msg_handler = new WebMessageHandler(state_);
            wv->add_WebMessageReceived(msg_handler, &tok);
            msg_handler->Release();

            if (!nav_uri.empty()) {
                wv->Navigate(toWide(nav_uri).c_str());
            }
            if (state_->host) {
                state_->host->setWebViewReady(true);
            }
        } else {
            PostMessageW(state_->hwnd, WM_WEBVIEW2_FALLBACK, 0, 0);
        }
        return S_OK;
    }

private:
    std::atomic<ULONG> ref_{1};
    WebViewRuntimeState* state_;
};

class EnvCompletedHandler final : public ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler {
public:
    explicit EnvCompletedHandler(WebViewRuntimeState* state) : state_(state) {}

    ULONG __stdcall AddRef() override { return ++ref_; }
    ULONG __stdcall Release() override {
        ULONG c = --ref_;
        if (c == 0) delete this;
        return c;
    }
    HRESULT __stdcall QueryInterface(REFIID riid, void** ppv) override {
        if (!ppv) return E_POINTER;
        if (IsEqualIID(riid, IID_IUnknown) ||
            IsEqualIID(riid, IID_ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler)) {
            *ppv = static_cast<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler*>(this);
            AddRef();
            return S_OK;
        }
        *ppv = nullptr;
        return E_NOINTERFACE;
    }

    HRESULT __stdcall Invoke(HRESULT result, ICoreWebView2Environment* env) override {
        if (!state_ || state_->window_destroyed.load() || !IsWindow(state_->hwnd)) return S_OK;
        if (FAILED(result) || !env) {
            PostMessageW(state_->hwnd, WM_WEBVIEW2_FALLBACK, 0, 0);
            return result;
        }
        auto* ctrl_handler = new ControllerCompletedHandler(state_);
        HRESULT hr = env->CreateCoreWebView2Controller(state_->hwnd, ctrl_handler);
        ctrl_handler->Release();
        if (FAILED(hr)) {
            PostMessageW(state_->hwnd, WM_WEBVIEW2_FALLBACK, 0, 0);
        }
        return hr;
    }

private:
    std::atomic<ULONG> ref_{1};
    WebViewRuntimeState* state_;
};
#endif

struct MainWindowContext {
    Win32WebView2Host* host = nullptr;
    LicenseEngine* license = nullptr;
    NetV3Transport* transport = nullptr;
    AppRole role = AppRole::ClientAgent;
    std::string app_title;
    std::string target_uri;
    int min_width = 760;
    int min_height = 560;
    bool minimize_to_tray = true;
    bool tray_hint_shown = false;
    HICON tray_icon = nullptr;
    HWND fallback_label = nullptr;
    bool exit_requested = false;
#if PC_HAS_WEBVIEW2_HEADER
    WebViewRuntimeState wv_state;
#endif
};

void renderFallbackLabel(HWND hwnd, MainWindowContext* c) {
    if (!c || c->fallback_label) return;
    auto lic = c->license->currentLicense();
    std::ostringstream status;
    status << c->app_title << "\r\n\r\n"
           << "Protocol: Commercial v3.0 (HMAC-SHA256 + Anti-Replay +/-60s)\r\n"
           << "HWID: " << c->license->deviceHwid() << "\r\n"
           << "Tier: " << lic.tier_name << " (Max Seats: "
           << (lic.max_seats == 0 ? "Unlimited" : std::to_string(lic.max_seats)) << ")\r\n"
           << "Listeners: TCP " << c->transport->activeTcpPort()
           << " | UDP Bypass " << c->transport->activeUdpBypassPort()
           << " | UDP Beacon " << c->transport->activeUdpBeaconPort() << "\r\n"
           << "UI URI: " << c->target_uri << "\r\n\r\n"
           << "[Note] WebView2Loader.dll / Edge WebView2 Runtime not available — running lightweight Win32 service console.";
    std::wstring wStatus = toWide(status.str());
    c->fallback_label = CreateWindowExW(
        0, L"STATIC", wStatus.c_str(),
        WS_CHILD | WS_VISIBLE | SS_LEFT,
        24, 24, 900, 280, hwnd, nullptr, GetModuleHandleW(nullptr), nullptr
    );
}

LRESULT CALLBACK RuleModalWndProc(HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) {
    auto* st = reinterpret_cast<RuleModalState*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
    switch (msg) {
        case WM_CREATE: {
            auto* cs = reinterpret_cast<CREATESTRUCTW*>(lp);
            st = reinterpret_cast<RuleModalState*>(cs->lpCreateParams);
            SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(st));

            std::wstring hint = st->allow_cancel_shutdown
                ? L"\n\nClick 'Cancel Action' to abort, or closing in " + std::to_wstring(st->remaining) + L"s..."
                : L"\n\nAuto-closing in " + std::to_wstring(st->remaining) + L"s...";
            std::wstring text = L"[Network Rule Triggered]\nRule: " + st->rule_name +
                                L"\nAction: " + st->mode_name + hint;
            st->label_hwnd = CreateWindowExW(
                0, L"STATIC", text.c_str(),
                WS_CHILD | WS_VISIBLE | SS_LEFT,
                20, 18, 360, 110, hwnd, nullptr, cs->hInstance, nullptr
            );
            if (st->allow_cancel_shutdown) {
                st->cancel_btn_hwnd = CreateWindowExW(
                    0, L"BUTTON", L"Cancel Action",
                    WS_CHILD | WS_VISIBLE | BS_PUSHBUTTON,
                    50, 140, 140, 32, hwnd, reinterpret_cast<HMENU>(static_cast<INT_PTR>(IDC_RULE_CANCEL_BTN)),
                    cs->hInstance, nullptr
                );
                st->btn_hwnd = CreateWindowExW(
                    0, L"BUTTON", L"Confirm (Close)",
                    WS_CHILD | WS_VISIBLE | BS_DEFPUSHBUTTON,
                    210, 140, 140, 32, hwnd, reinterpret_cast<HMENU>(static_cast<INT_PTR>(IDC_RULE_CLOSE_BTN)),
                    cs->hInstance, nullptr
                );
            } else {
                st->btn_hwnd = CreateWindowExW(
                    0, L"BUTTON", L"Confirm (Close)",
                    WS_CHILD | WS_VISIBLE | BS_DEFPUSHBUTTON,
                    130, 140, 140, 32, hwnd, reinterpret_cast<HMENU>(static_cast<INT_PTR>(IDC_RULE_CLOSE_BTN)),
                    cs->hInstance, nullptr
                );
            }
            SetTimer(hwnd, ID_RULE_MODAL_TIMER, 1000, nullptr);
            return 0;
        }
        case WM_TIMER:
            if (wp == ID_RULE_MODAL_TIMER && st) {
                --st->remaining;
                if (st->remaining <= 0) {
                    KillTimer(hwnd, ID_RULE_MODAL_TIMER);
                    DestroyWindow(hwnd);
                    return 0;
                }
                std::wstring hint = st->allow_cancel_shutdown
                    ? L"\n\nClick 'Cancel Action' to abort, or closing in " + std::to_wstring(st->remaining) + L"s..."
                    : L"\n\nAuto-closing in " + std::to_wstring(st->remaining) + L"s...";
                std::wstring text = L"[Network Rule Triggered]\nRule: " + st->rule_name +
                                    L"\nAction: " + st->mode_name + hint;
                SetWindowTextW(st->label_hwnd, text.c_str());
            }
            return 0;
        case WM_COMMAND:
            if (LOWORD(wp) == IDC_RULE_CANCEL_BTN && st && st->allow_cancel_shutdown) {
                STARTUPINFOA si{};
                PROCESS_INFORMATION pi{};
                si.cb = sizeof(si);
                si.dwFlags = STARTF_USESHOWWINDOW;
                si.wShowWindow = SW_HIDE;
                char abort_cmd[] = "shutdown /a";
                if (CreateProcessA(nullptr, abort_cmd, nullptr, nullptr, FALSE, CREATE_NO_WINDOW, nullptr, nullptr, &si, &pi)) {
                    CloseHandle(pi.hProcess);
                    CloseHandle(pi.hThread);
                } else {
                    WinExec("shutdown /a", SW_HIDE);
                }
                KillTimer(hwnd, ID_RULE_MODAL_TIMER);
                DestroyWindow(hwnd);
            } else if (LOWORD(wp) == IDC_RULE_CLOSE_BTN) {
                KillTimer(hwnd, ID_RULE_MODAL_TIMER);
                DestroyWindow(hwnd);
            }
            return 0;
        case WM_DESTROY:
            KillTimer(hwnd, ID_RULE_MODAL_TIMER);
            delete st;
            PostQuitMessage(0);
            return 0;
    }
    return DefWindowProcW(hwnd, msg, wp, lp);
}

}  // namespace
#endif

bool Win32WebView2Host::acquireSingleInstanceMutex(const std::string& mutex_name) {
#ifdef _WIN32
    std::lock_guard<std::mutex> lk(g_mutex_lock);
    if (g_single_instance_mutex) return true;
    std::wstring wname = toWide(mutex_name);
    HANDLE h = CreateMutexW(nullptr, FALSE, wname.c_str());
    if (!h) return true;
    if (GetLastError() == ERROR_ALREADY_EXISTS) {
        CloseHandle(h);
        return false;
    }
    g_single_instance_mutex = h;
    return true;
#else
    (void)mutex_name;
    return true;
#endif
}

void Win32WebView2Host::releaseSingleInstanceMutex() {
#ifdef _WIN32
    std::lock_guard<std::mutex> lk(g_mutex_lock);
    if (g_single_instance_mutex) {
        CloseHandle(g_single_instance_mutex);
        g_single_instance_mutex = nullptr;
    }
#endif
}

std::string Win32WebView2Host::executableDirectory() {
#ifdef _WIN32
    wchar_t buf[MAX_PATH]{};
    DWORD n = GetModuleFileNameW(nullptr, buf, MAX_PATH);
    if (n > 0 && n < MAX_PATH) {
        std::filesystem::path p(buf);
        return toUtf8(p.parent_path().c_str());
    }
    return "";
#else
    return ".";
#endif
}

std::string Win32WebView2Host::defaultDataDirForRole(AppRole role) {
    return (role == AppRole::NetworkScheduler) ? "PowerNetworkScheduler" : "PowerController";
}

std::string Win32WebView2Host::defaultVirtualHostForRole(AppRole role) {
    return (role == AppRole::NetworkScheduler)
        ? "powernetworkscheduler.local"
        : "powercontroller.local";
}

std::string Win32WebView2Host::defaultInstallerPrefixForRole(AppRole role) {
    return (role == AppRole::NetworkScheduler)
        ? "PowerNetworkScheduler_Setup_"
        : "PowerController_Setup_";
}

std::string Win32WebView2Host::defaultRelaunchExeForRole(AppRole role) {
    return (role == AppRole::NetworkScheduler)
        ? "PowerNetworkScheduler.exe"
        : "PowerController.exe";
}

std::string Win32WebView2Host::dataDirName() const {
    return config_.data_dir_name.empty() ? defaultDataDirForRole(config_.role) : config_.data_dir_name;
}

std::string Win32WebView2Host::virtualHostName() const {
    return config_.virtual_host.empty() ? defaultVirtualHostForRole(config_.role) : config_.virtual_host;
}

std::string Win32WebView2Host::installerPrefix() const {
    return config_.installer_prefix.empty()
        ? defaultInstallerPrefixForRole(config_.role)
        : SelfUpdater::sanitizeAssetPrefix(config_.installer_prefix);
}

std::string Win32WebView2Host::relaunchExeName() const {
    return defaultRelaunchExeForRole(config_.role);
}

std::string Win32WebView2Host::writableDataPath(
    const std::string& filename,
    const std::string& app_folder
) {
#ifdef _WIN32
    // Check if an explicit override exists alongside the executable in portable setups
    std::error_code ec;
    std::string exe_dir = executableDirectory();
    if (!exe_dir.empty()) {
        std::filesystem::path portable = fsPathFromUtf8(exe_dir) / fsPathFromUtf8(filename);
        if (std::filesystem::exists(portable, ec)) {
            return fsPathToUtf8(portable);
        }
    }

    const std::string folder = app_folder.empty() ? "PowerController" : app_folder;
    wchar_t local_app[MAX_PATH]{};
    DWORD len = GetEnvironmentVariableW(L"LOCALAPPDATA", local_app, MAX_PATH);
    std::filesystem::path base;
    if (len > 0 && len < MAX_PATH) {
        base = std::filesystem::path(local_app) / fsPathFromUtf8(folder);
    } else if (!exe_dir.empty()) {
        base = fsPathFromUtf8(exe_dir);
    } else {
        base = std::filesystem::current_path(ec);
    }
    std::filesystem::create_directories(base, ec);
    return fsPathToUtf8(base / fsPathFromUtf8(filename));
#else
    std::error_code ec;
    std::filesystem::path raw(filename);
    if (raw.is_absolute()) {
        return raw.string();
    }
    const std::string folder = app_folder.empty() ? "PowerController" : app_folder;
    std::filesystem::path base;
    if (const char* override_dir = std::getenv("POWERCONTROLLER_SUITE_DATA_DIR");
        override_dir && override_dir[0] != '\0') {
        base = std::filesystem::path(override_dir) / folder;
    } else if (const char* home = std::getenv("HOME"); home && home[0] != '\0') {
        base = std::filesystem::path(home) / ".local" / "share" / folder;
    } else {
        base = std::filesystem::temp_directory_path(ec) / folder;
    }
    std::filesystem::create_directories(base, ec);
    return (base / raw).string();
#endif
}

namespace {
std::string htmlEscapeText(const std::string& input) {
    std::string out;
    out.reserve(input.size() + 16);
    for (char c : input) {
        switch (c) {
            case '&': out += "&amp;"; break;
            case '<': out += "&lt;"; break;
            case '>': out += "&gt;"; break;
            case '"': out += "&quot;"; break;
            case '\'': out += "&#39;"; break;
            default: out.push_back(c); break;
        }
    }
    return out;
}
}  // namespace

std::string Win32WebView2Host::sharedSuiteDataPath(const std::string& filename) {
    if (const char* override_dir = std::getenv("POWERCONTROLLER_SUITE_DATA_DIR")) {
        if (override_dir[0] != '\0') {
            std::error_code ec;
#ifdef _WIN32
            std::filesystem::path base = fsPathFromUtf8(override_dir);
            std::filesystem::create_directories(base, ec);
            return fsPathToUtf8(base / fsPathFromUtf8(filename));
#else
            std::filesystem::path base(override_dir);
            std::filesystem::create_directories(base, ec);
            return (base / filename).string();
#endif
        }
    }
#ifdef _WIN32
    std::error_code ec;
    wchar_t local_app[MAX_PATH]{};
    DWORD len = GetEnvironmentVariableW(L"LOCALAPPDATA", local_app, MAX_PATH);
    std::filesystem::path base;
    if (len > 0 && len < MAX_PATH) {
        base = std::filesystem::path(local_app) / L"PowerControllerSuite";
    } else {
        base = std::filesystem::current_path(ec) / L"PowerControllerSuite";
    }
    std::filesystem::create_directories(base, ec);
    return fsPathToUtf8(base / fsPathFromUtf8(filename));
#else
    std::error_code ec;
    const char* home = std::getenv("HOME");
    std::filesystem::path base = (home && home[0] != '\0')
        ? (std::filesystem::path(home) / ".config" / "PowerControllerSuite")
        : (std::filesystem::temp_directory_path(ec) / "PowerControllerSuite");
    std::filesystem::create_directories(base, ec);
    return (base / filename).string();
#endif
}

std::string Win32WebView2Host::loadOrCreateSiteSecret(
    const std::string& app_folder,
    const std::string& preferred_secret
) {
    if (!preferred_secret.empty()) {
        return preferred_secret;
    }
    if (const char* env_sec = std::getenv("POWERCONTROLLER_SITE_SECRET")) {
        if (env_sec[0] != '\0') {
            return std::string(env_sec);
        }
    }
#ifdef _WIN32
    std::string secret_path = writableDataPath("site_secret.dat", app_folder);
    {
        std::ifstream in(fsPathFromUtf8(secret_path));
        if (in) {
            std::string existing;
            std::getline(in, existing);
            while (!existing.empty() && (existing.back() == '\r' || existing.back() == '\n' || existing.back() == ' ')) {
                existing.pop_back();
            }
            if (existing.size() >= 8) {
                return existing;
            }
        }
    }
    std::string generated = CryptoV3::generateNonceHex(24);
    std::ofstream out(fsPathFromUtf8(secret_path), std::ios::trunc);
    if (out) {
        out << generated << "\n";
    }
    return generated;
#else
    (void)app_folder;
    return CryptoV3::generateNonceHex(24);
#endif
}

std::string Win32WebView2Host::resolveSamePcSiteSecret(
    const std::string& app_folder,
    const std::string& preferred_secret,
    bool allow_same_pc_anchor,
    bool* out_same_pc_linked
) {
    if (out_same_pc_linked) *out_same_pc_linked = false;
    if (!preferred_secret.empty()) {
        return preferred_secret;
    }
    if (const char* env_sec = std::getenv("POWERCONTROLLER_SITE_SECRET")) {
        if (env_sec[0] != '\0') {
            return std::string(env_sec);
        }
    }

    auto readTrimmedSecret = [](const std::string& path) -> std::string {
#ifdef _WIN32
        std::ifstream in(fsPathFromUtf8(path));
#else
        std::ifstream in(path);
#endif
        if (!in) return "";
        std::string line;
        std::getline(in, line);
        while (!line.empty() && (line.back() == '\r' || line.back() == '\n' || line.back() == ' ')) {
            line.pop_back();
        }
        return line.size() >= 8 ? line : "";
    };

    if (!allow_same_pc_anchor) {
        return loadOrCreateSiteSecret(app_folder, "");
    }

    std::string anchor_path = sharedSuiteDataPath("shared_local_secret.dat");
    std::string anchor_sec = readTrimmedSecret(anchor_path);
    if (anchor_sec.empty()) {
        // Adopt existing app secret if available, else mint fresh CSPRNG shared anchor
        std::string existing_app = readTrimmedSecret(writableDataPath("site_secret.dat", app_folder));
        anchor_sec = existing_app.empty() ? CryptoV3::generateNonceHex(24) : existing_app;
#ifdef _WIN32
        std::ofstream aout(fsPathFromUtf8(anchor_path), std::ios::trunc);
#else
        std::ofstream aout(anchor_path, std::ios::trunc);
#endif
        if (aout) {
            aout << anchor_sec << "\n";
        }
    }
    saveSiteSecret(app_folder, anchor_sec);
    if (out_same_pc_linked) *out_same_pc_linked = true;
    return anchor_sec;
}

bool Win32WebView2Host::saveSiteSecret(
    const std::string& app_folder,
    const std::string& secret
) {
    if (secret.size() < 8) return false;
#ifdef _WIN32
    std::string secret_path = writableDataPath("site_secret.dat", app_folder);
    std::ofstream out(fsPathFromUtf8(secret_path), std::ios::trunc);
    if (!out) return false;
    out << secret << "\n";
    return true;
#else
    std::string secret_path = writableDataPath("site_secret.dat", app_folder);
    std::ofstream out(secret_path, std::ios::trunc);
    if (!out) return false;
    out << secret << "\n";
    return true;
#endif
}

std::string Win32WebView2Host::resolveUiTargetUri(
    const std::string& configured_ui_url,
    const std::string& app_exe_name
) {
    if (configured_ui_url.rfind("http://", 0) == 0 ||
        configured_ui_url.rfind("https://", 0) == 0 ||
        configured_ui_url.rfind("file://", 0) == 0 ||
        configured_ui_url.rfind("data:", 0) == 0) {
        return configured_ui_url;
    }

    std::error_code ec;
    std::filesystem::path candidate;
    std::string exe_dir = executableDirectory();
#ifdef _WIN32
    std::filesystem::path base_dir = exe_dir.empty() ? std::filesystem::path{} : fsPathFromUtf8(exe_dir);
    std::filesystem::path cfg_path = fsPathFromUtf8(configured_ui_url);
#else
    std::filesystem::path base_dir = exe_dir.empty() ? std::filesystem::path{} : std::filesystem::path(exe_dir);
    std::filesystem::path cfg_path = std::filesystem::path(configured_ui_url);
#endif

    const std::vector<std::filesystem::path> probes = {
        base_dir / cfg_path,
        base_dir / "dist" / "index.html",
        base_dir / "index.html",
        base_dir / ".." / "dist" / "index.html",
        base_dir / ".." / ".." / "dist" / "index.html",
        std::filesystem::current_path(ec) / "dist" / "index.html",
        std::filesystem::current_path(ec) / "index.html",
        cfg_path,
        std::filesystem::path("index.html"),
    };
    for (const auto& probe : probes) {
        if (!probe.empty() && std::filesystem::exists(probe, ec)) {
            candidate = probe;
            break;
        }
    }
    if (candidate.empty() || !std::filesystem::exists(candidate, ec)) {
        const std::string safe_exe = htmlEscapeText(app_exe_name.empty() ? "PowerController.exe" : app_exe_name);
        const std::string safe_dir = htmlEscapeText(exe_dir);
        return "data:text/html;charset=utf-8,"
               "<html><body style=\"background:#eee6d8;color:#2c2217;font-family:sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;margin:0;padding:20px;text-align:center;\">"
               "<div style=\"background:#fbf7f0;border:1px solid #d3c5b0;padding:28px;border-radius:10px;box-shadow:0 8px 20px rgba(44,34,23,0.1);max-width:480px;\">"
               "<h2 style=\"color:#1d4ed8;margin-top:0;\">PowerController v3.0 UI Asset Missing</h2>"
               "<p style=\"color:#6c5942;font-size:14px;line-height:1.5;\">Could not locate <b>dist/index.html</b> next to <code>" + safe_exe + "</code>.</p>"
               "<p style=\"color:#2c2217;font-size:13px;background:#f3ebde;border:1px solid #d3c5b0;padding:12px;border-radius:8px;margin:16px 0;\">Please ensure the <code>dist/</code> folder is located in the same directory as the executable, or run <code>npm run build</code>.</p>"
               "<p style=\"color:#6c5942;font-size:12px;margin:0;\">Executable Directory: " + safe_dir + "</p>"
               "</div></body></html>";
    }

    std::filesystem::path abs_path = std::filesystem::weakly_canonical(candidate, ec);
    const std::filesystem::path& chosen = ec ? candidate : abs_path;
#ifdef _WIN32
    std::string p = fsPathToUtf8(chosen);
    std::replace(p.begin(), p.end(), '\\', '/');
#else
    std::string p = chosen.generic_string();
#endif
    if (!p.empty() && p[0] != '/') {
        return "file:///" + p;
    }
    return "file://" + p;
}

void Win32WebView2Host::showRuleNotificationModal30s(
    const std::string& rule_name,
    const std::string& action_mode,
    int countdown_seconds,
    bool allow_cancel_shutdown
) {
#ifdef _WIN32
    std::thread([rule_name, action_mode, countdown_seconds, allow_cancel_shutdown]() {
        HINSTANCE hInst = GetModuleHandleW(nullptr);
        WNDCLASSW wc{};
        wc.lpfnWndProc = RuleModalWndProc;
        wc.hInstance = hInst;
        wc.lpszClassName = L"PCR3RuleNotify30sClass";
        wc.hbrBackground = reinterpret_cast<HBRUSH>(COLOR_WINDOW + 1);
        RegisterClassW(&wc);

        auto* st = new RuleModalState{
            countdown_seconds > 0 ? countdown_seconds : 30,
            toWide(rule_name),
            toWide(action_mode),
            allow_cancel_shutdown
        };
        int sw = GetSystemMetrics(SM_CXSCREEN);
        int sh = GetSystemMetrics(SM_CYSCREEN);
        HWND hwnd = CreateWindowExW(
            WS_EX_TOPMOST | WS_EX_TOOLWINDOW,
            wc.lpszClassName,
            L"PowerController v3.0 — Network Rule Alert",
            WS_OVERLAPPED | WS_CAPTION | WS_SYSMENU,
            (sw - 410) / 2, (sh - 220) / 2, 410, 220,
            nullptr, nullptr, hInst, st
        );
        if (!hwnd) {
            delete st;
            return;
        }
        ShowWindow(hwnd, SW_SHOW);
        UpdateWindow(hwnd);
        MSG msg;
        while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
            TranslateMessage(&msg);
            DispatchMessageW(&msg);
        }
    }).detach();
#else
    (void)rule_name;
    (void)action_mode;
    (void)countdown_seconds;
    (void)allow_cancel_shutdown;
#endif
}

Win32WebView2Host::Win32WebView2Host(
    WebHostConfig config,
    LicenseEngine& license,
    NetV3Transport& transport,
    NativeHardwareSuite& hardware
)
    : config_(std::move(config)),
      license_(license),
      transport_(transport),
      hardware_(hardware) {}

Win32WebView2Host::~Win32WebView2Host() = default;

void Win32WebView2Host::setCustomRpcHandler(CustomRpcCallback cb) {
    custom_rpc_cb_ = std::move(cb);
}

void Win32WebView2Host::setTrayActionHandler(TrayActionCallback cb) {
    std::lock_guard<std::mutex> lk(tray_mutex_);
    tray_action_cb_ = std::move(cb);
}

void Win32WebView2Host::updateTrayStatus(const TrayStatus& status) {
    {
        std::lock_guard<std::mutex> lk(tray_mutex_);
        tray_status_ = status;
    }
#ifdef _WIN32
    HWND hwnd = reinterpret_cast<HWND>(active_hwnd_);
    if (hwnd && IsWindow(hwnd)) {
        PostMessageW(hwnd, WM_UPDATE_TRAY_STATUS, 0, 0);
    }
#endif
}

TrayStatus Win32WebView2Host::trayStatusSnapshot() const {
    std::lock_guard<std::mutex> lk(tray_mutex_);
    return tray_status_;
}

void Win32WebView2Host::dispatchTrayAction(const TrayActionEvent& ev) {
    TrayActionCallback cb;
    {
        std::lock_guard<std::mutex> lk(tray_mutex_);
        cb = tray_action_cb_;
    }
    if (cb) {
        cb(ev);
    }
}

void Win32WebView2Host::showTrayNotification(const std::string& title, const std::string& message, bool is_warning) {
#ifdef _WIN32
    HWND hwnd = reinterpret_cast<HWND>(active_hwnd_);
    if (!hwnd || !IsWindow(hwnd)) {
        return;
    }
    auto* payload = new TrayBalloonPayload{toWide(title), toWide(message), is_warning};
    if (!PostMessageW(hwnd, WM_SHOW_TRAY_BALLOON, 0, reinterpret_cast<LPARAM>(payload))) {
        delete payload;
    }
#else
    (void)title;
    (void)message;
    (void)is_warning;
#endif
}

bool Win32WebView2Host::isWindowVisible() const {
#ifdef _WIN32
    HWND hwnd = reinterpret_cast<HWND>(active_hwnd_);
    return hwnd && IsWindow(hwnd) && ::IsWindowVisible(hwnd) != FALSE && ::IsIconic(hwnd) == FALSE;
#else
    return false;
#endif
}

void Win32WebView2Host::setMinimizeToTray(bool enabled) {
    config_.minimize_to_tray = enabled;
}

void Win32WebView2Host::setAlwaysOnTop(bool /*enabled*/) {
    // Always-on-Top pinning feature is intentionally disabled across v3.0.1+.
    config_.always_on_top = false;
#ifdef _WIN32
    if (active_hwnd_) {
        HWND hwnd = reinterpret_cast<HWND>(active_hwnd_);
        SetWindowPos(
            hwnd,
            HWND_NOTOPMOST,
            0, 0, 0, 0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE
        );
    }
#endif
}

bool Win32WebView2Host::getAutoStartEnabled(const std::string& reg_value_name) {
#ifdef _WIN32
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(HKEY_CURRENT_USER, L"Software\\Microsoft\\Windows\\CurrentVersion\\Run", 0, KEY_READ, &hKey) != ERROR_SUCCESS) {
        return false;
    }
    std::wstring wname = toWide(reg_value_name.empty() ? "PowerController" : reg_value_name);
    DWORD type = 0;
    DWORD cbData = 0;
    LONG rc = RegQueryValueExW(hKey, wname.c_str(), nullptr, &type, nullptr, &cbData);
    RegCloseKey(hKey);
    return (rc == ERROR_SUCCESS && (type == REG_SZ || type == REG_EXPAND_SZ) && cbData > sizeof(wchar_t));
#else
    (void)reg_value_name;
    return false;
#endif
}

bool Win32WebView2Host::setAutoStartEnabled(const std::string& reg_value_name, bool enabled, bool start_in_tray) {
#ifdef _WIN32
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(
            HKEY_CURRENT_USER,
            L"Software\\Microsoft\\Windows\\CurrentVersion\\Run",
            0,
            KEY_SET_VALUE | KEY_READ,
            &hKey) != ERROR_SUCCESS) {
        return false;
    }
    std::wstring wname = toWide(reg_value_name.empty() ? "PowerController" : reg_value_name);
    if (!enabled) {
        LONG rc = RegDeleteValueW(hKey, wname.c_str());
        RegCloseKey(hKey);
        return (rc == ERROR_SUCCESS || rc == ERROR_FILE_NOT_FOUND);
    }
    wchar_t exeBuf[MAX_PATH]{};
    DWORD n = GetModuleFileNameW(nullptr, exeBuf, MAX_PATH);
    if (n == 0 || n >= MAX_PATH) {
        RegCloseKey(hKey);
        return false;
    }
    std::wstring cmd = L"\"";
    cmd += exeBuf;
    cmd += L"\" --startup";
    if (start_in_tray) {
        cmd += L" --tray";
    }
    DWORD bytes = static_cast<DWORD>((cmd.size() + 1) * sizeof(wchar_t));
    LONG rc = RegSetValueExW(hKey, wname.c_str(), 0, REG_SZ, reinterpret_cast<const BYTE*>(cmd.c_str()), bytes);
    RegCloseKey(hKey);
    return rc == ERROR_SUCCESS;
#else
    (void)reg_value_name;
    (void)enabled;
    (void)start_in_tray;
    return false;
#endif
}

// SystemTelemetrySnapshot & collectSystemTelemetry() live in system_telemetry.cpp.


// Win32WebView2Host::handleWebRpcMessage lives in webview2_rpc_router.cpp.


void Win32WebView2Host::postEventToWebView(const std::string& event_json) {
#ifdef _WIN32
    HWND hwnd = reinterpret_cast<HWND>(active_hwnd_);
    if (!hwnd || !IsWindow(hwnd) || event_json.empty()) {
        return;
    }
    auto* heap_payload = new std::string(event_json);
    if (!PostMessageW(hwnd, WM_POST_WEB_EVENT, 0, reinterpret_cast<LPARAM>(heap_payload))) {
        delete heap_payload;
    }
#else
    (void)event_json;
#endif
}

void Win32WebView2Host::triggerUpdateCheck(bool manual_from_tray) {
#ifdef _WIN32
    if (update_check_in_progress_.exchange(true)) {
        return;
    }
    HWND hwnd = reinterpret_cast<HWND>(active_hwnd_);
    if (!hwnd || !IsWindow(hwnd)) {
        update_check_in_progress_.store(false);
        return;
    }

    const std::string ver = config_.app_version;
    const std::string prefix = installerPrefix();
    const std::string title = config_.app_title;
    const AppRole role = config_.role;
    const bool ko = isTrayKoreanLang(trayStatusSnapshot());

    std::thread([this, manual_from_tray, hwnd, ver, prefix, title, role, ko]() {
        struct CheckGuard {
            std::atomic<bool>& flag;
            ~CheckGuard() { flag.store(false); }
        } guard{update_check_in_progress_};

        auto rel = SelfUpdater::checkLatestRelease("AhBiYout-all", "PowerController", ver, prefix);
        if (!IsWindow(hwnd)) {
            return;
        }

        if (!rel.ok) {
            if (manual_from_tray) {
                showTrayNotification(
                    title,
                    ko ? ("업데이트 확인 실패: " + (rel.error_message.empty() ? std::string("네트워크 또는 GitHub 연결 상태를 확인하세요.") : rel.error_message))
                       : ("Update check failed: " + (rel.error_message.empty() ? std::string("please check network or GitHub access.") : rel.error_message)),
                    true
                );
            }
            return;
        }

        if (!rel.update_available) {
            if (manual_from_tray) {
                showTrayNotification(
                    title,
                    ko ? ("현재 최신 버전입니다 (v" + ver + ").")
                       : ("You are already on the latest version (v" + ver + ")."),
                    false
                );
            }
            return;
        }

        std::ostringstream oss;
        oss << "{\"event\": \"auto_update_available\", "
            << "\"open_confirm\": true, "
            << "\"role\": \"" << (role == AppRole::NetworkScheduler ? "scheduler" : "client") << "\", "
            << "\"current_version\": \"" << jsonEscape(rel.current_version) << "\", "
            << "\"latest_tag\": \"" << jsonEscape(rel.latest_tag) << "\", "
            << "\"release_name\": \"" << jsonEscape(rel.release_name) << "\", "
            << "\"published_at\": \"" << jsonEscape(rel.published_at) << "\", "
            << "\"html_url\": \"" << jsonEscape(rel.html_url) << "\", "
            << "\"download_url\": \"" << jsonEscape(rel.download_url) << "\", "
            << "\"installer_filename\": \"" << jsonEscape(rel.installer_filename) << "\", "
            << "\"expected_sha256\": \"" << jsonEscape(rel.expected_sha256) << "\", "
            << "\"body\": \"" << jsonEscape(rel.body) << "\"}";

        {
            std::lock_guard<std::mutex> lk(update_cache_mutex_);
            cached_update_event_json_ = oss.str();
        }

        if (manual_from_tray) {
            if (webview_ready_.load()) {
                PostMessageW(hwnd, WM_TRAY_UPDATE_EVENT, 0, 0);
            } else {
                auto* heap_rel = new ReleaseManifest(std::move(rel));
                const WPARAM role_flag = (role == AppRole::NetworkScheduler) ? 1 : 0;
                if (!PostMessageW(hwnd, WM_FALLBACK_UPDATE_PROMPT, role_flag, reinterpret_cast<LPARAM>(heap_rel))) {
                    delete heap_rel;
                }
            }
        } else if (!isWindowVisible() || !webview_ready_.load()) {
            showTrayNotification(
                title,
                ko ? ("새 버전(" + rel.latest_tag + ")이 출시되었습니다. 알림 또는 트레이 메뉴를 눌러 확인 후 셀프 업데이트를 진행하세요.")
                   : ("New version (" + rel.latest_tag + ") is available. Click this notification to review and confirm self-update."),
                false
            );
        }
    }).detach();
#else
    (void)manual_from_tray;
#endif
}

int Win32WebView2Host::runDesktopAppLoop() {
#ifdef _WIN32
    CoInitializeEx(nullptr, COINIT_APARTMENTTHREADED);
    HINSTANCE hInst = GetModuleHandleW(nullptr);

    MainWindowContext ctx;
    ctx.host = this;
    ctx.license = &license_;
    ctx.transport = &transport_;
    ctx.role = config_.role;
    ctx.app_title = config_.app_title;
    ctx.target_uri = resolveUiTargetUri(config_.ui_url, relaunchExeName());
    ctx.min_width = config_.min_width > 0
        ? config_.min_width
        : (config_.role == AppRole::NetworkScheduler ? 1024 : 760);
    ctx.min_height = config_.min_height > 0
        ? config_.min_height
        : (config_.role == AppRole::NetworkScheduler ? 680 : 560);
    ctx.minimize_to_tray = config_.minimize_to_tray;

    HICON app_icon = nullptr;
    bool custom_icon_loaded = false;
    {
        std::string exe_dir = executableDirectory();
        if (!exe_dir.empty()) {
            std::filesystem::path ico_path = fsPathFromUtf8(exe_dir) / L"PowerController.ico";
            std::error_code ec;
            if (std::filesystem::exists(ico_path, ec)) {
                app_icon = reinterpret_cast<HICON>(LoadImageW(
                    nullptr, ico_path.c_str(), IMAGE_ICON, 0, 0, LR_LOADFROMFILE | LR_DEFAULTSIZE
                ));
                if (app_icon) custom_icon_loaded = true;
            }
        }
        if (!app_icon) {
            app_icon = LoadIconW(nullptr, IDI_APPLICATION);
        }
    }

    HBRUSH bg_brush = CreateSolidBrush(RGB(238, 230, 216));
    WNDCLASSEXW wc{};
    wc.cbSize = sizeof(wc);
    wc.hInstance = hInst;
    wc.lpszClassName = (config_.role == AppRole::NetworkScheduler)
        ? L"PowerNetworkSchedulerV3HybridWnd"
        : L"PowerControllerV3HybridWnd";
    wc.hIcon = app_icon;
    wc.hIconSm = app_icon;
    wc.hCursor = LoadCursorW(nullptr, IDC_ARROW);
    wc.hbrBackground = bg_brush;
    wc.lpfnWndProc = [](HWND hwnd, UINT msg, WPARAM wp, LPARAM lp) -> LRESULT {
        auto* c = reinterpret_cast<MainWindowContext*>(GetWindowLongPtrW(hwnd, GWLP_USERDATA));
        switch (msg) {
            case WM_CREATE: {
                auto* cs = reinterpret_cast<CREATESTRUCTW*>(lp);
                c = reinterpret_cast<MainWindowContext*>(cs->lpCreateParams);
                SetWindowLongPtrW(hwnd, GWLP_USERDATA, reinterpret_cast<LONG_PTR>(c));
                return 0;
            }
            case WM_SYSCOMMAND:
                if ((wp & 0xFFF0) == SC_MINIMIZE && c && c->host && c->host->isMinimizeToTray()) {
                    ShowWindow(hwnd, SW_HIDE);
                    return 0;
                }
                break;
            case WM_GETMINMAXINFO:
                if (c) {
                    auto* mmi = reinterpret_cast<MINMAXINFO*>(lp);
                    mmi->ptMinTrackSize.x = std::max(480, c->min_width);
                    mmi->ptMinTrackSize.y = std::max(400, c->min_height);
                    return 0;
                }
                break;
            case WM_SIZE:
                if (c) {
#if PC_HAS_WEBVIEW2_HEADER
                    if (c->wv_state.controller) {
                        RECT rc{};
                        GetClientRect(hwnd, &rc);
                        c->wv_state.controller->put_Bounds(rc);
                    }
#endif
                    if (c->fallback_label) {
                        RECT rc{};
                        GetClientRect(hwnd, &rc);
                        MoveWindow(c->fallback_label, 24, 24,
                                   std::max<LONG>(100, rc.right - 48),
                                   std::max<LONG>(80, rc.bottom - 48), TRUE);
                    }
                }
                return 0;
            case WM_WEBVIEW2_FALLBACK:
                renderFallbackLabel(hwnd, c);
                return 0;
            case WM_SELF_UPDATE_EXIT:
                if (c) {
                    c->exit_requested = true;
                    SetTimer(hwnd, ID_SELF_UPDATE_EXIT_TIMER, 450, nullptr);
                }
                return 0;
            case WM_TIMER:
                if (wp == ID_SELF_UPDATE_EXIT_TIMER && c) {
                    KillTimer(hwnd, ID_SELF_UPDATE_EXIT_TIMER);
                    c->exit_requested = true;
                    DestroyWindow(hwnd);
                } else if (wp == ID_AUTO_UPDATE_TIMER && c && c->host && c->host->isAutoUpdateCheckEnabled()) {
                    c->host->triggerUpdateCheck(false);
                }
                return 0;
            case WM_POST_WEB_EVENT: {
                auto* payload_ptr = reinterpret_cast<std::string*>(lp);
                std::unique_ptr<std::string> payload(payload_ptr);
#if PC_HAS_WEBVIEW2_HEADER
                if (payload && c && !c->wv_state.window_destroyed.load() && c->wv_state.webview) {
                    std::wstring wjson = toWide(*payload);
                    c->wv_state.webview->PostWebMessageAsJson(wjson.c_str());
                }
#else
                (void)payload;
#endif
                return 0;
            }
            case WM_UPDATE_TRAY_STATUS: {
                if (c && c->host) {
                    TrayStatus st = c->host->trayStatusSnapshot();
                    std::wstring tip = buildTrayHeaderOrTipText(c->role, c->app_title, st);
                    NOTIFYICONDATAW nid{};
                    nid.cbSize = sizeof(nid);
                    nid.hWnd = hwnd;
                    nid.uID = 1001;
                    nid.uFlags = NIF_TIP;
                    wcsncpy_s(nid.szTip, tip.c_str(), _TRUNCATE);
                    Shell_NotifyIconW(NIM_MODIFY, &nid);
                }
                return 0;
            }
            case WM_SHOW_TRAY_BALLOON: {
                auto* payload = reinterpret_cast<TrayBalloonPayload*>(lp);
                if (payload) {
                    std::unique_ptr<TrayBalloonPayload> p(payload);
                    NOTIFYICONDATAW nid{};
                    nid.cbSize = sizeof(nid);
                    nid.hWnd = hwnd;
                    nid.uID = 1001;
                    nid.uFlags = NIF_INFO;
                    wcsncpy_s(nid.szInfoTitle, p->title.c_str(), _TRUNCATE);
                    wcsncpy_s(nid.szInfo, p->message.c_str(), _TRUNCATE);
                    nid.dwInfoFlags = p->is_warning ? NIIF_WARNING : NIIF_INFO;
                    Shell_NotifyIconW(NIM_MODIFY, &nid);
                }
                return 0;
            }
            case WM_FALLBACK_UPDATE_PROMPT: {
                auto* rel_ptr = reinterpret_cast<ReleaseManifest*>(lp);
                if (rel_ptr && c && c->host) {
                    std::unique_ptr<ReleaseManifest> rel(rel_ptr);
                    if (SelfUpdater::promptWin32UserConfirmation(
                            hwnd,
                            rel->current_version,
                            rel->latest_tag,
                            rel->installer_filename,
                            rel->body)) {
                        const AppRole role = (wp != 0) ? AppRole::NetworkScheduler : AppRole::ClientAgent;
                        SelfUpdateRequest req;
                        req.tag_name = rel->latest_tag;
                        req.download_url = rel->download_url;
                        req.installer_filename = rel->installer_filename;
                        req.expected_sha256 = rel->expected_sha256;
                        req.asset_prefix = defaultInstallerPrefixForRole(role);
                        req.current_version = rel->current_version;
                        req.relaunch_app = defaultRelaunchExeForRole(role);
                        req.user_confirmed = true;
                        req.silent_install = true;
                        auto upd = SelfUpdater::performSelfUpdate(
                            req, writableDataPath("updates", defaultDataDirForRole(role)), hwnd
                        );
                        if (upd.restarted_to_installer) {
                            c->exit_requested = true;
                            DestroyWindow(hwnd);
                        } else if (!upd.user_declined) {
                            std::wstring errMsg = toWide(upd.message);
                            MessageBoxW(hwnd, errMsg.c_str(), L"PowerController Self-Update", MB_OK | MB_ICONWARNING);
                        }
                    }
                }
                return 0;
            }
            case WM_TRAY_UPDATE_EVENT: {
                if (c && c->host) {
                    if (IsIconic(hwnd)) {
                        ShowWindow(hwnd, SW_RESTORE);
                    } else {
                        ShowWindow(hwnd, SW_SHOW);
                    }
                    SetForegroundWindow(hwnd);
                    std::string cached;
                    {
                        std::lock_guard<std::mutex> lk(c->host->update_cache_mutex_);
                        cached = c->host->cached_update_event_json_;
                    }
                    if (!cached.empty()) {
                        c->host->postEventToWebView(cached);
                    }
                }
                return 0;
            }
            case WM_TRAY_CALLBACK:
                if (lp == NIN_BALLOONUSERCLICK) {
                    bool has_cached_update = false;
                    if (c && c->host) {
                        std::lock_guard<std::mutex> lk(c->host->update_cache_mutex_);
                        has_cached_update = !c->host->cached_update_event_json_.empty();
                    }
                    if (has_cached_update) {
                        PostMessageW(hwnd, WM_TRAY_UPDATE_EVENT, 0, 0);
                    } else {
                        if (IsIconic(hwnd)) {
                            ShowWindow(hwnd, SW_RESTORE);
                        } else {
                            ShowWindow(hwnd, SW_SHOW);
                        }
                        SetForegroundWindow(hwnd);
                    }
                } else if (lp == WM_LBUTTONDBLCLK || lp == WM_LBUTTONUP) {
                    if (IsIconic(hwnd)) {
                        ShowWindow(hwnd, SW_RESTORE);
                    } else {
                        ShowWindow(hwnd, SW_SHOW);
                    }
                    SetForegroundWindow(hwnd);
                } else if (lp == WM_RBUTTONUP || lp == WM_CONTEXTMENU) {
                    POINT pt{};
                    GetCursorPos(&pt);
                    HMENU menu = CreatePopupMenu();
                    TrayStatus st = (c && c->host) ? c->host->trayStatusSnapshot() : TrayStatus{};
                    const bool ko = isTrayKoreanLang(st);

                    std::wstring header_txt = buildTrayHeaderOrTipText(c ? c->role : AppRole::ClientAgent, c ? c->app_title : "PowerController", st);
                    AppendMenuW(menu, MF_STRING | MF_GRAYED, IDM_TRAY_STATUS, header_txt.c_str());
                    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);

                    if (c && c->role == AppRole::ClientAgent) {
                        HMENU sub_shutdown = CreatePopupMenu();
                        HMENU sub_restart = CreatePopupMenu();
                        for (int i = 0; i < 6; ++i) {
                            wchar_t buf[64]{};
                            _snwprintf(buf, 63, ko ? L"%d분 후 종료" : L"Shutdown in %d min", kQuickTimerPresetsSec[i] / 60);
                            AppendMenuW(sub_shutdown, MF_STRING, IDM_TRAY_SHUTDOWN_BASE + i + 1, buf);
                            _snwprintf(buf, 63, ko ? L"%d분 후 재시작" : L"Restart in %d min", kQuickTimerPresetsSec[i] / 60);
                            AppendMenuW(sub_restart, MF_STRING, IDM_TRAY_RESTART_BASE + i + 1, buf);
                        }
                        AppendMenuW(menu, MF_POPUP, reinterpret_cast<UINT_PTR>(sub_shutdown), ko ? L"빠른 예약 종료 ▶" : L"Quick Shutdown ▶");
                        AppendMenuW(menu, MF_POPUP, reinterpret_cast<UINT_PTR>(sub_restart), ko ? L"빠른 예약 재시작 ▶" : L"Quick Restart ▶");
                        AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);

                        if (st.timer_running) {
                            AppendMenuW(menu, MF_STRING, IDM_TRAY_PAUSE_RESUME, st.timer_paused ? (ko ? L"타이머 재개" : L"Resume Timer") : (ko ? L"타이머 일시정지" : L"Pause Timer"));
                            AppendMenuW(menu, MF_STRING, IDM_TRAY_CANCEL_TIMER, ko ? L"타이머 취소" : L"Cancel Timer");
                            AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
                        }

                        AppendMenuW(menu, MF_STRING, IDM_TRAY_LOCK_NOW, ko ? L"즉시 잠금 (Lock)" : L"Lock Workstation Now");
                        AppendMenuW(menu, MF_STRING, IDM_TRAY_SLEEP_NOW, ko ? L"즉시 절전 (Sleep)" : L"Sleep Now");
                        AppendMenuW(menu, MF_STRING, IDM_TRAY_SHUTDOWN_NOW, ko ? L"즉시 PC 종료" : L"Shutdown PC Now");
                        AppendMenuW(menu, MF_STRING, IDM_TRAY_RESTART_NOW, ko ? L"즉시 PC 재시작" : L"Restart PC Now");
                        AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
                    }

                    AppendMenuW(menu, MF_STRING, IDM_TRAY_CHECK_UPDATE, ko ? L"업데이트 확인 / 셀프 업데이트" : L"Check for Updates / Self-Update");
                    AppendMenuW(menu, MF_STRING, IDM_TRAY_OPEN, ko ? L"제어 창 열기" : L"Open Control Window");
                    AppendMenuW(menu, MF_STRING, IDM_TRAY_HIDE, ko ? L"트레이로 최소화" : L"Minimize to Tray");
                    AppendMenuW(menu, MF_SEPARATOR, 0, nullptr);
                    AppendMenuW(menu, MF_STRING, IDM_TRAY_EXIT, ko ? L"서비스 종료 (Exit)" : L"Exit Commercial Service");

                    SetForegroundWindow(hwnd);
                    SetMenuDefaultItem(menu, IDM_TRAY_OPEN, FALSE);
                    TrackPopupMenu(menu, TPM_BOTTOMALIGN | TPM_LEFTALIGN | TPM_RIGHTBUTTON, pt.x, pt.y, 0, hwnd, nullptr);
                    PostMessageW(hwnd, WM_NULL, 0, 0); // KB135788 menu dismissal fix
                    DestroyMenu(menu);
                }
                return 0;
            case WM_COMMAND: {
                UINT id = LOWORD(wp);
                if (id == IDM_TRAY_OPEN) {
                    if (IsIconic(hwnd)) {
                        ShowWindow(hwnd, SW_RESTORE);
                    } else {
                        ShowWindow(hwnd, SW_SHOW);
                    }
                    SetForegroundWindow(hwnd);
                } else if (id == IDM_TRAY_CHECK_UPDATE && c && c->host) {
                    c->host->triggerUpdateCheck(true);
                } else if (id == IDM_TRAY_HIDE) {
                    ShowWindow(hwnd, SW_HIDE);
                } else if (id == IDM_TRAY_EXIT && c) {
                    c->exit_requested = true;
                    DestroyWindow(hwnd);
                } else if (id == IDM_TRAY_PAUSE_RESUME && c && c->host) {
                    c->host->dispatchTrayAction({ "toggle_pause", "", 0 });
                } else if (id == IDM_TRAY_CANCEL_TIMER && c && c->host) {
                    c->host->dispatchTrayAction({ "cancel_timer", "", 0 });
                } else if (id == IDM_TRAY_LOCK_NOW && c && c->host) {
                    c->host->dispatchTrayAction({ "lock", "lock", 0 });
                } else if (id == IDM_TRAY_SLEEP_NOW && c && c->host) {
                    c->host->dispatchTrayAction({ "immediate_power", "sleep", 0 });
                } else if (id == IDM_TRAY_SHUTDOWN_NOW && c && c->host) {
                    TrayStatus st = c->host->trayStatusSnapshot();
                    bool ko = isTrayKoreanLang(st);
                    HWND owner = IsWindowVisible(hwnd) ? hwnd : nullptr;
                    UINT mb_flags = MB_YESNO | MB_ICONWARNING | MB_SETFOREGROUND | (owner ? 0U : MB_TOPMOST);
                    if (MessageBoxW(owner, ko ? L"정말로 지금 PC를 종료하시겠습니까?" : L"Are you sure you want to shutdown now?", ko ? L"종료 확인" : L"Confirm Shutdown", mb_flags) == IDYES) {
                        c->host->dispatchTrayAction({ "immediate_power", "shutdown", 0 });
                    }
                } else if (id == IDM_TRAY_RESTART_NOW && c && c->host) {
                    TrayStatus st = c->host->trayStatusSnapshot();
                    bool ko = isTrayKoreanLang(st);
                    HWND owner = IsWindowVisible(hwnd) ? hwnd : nullptr;
                    UINT mb_flags = MB_YESNO | MB_ICONWARNING | MB_SETFOREGROUND | (owner ? 0U : MB_TOPMOST);
                    if (MessageBoxW(owner, ko ? L"정말로 지금 PC를 재시작하시겠습니까?" : L"Are you sure you want to restart now?", ko ? L"재시작 확인" : L"Confirm Restart", mb_flags) == IDYES) {
                        c->host->dispatchTrayAction({ "immediate_power", "reboot", 0 });
                    }
                } else if (id >= IDM_TRAY_SHUTDOWN_BASE + 1 && id <= IDM_TRAY_SHUTDOWN_BASE + 6 && c && c->host) {
                    int idx = static_cast<int>(id - IDM_TRAY_SHUTDOWN_BASE - 1);
                    int sec = kQuickTimerPresetsSec[idx];
                    c->host->dispatchTrayAction({ "quick_timer", "shutdown", sec });
                } else if (id >= IDM_TRAY_RESTART_BASE + 1 && id <= IDM_TRAY_RESTART_BASE + 6 && c && c->host) {
                    int idx = static_cast<int>(id - IDM_TRAY_RESTART_BASE - 1);
                    int sec = kQuickTimerPresetsSec[idx];
                    c->host->dispatchTrayAction({ "quick_timer", "reboot", sec });
                }
                return 0;
            }
            case WM_CLOSE:
                if (c && !c->exit_requested && c->host && c->host->isMinimizeToTray()) {
                    ShowWindow(hwnd, SW_HIDE);
                    return 0;
                }
                DestroyWindow(hwnd);
                return 0;
            case WM_DESTROY:
                KillTimer(hwnd, ID_AUTO_UPDATE_TIMER);
#if PC_HAS_WEBVIEW2_HEADER
                if (c) {
                    c->wv_state.window_destroyed.store(true);
                    if (c->wv_state.webview) {
                        c->wv_state.webview->Release();
                        c->wv_state.webview = nullptr;
                    }
                    if (c->wv_state.controller) {
                        c->wv_state.controller->Close();
                        c->wv_state.controller->Release();
                        c->wv_state.controller = nullptr;
                    }
                }
#endif
                PostQuitMessage(0);
                return 0;
        }
        return DefWindowProcW(hwnd, msg, wp, lp);
    };
    RegisterClassExW(&wc);

    const int default_w = (config_.role == AppRole::NetworkScheduler) ? 1280 : 860;
    const int default_h = (config_.role == AppRole::NetworkScheduler) ? 820 : 630;
    int init_w = (config_.initial_width > 0) ? config_.initial_width : default_w;
    int init_h = (config_.initial_height > 0) ? config_.initial_height : default_h;
    int init_x = CW_USEDEFAULT;
    int init_y = CW_USEDEFAULT;

    RECT wa{};
    if (SystemParametersInfoW(SPI_GETWORKAREA, 0, &wa, 0)) {
        const int wa_w = std::max<int>(640, wa.right - wa.left);
        const int wa_h = std::max<int>(480, wa.bottom - wa.top);
        init_w = std::min(init_w, wa_w - 24);
        init_h = std::min(init_h, wa_h - 24);
        init_x = wa.left + std::max<int>(0, (wa_w - init_w) / 2);
        init_y = wa.top + std::max<int>(0, (wa_h - init_h) / 2);
    }

    std::wstring wTitle = toWide(config_.app_title);
    HWND hwnd = CreateWindowExW(
        0, wc.lpszClassName, wTitle.c_str(),
        WS_OVERLAPPEDWINDOW,
        init_x, init_y, init_w, init_h,
        nullptr, nullptr, hInst, &ctx
    );
    if (!hwnd) {
        UnregisterClassW(wc.lpszClassName, hInst);
        if (bg_brush) DeleteObject(bg_brush);
        if (custom_icon_loaded && app_icon) DestroyIcon(app_icon);
        CoUninitialize();
        return 1;
    }
    active_hwnd_ = hwnd;

    NOTIFYICONDATAW nid{};
    nid.cbSize = sizeof(nid);
    nid.hWnd = hwnd;
    nid.uID = 1001;
    nid.uFlags = NIF_ICON | NIF_TIP | NIF_MESSAGE;
    nid.uCallbackMessage = WM_TRAY_CALLBACK;
    nid.hIcon = app_icon ? app_icon : LoadIconW(nullptr, IDI_APPLICATION);
    wcsncpy_s(nid.szTip, wTitle.c_str(), _TRUNCATE);
    Shell_NotifyIconW(NIM_ADD, &nid);

    bool webview_attached = false;

#if PC_HAS_WEBVIEW2_HEADER
    std::string exe_dir = executableDirectory();
    HMODULE wv2 = nullptr;
    if (!exe_dir.empty()) {
        std::filesystem::path loader = fsPathFromUtf8(exe_dir) / L"WebView2Loader.dll";
        wv2 = LoadLibraryW(loader.c_str());
    }
    if (!wv2) {
        wv2 = LoadLibraryW(L"WebView2Loader.dll");
    }
    if (wv2) {
        using FnCreateEnv = HRESULT(__stdcall*)(
            PCWSTR,
            PCWSTR,
            ICoreWebView2EnvironmentOptions*,
            ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler*
        );
        auto fnCreate = reinterpret_cast<FnCreateEnv>(
            GetProcAddress(wv2, "CreateCoreWebView2EnvironmentWithOptions")
        );
        if (fnCreate) {
            ctx.wv_state.hwnd = hwnd;
            ctx.wv_state.host = this;
            ctx.wv_state.target_uri = toWide(ctx.target_uri);
            ctx.wv_state.virtual_host = toWide(virtualHostName());
            ctx.wv_state.role = config_.role;
            std::wstring user_data_folder = toWide(writableDataPath("WebView2Cache", dataDirName()));
            auto* env_handler = new EnvCompletedHandler(&ctx.wv_state);
            HRESULT hr = fnCreate(nullptr, user_data_folder.c_str(), nullptr, env_handler);
            env_handler->Release();
            if (SUCCEEDED(hr)) {
                webview_attached = true;
            }
        }
    }
#endif

    if (!webview_attached) {
        renderFallbackLabel(hwnd, &ctx);
        // When WebView2 Runtime is unavailable, check updates in background and ask user via Win32 confirmation dialog
        const std::string ver = config_.app_version;
        const std::string prefix = installerPrefix();
        const WPARAM role_flag = (config_.role == AppRole::NetworkScheduler) ? 1 : 0;
        std::thread([hwnd, ver, prefix, role_flag]() {
            auto rel = SelfUpdater::checkLatestRelease("AhBiYout-all", "PowerController", ver, prefix);
            if (rel.ok && rel.update_available && IsWindow(hwnd)) {
                auto* heap_rel = new ReleaseManifest(std::move(rel));
                if (!PostMessageW(hwnd, WM_FALLBACK_UPDATE_PROMPT, role_flag, reinterpret_cast<LPARAM>(heap_rel))) {
                    delete heap_rel;
                }
            }
        }).detach();
    }

    // Periodic background release detection (never downloads/installs without explicit user confirmation)
    SetTimer(hwnd, ID_AUTO_UPDATE_TIMER, 6 * 60 * 60 * 1000, nullptr);

    ShowWindow(hwnd, config_.start_minimized_to_tray ? SW_HIDE : SW_SHOW);
    UpdateWindow(hwnd);
    if (config_.start_minimized_to_tray) {
        const bool ko = isTrayKoreanLang(trayStatusSnapshot());
        showTrayNotification(
            config_.app_title,
            ko ? "서비스가 시스템 트레이에서 실행 중입니다. 아이콘을 더블클릭하여 제어 창을 열 수 있습니다."
               : "Service is running in system tray. Double-click the tray icon to open.",
            false
        );
        if (webview_attached && auto_update_check_enabled_.load()) {
            triggerUpdateCheck(false);
        }
    }

    MSG msg{};
    while (GetMessageW(&msg, nullptr, 0, 0) > 0) {
        TranslateMessage(&msg);
        DispatchMessageW(&msg);
    }

    active_hwnd_ = nullptr;
    Shell_NotifyIconW(NIM_DELETE, &nid);
    UnregisterClassW(wc.lpszClassName, hInst);
    if (bg_brush) DeleteObject(bg_brush);
    if (custom_icon_loaded && app_icon) DestroyIcon(app_icon);
    CoUninitialize();
    return static_cast<int>(msg.wParam);
#else
    return 0;
#endif
}

}  // namespace pc_v3
