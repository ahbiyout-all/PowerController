#include "pc_v3/self_updater.hpp"
#include "pc_v3/crypto_v3.hpp"

#include <algorithm>
#include <array>
#include <cctype>
#include <filesystem>
#include <fstream>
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
#include <winhttp.h>
#pragma comment(lib, "winhttp.lib")
#pragma comment(lib, "shell32.lib")
#endif

namespace pc_v3 {

namespace {

std::string toLowerAscii(std::string s) {
    std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) {
        return static_cast<char>(std::tolower(c));
    });
    return s;
}

std::string trimAscii(std::string s) {
    while (!s.empty() && std::isspace(static_cast<unsigned char>(s.front()))) s.erase(s.begin());
    while (!s.empty() && std::isspace(static_cast<unsigned char>(s.back()))) s.pop_back();
    return s;
}

std::array<int, 3> parseSemverTuple(const std::string& ver) {
    std::string clean = trimAscii(ver);
    if (!clean.empty() && (clean[0] == 'v' || clean[0] == 'V')) {
        clean.erase(clean.begin());
    }
    std::array<int, 3> nums{0, 0, 0};
    size_t idx = 0;
    size_t pos = 0;
    while (idx < 3 && pos < clean.size()) {
        int val = 0;
        bool has_digit = false;
        while (pos < clean.size() && std::isdigit(static_cast<unsigned char>(clean[pos]))) {
            has_digit = true;
            val = std::min(999999, val * 10 + (clean[pos] - '0'));
            ++pos;
        }
        nums[idx++] = has_digit ? val : 0;
        if (pos < clean.size() && clean[pos] == '.') {
            ++pos;
        } else {
            break;
        }
    }
    return nums;
}

std::filesystem::path fsPathFromUtf8(const std::string& utf8) {
#ifdef _WIN32
    if (utf8.empty()) return {};
    int n = MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), static_cast<int>(utf8.size()), nullptr, 0);
    if (n > 0) {
        std::wstring w(static_cast<size_t>(n), L'\0');
        MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), static_cast<int>(utf8.size()), w.data(), n);
        return std::filesystem::path(w);
    }
#endif
    return std::filesystem::path(utf8);
}

#ifdef _WIN32
std::wstring utf8ToWide(const std::string& utf8) {
    if (utf8.empty()) return L"";
    int n = MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), static_cast<int>(utf8.size()), nullptr, 0);
    if (n <= 0) return L"";
    std::wstring w(static_cast<size_t>(n), L'\0');
    MultiByteToWideChar(CP_UTF8, 0, utf8.c_str(), static_cast<int>(utf8.size()), w.data(), n);
    return w;
}

std::string wideToUtf8(const std::wstring& wide) {
    if (wide.empty()) return "";
    int n = WideCharToMultiByte(CP_UTF8, 0, wide.c_str(), static_cast<int>(wide.size()), nullptr, 0, nullptr, nullptr);
    if (n <= 0) return "";
    std::string out(static_cast<size_t>(n), '\0');
    WideCharToMultiByte(CP_UTF8, 0, wide.c_str(), static_cast<int>(wide.size()), out.data(), n, nullptr, nullptr);
    return out;
}

struct ParsedHttpsUrl {
    bool ok = false;
    std::wstring host;
    INTERNET_PORT port = INTERNET_DEFAULT_HTTPS_PORT;
    std::wstring path_and_query;
};

ParsedHttpsUrl splitHttpsUrl(const std::string& url) {
    ParsedHttpsUrl out;
    if (!SelfUpdater::isTrustedReleaseUrl(url)) return out;
    std::string rest = url.substr(8);  // after "https://"
    size_t slash = rest.find('/');
    std::string host_port = (slash == std::string::npos) ? rest : rest.substr(0, slash);
    std::string path = (slash == std::string::npos) ? "/" : rest.substr(slash);

    size_t colon = host_port.find(':');
    std::string host = (colon == std::string::npos) ? host_port : host_port.substr(0, colon);
    if (colon != std::string::npos) {
        try {
            int p = std::stoi(host_port.substr(colon + 1));
            if (p <= 0 || p > 65535) return out;
            out.port = static_cast<INTERNET_PORT>(p);
        } catch (...) {
            return out;
        }
    }
    out.host = utf8ToWide(host);
    out.path_and_query = utf8ToWide(path);
    out.ok = !out.host.empty() && !out.path_and_query.empty();
    return out;
}

