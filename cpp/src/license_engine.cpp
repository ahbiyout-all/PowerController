#include "pc_v3/license_engine.hpp"
#include "pc_v3/crypto_v3.hpp"

#include <algorithm>
#include <cctype>
#include <chrono>
#include <cstdlib>
#include <ctime>
#include <cwctype>
#include <filesystem>
#include <fstream>
#include <sstream>
#include <vector>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <iphlpapi.h>
#pragma comment(lib, "ws2_32.lib")
#pragma comment(lib, "iphlpapi.lib")
#else
#include <unistd.h>
#endif

namespace pc_v3 {

namespace {

std::string toUpperTrimmed(std::string s) {
    while (!s.empty() && std::isspace(static_cast<unsigned char>(s.front()))) s.erase(s.begin());
    while (!s.empty() && std::isspace(static_cast<unsigned char>(s.back()))) s.pop_back();
    std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) {
        return static_cast<char>(std::toupper(c));
    });
    return s;
}

int64_t parseDateDigits(const std::string& s) {
    std::string d;
    for (char c : s) {
        if (std::isdigit(static_cast<unsigned char>(c))) d.push_back(c);
    }
    if (d.size() != 8) return -1;
    try {
        return std::stoll(d);
    } catch (...) {
        return -1;
    }
}

std::vector<std::string> splitByDash(const std::string& s) {
    std::vector<std::string> parts;
    std::string cur;
    for (char c : s) {
        if (c == '-') {
            parts.push_back(cur);
            cur.clear();
        } else {
            cur.push_back(c);
        }
    }
    parts.push_back(cur);
    return parts;
}

std::filesystem::path licenseSigningKeyPath() {
    if (const char* override_dir = std::getenv("POWERCONTROLLER_SUITE_DATA_DIR")) {
        if (override_dir[0] != '\0') {
            return std::filesystem::path(override_dir) / "license_signing.key";
        }
    }
#ifdef _WIN32
    wchar_t local_app[MAX_PATH]{};
    DWORD len = GetEnvironmentVariableW(L"LOCALAPPDATA", local_app, MAX_PATH);
    if (len > 0 && len < MAX_PATH) {
        return std::filesystem::path(local_app) / L"PowerControllerSuite" / L"license_signing.key";
    }
    return std::filesystem::path("license_signing.key");
#else
    const char* home = std::getenv("HOME");
    if (home && home[0] != '\0') {
        return std::filesystem::path(home) / ".config" / "PowerControllerSuite" / "license_signing.key";
    }
    std::error_code ec;
    return std::filesystem::temp_directory_path(ec) / "PowerControllerSuite" / "license_signing.key";
#endif
}

}  // namespace

std::string LicenseEngine::defaultVendorSecret() {
    if (const char* env = std::getenv("POWERCONTROLLER_COMMERCIAL_SIGNING_SECRET")) {
        if (env[0] != '\0') return std::string(env);
    }
    static const std::string kPersistedVendorKey = []() {
        std::error_code ec;
        std::filesystem::path p = licenseSigningKeyPath();
        {
            std::ifstream in(p);
            if (in) {
                std::string existing;
                std::getline(in, existing);
                while (!existing.empty() &&
                       (existing.back() == '\r' || existing.back() == '\n' || existing.back() == ' ')) {
                    existing.pop_back();
                }
                if (existing.size() >= 32) {
                    return existing;
                }
            }
        }
        std::string fresh = CryptoV3::generateNonceHex(32);
        if (p.has_parent_path()) {
            std::filesystem::create_directories(p.parent_path(), ec);
        }
        std::ofstream out(p, std::ios::trunc);
        if (out) {
            out << fresh << "\n";
        }
        return fresh;
    }();
    return kPersistedVendorKey;
}

int64_t LicenseEngine::currentUtcYyyyMmDd() {
    std::time_t t = std::time(nullptr);
    std::tm tm_val{};
#ifdef _WIN32
    gmtime_s(&tm_val, &t);
#else
    gmtime_r(&t, &tm_val);
#endif
    return int64_t(tm_val.tm_year + 1900) * 10000 +
           int64_t(tm_val.tm_mon + 1) * 100 +
           int64_t(tm_val.tm_mday);
}

