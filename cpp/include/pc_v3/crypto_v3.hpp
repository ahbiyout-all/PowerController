#pragma once

#include <cstdint>
#include <deque>
#include <mutex>
#include <optional>
#include <string>
#include <unordered_map>
#include <vector>

namespace pc_v3 {

struct EnvelopeV3 {
    std::string proto_ver;       // Must be "3.0"
    std::string msg_id;          // 32-char lowercase hex (16 random bytes)
    int64_t timestamp = 0;       // UTC Unix epoch seconds
    std::string sender_hwid;     // Sender HWID digest prefix
    std::string target_ip;       // Target IPv4 or "*"
    std::string cipher_payload;  // Base64([16B salt][32B HMAC][XOR ciphertext])
    std::string hmac;            // 64-char hex HMAC-SHA256 over canonical header+cipher
};

enum class VerifyStatus {
    Ok = 0,
    InvalidJson,
    UnsupportedProtocolVersion,
    TimestampOutOfWindow,
    ReplayDetected,
    MissingSignature,
    InvalidHmac,
    DecryptFailed,
    TargetHostMismatch
};

struct VerifyResult {
    bool ok = false;
    VerifyStatus status = VerifyStatus::InvalidJson;
    std::string error_message;
    EnvelopeV3 envelope;
    std::string plaintext_json;
};

struct EcdhKeyPair {
    std::string public_key_hex;   // 130-char uncompressed P-256 point: 04 || X(32B) || Y(32B)
    std::string private_key_hex;  // 64-char scalar d in [1, n-1]
};

class CryptoV3 {
public:
    static constexpr const char* PROTO_VERSION = "3.0";
    static constexpr size_t SALT_BYTES = 16;
    static constexpr size_t TAG_BYTES = 32;

    static std::vector<uint8_t> sha256(const uint8_t* data, size_t len);
    static std::string sha256Hex(const std::string& data);

    static std::vector<uint8_t> hmacSha256(
        const std::string& key,
        const uint8_t* data,
        size_t len
    );
    static std::string hmacSha256Hex(const std::string& key, const std::string& data);

    static bool constantTimeEquals(const std::string& a, const std::string& b);
    static bool constantTimeEqualsBytes(const uint8_t* a, const uint8_t* b, size_t len);

    static std::vector<uint8_t> generateRandomBytes(size_t count);
    static std::string bytesToHex(const uint8_t* data, size_t len);
    static std::string generateNonceHex(size_t byte_count = 16);

    static std::string base64Encode(const uint8_t* data, size_t len);
    static std::optional<std::vector<uint8_t>> base64Decode(const std::string& encoded);

    // Ephemeral NIST P-256 ECDH + 4-digit SAS + Pairing Wrap Key derivation
    static EcdhKeyPair generateEcdhP256KeyPair();
    static std::optional<std::string> computeEcdhP256SharedSecretHex(
        const std::string& private_key_hex,
        const std::string& peer_public_key_hex
    );
    static std::string computePairingSasCode(
        const std::string& pub_a_hex,
        const std::string& pub_b_hex,
        const std::string& scheduler_hwid,
        const std::string& client_hwid
    );
    static std::string derivePairingWrapKey(
        const std::string& shared_x_hex,
        const std::string& scheduler_hwid,
        const std::string& client_hwid
    );

    // [16B random salt] + [32B HMAC-SHA256(key, plaintext)] + [XOR keystream]
    static std::string sealPayload(const std::string& plaintext, const std::string& site_secret);
    static std::optional<std::string> unsealPayload(
        const std::string& sealed_b64,
        const std::string& site_secret
    );

    static std::string canonicalSigningString(const EnvelopeV3& env);
    static EnvelopeV3 buildEnvelope(
        const std::string& plaintext_json,
        const std::string& site_secret,
        const std::string& sender_hwid,
        const std::string& target_ip,
        int64_t override_timestamp = 0
    );

    static std::string serializeEnvelopeJson(const EnvelopeV3& env);
    static std::optional<EnvelopeV3> parseEnvelopeJson(const std::string& json_str);

    static int64_t currentUtcSeconds();
};

class ReplayGuard {
public:
    explicit ReplayGuard(
        int64_t max_clock_skew_sec = 300,
        int64_t nonce_ttl_sec = 600,
        size_t max_entries = 8192
    );

    VerifyResult verifyAndUnseal(
        const std::string& raw_json,
        const std::string& site_secret,
        int64_t* override_now_utc = nullptr
    );

    void clear();
    size_t cachedNonceCount() const;
    uint64_t blockedReplayCount() const;
    uint64_t blockedInvalidHmacCount() const;

private:
    void evictExpiredLocked(int64_t now_utc);

    int64_t max_clock_skew_sec_;
    int64_t nonce_ttl_sec_;
    size_t max_entries_;

    mutable std::mutex mutex_;
    std::unordered_map<std::string, int64_t> seen_nonces_;
    std::deque<std::pair<std::string, int64_t>> fifo_;
    uint64_t blocked_replays_ = 0;
    uint64_t blocked_hmacs_ = 0;
};

// UTF-8 validation & Windows ACP -> UTF-8 rescue helpers
bool isValidUtf8(const std::string& s);
bool containsUtf8ReplacementChar(const std::string& s);
std::string normalizeToUtf8(const std::string& s);

// Minimal JSON string escape/extract helpers for self-contained zero-dependency C++20 builds
std::string jsonEscape(const std::string& s);
std::optional<std::string> jsonExtractString(const std::string& json, const std::string& key);
std::optional<int64_t> jsonExtractInt64(const std::string& json, const std::string& key);
std::optional<bool> jsonExtractBool(const std::string& json, const std::string& key);
std::optional<std::string> jsonExtractArrayRaw(const std::string& json, const std::string& key);

}  // namespace pc_v3
