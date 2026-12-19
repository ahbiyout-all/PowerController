#include "pc_v3/tray_formatter.hpp"

#include <algorithm>
#include <cwchar>

namespace pc_v3 {

std::wstring formatDurationHmsW(int total_sec) {
    int s = std::max(0, total_sec);
    int h = s / 3600;
    int m = (s % 3600) / 60;
    int rem = s % 60;
    wchar_t buf[32]{};
    std::swprintf(buf, 32, L"%02d:%02d:%02d", h, m, rem);
    return std::wstring(buf);
}

std::wstring formatModeLabelW(const std::string& mode, bool ko) {
    if (mode == "reboot" || mode == "restart") return ko ? L"재시작" : L"Restart";
    if (mode == "sleep" || mode == "hibernate") return ko ? L"절전" : L"Sleep";
    if (mode == "screenoff") return ko ? L"화면 끄기" : L"Screen Off";
    if (mode == "logout" || mode == "logoff") return ko ? L"로그아웃" : L"Sign Out";
    if (mode == "alarm" || mode == "notify") return ko ? L"알람" : L"Alarm";
    if (mode == "lock") return ko ? L"잠금" : L"Lock";
    return ko ? L"종료" : L"Shutdown";
}

std::wstring buildTrayHeaderOrTipTextForLang(AppRole role, const TrayStatus& st, bool ko) {
    if (role == AppRole::NetworkScheduler) {
        wchar_t buf[160]{};
        if (ko) {
            std::swprintf(
                buf,
                160,
                L"PowerNetworkScheduler v3.0 | 온라인 %d/%d · 세션 %d",
                st.online_hosts,
                st.total_hosts,
                st.active_sessions
            );
        } else {
            std::swprintf(
                buf,
                160,
                L"PowerNetworkScheduler v3.0 | Online %d/%d · Sessions %d",
                st.online_hosts,
                st.total_hosts,
                st.active_sessions
            );
        }
        return std::wstring(buf);
    }
    if (st.timer_running) {
        std::wstring m = formatModeLabelW(st.active_mode, ko);
        std::wstring t = formatDurationHmsW(st.remaining_seconds);
        if (ko) {
            return L"PowerController - " + m + L" " + t + (st.timer_paused ? L" (일시정지)" : L" 남음");
        }
        return L"PowerController - " + m + L" " + t + (st.timer_paused ? L" (Paused)" : L" left");
    }
    if (st.rules_count > 0) {
        wchar_t buf[160]{};
        if (ko) {
            std::swprintf(buf, 160, L"PowerController v3.0 - 대기 중 (예약 규칙 %d건)", st.rules_count);
        } else {
            std::swprintf(buf, 160, L"PowerController v3.0 - Idle (%d Rules Active)", st.rules_count);
        }
        return std::wstring(buf);
    }
    return ko ? L"PowerController v3.0 - 대기 중 (트레이 상주)" : L"PowerController v3.0 - Ready in Tray";
}

}  // namespace pc_v3
