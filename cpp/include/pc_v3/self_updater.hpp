#pragma once

#include <cstddef>
#include <functional>
#include <string>

namespace pc_v3 {

struct ReleaseManifest {
    bool ok = false;
    bool update_available = false;
    std::string current_version;
    std::string latest_tag;
    std::string release_name;
    std::string published_at;
    std::string html_url;
    std::string download_url;
    std::string installer_filename;
    std::string expected_sha256;
    std::string body;
    std::string error_message;
};

struct SelfUpdateRequest {
    std::string tag_name;
    std::string download_url;
    std::string installer_filename;
    std::string expected_sha256;
    std::string asset_prefix = "PowerController_Setup_";
    std::string current_version = "3.3.3";
    std::string relaunch_app = "PowerController.exe";
    bool user_confirmed = false;       // Strictly required before downloading/launching update
    bool silent_install = true;        // /SILENT /SUPPRESSMSGBOXES /NORESTART /relaunch=1
    bool show_native_confirm = false;  // Optional Win32 MessageBoxW user confirmation prompt
    bool skip_launch_for_test = false; // Allows unit testing without spawning OS installer
};

struct SelfUpdateProgressEvent {
    std::string stage;  // "confirm" | "validate" | "download" | "verify" | "launch" | "done" | "error"
    size_t bytes_downloaded = 0;
    size_t total_bytes = 0;
    int percent = 0;
    std::string message;
};

using SelfUpdateProgressCallback = std::function<void(const SelfUpdateProgressEvent&)>;

struct SelfUpdateResult {
    bool ok = false;
    bool user_declined = false;
    bool restarted_to_installer = false;
    std::string stage;  // "confirm" | "validate" | "download" | "verify" | "launch"
    std::string downloaded_path;
    std::string sha256_hex;
    std::string message;
};

class SelfUpdater {
public:
    static constexpr size_t MIN_INSTALLER_BYTES = 204800;  // 200 KiB sanity floor

    // SemVer comparison ("v3.1.0" vs "3.0.0")
    static bool isNewerVersion(const std::string& latest, const std::string& current);

    // SSRF & command-injection safety: strictly HTTPS on official GitHub hosts only
    static bool isTrustedReleaseUrl(const std::string& url);

    // Allowlists official installer filename prefix ("PowerController_Setup_" or "PowerNetworkScheduler_Setup_")
    static std::string sanitizeAssetPrefix(const std::string& raw_prefix);

    // Normalizes installer filename strictly to safe <asset_prefix>*.exe
    static std::string sanitizeInstallerFilename(
        const std::string& raw_name,
        const std::string& fallback_tag = "3.3.3",
        const std::string& asset_prefix = "PowerController_Setup_"
    );

    // Allowlists relaunch binary name ("PowerController.exe" or "PowerNetworkScheduler.exe")
    static std::string sanitizeRelaunchApp(const std::string& raw_app);

    // Extracts optional 64-hex SHA256 digest from release notes body ("SHA256: <hex>")
    // When preferred_filename is provided, prefers lines matching that installer asset.
    static std::string extractSha256FromBody(
        const std::string& body,
        const std::string& preferred_filename = ""
    );

    // Parses GitHub Releases API JSON response into ReleaseManifest for a specific app asset_prefix
    static ReleaseManifest parseReleaseApiJson(
        const std::string& json_body,
        const std::string& owner,
        const std::string& repo,
        const std::string& current_version,
        const std::string& asset_prefix = "PowerController_Setup_"
    );

    // Verifies downloaded setup binary (size >= min_bytes, PE "MZ" header, optional SHA-256)
    static bool verifyInstallerFile(
        const std::string& file_path,
        const std::string& expected_sha256,
        std::string& out_sha256_hex,
        std::string& out_error,
        size_t min_bytes = MIN_INSTALLER_BYTES
    );

    // Native Windows WinHTTP query to GitHub Releases API
    static ReleaseManifest checkLatestRelease(
        const std::string& owner = "AhBiYout-all",
        const std::string& repo = "PowerController",
        const std::string& current_version = "3.3.3",
        const std::string& asset_prefix = "PowerController_Setup_"
    );

    // Native Win32 confirmation dialog (returns true ONLY when user clicks Yes)
    static bool promptWin32UserConfirmation(
        void* hwnd_parent,
        const std::string& current_version,
        const std::string& latest_tag,
        const std::string& installer_filename,
        const std::string& release_notes = ""
    );

    // Performs validated self-update (requires user_confirmed == true or affirmative Win32 prompt)
    static SelfUpdateResult performSelfUpdate(
        const SelfUpdateRequest& req,
        const std::string& updates_dir,
        void* hwnd_parent = nullptr,
        SelfUpdateProgressCallback progress_cb = nullptr
    );
};

}  // namespace pc_v3
