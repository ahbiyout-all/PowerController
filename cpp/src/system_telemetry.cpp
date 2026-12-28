#include "pc_v3/system_telemetry.hpp"
#include "pc_v3/net_v3_transport.hpp"
#include "pc_v3/win32_webview2_host.hpp"

#include <algorithm>
#include <cctype>
#include <chrono>
#include <filesystem>
#include <fstream>
#include <mutex>
#include <sstream>
#include <string>
#include <thread>
#include <unordered_set>
#include <vector>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <iphlpapi.h>
#include <tlhelp32.h>
#include <winioctl.h>
#pragma comment(lib, "iphlpapi.lib")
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

std::string telemetryToUtf8(const std::wstring& wide) {
    if (wide.empty()) return "";
    int n = WideCharToMultiByte(CP_UTF8, 0, wide.c_str(), static_cast<int>(wide.size()), nullptr, 0, nullptr, nullptr);
    if (n <= 0) return "";
    std::string out(static_cast<size_t>(n), '\0');
    WideCharToMultiByte(CP_UTF8, 0, wide.c_str(), static_cast<int>(wide.size()), out.data(), n, nullptr, nullptr);
    return out;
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

    {
        HANDLE hSnap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if (hSnap != INVALID_HANDLE_VALUE) {
            std::unordered_set<std::string> seen;
            PROCESSENTRY32W pe{};
            pe.dwSize = sizeof(pe);
            if (Process32FirstW(hSnap, &pe)) {
                do {
                    std::string proc_name = telemetryToUtf8(std::wstring(pe.szExeFile));
                    if (proc_name.empty() || proc_name.size() > 64) continue;
                    std::string low = proc_name;
                    std::transform(low.begin(), low.end(), low.begin(), [](unsigned char ch) { return static_cast<char>(std::tolower(ch)); });
                    if (seen.insert(low).second) {
                        snap.active_processes.push_back(proc_name);
                        if (snap.active_processes.size() >= 512) break;
                    }
                } while (Process32NextW(hSnap, &pe));
            }
            CloseHandle(hSnap);
        }
    }

    {
        static std::mutex io_mtx;
        static bool net_primed = false;
        static bool disk_primed = false;
        static uint64_t prev_net_bytes = 0;
        static uint64_t prev_disk_bytes = 0;
        static std::chrono::steady_clock::time_point prev_net_tp{};
        static std::chrono::steady_clock::time_point prev_disk_tp{};
        static double cached_net_kbps = -1.0;
        static double cached_disk_kbps = -1.0;

        std::lock_guard<std::mutex> lk(io_mtx);
        auto now_tp = std::chrono::steady_clock::now();

        ULONG if_sz = 0;
        if (GetIfTable(nullptr, &if_sz, FALSE) == ERROR_INSUFFICIENT_BUFFER && if_sz > 0 && if_sz <= 1048576) {
            std::vector<uint8_t> if_buf(if_sz);
            auto* tbl = reinterpret_cast<MIB_IFTABLE*>(if_buf.data());
            if (GetIfTable(tbl, &if_sz, FALSE) == NO_ERROR) {
                uint64_t cur_net = 0;
                for (DWORD i = 0; i < tbl->dwNumEntries; ++i) {
                    const auto& row = tbl->table[i];
                    if (row.dwType == MIB_IF_TYPE_LOOPBACK) continue;
                    cur_net += static_cast<uint64_t>(row.dwInOctets) + static_cast<uint64_t>(row.dwOutOctets);
                }
                if (!net_primed) {
                    prev_net_bytes = cur_net;
                    prev_net_tp = now_tp;
                    net_primed = true;
                    cached_net_kbps = 0.0;
                } else {
                    double dt = std::chrono::duration<double>(now_tp - prev_net_tp).count();
                    if (dt >= 0.2) {
                        uint64_t delta = (cur_net >= prev_net_bytes) ? (cur_net - prev_net_bytes) : 0;
                        cached_net_kbps = std::max(0.0, (static_cast<double>(delta) / 1024.0) / dt);
                        prev_net_bytes = cur_net;
                        prev_net_tp = now_tp;
                    }
                }
                snap.net_io_kbps = cached_net_kbps;
            }
        }

        HANDLE hDisk = CreateFileW(
            L"\\\\.\\PhysicalDrive0",
            0,
            FILE_SHARE_READ | FILE_SHARE_WRITE,
            nullptr,
            OPEN_EXISTING,
            0,
            nullptr
        );
        if (hDisk != INVALID_HANDLE_VALUE) {
            DISK_PERFORMANCE dp{};
            DWORD br = 0;
            if (DeviceIoControl(hDisk, IOCTL_DISK_PERFORMANCE, nullptr, 0, &dp, sizeof(dp), &br, nullptr)) {
                uint64_t cur_disk = static_cast<uint64_t>(dp.BytesRead.QuadPart) +
                                    static_cast<uint64_t>(dp.BytesWritten.QuadPart);
                if (!disk_primed) {
                    prev_disk_bytes = cur_disk;
                    prev_disk_tp = now_tp;
                    disk_primed = true;
                    cached_disk_kbps = 0.0;
                } else {
                    double dt = std::chrono::duration<double>(now_tp - prev_disk_tp).count();
                    if (dt >= 0.2) {
                        uint64_t delta = (cur_disk >= prev_disk_bytes) ? (cur_disk - prev_disk_bytes) : 0;
                        cached_disk_kbps = std::max(0.0, (static_cast<double>(delta) / 1024.0) / dt);
                        prev_disk_bytes = cur_disk;
                        prev_disk_tp = now_tp;
                    }
                }
                snap.disk_io_kbps = cached_disk_kbps;
            }
            CloseHandle(hDisk);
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

    {
        std::error_code proc_ec;
        std::unordered_set<std::string> seen;
        for (const auto& entry : std::filesystem::directory_iterator("/proc", proc_ec)) {
            if (proc_ec) break;
            std::string dir_name = entry.path().filename().string();
            if (dir_name.empty() || !std::all_of(dir_name.begin(), dir_name.end(), [](unsigned char ch) { return std::isdigit(ch) != 0; })) {
                continue;
            }
            std::ifstream commf(entry.path() / "comm");
            std::string comm;
            if (commf && std::getline(commf, comm)) {
                while (!comm.empty() && (comm.back() == '\r' || comm.back() == '\n' || comm.back() == ' ')) {
                    comm.pop_back();
                }
                if (comm.empty() || comm.size() > 64) continue;
                std::string low = comm;
                std::transform(low.begin(), low.end(), low.begin(), [](unsigned char ch) { return static_cast<char>(std::tolower(ch)); });
                if (seen.insert(low).second) {
                    snap.active_processes.push_back(comm);
                    if (snap.active_processes.size() >= 512) break;
                }
            }
        }
    }

    {
        static std::mutex io_mtx;
        static bool net_primed = false;
        static bool disk_primed = false;
        static uint64_t prev_net_bytes = 0;
        static uint64_t prev_disk_bytes = 0;
        static std::chrono::steady_clock::time_point prev_net_tp{};
        static std::chrono::steady_clock::time_point prev_disk_tp{};
        static double cached_net_kbps = -1.0;
        static double cached_disk_kbps = -1.0;

        auto isWholeDisk = [](const std::string& name) -> bool {
            if (name.rfind("sd", 0) == 0 || name.rfind("hd", 0) == 0 || name.rfind("vd", 0) == 0) {
                size_t p = (name.rfind("sd", 0) == 0 || name.rfind("hd", 0) == 0 || name.rfind("vd", 0) == 0) ? 2 : 0;
                return name.size() > p && std::all_of(name.begin() + static_cast<long>(p), name.end(), [](unsigned char c) { return std::isalpha(c) != 0; });
            }
            if (name.rfind("xvd", 0) == 0) {
                return name.size() > 3 && std::all_of(name.begin() + 3, name.end(), [](unsigned char c) { return std::isalpha(c) != 0; });
            }
            if (name.rfind("nvme", 0) == 0) {
                return name.find('p') == std::string::npos && name.find('n') != std::string::npos;
            }
            if (name.rfind("mmcblk", 0) == 0) {
                return name.find('p') == std::string::npos && name.size() > 6 && std::all_of(name.begin() + 6, name.end(), [](unsigned char c) { return std::isdigit(c) != 0; });
            }
            return false;
        };

        std::lock_guard<std::mutex> lk(io_mtx);
        auto now_tp = std::chrono::steady_clock::now();

        std::ifstream netf("/proc/net/dev");
        if (netf) {
            std::string line;
            std::getline(netf, line);
            std::getline(netf, line);
            uint64_t cur_net = 0;
            bool any_net = false;
            while (std::getline(netf, line)) {
                size_t colon = line.find(':');
                if (colon == std::string::npos) continue;
                std::string iface = line.substr(0, colon);
                while (!iface.empty() && std::isspace(static_cast<unsigned char>(iface.front()))) iface.erase(iface.begin());
                while (!iface.empty() && std::isspace(static_cast<unsigned char>(iface.back()))) iface.pop_back();
                if (iface == "lo" || iface.empty()) continue;
                std::istringstream iss(line.substr(colon + 1));
                uint64_t rx = 0, tx = 0, dummy = 0;
                if (iss >> rx >> dummy >> dummy >> dummy >> dummy >> dummy >> dummy >> dummy >> tx) {
                    cur_net += rx + tx;
                    any_net = true;
                }
            }
            if (any_net) {
                if (!net_primed) {
                    prev_net_bytes = cur_net;
                    prev_net_tp = now_tp;
                    net_primed = true;
                    cached_net_kbps = 0.0;
                } else {
                    double dt = std::chrono::duration<double>(now_tp - prev_net_tp).count();
                    if (dt >= 0.2) {
                        uint64_t delta = (cur_net >= prev_net_bytes) ? (cur_net - prev_net_bytes) : 0;
                        cached_net_kbps = std::max(0.0, (static_cast<double>(delta) / 1024.0) / dt);
                        prev_net_bytes = cur_net;
                        prev_net_tp = now_tp;
                    }
                }
                snap.net_io_kbps = cached_net_kbps;
            }
        }

        std::ifstream diskf("/proc/diskstats");
        if (diskf) {
            std::string line;
            uint64_t cur_sectors = 0;
            bool any_disk = false;
            while (std::getline(diskf, line)) {
                std::istringstream iss(line);
                uint64_t maj = 0, min = 0, rd_c = 0, rd_m = 0, rd_s = 0, rd_t = 0, wr_c = 0, wr_m = 0, wr_s = 0;
                std::string dev;
                if (iss >> maj >> min >> dev >> rd_c >> rd_m >> rd_s >> rd_t >> wr_c >> wr_m >> wr_s) {
                    if (!isWholeDisk(dev)) continue;
                    cur_sectors += rd_s + wr_s;
                    any_disk = true;
                }
            }
            if (any_disk) {
                uint64_t cur_disk = cur_sectors * 512ULL;
                if (!disk_primed) {
                    prev_disk_bytes = cur_disk;
                    prev_disk_tp = now_tp;
                    disk_primed = true;
                    cached_disk_kbps = 0.0;
                } else {
                    double dt = std::chrono::duration<double>(now_tp - prev_disk_tp).count();
                    if (dt >= 0.2) {
                        uint64_t delta = (cur_disk >= prev_disk_bytes) ? (cur_disk - prev_disk_bytes) : 0;
                        cached_disk_kbps = std::max(0.0, (static_cast<double>(delta) / 1024.0) / dt);
                        prev_disk_bytes = cur_disk;
                        prev_disk_tp = now_tp;
                    }
                }
                snap.disk_io_kbps = cached_disk_kbps;
            }
        }
    }
#endif
    std::sort(snap.active_processes.begin(), snap.active_processes.end());
    return snap;
}

}  // namespace pc_v3