bool winHttpFetch(
    const std::string& url,
    const wchar_t* extra_headers,
    std::string* out_body,
    const std::filesystem::path* out_file_path,
    std::string& out_error,
    const std::function<void(size_t downloaded, size_t total)>& on_progress = nullptr
) {
    ParsedHttpsUrl parsed = splitHttpsUrl(url);
    if (!parsed.ok) {
        out_error = "Untrusted or malformed HTTPS release URL";
        return false;
    }

    HINTERNET hSession = WinHttpOpen(
        L"PowerController-Commercial-v3/3.0",
        WINHTTP_ACCESS_TYPE_DEFAULT_PROXY,
        WINHTTP_NO_PROXY_NAME,
        WINHTTP_NO_PROXY_BYPASS,
        0
    );
    if (!hSession) {
        out_error = "WinHttpOpen failed";
        return false;
    }

    WinHttpSetTimeouts(hSession, 10000, 15000, 15000, 120000);

    HINTERNET hConnect = WinHttpConnect(hSession, parsed.host.c_str(), parsed.port, 0);
    if (!hConnect) {
        WinHttpCloseHandle(hSession);
        out_error = "WinHttpConnect failed";
        return false;
    }

    HINTERNET hRequest = WinHttpOpenRequest(
        hConnect,
        L"GET",
        parsed.path_and_query.c_str(),
        nullptr,
        WINHTTP_NO_REFERER,
        WINHTTP_DEFAULT_ACCEPT_TYPES,
        WINHTTP_FLAG_SECURE
    );
    if (!hRequest) {
        WinHttpCloseHandle(hConnect);
        WinHttpCloseHandle(hSession);
        out_error = "WinHttpOpenRequest failed";
        return false;
    }

#ifdef WINHTTP_OPTION_REDIRECT_POLICY_DISALLOW_HTTPS_TO_HTTP
    DWORD redir = WINHTTP_OPTION_REDIRECT_POLICY_DISALLOW_HTTPS_TO_HTTP;
    WinHttpSetOption(hRequest, WINHTTP_OPTION_REDIRECT_POLICY, &redir, sizeof(redir));
#endif

    if (extra_headers && extra_headers[0] != L'\0') {
        WinHttpAddRequestHeaders(hRequest, extra_headers, static_cast<DWORD>(-1), WINHTTP_ADDREQ_FLAG_ADD);
    }

    BOOL sent = WinHttpSendRequest(hRequest, WINHTTP_NO_ADDITIONAL_HEADERS, 0, WINHTTP_NO_REQUEST_DATA, 0, 0, 0);
    BOOL received = sent && WinHttpReceiveResponse(hRequest, nullptr);
    if (!received) {
        WinHttpCloseHandle(hRequest);
        WinHttpCloseHandle(hConnect);
        WinHttpCloseHandle(hSession);
        out_error = "HTTPS request failed (offline or firewall blocked)";
        return false;
    }

    DWORD status_code = 0;
    DWORD status_sz = sizeof(status_code);
    WinHttpQueryHeaders(
        hRequest,
        WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER,
        WINHTTP_HEADER_NAME_BY_INDEX,
        &status_code,
        &status_sz,
        WINHTTP_NO_HEADER_INDEX
    );
    if (status_code < 200 || status_code >= 300) {
        WinHttpCloseHandle(hRequest);
        WinHttpCloseHandle(hConnect);
        WinHttpCloseHandle(hSession);
        out_error = "GitHub HTTP status " + std::to_string(status_code);
        return false;
    }

    size_t content_length = 0;
    wchar_t cl_buf[64]{};
    DWORD cl_sz = sizeof(cl_buf);
    if (WinHttpQueryHeaders(
            hRequest,
            WINHTTP_QUERY_CONTENT_LENGTH,
            WINHTTP_HEADER_NAME_BY_INDEX,
            cl_buf,
            &cl_sz,
            WINHTTP_NO_HEADER_INDEX
        )) {
        try {
            unsigned long long parsed_cl = std::stoull(wideToUtf8(cl_buf));
            if (parsed_cl <= 256ULL * 1024ULL * 1024ULL) {
                content_length = static_cast<size_t>(parsed_cl);
            }
        } catch (...) {
            content_length = 0;
        }
    }

    std::ofstream file_stream;
    if (out_file_path) {
        file_stream.open(*out_file_path, std::ios::binary | std::ios::trunc);
        if (!file_stream) {
            WinHttpCloseHandle(hRequest);
            WinHttpCloseHandle(hConnect);
            WinHttpCloseHandle(hSession);
            out_error = "Failed to open local update destination path";
            return false;
        }
    }

    std::vector<char> chunk(32768);
    size_t total_bytes = 0;
    size_t last_reported_bytes = 0;
    constexpr size_t MAX_DOWNLOAD_BYTES = 256ULL * 1024ULL * 1024ULL;
    if (on_progress) {
        on_progress(0, content_length);
    }

    for (;;) {
        DWORD avail = 0;
        if (!WinHttpQueryDataAvailable(hRequest, &avail)) {
            out_error = "WinHttpQueryDataAvailable error";
            WinHttpCloseHandle(hRequest);
            WinHttpCloseHandle(hConnect);
            WinHttpCloseHandle(hSession);
            return false;
        }
        if (avail == 0) break;

        DWORD to_read = std::min<DWORD>(avail, static_cast<DWORD>(chunk.size()));
        DWORD read_bytes = 0;
        if (!WinHttpReadData(hRequest, chunk.data(), to_read, &read_bytes)) {
            out_error = "WinHttpReadData error";
            WinHttpCloseHandle(hRequest);
            WinHttpCloseHandle(hConnect);
            WinHttpCloseHandle(hSession);
            return false;
        }
        if (read_bytes == 0) break;

        total_bytes += read_bytes;
        if (total_bytes > MAX_DOWNLOAD_BYTES) {
            out_error = "Download exceeded safety cap";
            WinHttpCloseHandle(hRequest);
            WinHttpCloseHandle(hConnect);
            WinHttpCloseHandle(hSession);
            return false;
        }

        if (out_body) {
            out_body->append(chunk.data(), read_bytes);
        }
        if (out_file_path) {
            file_stream.write(chunk.data(), static_cast<std::streamsize>(read_bytes));
            if (!file_stream) {
                out_error = "Disk write failed while saving installer";
                WinHttpCloseHandle(hRequest);
                WinHttpCloseHandle(hConnect);
                WinHttpCloseHandle(hSession);
                return false;
            }
        }

        if (on_progress && (total_bytes - last_reported_bytes >= 65536 || (content_length > 0 && total_bytes >= content_length))) {
            last_reported_bytes = total_bytes;
            on_progress(total_bytes, content_length);
        }
    }

    if (on_progress && total_bytes != last_reported_bytes) {
        on_progress(total_bytes, content_length);
    }

    if (out_file_path) {
        file_stream.flush();
        file_stream.close();
    }

    WinHttpCloseHandle(hRequest);
    WinHttpCloseHandle(hConnect);
    WinHttpCloseHandle(hSession);
    return true;
}
#endif

}  // namespace