std::string LicenseEngine::computeSystemHwid() {
    std::string fingerprint;
#ifdef _WIN32
    // 1. Windows Registry MachineGuid
    HKEY hKey = nullptr;
    if (RegOpenKeyExW(
            HKEY_LOCAL_MACHINE,
            L"SOFTWARE\\Microsoft\\Cryptography",
            0,
            KEY_READ | KEY_WOW64_64KEY,
            &hKey
        ) == ERROR_SUCCESS) {
        wchar_t guid[128]{};
        DWORD sz = sizeof(guid);
        if (RegQueryValueExW(hKey, L"MachineGuid", nullptr, nullptr, reinterpret_cast<LPBYTE>(guid), &sz) == ERROR_SUCCESS) {
            std::string g;
            for (wchar_t wc : guid) {
                if (wc == L'\0') break;
                g.push_back(static_cast<char>(wc));
            }
            fingerprint += g + "|";
        }
        RegCloseKey(hKey);
    }

    // 2. System Volume Serial Number
    DWORD volSerial = 0;
    if (GetVolumeInformationW(L"C:\\", nullptr, 0, &volSerial, nullptr, nullptr, nullptr, 0)) {
        char buf[32];
        std::snprintf(buf, sizeof(buf), "%08lX|", static_cast<unsigned long>(volSerial));
        fingerprint += buf;
    }

    // 3. First physical non-loopback/non-virtual MAC (fallback to first non-loopback if none match)
    ULONG bufLen = 15000;
    std::vector<uint8_t> adaptBuf(bufLen);
    auto* addrs = reinterpret_cast<IP_ADAPTER_ADDRESSES*>(adaptBuf.data());
    ULONG gaRc = GetAdaptersAddresses(AF_UNSPEC, GAA_FLAG_SKIP_ANYCAST, nullptr, addrs, &bufLen);
    if (gaRc == ERROR_BUFFER_OVERFLOW && bufLen > 0 && bufLen <= 1048576) {
        adaptBuf.resize(bufLen);
        addrs = reinterpret_cast<IP_ADAPTER_ADDRESSES*>(adaptBuf.data());
        gaRc = GetAdaptersAddresses(AF_UNSPEC, GAA_FLAG_SKIP_ANYCAST, nullptr, addrs, &bufLen);
    }
    if (gaRc == NO_ERROR) {
        auto formatMac = [](const BYTE* addr) -> std::string {
            char mac[24];
            std::snprintf(
                mac, sizeof(mac), "%02X:%02X:%02X:%02X:%02X:%02X",
                static_cast<unsigned int>(addr[0]),
                static_cast<unsigned int>(addr[1]),
                static_cast<unsigned int>(addr[2]),
                static_cast<unsigned int>(addr[3]),
                static_cast<unsigned int>(addr[4]),
                static_cast<unsigned int>(addr[5])
            );
            return std::string(mac);
        };
        auto isVirtualDesc = [](const wchar_t* ws) -> bool {
            if (!ws) return false;
            std::wstring lower;
            for (const wchar_t* p = ws; *p != L'\0'; ++p) {
                lower.push_back(static_cast<wchar_t>(std::towlower(*p)));
            }
            const wchar_t* keywords[] = {
                L"virtual", L"vethernet", L"hyper-v", L"vmware", L"vbox",
                L"wsl", L"docker", L"loopback", L"tap-", L"tun",
                L"vpn", L"wireguard", L"tailscale", L"zerotier", L"hamachi"
            };
            for (const wchar_t* kw : keywords) {
                if (lower.find(kw) != std::wstring::npos) return true;
            }
            return false;
        };

        std::string physical_mac;
        std::string fallback_mac;
        for (auto* p = addrs; p != nullptr; p = p->Next) {
            if (p->IfType == IF_TYPE_SOFTWARE_LOOPBACK || p->IfType == IF_TYPE_TUNNEL) continue;
            if (p->PhysicalAddressLength != 6) continue;
            std::string mac = formatMac(p->PhysicalAddress);
            if (fallback_mac.empty()) fallback_mac = mac;
            if (isVirtualDesc(p->FriendlyName) || isVirtualDesc(p->Description)) continue;
            physical_mac = mac;
            break;
        }
        if (!physical_mac.empty()) {
            fingerprint += physical_mac;
        } else if (!fallback_mac.empty()) {
            fingerprint += fallback_mac;
        }
    }
#else
    char host[256]{};
    if (gethostname(host, sizeof(host) - 1) == 0) {
        fingerprint += host;
    }
    std::ifstream mid("/etc/machine-id");
    std::string machine_id;
    if (mid && std::getline(mid, machine_id)) {
        fingerprint += "|" + machine_id;
    }
#endif
    if (fingerprint.empty()) {
        fingerprint = "POWERCONTROLLER-FALLBACK-HOST";
    }
    std::string digest = CryptoV3::sha256Hex(fingerprint);
    std::string upper = toUpperTrimmed(digest);
    return "PC30-" + upper.substr(0, 4) + "-" + upper.substr(4, 4) + "-" + upper.substr(8, 4);
}

