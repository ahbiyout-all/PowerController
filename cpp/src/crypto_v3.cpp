#include "pc_v3/crypto_v3.hpp"

#include <algorithm>
#include <array>
#include <cctype>
#include <chrono>
#include <cstdio>
#include <cstring>
#include <random>
#include <sstream>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <windows.h>
#include <bcrypt.h>
#pragma comment(lib, "bcrypt.lib")
#endif

namespace pc_v3 {

namespace {

constexpr std::array<uint32_t, 64> K256 = {
    0x428a2f98U, 0x71374491U, 0xb5c0fbcfU, 0xe9b5dba5U, 0x3956c25bU, 0x59f111f1U, 0x923f82a4U, 0xab1c5ed5U,
    0xd807aa98U, 0x12835b01U, 0x243185beU, 0x550c7dc3U, 0x72be5d74U, 0x80deb1feU, 0x9bdc06a7U, 0xc19bf174U,
    0xe49b69c1U, 0xefbe4786U, 0x0fc19dc6U, 0x240ca1ccU, 0x2de92c6fU, 0x4a7484aaU, 0x5cb0a9dcU, 0x76f988daU,
    0x983e5152U, 0xa831c66dU, 0xb00327c8U, 0xbf597fc7U, 0xc6e00bf3U, 0xd5a79147U, 0x06ca6351U, 0x14292967U,
    0x27b70a85U, 0x2e1b2138U, 0x4d2c6dfcU, 0x53380d13U, 0x650a7354U, 0x766a0abbU, 0x81c2c92eU, 0x92722c85U,
    0xa2bfe8a1U, 0xa81a664bU, 0xc24b8b70U, 0xc76c51a3U, 0xd192e819U, 0xd6990624U, 0xf40e3585U, 0x106aa070U,
    0x19a4c116U, 0x1e376c08U, 0x2748774cU, 0x34b0bcb5U, 0x391c0cb3U, 0x4ed8aa4aU, 0x5b9cca4fU, 0x682e6ff3U,
    0x748f82eeU, 0x78a5636fU, 0x84c87814U, 0x8cc70208U, 0x90befffaU, 0xa4506cebU, 0xbef9a3f7U, 0xc67178f2U
};

inline uint32_t rotr(uint32_t x, uint32_t n) {
    return (x >> n) | (x << (32 - n));
}

struct Sha256Ctx {
    uint32_t state[8];
    uint64_t bitlen = 0;
    uint8_t buf[64]{};
    size_t datalen = 0;

    Sha256Ctx() {
        state[0] = 0x6a09e667U;
        state[1] = 0xbb67ae85U;
        state[2] = 0x3c6ef372U;
        state[3] = 0xa54ff53aU;
        state[4] = 0x510e527fU;
        state[5] = 0x9b05688cU;
        state[6] = 0x1f83d9abU;
        state[7] = 0x5be0cd19U;
    }

    void transform(const uint8_t data[64]) {
        uint32_t m[64];
        for (int i = 0, j = 0; i < 16; ++i, j += 4) {
            m[i] = (uint32_t(data[j]) << 24) |
                   (uint32_t(data[j + 1]) << 16) |
                   (uint32_t(data[j + 2]) << 8) |
                   uint32_t(data[j + 3]);
        }
        for (int i = 16; i < 64; ++i) {
            uint32_t s0 = rotr(m[i - 15], 7) ^ rotr(m[i - 15], 18) ^ (m[i - 15] >> 3);
            uint32_t s1 = rotr(m[i - 2], 17) ^ rotr(m[i - 2], 19) ^ (m[i - 2] >> 10);
            m[i] = m[i - 16] + s0 + m[i - 7] + s1;
        }
        uint32_t a = state[0], b = state[1], c = state[2], d = state[3];
        uint32_t e = state[4], f = state[5], g = state[6], h = state[7];
        for (int i = 0; i < 64; ++i) {
            uint32_t S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            uint32_t ch = (e & f) ^ ((~e) & g);
            uint32_t temp1 = h + S1 + ch + K256[i] + m[i];
            uint32_t S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            uint32_t maj = (a & b) ^ (a & c) ^ (b & c);
            uint32_t temp2 = S0 + maj;
            h = g; g = f; f = e; e = d + temp1;
            d = c; c = b; b = a; a = temp1 + temp2;
        }
        state[0] += a; state[1] += b; state[2] += c; state[3] += d;
        state[4] += e; state[5] += f; state[6] += g; state[7] += h;
    }