bool SelfUpdater::isNewerVersion(const std::string& latest, const std::string& current) {
    auto l = parseSemverTuple(latest);
    auto c = parseSemverTuple(current);
    for (size_t i = 0; i < 3; ++i) {
        if (l[i] > c[i]) return true;
        if (l[i] < c[i]) return false;
    }
    return false;
}

bool SelfUpdater::isTrustedReleaseUrl(const std::string& url) {
    if (url.size() < 12 || url.size() > 1024) return false;
    if (toLowerAscii(url.substr(0, 8)) != "https://") return false;

    for (unsigned char ch : url) {
        if (ch <= 0x20 || ch >= 0x7F) return false;
        if (ch == '"' || ch == '\'' || ch == '`' || ch == ';' || ch == '|' ||
            ch == '&' || ch == '<' || ch == '>' || ch == '$' || ch == '\\') {
            return false;
        }
    }

    std::string rest = url.substr(8);
    size_t slash = rest.find('/');
    if (slash == std::string::npos || slash == 0 || slash + 1 >= rest.size()) return false;

    std::string authority = rest.substr(0, slash);
    if (authority.find('@') != std::string::npos) return false;
    if (rest.find("..") != std::string::npos) return false;

    size_t colon = authority.find(':');
    std::string host = toLowerAscii(colon == std::string::npos ? authority : authority.substr(0, colon));
    if (colon != std::string::npos) {
        if (authority.substr(colon + 1) != "443") return false;
    }

    static constexpr const char* ALLOWED_HOSTS[] = {
        "github.com",
        "api.github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
        "github-releases.githubusercontent.com",
        "codeload.github.com"
    };
    for (const char* allowed : ALLOWED_HOSTS) {
        if (host == allowed) return true;
    }
    return false;
}

