#pragma once

#include <cstdint>
#include <string>

namespace pc_v3 {

enum class LicenseTier {
    Trial = 0,
    Pro = 1,
    Enterprise = 2
};

struct LicenseInfo {
    bool valid = false;
    LicenseTier tier = LicenseTier::Trial;
    std::string tier_name = "TRIAL";
    uint32_t max_seats = 5;        // 0 = Unlimited (Enterprise)
    std::string bound_hwid;        // Device HWID or "ANY"
    std::string expires_at;        // "YYYY-MM-DD" or "PERPETUAL"
    std::string license_key;
    std::string status_message;
};

struct QuotaCheckResult {
    bool allowed = false;
    std::string reason;
    uint32_t max_seats = 5;
};

class LicenseEngine {
public:
    static constexpr uint32_t TRIAL_MAX_SEATS = 5;
    static constexpr uint32_t PRO_MAX_SEATS = 50;

    explicit LicenseEngine(std::string vendor_secret = "");

    std::string deviceHwid() const;
    static std::string computeSystemHwid();

    // Format: PCR3-<TIER>-<SEATS>-<EXPIRY>-<HWID_SHORT>-<SIG24>
    LicenseInfo validateLicenseKey(const std::string& key, int64_t override_today_yyyymmdd = 0) const;
    LicenseInfo activateLicenseKey(const std::string& key, int64_t override_today_yyyymmdd = 0);
    void resetToTrial();

    std::string generateSignedLicenseKey(
        LicenseTier tier,
        uint32_t max_seats,
        const std::string& expires_yyyymmdd_or_perpetual,
        const std::string& target_hwid
    ) const;

    LicenseInfo currentLicense() const;
    QuotaCheckResult enforceSeatQuota(size_t requested_seats) const;

    bool saveToFile(const std::string& path) const;
    bool loadFromFile(const std::string& path);

    static std::string defaultVendorSecret();
    static int64_t currentUtcYyyyMmDd();

private:
    std::string vendor_secret_;
    std::string local_hwid_;
    LicenseInfo active_license_;
};

}  // namespace pc_v3