    void update(const uint8_t* data, size_t len) {
        for (size_t i = 0; i < len; ++i) {
            buf[datalen++] = data[i];
            if (datalen == 64) {
                transform(buf);
                bitlen += 512;
                datalen = 0;
            }
        }
    }

    std::vector<uint8_t> final() {
        size_t i = datalen;
        if (datalen < 56) {
            buf[i++] = 0x80;
            while (i < 56) buf[i++] = 0x00;
        } else {
            buf[i++] = 0x80;
            while (i < 64) buf[i++] = 0x00;
            transform(buf);
            std::memset(buf, 0, 56);
        }
        bitlen += datalen * 8;
        buf[63] = uint8_t(bitlen);
        buf[62] = uint8_t(bitlen >> 8);
        buf[61] = uint8_t(bitlen >> 16);
        buf[60] = uint8_t(bitlen >> 24);
        buf[59] = uint8_t(bitlen >> 32);
        buf[58] = uint8_t(bitlen >> 40);
        buf[57] = uint8_t(bitlen >> 48);
        buf[56] = uint8_t(bitlen >> 56);
        transform(buf);

        std::vector<uint8_t> hash(32);
        for (int j = 0; j < 8; ++j) {
            hash[j * 4 + 0] = uint8_t((state[j] >> 24) & 0xFF);
            hash[j * 4 + 1] = uint8_t((state[j] >> 16) & 0xFF);
            hash[j * 4 + 2] = uint8_t((state[j] >> 8) & 0xFF);
            hash[j * 4 + 3] = uint8_t(state[j] & 0xFF);
        }
        return hash;
    }
};

constexpr char B64_ENC[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

int b64Val(unsigned char c) {
    if (c >= 'A' && c <= 'Z') return c - 'A';
    if (c >= 'a' && c <= 'z') return c - 'a' + 26;
    if (c >= '0' && c <= '9') return c - '0' + 52;
    if (c == '+') return 62;
    if (c == '/') return 63;
    return -1;
}

}  // namespace

std::vector<uint8_t> CryptoV3::sha256(const uint8_t* data, size_t len) {
    Sha256Ctx ctx;
    if (data && len > 0) ctx.update(data, len);
    return ctx.final();
}

std::string CryptoV3::sha256Hex(const std::string& data) {
    auto d = sha256(reinterpret_cast<const uint8_t*>(data.data()), data.size());
    return bytesToHex(d.data(), d.size());
}

std::vector<uint8_t> CryptoV3::hmacSha256(const std::string& key, const uint8_t* data, size_t len) {
    std::array<uint8_t, 64> key_block{};
    if (key.size() > 64) {
        auto kh = sha256(reinterpret_cast<const uint8_t*>(key.data()), key.size());
        std::memcpy(key_block.data(), kh.data(), 32);
    } else if (!key.empty()) {
        std::memcpy(key_block.data(), key.data(), key.size());
    }

    std::array<uint8_t, 64> o_key_pad{};
    std::array<uint8_t, 64> i_key_pad{};
    for (size_t i = 0; i < 64; ++i) {
        o_key_pad[i] = key_block[i] ^ 0x5cU;
        i_key_pad[i] = key_block[i] ^ 0x36U;
    }

    Sha256Ctx inner;
    inner.update(i_key_pad.data(), 64);
    if (data && len > 0) inner.update(data, len);
    auto inner_hash = inner.final();

    Sha256Ctx outer;
    outer.update(o_key_pad.data(), 64);
    outer.update(inner_hash.data(), inner_hash.size());
    return outer.final();
}

std::string CryptoV3::hmacSha256Hex(const std::string& key, const std::string& data) {
    auto d = hmacSha256(key, reinterpret_cast<const uint8_t*>(data.data()), data.size());
    return bytesToHex(d.data(), d.size());
}

bool CryptoV3::constantTimeEquals(const std::string& a, const std::string& b) {
    if (a.size() != b.size()) return false;
    volatile uint8_t diff = 0;
    for (size_t i = 0; i < a.size(); ++i) {
        diff = static_cast<uint8_t>(diff | (static_cast<uint8_t>(std::tolower(static_cast<unsigned char>(a[i]))) ^
                                            static_cast<uint8_t>(std::tolower(static_cast<unsigned char>(b[i])))));
    }
    return diff == 0;
}

bool CryptoV3::constantTimeEqualsBytes(const uint8_t* a, const uint8_t* b, size_t len) {
    if (!a || !b) return false;
    volatile uint8_t diff = 0;
    for (size_t i = 0; i < len; ++i) {
        diff = static_cast<uint8_t>(diff | (a[i] ^ b[i]));
    }
    return diff == 0;
}

std::vector<uint8_t> CryptoV3::generateRandomBytes(size_t count) {
    std::vector<uint8_t> out(count, 0);
    if (count == 0) return out;
#ifdef _WIN32
    if (BCryptGenRandom(nullptr, out.data(), static_cast<ULONG>(count), BCRYPT_USE_SYSTEM_PREFERRED_RNG) == 0) {
        return out;
    }
#endif
    std::random_device rd;
    std::mt19937_64 rng((static_cast<uint64_t>(rd()) << 32) ^
                        static_cast<uint64_t>(std::chrono::high_resolution_clock::now().time_since_epoch().count()));
    for (size_t i = 0; i < count; ++i) {
        out[i] = static_cast<uint8_t>(rng() & 0xFF);
    }
    return out;
}

std::string CryptoV3::bytesToHex(const uint8_t* data, size_t len) {
    static constexpr char HEX[] = "0123456789abcdef";
    std::string out;
    out.reserve(len * 2);
    for (size_t i = 0; i < len; ++i) {
        out.push_back(HEX[(data[i] >> 4) & 0x0F]);
        out.push_back(HEX[data[i] & 0x0F]);
    }
    return out;
}

std::string CryptoV3::generateNonceHex(size_t byte_count) {
    auto rnd = generateRandomBytes(byte_count);
    return bytesToHex(rnd.data(), rnd.size());
}

std::string CryptoV3::base64Encode(const uint8_t* data, size_t len) {
    std::string out;
    out.reserve(((len + 2) / 3) * 4);
    for (size_t i = 0; i < len; i += 3) {
        uint32_t b = (uint32_t(data[i]) << 16);
        if (i + 1 < len) b |= (uint32_t(data[i + 1]) << 8);
        if (i + 2 < len) b |= uint32_t(data[i + 2]);
        out.push_back(B64_ENC[(b >> 18) & 0x3F]);
        out.push_back(B64_ENC[(b >> 12) & 0x3F]);
        out.push_back((i + 1 < len) ? B64_ENC[(b >> 6) & 0x3F] : '=');
        out.push_back((i + 2 < len) ? B64_ENC[b & 0x3F] : '=');
    }
    return out;
}

std::optional<std::vector<uint8_t>> CryptoV3::base64Decode(const std::string& encoded) {
    if (encoded.empty() || (encoded.size() % 4) != 0) return std::nullopt;
    std::vector<uint8_t> out;
    out.reserve((encoded.size() / 4) * 3);

    for (size_t i = 0; i < encoded.size(); i += 4) {
        unsigned char c0 = static_cast<unsigned char>(encoded[i]);
        unsigned char c1 = static_cast<unsigned char>(encoded[i + 1]);
        unsigned char c2 = static_cast<unsigned char>(encoded[i + 2]);
        unsigned char c3 = static_cast<unsigned char>(encoded[i + 3]);

        int v0 = b64Val(c0);
        int v1 = b64Val(c1);
        if (v0 < 0 || v1 < 0) return std::nullopt;

        bool pad2 = (c2 == '=');
        bool pad3 = (c3 == '=');
        if ((pad2 || pad3) && (i + 4 != encoded.size())) return std::nullopt;
        if (pad2 && !pad3) return std::nullopt;

        int v2 = pad2 ? 0 : b64Val(c2);
        int v3 = pad3 ? 0 : b64Val(c3);
        if ((!pad2 && v2 < 0) || (!pad3 && v3 < 0)) return std::nullopt;

        uint32_t triple = (uint32_t(v0) << 18) | (uint32_t(v1) << 12) | (uint32_t(v2) << 6) | uint32_t(v3);
        out.push_back(uint8_t((triple >> 16) & 0xFF));
        if (!pad2) out.push_back(uint8_t((triple >> 8) & 0xFF));
        if (!pad3) out.push_back(uint8_t(triple & 0xFF));
    }
    return out;
}

namespace {

std::vector<uint8_t> deriveKeystream(const std::string& key, const uint8_t* salt, size_t len) {
    std::vector<uint8_t> stream(len);
    size_t offset = 0;
    uint32_t counter = 1;
    while (offset < len) {
        std::vector<uint8_t> block_in;
        block_in.reserve(key.size() + CryptoV3::SALT_BYTES + 4);
        block_in.insert(block_in.end(), key.begin(), key.end());
        block_in.insert(block_in.end(), salt, salt + CryptoV3::SALT_BYTES);
        block_in.push_back(uint8_t(counter & 0xFF));
        block_in.push_back(uint8_t((counter >> 8) & 0xFF));
        block_in.push_back(uint8_t((counter >> 16) & 0xFF));
        block_in.push_back(uint8_t((counter >> 24) & 0xFF));

        auto digest = CryptoV3::sha256(block_in.data(), block_in.size());
        size_t chunk = std::min<size_t>(digest.size(), len - offset);
        std::memcpy(stream.data() + offset, digest.data(), chunk);
        offset += chunk;
        ++counter;
    }
    return stream;
}

}  // namespace

std::string CryptoV3::sealPayload(const std::string& plaintext, const std::string& site_secret) {
    auto salt = generateRandomBytes(SALT_BYTES);
    auto tag = hmacSha256(
        site_secret,
        reinterpret_cast<const uint8_t*>(plaintext.data()),
        plaintext.size()
    );
    auto ks = deriveKeystream(site_secret, salt.data(), plaintext.size());

    std::vector<uint8_t> envelope;
    envelope.reserve(SALT_BYTES + TAG_BYTES + plaintext.size());
    envelope.insert(envelope.end(), salt.begin(), salt.end());
    envelope.insert(envelope.end(), tag.begin(), tag.end());
    for (size_t i = 0; i < plaintext.size(); ++i) {
        envelope.push_back(static_cast<uint8_t>(plaintext[i]) ^ ks[i]);
    }
    return base64Encode(envelope.data(), envelope.size());
}

std::optional<std::string> CryptoV3::unsealPayload(
    const std::string& sealed_b64,
    const std::string& site_secret
) {
    auto decoded_opt = base64Decode(sealed_b64);
    if (!decoded_opt.has_value() || decoded_opt->size() < SALT_BYTES + TAG_BYTES) {
        return std::nullopt;
    }
    const auto& raw = *decoded_opt;
    const uint8_t* salt = raw.data();
    const uint8_t* expected_tag = raw.data() + SALT_BYTES;
    size_t ct_len = raw.size() - SALT_BYTES - TAG_BYTES;
    const uint8_t* ct = raw.data() + SALT_BYTES + TAG_BYTES;

    auto ks = deriveKeystream(site_secret, salt, ct_len);
    std::string plaintext(ct_len, '\0');
    for (size_t i = 0; i < ct_len; ++i) {
        plaintext[i] = static_cast<char>(ct[i] ^ ks[i]);
    }

    auto actual_tag = hmacSha256(
        site_secret,
        reinterpret_cast<const uint8_t*>(plaintext.data()),
        plaintext.size()
    );
    if (!constantTimeEqualsBytes(expected_tag, actual_tag.data(), TAG_BYTES)) {
        return std::nullopt;
    }
    return plaintext;
}

int64_t CryptoV3::currentUtcSeconds() {
    return std::chrono::duration_cast<std::chrono::seconds>(
               std::chrono::system_clock::now().time_since_epoch()
    ).count();
}

std::string CryptoV3::canonicalSigningString(const EnvelopeV3& env) {
    // Alphabetical key ordering excluding "hmac":
    // cipher_payload, msg_id, proto_ver, sender_hwid, target_ip, timestamp
    std::ostringstream oss;
    oss << "{\"cipher_payload\": \"" << jsonEscape(env.cipher_payload) << "\", "
        << "\"msg_id\": \"" << jsonEscape(env.msg_id) << "\", "
        << "\"proto_ver\": \"" << jsonEscape(env.proto_ver) << "\", "
        << "\"sender_hwid\": \"" << jsonEscape(env.sender_hwid) << "\", "
        << "\"target_ip\": \"" << jsonEscape(env.target_ip) << "\", "
        << "\"timestamp\": " << env.timestamp << "}";
    return oss.str();
}

EnvelopeV3 CryptoV3::buildEnvelope(
    const std::string& plaintext_json,
    const std::string& site_secret,
    const std::string& sender_hwid,
    const std::string& target_ip,
    int64_t override_timestamp
) {
    EnvelopeV3 env;
    env.proto_ver = PROTO_VERSION;
    env.msg_id = generateNonceHex(16);
    env.timestamp = (override_timestamp > 0) ? override_timestamp : currentUtcSeconds();
    env.sender_hwid = sender_hwid;
    env.target_ip = target_ip;
    env.cipher_payload = sealPayload(plaintext_json, site_secret);
    env.hmac = hmacSha256Hex(site_secret, canonicalSigningString(env));
    return env;
}

std::string CryptoV3::serializeEnvelopeJson(const EnvelopeV3& env) {
    std::ostringstream oss;
    oss << "{\"proto_ver\": \"" << jsonEscape(env.proto_ver) << "\", "
        << "\"msg_id\": \"" << jsonEscape(env.msg_id) << "\", "
        << "\"timestamp\": " << env.timestamp << ", "
        << "\"sender_hwid\": \"" << jsonEscape(env.sender_hwid) << "\", "
        << "\"target_ip\": \"" << jsonEscape(env.target_ip) << "\", "
        << "\"cipher_payload\": \"" << jsonEscape(env.cipher_payload) << "\", "
        << "\"hmac\": \"" << jsonEscape(env.hmac) << "\"}";
    return oss.str();
}

std::optional<EnvelopeV3> CryptoV3::parseEnvelopeJson(const std::string& json_str) {
    auto proto = jsonExtractString(json_str, "proto_ver");
    auto msg_id = jsonExtractString(json_str, "msg_id");
    auto ts = jsonExtractInt64(json_str, "timestamp");
    auto cipher = jsonExtractString(json_str, "cipher_payload");
    auto hmac = jsonExtractString(json_str, "hmac");
    if (!proto || !msg_id || !ts || !cipher) {
        return std::nullopt;
    }
    EnvelopeV3 env;
    env.proto_ver = *proto;
    env.msg_id = *msg_id;
    env.timestamp = *ts;
    env.sender_hwid = jsonExtractString(json_str, "sender_hwid").value_or("");
    env.target_ip = jsonExtractString(json_str, "target_ip").value_or("");
    env.cipher_payload = *cipher;
    env.hmac = hmac.value_or("");
    return env;
}

ReplayGuard::ReplayGuard(int64_t max_clock_skew_sec, int64_t nonce_ttl_sec, size_t max_entries)
    : max_clock_skew_sec_(max_clock_skew_sec),
      nonce_ttl_sec_(nonce_ttl_sec),
      max_entries_(max_entries) {}

void ReplayGuard::evictExpiredLocked(int64_t now_utc) {
    while (!fifo_.empty()) {
        const auto& front = fifo_.front();
        if ((now_utc - front.second) > nonce_ttl_sec_ || seen_nonces_.size() > max_entries_) {
            seen_nonces_.erase(front.first);
            fifo_.pop_front();
        } else {
            break;
        }
    }
}

VerifyResult ReplayGuard::verifyAndUnseal(
    const std::string& raw_json,
    const std::string& site_secret,
    int64_t* override_now_utc
) {
    VerifyResult res;
    auto env_opt = CryptoV3::parseEnvelopeJson(raw_json);
    if (!env_opt.has_value()) {
        res.status = VerifyStatus::InvalidJson;
        res.error_message = "Malformed v3.0 envelope JSON";
        return res;
    }
    res.envelope = *env_opt;

    // 1. Strict Protocol v3.0 check (zero v2.9.x downgrade)
    if (res.envelope.proto_ver != CryptoV3::PROTO_VERSION) {
        res.status = VerifyStatus::UnsupportedProtocolVersion;
        res.error_message = "Rejected: Commercial Protocol v3.0 required";
        return res;
    }

    // 2. Mandatory HMAC check before touching nonce cache cleanly
    if (res.envelope.hmac.size() != 64) {
        std::lock_guard<std::mutex> lk(mutex_);
        ++blocked_hmacs_;
        res.status = VerifyStatus::MissingSignature;
        res.error_message = "Rejected: Mandatory HMAC-SHA256 signature missing or invalid length";
        return res;
    }

    std::string expected_hmac = CryptoV3::hmacSha256Hex(
        site_secret,
        CryptoV3::canonicalSigningString(res.envelope)
    );
    if (!CryptoV3::constantTimeEquals(expected_hmac, res.envelope.hmac)) {
        std::lock_guard<std::mutex> lk(mutex_);
        ++blocked_hmacs_;
        res.status = VerifyStatus::InvalidHmac;
        res.error_message = "Rejected: HMAC-SHA256 verification failed";
        return res;
    }

    // 3. Anti-Replay Timestamp Window check
    int64_t now_utc = override_now_utc ? *override_now_utc : CryptoV3::currentUtcSeconds();
    int64_t skew = std::llabs(now_utc - res.envelope.timestamp);
    if (skew > max_clock_skew_sec_) {
        std::lock_guard<std::mutex> lk(mutex_);
        ++blocked_replays_;
        res.status = VerifyStatus::TimestampOutOfWindow;
        res.error_message = "Rejected: Timestamp outside +/-60s anti-replay window";
        return res;
    }

    // 4. Anti-Replay Nonce Cache check (requires >= 16-char unique msg_id)
    if (res.envelope.msg_id.size() < 16) {
        std::lock_guard<std::mutex> lk(mutex_);
        ++blocked_replays_;
        res.status = VerifyStatus::ReplayDetected;
        res.error_message = "Rejected: Invalid or short msg_id nonce";
        return res;
    }

    {
        std::lock_guard<std::mutex> lk(mutex_);
        evictExpiredLocked(now_utc);
        auto it = seen_nonces_.find(res.envelope.msg_id);
        if (it != seen_nonces_.end()) {
            ++blocked_replays_;
            res.status = VerifyStatus::ReplayDetected;
            res.error_message = "Rejected: Replay attack detected (duplicate msg_id nonce)";
            return res;
        }
        seen_nonces_[res.envelope.msg_id] = now_utc;
        fifo_.emplace_back(res.envelope.msg_id, now_utc);
        if (seen_nonces_.size() > max_entries_) {
            evictExpiredLocked(now_utc);
        }
    }

    // 5. Authenticated Decryption
    auto pt_opt = CryptoV3::unsealPayload(res.envelope.cipher_payload, site_secret);
    if (!pt_opt.has_value()) {
        res.status = VerifyStatus::DecryptFailed;
        res.error_message = "Rejected: Cipher payload integrity/decryption failed";
        return res;
    }

    res.ok = true;
    res.status = VerifyStatus::Ok;
    res.plaintext_json = *pt_opt;
    return res;
}

void ReplayGuard::clear() {
    std::lock_guard<std::mutex> lk(mutex_);
    seen_nonces_.clear();
    fifo_.clear();
    blocked_replays_ = 0;
    blocked_hmacs_ = 0;
}

size_t ReplayGuard::cachedNonceCount() const {
    std::lock_guard<std::mutex> lk(mutex_);
    return seen_nonces_.size();
}

uint64_t ReplayGuard::blockedReplayCount() const {
    std::lock_guard<std::mutex> lk(mutex_);
    return blocked_replays_;
}

uint64_t ReplayGuard::blockedInvalidHmacCount() const {
    std::lock_guard<std::mutex> lk(mutex_);
    return blocked_hmacs_;
}

std::string jsonEscape(const std::string& s) {
    std::string out;
    out.reserve(s.size() + 8);
    for (unsigned char c : s) {
        switch (c) {
            case '\"': out += "\\\""; break;
            case '\\': out += "\\\\"; break;
            case '\b': out += "\\b"; break;
            case '\f': out += "\\f"; break;
            case '\n': out += "\\n"; break;
            case '\r': out += "\\r"; break;
            case '\t': out += "\\t"; break;
            default:
                if (c < 0x20) {
                    char buf[7];
                    std::snprintf(buf, sizeof(buf), "\\u%04x", static_cast<unsigned int>(c));
                    out += buf;
                } else {
                    out.push_back(static_cast<char>(c));
                }
        }
    }
    return out;
}

namespace {

std::optional<size_t> findJsonKeyValuePos(const std::string& json, const std::string& key) {
    std::string needle = "\"" + key + "\"";
    bool in_str = false;
    for (size_t i = 0; i < json.size(); ++i) {
        if (json[i] == '\\' && in_str) {
            ++i;
            continue;
        }
        if (json[i] == '\"') {
            if (!in_str && json.compare(i, needle.size(), needle) == 0) {
                size_t p = i + needle.size();
                while (p < json.size() && std::isspace(static_cast<unsigned char>(json[p]))) ++p;
                if (p < json.size() && json[p] == ':') {
                    ++p;
                    while (p < json.size() && std::isspace(static_cast<unsigned char>(json[p]))) ++p;
                    return p;
                }
            }
            in_str = !in_str;
        }
    }
    return std::nullopt;
}

}  // namespace

std::optional<std::string> jsonExtractString(const std::string& json, const std::string& key) {
    auto pos_opt = findJsonKeyValuePos(json, key);
    if (!pos_opt.has_value()) return std::nullopt;
    size_t p = *pos_opt;
    if (p >= json.size() || json[p] != '\"') return std::nullopt;
    ++p;
    std::string out;
    while (p < json.size()) {
        char c = json[p++];
        if (c == '\"') return out;
        if (c == '\\' && p < json.size()) {
            char esc = json[p++];
            switch (esc) {
                case '\"': out.push_back('\"'); break;
                case '\\': out.push_back('\\'); break;
                case '/': out.push_back('/'); break;
                case 'b': out.push_back('\b'); break;
                case 'f': out.push_back('\f'); break;
                case 'n': out.push_back('\n'); break;
                case 'r': out.push_back('\r'); break;
                case 't': out.push_back('\t'); break;
                default: out.push_back(esc); break;
            }
        } else {
            out.push_back(c);
        }
    }
    return std::nullopt;
}

std::optional<int64_t> jsonExtractInt64(const std::string& json, const std::string& key) {
    auto pos_opt = findJsonKeyValuePos(json, key);
    if (!pos_opt.has_value()) return std::nullopt;
    size_t p = *pos_opt;
    if (p >= json.size()) return std::nullopt;
    size_t end = p;
    if (json[end] == '-') ++end;
    while (end < json.size() && std::isdigit(static_cast<unsigned char>(json[end]))) ++end;
    if (end == p || (end == p + 1 && json[p] == '-')) return std::nullopt;
    try {
        return std::stoll(json.substr(p, end - p));
    } catch (...) {
        return std::nullopt;
    }
}

std::optional<bool> jsonExtractBool(const std::string& json, const std::string& key) {
    auto pos_opt = findJsonKeyValuePos(json, key);
    if (!pos_opt.has_value()) return std::nullopt;
    size_t p = *pos_opt;
    auto isIdentChar = [](unsigned char c) { return std::isalnum(c) || c == '_'; };
    if (json.compare(p, 4, "true") == 0 &&
        (p + 4 >= json.size() || !isIdentChar(static_cast<unsigned char>(json[p + 4])))) {
        return true;
    }
    if (json.compare(p, 5, "false") == 0 &&
        (p + 5 >= json.size() || !isIdentChar(static_cast<unsigned char>(json[p + 5])))) {
        return false;
    }
    return std::nullopt;
}

}  // namespace pc_v3