std::string SelfUpdater::sanitizeAssetPrefix(const std::string& raw_prefix) {
    std::string lower = toLowerAscii(trimAscii(raw_prefix));
    if (lower == "powernetworkscheduler_setup_" || lower == "powernetworkscheduler") {
        return "PowerNetworkScheduler_Setup_";
    }
    return "PowerController_Setup_";
}

std::string SelfUpdater::sanitizeInstallerFilename(
    const std::string& raw_name,
    const std::string& fallback_tag,
    const std::string& asset_prefix
) {
    const std::string prefix = sanitizeAssetPrefix(asset_prefix);
    std::string base = raw_name;
    size_t slash = base.find_last_of("/\\");
    if (slash != std::string::npos) {
        base = base.substr(slash + 1);
    }

    std::string safe;
    safe.reserve(base.size());
    for (unsigned char c : base) {
        if (std::isalnum(c) || c == '.' || c == '_' || c == '-') {
            safe.push_back(static_cast<char>(c));
        }
    }

    auto hasSafePrefix = [&prefix](const std::string& s) {
        return s.rfind(prefix, 0) == 0 &&
               s.size() > prefix.size() + 5 &&
               toLowerAscii(s.substr(s.size() - 4)) == ".exe" &&
               s.find("..") == std::string::npos;
    };

    if (hasSafePrefix(safe)) {
        return safe;
    }

    std::string clean_tag;
    for (unsigned char c : fallback_tag) {
        if (std::isalnum(c) || c == '.' || c == '_' || c == '-') {
            clean_tag.push_back(static_cast<char>(c));
        }
    }
    if (clean_tag.empty()) clean_tag = "v3.1.0";
    if (clean_tag[0] != 'v' && clean_tag[0] != 'V') {
        clean_tag = "v" + clean_tag;
    }
    return prefix + clean_tag + ".exe";
}

std::string SelfUpdater::sanitizeRelaunchApp(const std::string& raw_app) {
    std::string lower = toLowerAscii(trimAscii(raw_app));
    if (lower == "powernetworkscheduler.exe") {
        return "PowerNetworkScheduler.exe";
    }
    return "PowerController.exe";
}

