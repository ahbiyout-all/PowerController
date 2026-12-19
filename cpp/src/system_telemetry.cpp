#include "pc_v3/system_telemetry.hpp"
#include "pc_v3/net_v3_transport.hpp"
#include "pc_v3/win32_webview2_host.hpp"

#include <algorithm>
#include <cctype>
#include <chrono>
#include <fstream>
#include <mutex>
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
#else
#include <sys/statvfs.h>
#endif

namespace pc_v3 {

#ifdef _WIN32
namespace {
std::wstring telemetryToWide(const std::string& utf8) {
    if (utf8.empty()) return L"";
    int n = MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), static_cast<int>(utf8.size()), nullptr, 0);
    if (n <= 0) return L"";
    std::wstring w(static_cast<size_t>(n), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), static_cast<int>(utf8.size()), w.data(), n);
    return w;
}
}  // namespace
#endif

SystemTelemetrySnapshot collectSystemTelemetry() {
    SystemTelemetrySnapshot snap;
    auto nic = NetV3Transport::detectPrimaryInterface();
    snap.network_online = (!nic.ip.empty() && nic.ip != "127.0.0.1");

#ifdef _WIN32
    static std::mutex cpu_mtx;
    static bool cpu_primed = false;
    static uint64_t prev_idle = 0, prev_kernel = 0, prev_user = 0;

    auto readWinCpu = [](uint64_t& idle, uint64_t& kernel, uint64_t& user) -> bool {
        FILETIME ft_idle{}, ft_kernel{}, ft_user{};
        if (!GetSystemTimes(&ft_idle, &ft_kernel, &ft_user)) return false;
        auto toU64 = [](const FILETIME& ft) -> uint64_t {
            return (static_cast<uint64_t>(ft.dwHighDateTime) << 32) | static_cast<uint64_t>(ft.dwLowDateTime);
        };
        idle = toU64(ft_idle);
        kernel = toU64(ft_kernel);
        user = toU64(ft_user);
        return true;
    };

    {
        std::lock_guard<std::mutex> lk(cpu_mtx);
        uint64_t idle = 0, kernel = 0, user = 0;
        if (!cpu_primed) {
            if (readWinCpu(prev_idle, prev_kernel, prev_user)) {
                cpu_primed = true;
                std::this_thread::sleep_for(std::chrono::milliseconds(40));
            }
        }
        if (cpu_primed && readWinCpu(idle, kernel, user)) {
            uint64_t didle = (idle >= prev_idle) ? (idle - prev_idle) : 0;
            uint64_t dkernel = (kernel >= prev_kernel) ? (kernel - prev_kernel) : 0;
            uint64_t duser = (user >= prev_user) ? (user - prev_user) : 0;
            uint64_t dtotal = dkernel + duser;
            if (dtotal > 0 && dtotal >= didle) {
                double busy = static_cast<double>(dtotal - didle);
                snap.cpu_pct = std::clamp(static_cast<int>((busy * 100.0 / static_cast<double>(dtotal)) + 0.5), 0, 100);
            }
            prev_idle = idle;
            prev_kernel = kernel;
            prev_user = user;
        }
    }

    MEMORYSTATUSEX ms{};
    ms.dwLength = sizeof(ms);
    if (GlobalMemoryStatusEx(&ms)) {
        snap.mem_total = ms.ullTotalPhys;
        snap.mem_free = ms.ullAvailPhys;
        snap.mem_used = (snap.mem_total >= snap.mem_free) ? (snap.mem_total - snap.mem_free) : 0;
        snap.mem_pct = std::clamp(static_cast<int>(ms.dwMemoryLoad), 0, 100);
    }

    std::wstring disk_root = L"C:\\";
    std::string exe_dir = Win32WebView2Host::executableDirectory();
    if (exe_dir.size() >= 2 && exe_dir[1] == ':') {
        std::wstring wdrive = telemetryToWide(exe_dir.substr(0, 2) + "\\");
        if (!wdrive.empty()) disk_root = wdrive;
    }
    ULARGE_INTEGER avail_bytes{}, total_bytes{}, free_bytes{};
    if (GetDiskFreeSpaceExW(disk_root.c_str(), &avail_bytes, &total_bytes, &free_bytes)) {
        snap.disk_total = total_bytes.QuadPart;
        snap.disk_free = avail_bytes.QuadPart;
        snap.disk_used = (snap.disk_total >= snap.disk_free) ? (snap.disk_total - snap.disk_free) : 0;
        if (snap.disk_total > 0) {
            double pct = static_cast<double>(snap.disk_used) * 100.0 / static_cast<double>(snap.disk_total);
            snap.disk_pct = std::clamp(static_cast<int>(pct + 0.5), 0, 100);
        }
    }

    snap.uptime_sec = GetTickCount64() / 1000ULL;

    SYSTEM_POWER_STATUS sps{};
    if (GetSystemPowerStatus(&sps)) {
        bool no_system_battery = ((sps.BatteryFlag & 128) != 0) || (sps.BatteryFlag == 255);
        if (!no_system_battery && sps.BatteryLifePercent <= 100) {
            snap.has_battery = true;
            snap.battery_level = static_cast<int>(sps.BatteryLifePercent);
            snap.battery_charging = (sps.ACLineStatus == 1) || ((sps.BatteryFlag & 8) != 0);
            if ((sps.BatteryFlag & 8) != 0) {
                snap.battery_status = "Charging";
            } else if (sps.ACLineStatus == 1) {
                snap.battery_status = "AC Connected";
            } else {
                snap.battery_status = "Discharging";
            }
        } else {
            snap.has_battery = false;
            snap.battery_level = -1;
            snap.battery_charging = false;
            snap.battery_status = (sps.ACLineStatus == 1) ? "AC Power (No Battery)" : "No Battery";
        }
    }
#else
    static std::mutex cpu_mtx;
    static bool cpu_primed = false;
    static uint64_t prev_idle = 0, prev_total = 0;

    auto readLinuxCpu = [](uint64_t& idle_out, uint64_t& total_out) -> bool {
        std::ifstream f("/proc/stat");
        if (!f) return false;
        std::string label;
        uint64_t user = 0, nice = 0, sys = 0, idle = 0, iowait = 0, irq = 0, softirq = 0, steal = 0;
        if (!(f >> label >> user >> nice >> sys >> idle >> iowait >> irq >> softirq >> steal)) return false;
        if (label != "cpu") return false;
        idle_out = idle + iowait;
        total_out = user + nice + sys + idle + iowait + irq + softirq + steal;
        return true;
    };

    {
        std::lock_guard<std::mutex> lk(cpu_mtx);
        uint64_t idle = 0, total = 0;
        if (!cpu_primed) {
            if (readLinuxCpu(prev_idle, prev_total)) {
                cpu_primed = true;
                std::this_thread::sleep_for(std::chrono::milliseconds(30));
            }
        }
        if (cpu_primed && readLinuxCpu(idle, total)) {
            uint64_t didle = (idle >= prev_idle) ? (idle - prev_idle) : 0;
            uint64_t dtotal = (total >= prev_total) ? (total - prev_total) : 0;
            if (dtotal > 0 && dtotal >= didle) {
                double busy = static_cast<double>(dtotal - didle);
                snap.cpu_pct = std::clamp(static_cast<int>((busy * 100.0 / static_cast<double>(dtotal)) + 0.5), 0, 100);
            }
            prev_idle = idle;
            prev_total = total;
        }
    }

    {
        std::ifstream memf("/proc/meminfo");
        std::string key;
        uint64_t val_kb = 0;
        std::string unit;
        uint64_t mem_total_kb = 0, mem_avail_kb = 0, mem_free_kb = 0;
        while (memf >> key >> val_kb) {
            std::getline(memf, unit);
            if (key == "MemTotal:") mem_total_kb = val_kb;
            else if (key == "MemAvailable:") mem_avail_kb = val_kb;
            else if (key == "MemFree:") mem_free_kb = val_kb;
        }
        uint64_t avail_kb = (mem_avail_kb > 0) ? mem_avail_kb : mem_free_kb;
        snap.mem_total = mem_total_kb * 1024ULL;
        snap.mem_free = avail_kb * 1024ULL;
        snap.mem_used = (snap.mem_total >= snap.mem_free) ? (snap.mem_total - snap.mem_free) : 0;
        if (snap.mem_total > 0) {
            snap.mem_pct = std::clamp(static_cast<int>((static_cast<double>(snap.mem_used) * 100.0 / static_cast<double>(snap.mem_total)) + 0.5), 0, 100);
        }
    }

    {
        struct statvfs st{};
        if (statvfs("/", &st) == 0 && st.f_blocks > 0) {
            uint64_t bsize = st.f_frsize > 0 ? static_cast<uint64_t>(st.f_frsize) : static_cast<uint64_t>(st.f_bsize);
            snap.disk_total = static_cast<uint64_t>(st.f_blocks) * bsize;
            snap.disk_free = static_cast<uint64_t>(st.f_bavail) * bsize;
            snap.disk_used = (snap.disk_total >= snap.disk_free) ? (snap.disk_total - snap.disk_free) : 0;
            if (snap.disk_total > 0) {
                snap.disk_pct = std::clamp(static_cast<int>((static_cast<double>(snap.disk_used) * 100.0 / static_cast<double>(snap.disk_total)) + 0.5), 0, 100);
            }
        }
    }

    {
        std::ifstream upf("/proc/uptime");
        double up_s = 0.0;
        if (upf >> up_s && up_s >= 0.0) {
            snap.uptime_sec = static_cast<uint64_t>(up_s);
        }
    }

    for (const char* bat_name : {"BAT0", "BAT1", "BATT", "BATC"}) {
        std::string cap_path = std::string("/sys/class/power_supply/") + bat_name + "/capacity";
        std::ifstream capf(cap_path);
        int cap = -1;
        if (capf >> cap && cap >= 0 && cap <= 100) {
            snap.has_battery = true;
            snap.battery_level = cap;
            std::string st_path = std::string("/sys/class/power_supply/") + bat_name + "/status";
            std::ifstream stf(st_path);
            std::string st_str;
            if (stf) std::getline(stf, st_str);
            while (!st_str.empty() && (st_str.back() == '\r' || st_str.back() == '\n' || st_str.back() == ' ')) {
                st_str.pop_back();
            }
            if (st_str.empty()) st_str = "Present";
            snap.battery_status = st_str;
            std::string low = st_str;
            std::transform(low.begin(), low.end(), low.begin(), [](unsigned char ch) { return static_cast<char>(std::tolower(ch)); });
            snap.battery_charging = (low == "charging" || low == "full");
            break;
        }
    }
#endif
    return snap;
}

}  // namespace pc_v3