LicenseEngine::LicenseEngine(std::string vendor_secret)
    : vendor_secret_(vendor_secret.empty() ? defaultVendorSecret() : std::move(vendor_secret)),
      local_hwid_(computeSystemHwid()) {
    resetToTrial();
}

std::string LicenseEngine::deviceHwid() const {
    return local_hwid_;
}

void LicenseEngine::resetToTrial() {
    active_license_.valid = true;
    active_license_.tier = LicenseTier::Trial;
    active_license_.tier_name = "TRIAL";
    active_license_.max_seats = TRIAL_MAX_SEATS;
    active_license_.bound_hwid = local_hwid_;
    active_license_.expires_at = "TRIAL-14D";
    active_license_.license_key.clear();
    active_license_.status_message = "Commercial Trial Edition active (up to 5 seats)";
}

std::string LicenseEngine::generateSignedLicenseKey(
    LicenseTier tier,
    uint32_t max_seats,
    const std::string& expires_yyyymmdd_or_perpetual,
    const std::string& target_hwid
) const {
    std::string tier_code = "TRL";
    if (tier == LicenseTier::Pro) tier_code = "PRO";
    else if (tier == LicenseTier::Enterprise) tier_code = "ENT";

    std::string exp_norm = toUpperTrimmed(expires_yyyymmdd_or_perpetual);
    if (exp_norm != "PERPETUAL") {
        int64_t digits = parseDateDigits(exp_norm);
        exp_norm = (digits > 0) ? std::to_string(digits) : "20991231";
    }

    std::string hwid_clean = toUpperTrimmed(target_hwid);
    if (hwid_clean != "ANY") {
        // Compact PC30-XXXX-XXXX-XXXX -> PC30XXXXXXXXXXXX
        std::string compact;
        for (char c : hwid_clean) {
            if (c != '-') compact.push_back(c);
        }
        hwid_clean = compact;
    }

    std::ostringstream payload;
    payload << "PCR3-" << tier_code << "-" << max_seats << "-" << exp_norm << "-" << hwid_clean;
    std::string sig = toUpperTrimmed(CryptoV3::hmacSha256Hex(vendor_secret_, payload.str())).substr(0, 24);
    return payload.str() + "-" + sig;
}

LicenseInfo LicenseEngine::validateLicenseKey(const std::string& key, int64_t override_today_yyyymmdd) const {
    LicenseInfo info;
    std::string clean = toUpperTrimmed(key);
    if (clean.rfind("PCR4-", 0) == 0) {
        info.status_message = "PCR4 (Ed25519) keys are verified by the Express server; standalone C++20 supports PCR3 keys only";
        return info;
    }
    auto parts = splitByDash(clean);
    if (parts.size() != 6 || parts[0] != "PCR3") {
        info.status_message = "Invalid license key format";
        return info;
    }

    const std::string& tier_code = parts[1];
    const std::string& seats_str = parts[2];
    const std::string& exp_str = parts[3];
    const std::string& hwid_part = parts[4];
    const std::string& sig_part = parts[5];

    if (sig_part.size() != 24) {
        info.status_message = "Invalid license signature length";
        return info;
    }

    std::string canonical = parts[0] + "-" + tier_code + "-" + seats_str + "-" + exp_str + "-" + hwid_part;
    std::string expected_sig = toUpperTrimmed(CryptoV3::hmacSha256Hex(vendor_secret_, canonical)).substr(0, 24);
    if (!CryptoV3::constantTimeEquals(expected_sig, sig_part)) {
        info.status_message = "License signature verification failed";
        return info;
    }

    if (tier_code == "PRO") {
        info.tier = LicenseTier::Pro;
        info.tier_name = "PRO";
    } else if (tier_code == "ENT") {
        info.tier = LicenseTier::Enterprise;
        info.tier_name = "ENTERPRISE";
    } else if (tier_code == "TRL") {
        info.tier = LicenseTier::Trial;
        info.tier_name = "TRIAL";
    } else {
        info.status_message = "Unknown license tier";
        return info;
    }

    if (seats_str.empty() || !std::all_of(seats_str.begin(), seats_str.end(), [](unsigned char c) {
            return std::isdigit(c) != 0;
        })) {
        info.status_message = "Invalid seat limit";
        return info;
    }
    try {
        info.max_seats = static_cast<uint32_t>(std::stoul(seats_str));
    } catch (...) {
        info.status_message = "Invalid seat limit";
        return info;
    }

    if (hwid_part != "ANY") {
        std::string local_compact;
        for (char c : local_hwid_) {
            if (c != '-') local_compact.push_back(c);
        }
        if (!CryptoV3::constantTimeEquals(local_compact, hwid_part)) {
            info.status_message = "HWID mismatch: key is bound to another machine";
            return info;
        }
    }

    if (exp_str != "PERPETUAL") {
        int64_t exp_date = parseDateDigits(exp_str);
        int64_t today = (override_today_yyyymmdd > 0) ? override_today_yyyymmdd : currentUtcYyyyMmDd();
        if (exp_date < 0 || today > exp_date) {
            info.status_message = "License key has expired";
            return info;
        }
        info.expires_at = exp_str.substr(0, 4) + "-" + exp_str.substr(4, 2) + "-" + exp_str.substr(6, 2);
    } else {
        info.expires_at = "PERPETUAL";
    }

    info.valid = true;
    info.bound_hwid = (hwid_part == "ANY") ? "ANY" : local_hwid_;
    info.license_key = clean;
    info.status_message = info.tier_name + " license verified (" +
                          (info.max_seats == 0 ? "Unlimited seats" : std::to_string(info.max_seats) + " seats") + ")";
    return info;
}