std::string SelfUpdater::extractSha256FromBody(const std::string& body) {
    std::string lower = toLowerAscii(body);
    size_t pos = lower.find("sha256");
    if (pos == std::string::npos) return "";

    size_t scan = pos + 6;
    size_t limit = std::min(body.size(), scan + 32);
    while (scan < limit) {
        if (std::isxdigit(static_cast<unsigned char>(body[scan]))) {
            size_t end = scan;
            while (end < body.size() && std::isxdigit(static_cast<unsigned char>(body[end]))) {
                ++end;
            }
            if (end - scan == 64) {
                return toLowerAscii(body.substr(scan, 64));
            }
            scan = end;
        } else {
            ++scan;
        }
    }
    return "";
}

ReleaseManifest SelfUpdater::parseReleaseApiJson(
    const std::string& json_body,
    const std::string& owner,
    const std::string& repo,
    const std::string& current_version,
    const std::string& asset_prefix
) {
    const std::string prefix = sanitizeAssetPrefix(asset_prefix);
    const std::string lower_prefix = toLowerAscii(prefix);
    ReleaseManifest m;
    m.current_version = current_version;

    auto tag = jsonExtractString(json_body, "tag_name");
    if (!tag.has_value() || tag->empty()) {
        m.error_message = "Release API response missing tag_name";
        return m;
    }

    m.ok = true;
    m.latest_tag = trimAscii(*tag);
    m.release_name = jsonExtractString(json_body, "name").value_or("PowerController " + m.latest_tag);
    m.published_at = jsonExtractString(json_body, "published_at").value_or("");
    m.html_url = jsonExtractString(json_body, "html_url")
                     .value_or("https://github.com/" + owner + "/" + repo + "/releases");
    m.body = jsonExtractString(json_body, "body").value_or("");
    m.expected_sha256 = extractSha256FromBody(m.body);
    m.installer_filename = sanitizeInstallerFilename("", m.latest_tag, prefix);
    m.update_available = isNewerVersion(m.latest_tag, current_version);

    // Search "browser_download_url" values inside release JSON strictly matching this app's asset_prefix
    size_t search_pos = 0;
    std::string chosen_url;
    while (search_pos < json_body.size()) {
        size_t found = json_body.find("\"browser_download_url\"", search_pos);
        if (found == std::string::npos) break;
        auto candidate = jsonExtractString(json_body.substr(found), "browser_download_url");
        if (candidate.has_value() && isTrustedReleaseUrl(*candidate)) {
            std::string lower = toLowerAscii(*candidate);
            size_t slash = candidate->find_last_of('/');
            std::string fname_lower = (slash == std::string::npos) ? lower : toLowerAscii(candidate->substr(slash + 1));
            if (fname_lower.rfind(lower_prefix, 0) == 0 &&
                fname_lower.size() > lower_prefix.size() + 4 &&
                fname_lower.substr(fname_lower.size() - 4) == ".exe") {
                chosen_url = *candidate;
                if (slash != std::string::npos) {
                    m.installer_filename = sanitizeInstallerFilename(candidate->substr(slash + 1), m.latest_tag, prefix);
                }
                break;
            }
        }
        search_pos = found + 22;
    }

    if (chosen_url.empty()) {
        chosen_url = "https://github.com/" + owner + "/" + repo + "/releases/download/" +
                     m.latest_tag + "/" + m.installer_filename;
    }
    m.download_url = chosen_url;
    return m;
}

