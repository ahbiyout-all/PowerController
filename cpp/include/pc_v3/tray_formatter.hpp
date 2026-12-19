#pragma once

#include "pc_v3/win32_webview2_host.hpp"

#include <string>

namespace pc_v3 {

std::wstring formatDurationHmsW(int total_sec);
std::wstring formatModeLabelW(const std::string& mode, bool ko);
std::wstring buildTrayHeaderOrTipTextForLang(AppRole role, const TrayStatus& st, bool ko);

}  // namespace pc_v3
