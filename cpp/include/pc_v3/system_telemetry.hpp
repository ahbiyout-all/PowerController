#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace pc_v3 {

struct SystemTelemetrySnapshot {
    int cpu_pct = 0;
    uint64_t mem_total = 0;
    uint64_t mem_free = 0;
    uint64_t mem_used = 0;
    int mem_pct = 0;
    uint64_t disk_total = 0;
    uint64_t disk_free = 0;
    uint64_t disk_used = 0;
    int disk_pct = 0;
    uint64_t uptime_sec = 0;
    bool network_online = false;
    bool has_battery = false;
    int battery_level = -1;
    bool battery_charging = false;
    std::string battery_status = "AC Power (No Battery)";
    std::vector<std::string> active_processes;
    double net_io_kbps = -1.0;
    double disk_io_kbps = -1.0;
    std::string platform =
#ifdef _WIN32
        "win32";
#else
        "linux";
#endif
};

SystemTelemetrySnapshot collectSystemTelemetry();

}  // namespace pc_v3