bool SelfUpdater::verifyInstallerFile(
    const std::string& file_path,
    const std::string& expected_sha256,
    std::string& out_sha256_hex,
    std::string& out_error,
    size_t min_bytes
) {
    out_sha256_hex.clear();
    out_error.clear();

    std::error_code ec;
    std::filesystem::path fp = fsPathFromUtf8(file_path);
    if (!std::filesystem::exists(fp, ec) || !std::filesystem::is_regular_file(fp, ec)) {
        out_error = "Downloaded installer file does not exist";
        return false;
    }

    uintmax_t sz = std::filesystem::file_size(fp, ec);
    if (ec || sz < min_bytes) {
        out_error = "Downloaded installer is unexpectedly small or incomplete (" + std::to_string(sz) + " bytes)";
        return false;
    }

    std::ifstream in(fp, std::ios::binary);
    if (!in) {
        out_error = "Unable to open downloaded installer for verification";
        return false;
    }

    std::vector<uint8_t> bytes(static_cast<size_t>(sz));
    if (!in.read(reinterpret_cast<char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()))) {
        out_error = "Failed while reading installer payload";
        return false;
    }

    if (bytes.size() < 2 || bytes[0] != 'M' || bytes[1] != 'Z') {
        out_error = "Invalid Windows PE executable header (missing MZ signature)";
        return false;
    }

    auto digest = CryptoV3::sha256(bytes.data(), bytes.size());
    out_sha256_hex = CryptoV3::bytesToHex(digest.data(), digest.size());

    std::string exp_norm = toLowerAscii(trimAscii(expected_sha256));
    if (!exp_norm.empty()) {
        if (exp_norm.size() != 64 || !CryptoV3::constantTimeEquals(out_sha256_hex, exp_norm)) {
            out_error = "SHA-256 integrity verification failed";
            return false;
        }
    }

    return true;
}

ReleaseManifest SelfUpdater::checkLatestRelease(
    const std::string& owner,
    const std::string& repo,
    const std::string& current_version,
    const std::string& asset_prefix
) {
    ReleaseManifest out;
    out.current_version = current_version;
#ifdef _WIN32
    std::string api_url = "https://api.github.com/repos/" + owner + "/" + repo + "/releases/latest";
    std::string body;
    std::string err;
    if (!winHttpFetch(api_url, L"Accept: application/vnd.github+json\r\n", &body, nullptr, err)) {
        out.error_message = err;
        return out;
    }
    return parseReleaseApiJson(body, owner, repo, current_version, asset_prefix);
#else
    (void)owner;
    (void)repo;
    (void)asset_prefix;
    out.error_message = "Native WinHTTP update check is available on Windows runtime";
    return out;
#endif
}

bool SelfUpdater::promptWin32UserConfirmation(
    void* hwnd_parent,
    const std::string& current_version,
    const std::string& latest_tag,
    const std::string& installer_filename,
    const std::string& release_notes
) {
#ifdef _WIN32
    std::string preview = trimAscii(release_notes);
    if (preview.size() > 360) {
        size_t cut = 357;
        while (cut > 0 && (static_cast<unsigned char>(preview[cut]) & 0xC0) == 0x80) {
            --cut;
        }
        preview = preview.substr(0, cut) + "...";
    }
    const bool is_sched = toLowerAscii(installer_filename).find("powernetworkscheduler") != std::string::npos;
    const std::string app_label = is_sched ? "PowerNetworkScheduler" : "PowerController";
    std::string msg_utf8 =
        "[" + app_label + " 셀프 업데이트 확인]\n\n"
        "새로운 공식 버전이 감지되었습니다.\n"
        "  • 현재 버전: v" + current_version + "\n"
        "  • 최신 버전: " + latest_tag + "\n"
        "  • 설치 파일: " + installer_filename + "\n\n";
    if (!preview.empty()) {
        msg_utf8 += "[주요 변경 사항]\n" + preview + "\n\n";
    }
    msg_utf8 +=
        "업데이트 파일을 다운로드·검증한 뒤 현재 앱을 종료하고\n"
        "자동 업데이트(완료 후 자동 재시작)를 진행하시겠습니까?";

    std::wstring wMsg = utf8ToWide(msg_utf8);
    std::wstring wTitle = is_sched
        ? L"PowerNetworkScheduler Self-Update Confirmation"
        : L"PowerController Self-Update Confirmation";
    HWND parent = reinterpret_cast<HWND>(hwnd_parent);
    int choice = MessageBoxW(
        parent,
        wMsg.c_str(),
        wTitle.c_str(),
        MB_YESNO | MB_ICONINFORMATION | MB_DEFBUTTON1 | MB_TOPMOST
    );
    return choice == IDYES;
#else
    (void)hwnd_parent;
    (void)current_version;
    (void)latest_tag;
    (void)installer_filename;
    (void)release_notes;
    return false;
#endif
}