LicenseInfo LicenseEngine::activateLicenseKey(const std::string& key, int64_t override_today_yyyymmdd) {
    auto validated = validateLicenseKey(key, override_today_yyyymmdd);
    if (validated.valid) {
        active_license_ = validated;
    }
    return validated;
}

LicenseInfo LicenseEngine::currentLicense() const {
    return active_license_;
}

QuotaCheckResult LicenseEngine::enforceSeatQuota(size_t requested_seats) const {
    QuotaCheckResult res;
    res.max_seats = active_license_.max_seats;
    if (!active_license_.valid) {
        res.allowed = false;
        res.reason = "No valid license active";
        return res;
    }
    if (active_license_.max_seats == 0) {
        res.allowed = true;
        res.reason = "Enterprise unlimited seats";
        return res;
    }
    if (requested_seats > active_license_.max_seats) {
        res.allowed = false;
        res.reason = "Seat quota exceeded: requested " + std::to_string(requested_seats) +
                     " PCs, limit is " + std::to_string(active_license_.max_seats) +
                     " (" + active_license_.tier_name + ")";
        return res;
    }
    res.allowed = true;
    res.reason = "Within license quota";
    return res;
}

namespace {
std::filesystem::path utf8FsPath(const std::string& path) {
#ifdef _WIN32
    if (path.empty()) return {};
    int n = MultiByteToWideChar(CP_UTF8, 0, path.c_str(), static_cast<int>(path.size()), nullptr, 0);
    if (n > 0) {
        std::wstring w(static_cast<size_t>(n), L'\0');
        MultiByteToWideChar(CP_UTF8, 0, path.c_str(), static_cast<int>(path.size()), w.data(), n);
        return std::filesystem::path(w);
    }
#endif
    return std::filesystem::path(path);
}
}  // namespace

bool LicenseEngine::saveToFile(const std::string& path) const {
    std::filesystem::path p = utf8FsPath(path);
    if (p.empty()) return false;
    std::error_code ec;
    if (p.has_parent_path()) {
        std::filesystem::create_directories(p.parent_path(), ec);
    }
    std::ofstream out(p, std::ios::trunc);
    if (!out) return false;
    out << "{\"license_key\": \"" << jsonEscape(active_license_.license_key) << "\", "
        << "\"hwid\": \"" << jsonEscape(local_hwid_) << "\"}\n";
    return true;
}

bool LicenseEngine::loadFromFile(const std::string& path) {
    std::ifstream in(utf8FsPath(path));
    if (!in) return false;
    std::ostringstream ss;
    ss << in.rdbuf();
    auto key_opt = jsonExtractString(ss.str(), "license_key");
    if (!key_opt || key_opt->empty()) return false;
    return activateLicenseKey(*key_opt).valid;
}

}  // namespace pc_v3