SelfUpdateResult SelfUpdater::performSelfUpdate(
    const SelfUpdateRequest& req,
    const std::string& updates_dir,
    void* hwnd_parent,
    SelfUpdateProgressCallback progress_cb
) {
    auto emitProgress = [&](
        const std::string& stage,
        int percent,
        const std::string& message,
        size_t downloaded = 0,
        size_t total = 0
    ) {
        if (!progress_cb) return;
        SelfUpdateProgressEvent ev;
        ev.stage = stage;
        ev.percent = std::clamp(percent, 0, 100);
        ev.bytes_downloaded = downloaded;
        ev.total_bytes = total;
        ev.message = message;
        progress_cb(ev);
    };

    SelfUpdateResult res;
    const std::string prefix = sanitizeAssetPrefix(req.asset_prefix);

    // 1. Strict User Confirmation Gate (never auto-install silently without explicit consent)
    emitProgress("confirm", 2, "Checking explicit user confirmation...");
    bool confirmed = req.user_confirmed;
    if (!confirmed && req.show_native_confirm) {
        std::string safe_name = sanitizeInstallerFilename(req.installer_filename, req.tag_name, prefix);
        confirmed = promptWin32UserConfirmation(
            hwnd_parent,
            req.current_version,
            req.tag_name,
            safe_name
        );
    }
    if (!confirmed) {
        res.ok = false;
        res.user_declined = true;
        res.stage = "confirm";
        res.message = "Self-update cancelled: explicit user confirmation is required.";
        emitProgress("error", 0, res.message);
        return res;
    }

    // 2. Validate download URL, installer filename, and relaunch target allowlist
    emitProgress("validate", 5, "Validating GitHub release URL and installer metadata...");
    if (!isTrustedReleaseUrl(req.download_url)) {
        res.ok = false;
        res.stage = "validate";
        res.message = "Rejected untrusted update download URL (HTTPS GitHub Releases only).";
        emitProgress("error", 0, res.message);
        return res;
    }

    std::string safe_filename = sanitizeInstallerFilename(req.installer_filename, req.tag_name, prefix);
    std::string safe_relaunch = sanitizeRelaunchApp(req.relaunch_app);

    std::error_code ec;
    std::filesystem::path dir_path = fsPathFromUtf8(updates_dir);
    if (dir_path.empty()) {
        dir_path = std::filesystem::current_path(ec) / "updates";
    }
    std::filesystem::create_directories(dir_path, ec);

    std::filesystem::path final_path = dir_path / fsPathFromUtf8(safe_filename);
    std::filesystem::path part_path = dir_path / fsPathFromUtf8(safe_filename + ".part");
#ifdef _WIN32
    res.downloaded_path = wideToUtf8(final_path.wstring());
#else
    res.downloaded_path = final_path.string();
#endif

    // Clean any stale partial download remnants before starting
    std::filesystem::remove(part_path, ec);

    // 3. Download installer over WinHTTP HTTPS (unless unit-test already staged the file)
    if (!req.skip_launch_for_test) {
#ifdef _WIN32
        emitProgress("download", 10, "Downloading official installer over HTTPS...");
        std::string dl_err;
        if (!winHttpFetch(
                req.download_url,
                L"Accept: application/octet-stream\r\n",
                nullptr,
                &part_path,
                dl_err,
                [&](size_t dl_bytes, size_t total_bytes) {
                    int pct = 15;
                    if (total_bytes > 0) {
                        pct = 10 + static_cast<int>((static_cast<double>(dl_bytes) / static_cast<double>(total_bytes)) * 75.0);
                    } else if (dl_bytes > 0) {
                        pct = std::min(80, 15 + static_cast<int>(dl_bytes / (512ULL * 1024ULL)));
                    }
                    emitProgress("download", pct, "Downloading official installer...", dl_bytes, total_bytes);
                }
            )) {
            std::filesystem::remove(part_path, ec);
            res.ok = false;
            res.stage = "download";
            res.message = "Update download failed: " + dl_err;
            emitProgress("error", 0, res.message);
            return res;
        }
        std::filesystem::remove(final_path, ec);
        std::filesystem::rename(part_path, final_path, ec);
        if (ec) {
            res.ok = false;
            res.stage = "download";
            res.message = "Failed to finalize downloaded installer file.";
            emitProgress("error", 0, res.message);
            return res;
        }
#else
        (void)part_path;
        res.ok = false;
        res.stage = "download";
        res.message = "HTTPS installer download is supported on Windows hosts.";
        emitProgress("error", 0, res.message);
        return res;
#endif
    } else {
        emitProgress("download", 85, "Using pre-staged verified installer package...");
    }

    // 4. Verify downloaded PE binary + optional SHA-256 digest
    emitProgress("verify", 90, "Verifying PE signature and SHA-256 integrity...");
    std::string sha_hex;
    std::string ver_err;
    size_t min_floor = req.skip_launch_for_test ? 64 : MIN_INSTALLER_BYTES;
    if (!verifyInstallerFile(res.downloaded_path, req.expected_sha256, sha_hex, ver_err, min_floor)) {
        res.ok = false;
        res.stage = "verify";
        res.message = ver_err;
        emitProgress("error", 90, res.message);
        return res;
    }
    res.sha256_hex = sha_hex;

    if (req.skip_launch_for_test) {
        res.ok = true;
        res.restarted_to_installer = true;
        res.stage = "launch";
        res.message = "Self-update verified and staged for launch (" + safe_relaunch + ").";
        emitProgress("done", 100, res.message);
        return res;
    }

#ifdef _WIN32
    emitProgress("launch", 96, "Launching installer and preparing automatic relaunch...");
    // 5. Launch installer via ShellExecuteExW (no shell cmd invocation) and signal host shutdown
    std::wstring w_exe = final_path.wstring();
    std::wstring w_dir = dir_path.wstring();
    std::string params = req.silent_install
        ? ("/SILENT /SUPPRESSMSGBOXES /NORESTART /relaunch=1 /relaunchapp=" + safe_relaunch)
        : ("/relaunch=1 /relaunchapp=" + safe_relaunch);
    std::wstring w_params = utf8ToWide(params);

    SHELLEXECUTEINFOW sei{};
    sei.cbSize = sizeof(sei);
    sei.fMask = SEE_MASK_FLAG_NO_UI;
    sei.hwnd = reinterpret_cast<HWND>(hwnd_parent);
    sei.lpVerb = L"runas";
    sei.lpFile = w_exe.c_str();
    sei.lpParameters = w_params.c_str();
    sei.lpDirectory = w_dir.c_str();
    sei.nShow = SW_SHOWNORMAL;

    if (!ShellExecuteExW(&sei)) {
        DWORD err = GetLastError();
        if (err == ERROR_CANCELLED) {
            res.ok = false;
            res.user_declined = true;
            res.stage = "launch";
            res.message = "Self-update cancelled by user at UAC elevation prompt.";
            emitProgress("error", 96, res.message);
            return res;
        }
        res.ok = false;
        res.stage = "launch";
        res.message = "Failed to launch installer (Win32 error " + std::to_string(err) + ").";
        emitProgress("error", 96, res.message);
        return res;
    }

    res.ok = true;
    res.restarted_to_installer = true;
    res.stage = "launch";
    res.message = "Installer launched. " + safe_relaunch + " will exit now and relaunch after update.";
    emitProgress("done", 100, res.message);
    return res;
#else
    res.ok = true;
    res.restarted_to_installer = true;
    res.stage = "launch";
    res.message = "Self-update staged.";
    emitProgress("done", 100, res.message);
    return res;
#endif
}

}  // namespace pc_v3
