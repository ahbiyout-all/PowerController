/*
 * schedule_crypto.cpp
 * PowerController Pure Custom Schedule Cryptography & Integrity Engine (순수 창작 스케줄 암호화 및 무결성 검증 엔진)
 *
 * Copyright (c) 2026 PowerController Project. All rights reserved.
 * Licensed under the Apache License, Version 2.0.
 *
 * Description:
 *  - Ultra-fast SHA-256 hashing and HMAC-SHA256 digital signature computation
 *  - Authenticated envelope seal/unseal encryption for schedule distribution
 *  - Uses RAII ScopedModule and std::vector while preserving exact extern "C" ABI & wire format
 */

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <algorithm>
#include <array>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <vector>

#define CRYPTO_API extern "C" __declspec(dllexport)

namespace {

constexpr const char* kDefaultMasterSalt = "PowerController_v2.9.1_Enterprise_SecKey_2026";
constexpr const char kB64Table[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

class ScopedModule {
public:
    explicit ScopedModule(HMODULE mod) noexcept : mod_(mod) {}
    ~ScopedModule() noexcept {
        if (mod_ != nullptr) {
            FreeLibrary(mod_);
        }
    }
    ScopedModule(const ScopedModule&) = delete;
    ScopedModule& operator=(const ScopedModule&) = delete;

    HMODULE get() const noexcept { return mod_; }

private:
    HMODULE mod_;
};

void SecureWipe(void* ptr, std::size_t len) noexcept {
    volatile unsigned char* p = static_cast<volatile unsigned char*>(ptr);
    for (std::size_t i = 0; i < len; ++i) {
        p[i] = 0;
    }
}

/* --------------------------------------------------------------------------
 * Pure C++ SHA-256 & HMAC-SHA256 (Deterministic)
 * -------------------------------------------------------------------------- */

struct Sha256Ctx {
    std::uint32_t state[8];
    std::uint64_t bit_count;
    unsigned char buffer[64];
};

inline std::uint32_t Rotr(std::uint32_t x, std::uint32_t n) noexcept {
    return (x >> n) | (x << (32U - n));
}
inline std::uint32_t Ch(std::uint32_t x, std::uint32_t y, std::uint32_t z) noexcept {
    return (x & y) ^ (~x & z);
}
inline std::uint32_t Maj(std::uint32_t x, std::uint32_t y, std::uint32_t z) noexcept {
    return (x & y) ^ (x & z) ^ (y & z);
}
inline std::uint32_t Sigma0(std::uint32_t x) noexcept {
    return Rotr(x, 2) ^ Rotr(x, 13) ^ Rotr(x, 22);
}
inline std::uint32_t Sigma1(std::uint32_t x) noexcept {
    return Rotr(x, 6) ^ Rotr(x, 11) ^ Rotr(x, 25);
}
inline std::uint32_t Sigma0L(std::uint32_t x) noexcept {
    return Rotr(x, 7) ^ Rotr(x, 18) ^ (x >> 3);
}
inline std::uint32_t Sigma1L(std::uint32_t x) noexcept {
    return Rotr(x, 17) ^ Rotr(x, 19) ^ (x >> 10);
}

constexpr std::uint32_t kSha256K[64] = {
    0x428a2f98U, 0x71374491U, 0xb5c0fbcfU, 0xe9b5dba5U, 0x3956c25bU, 0x59f111f1U, 0x923f82a4U, 0xab1c5ed5U,
    0xd807aa98U, 0x12835b01U, 0x243185beU, 0x550c7dc3U, 0x72be5d74U, 0x80deb1feU, 0x9bdc06a7U, 0xc19bf174U,
    0xe49b69c1U, 0xefbe4786U, 0x0fc19dc6U, 0x240ca1ccU, 0x2de92c6fU, 0x4a7484aaU, 0x5cb0a9dcU, 0x76f988daU,
    0x983e5152U, 0xa831c66dU, 0xb00327c8U, 0xbf597fc7U, 0xc6e00bf3U, 0xd5a79147U, 0x06ca6351U, 0x14292967U,
    0x27b70a85U, 0x2e1b2138U, 0x4d2c6dfcU, 0x53380d13U, 0x650a7354U, 0x766a0abbU, 0x81c2c92eU, 0x92722c85U,
    0xa2bfe8a1U, 0xa81a664bU, 0xc24b8b70U, 0xc76c51a3U, 0xd192e819U, 0xd6990624U, 0xf40e3585U, 0x106aa070U,
    0x19a4c116U, 0x1e376c08U, 0x2748774cU, 0x34b0bcb5U, 0x391c0cb3U, 0x4ed8aa4aU, 0x5b9cca4fU, 0x682e6ff3U,
    0x748f82eeU, 0x78a5636fU, 0x84c87814U, 0x8cc70208U, 0x90befffaU, 0xa4506cebU, 0xbef9a3f7U, 0xc67178f2U
};

void Sha256Transform(Sha256Ctx& ctx, const unsigned char data[64]) noexcept {
    std::uint32_t m[64]{};
    for (int i = 0; i < 16; ++i) {
        m[i] = (static_cast<std::uint32_t>(data[i * 4]) << 24) |
               (static_cast<std::uint32_t>(data[i * 4 + 1]) << 16) |
               (static_cast<std::uint32_t>(data[i * 4 + 2]) << 8) |
               static_cast<std::uint32_t>(data[i * 4 + 3]);
    }
    for (int i = 16; i < 64; ++i) {
        m[i] = Sigma1L(m[i - 2]) + m[i - 7] + Sigma0L(m[i - 15]) + m[i - 16];
    }

    std::uint32_t a = ctx.state[0], b = ctx.state[1], c = ctx.state[2], d = ctx.state[3];
    std::uint32_t e = ctx.state[4], f = ctx.state[5], g = ctx.state[6], h = ctx.state[7];

    for (int i = 0; i < 64; ++i) {
        const std::uint32_t t1 = h + Sigma1(e) + Ch(e, f, g) + kSha256K[i] + m[i];
        const std::uint32_t t2 = Sigma0(a) + Maj(a, b, c);
        h = g; g = f; f = e; e = d + t1;
        d = c; c = b; b = a; a = t1 + t2;
    }

    ctx.state[0] += a; ctx.state[1] += b; ctx.state[2] += c; ctx.state[3] += d;
    ctx.state[4] += e; ctx.state[5] += f; ctx.state[6] += g; ctx.state[7] += h;
}

void Sha256Init(Sha256Ctx& ctx) noexcept {
    ctx.bit_count = 0;
    ctx.state[0] = 0x6a09e667U; ctx.state[1] = 0xbb67ae85U;
    ctx.state[2] = 0x3c6ef372U; ctx.state[3] = 0xa54ff53aU;
    ctx.state[4] = 0x510e527fU; ctx.state[5] = 0x9b05688cU;
    ctx.state[6] = 0x1f83d9abU; ctx.state[7] = 0x5be0cd19U;
}

void Sha256Update(Sha256Ctx& ctx, const unsigned char* data, std::size_t len) noexcept {
    for (std::size_t i = 0; i < len; ++i) {
        ctx.buffer[(ctx.bit_count / 8) % 64] = data[i];
        ctx.bit_count += 8;
        if ((ctx.bit_count / 8) % 64 == 0) {
            Sha256Transform(ctx, ctx.buffer);
        }
    }
}

void Sha256Final(Sha256Ctx& ctx, unsigned char hash[32]) noexcept {
    std::size_t i = static_cast<std::size_t>((ctx.bit_count / 8) % 64);
    ctx.buffer[i++] = 0x80;
    if (i > 56) {
        while (i < 64) ctx.buffer[i++] = 0x00;
        Sha256Transform(ctx, ctx.buffer);
        std::memset(ctx.buffer, 0, 56);
    } else {
        while (i < 56) ctx.buffer[i++] = 0x00;
    }
    for (int j = 0; j < 8; ++j) {
        ctx.buffer[63 - j] = static_cast<unsigned char>((ctx.bit_count >> (j * 8)) & 0xFFU);
    }
    Sha256Transform(ctx, ctx.buffer);
    for (std::size_t idx = 0; idx < 8; ++idx) {
        hash[idx * 4]     = static_cast<unsigned char>((ctx.state[idx] >> 24) & 0xFFU);
        hash[idx * 4 + 1] = static_cast<unsigned char>((ctx.state[idx] >> 16) & 0xFFU);
        hash[idx * 4 + 2] = static_cast<unsigned char>((ctx.state[idx] >> 8) & 0xFFU);
        hash[idx * 4 + 3] = static_cast<unsigned char>(ctx.state[idx] & 0xFFU);
    }
}

void Sha256Bytes(const unsigned char* data, std::size_t len, unsigned char hash[32]) noexcept {
    Sha256Ctx ctx{};
    Sha256Init(ctx);
    Sha256Update(ctx, data, len);
    Sha256Final(ctx, hash);
}

void HmacSha256(
    const unsigned char* key,
    std::size_t key_len,
    const unsigned char* data,
    std::size_t data_len,
    unsigned char out[32]
) noexcept {
    unsigned char k[64]{};
    unsigned char k_ipad[64]{};
    unsigned char k_opad[64]{};
    unsigned char inner_hash[32]{};

    if (key_len > 64) {
        Sha256Bytes(key, key_len, k);
    } else if (key_len > 0) {
        std::memcpy(k, key, key_len);
    }

    for (std::size_t i = 0; i < 64; ++i) {
        k_ipad[i] = static_cast<unsigned char>(k[i] ^ 0x36U);
        k_opad[i] = static_cast<unsigned char>(k[i] ^ 0x5cU);
    }

    Sha256Ctx ctx{};
    Sha256Init(ctx);
    Sha256Update(ctx, k_ipad, 64);
    Sha256Update(ctx, data, data_len);
    Sha256Final(ctx, inner_hash);

    Sha256Init(ctx);
    Sha256Update(ctx, k_opad, 64);
    Sha256Update(ctx, inner_hash, 32);
    Sha256Final(ctx, out);

    SecureWipe(k, sizeof(k));
    SecureWipe(k_ipad, sizeof(k_ipad));
    SecureWipe(k_opad, sizeof(k_opad));
    SecureWipe(inner_hash, sizeof(inner_hash));
}

int Base64Encode(const unsigned char* src, std::size_t len, char* out, std::size_t max_out) noexcept {
    const std::size_t out_len = 4 * ((len + 2) / 3);
    if (out_len + 1 > max_out) {
        return 0;
    }

    std::size_t j = 0;
    for (std::size_t i = 0; i < len; i += 3) {
        const unsigned int a = src[i];
        const unsigned int b = (i + 1 < len) ? src[i + 1] : 0;
        const unsigned int c = (i + 2 < len) ? src[i + 2] : 0;
        const unsigned int triple = (a << 16) | (b << 8) | c;

        out[j++] = kB64Table[(triple >> 18) & 0x3F];
        out[j++] = kB64Table[(triple >> 12) & 0x3F];
        out[j++] = (i + 1 < len) ? kB64Table[(triple >> 6) & 0x3F] : '=';
        out[j++] = (i + 2 < len) ? kB64Table[triple & 0x3F] : '=';
    }
    out[j] = '\0';
    return static_cast<int>(j);
}

int Base64Decode(const char* src, unsigned char* out, std::size_t max_out) noexcept {
    int dtable[256];
    std::fill_n(dtable, 256, -1);
    for (int i = 0; i < 64; ++i) {
        dtable[static_cast<unsigned char>(kB64Table[i])] = i;
    }
    dtable[static_cast<unsigned char>('=')] = 0;

    const std::size_t len = std::strlen(src);
    if (len == 0 || (len % 4) != 0) {
        return -1;
    }

    std::size_t j = 0;
    for (std::size_t i = 0; i < len; i += 4) {
        const unsigned char c0 = static_cast<unsigned char>(src[i]);
        const unsigned char c1 = static_cast<unsigned char>(src[i + 1]);
        const unsigned char c2 = static_cast<unsigned char>(src[i + 2]);
        const unsigned char c3 = static_cast<unsigned char>(src[i + 3]);
        if (c0 == '=' || c1 == '=') return -1;
        if ((c2 == '=' || c3 == '=') && (i + 4 < len)) return -1;
        if (c2 == '=' && c3 != '=') return -1;

        const int a = dtable[c0];
        const int b = dtable[c1];
        const int c = dtable[c2];
        const int d = dtable[c3];
        if (a < 0 || b < 0 || c < 0 || d < 0) return -1;

        const unsigned int triple =
            (static_cast<unsigned int>(a) << 18) |
            (static_cast<unsigned int>(b) << 12) |
            (static_cast<unsigned int>(c) << 6) |
            static_cast<unsigned int>(d);
        if (j < max_out) out[j++] = static_cast<unsigned char>((triple >> 16) & 0xFF);
        if (c2 != '=' && j < max_out) out[j++] = static_cast<unsigned char>((triple >> 8) & 0xFF);
        if (c3 != '=' && j < max_out) out[j++] = static_cast<unsigned char>(triple & 0xFF);
    }
    return static_cast<int>(j);
}

void DeriveKeystream(
    const char* key,
    const unsigned char* salt,
    std::size_t salt_len,
    unsigned char* stream,
    std::size_t stream_len
) noexcept {
    unsigned char block[32]{};
    std::size_t generated = 0;
    unsigned int counter = 1;
    const std::size_t key_len = std::strlen(key);

    while (generated < stream_len) {
        Sha256Ctx ctx{};
        Sha256Init(ctx);
        Sha256Update(ctx, reinterpret_cast<const unsigned char*>(key), key_len);
        Sha256Update(ctx, salt, salt_len);
        Sha256Update(ctx, reinterpret_cast<const unsigned char*>(&counter), sizeof(counter));
        Sha256Final(ctx, block);

        const std::size_t to_copy = (std::min)(stream_len - generated, static_cast<std::size_t>(32));
        std::memcpy(stream + generated, block, to_copy);
        generated += to_copy;
        ++counter;
    }
    SecureWipe(block, sizeof(block));
}

bool ConstantTimeCompare(const char* a, const char* b, std::size_t len) noexcept {
    unsigned int diff = 0;
    for (std::size_t i = 0; i < len; ++i) {
        diff |= static_cast<unsigned int>(
            static_cast<unsigned char>(a[i]) ^ static_cast<unsigned char>(b[i])
        );
    }
    return (diff == 0);
}

typedef BOOLEAN (APIENTRY *pfnRtlGenRandom)(PVOID, ULONG);

void GenerateSecureRandomBytes(unsigned char* out_buf, std::size_t len) noexcept {
    {
        ScopedModule hAdv(LoadLibraryA("advapi32.dll"));
        if (hAdv.get() != nullptr) {
            auto rtlGenRandom = reinterpret_cast<pfnRtlGenRandom>(
                GetProcAddress(hAdv.get(), "SystemFunction036"));
            if (rtlGenRandom != nullptr && rtlGenRandom(out_buf, static_cast<ULONG>(len))) {
                return;
            }
        }
    }

    // High-resolution entropy fallback hashed via SHA-256.
    LARGE_INTEGER qpc{};
    QueryPerformanceCounter(&qpc);
    unsigned char seed_in[32]{};
    const DWORD pid = GetCurrentProcessId();
    const DWORD tid = GetCurrentThreadId();
    const ULONGLONG ticks = GetTickCount64();
    const unsigned int r = static_cast<unsigned int>(std::rand());
    std::memcpy(seed_in, &qpc.QuadPart, sizeof(qpc.QuadPart));
    std::memcpy(seed_in + 8, &ticks, sizeof(ticks));
    std::memcpy(seed_in + 16, &pid, sizeof(pid));
    std::memcpy(seed_in + 20, &tid, sizeof(tid));
    std::memcpy(seed_in + 24, &r, sizeof(r));
    std::memcpy(seed_in + 28, &out_buf, 4);

    unsigned char digest[32]{};
    Sha256Bytes(seed_in, sizeof(seed_in), digest);
    std::memcpy(out_buf, digest, (std::min)(len, sizeof(digest)));
}

void BytesToHexLower(const unsigned char* bytes, std::size_t count, char* out_hex) noexcept {
    static constexpr char kHex[] = "0123456789abcdef";
    for (std::size_t i = 0; i < count; ++i) {
        out_hex[i * 2] = kHex[(bytes[i] >> 4) & 0x0F];
        out_hex[i * 2 + 1] = kHex[bytes[i] & 0x0F];
    }
    out_hex[count * 2] = '\0';
}

}  // namespace

BOOL WINAPI DllMain(HINSTANCE hinstDLL, DWORD fdwReason, LPVOID /*lpvReserved*/) {
    if (fdwReason == DLL_PROCESS_ATTACH) {
        DisableThreadLibraryCalls(hinstDLL);
    }
    return TRUE;
}

/* --------------------------------------------------------------------------
 * Exported C ABI Functions
 * -------------------------------------------------------------------------- */

CRYPTO_API BOOL NativeComputeSHA256(const unsigned char* data, int data_len, char* out_hex, int max_hex_len) {
    if (data == nullptr || data_len < 0 || out_hex == nullptr || max_hex_len < 65) {
        return FALSE;
    }

    unsigned char hash[32]{};
    Sha256Bytes(data, static_cast<std::size_t>(data_len), hash);
    BytesToHexLower(hash, sizeof(hash), out_hex);
    return TRUE;
}

CRYPTO_API BOOL NativeGenerateHMAC(const char* data, const char* key, char* out_hmac_hex, int max_len) {
    if (data == nullptr || out_hmac_hex == nullptr || max_len < 65) {
        return FALSE;
    }
    const char* use_key = (key != nullptr && key[0] != '\0') ? key : kDefaultMasterSalt;

    unsigned char out[32]{};
    HmacSha256(
        reinterpret_cast<const unsigned char*>(use_key),
        std::strlen(use_key),
        reinterpret_cast<const unsigned char*>(data),
        std::strlen(data),
        out
    );
    BytesToHexLower(out, sizeof(out), out_hmac_hex);
    return TRUE;
}

CRYPTO_API BOOL NativeVerifyScheduleSignature(const char* json_data, const char* signature_hex, const char* master_key) {
    if (json_data == nullptr || signature_hex == nullptr || std::strlen(signature_hex) != 64) {
        return FALSE;
    }

    char computed[65]{};
    if (!NativeGenerateHMAC(json_data, master_key, computed, static_cast<int>(sizeof(computed)))) {
        return FALSE;
    }

    return ConstantTimeCompare(computed, signature_hex, 64) ? TRUE : FALSE;
}

CRYPTO_API int NativeEncryptSchedule(const char* plaintext, const char* master_key, char* out_b64, int max_out_len) {
    if (plaintext == nullptr || out_b64 == nullptr || max_out_len <= 0) {
        return -1;
    }
    const std::size_t pt_len = std::strlen(plaintext);
    const char* use_key = (master_key != nullptr && master_key[0] != '\0') ? master_key : kDefaultMasterSalt;

    unsigned char salt[16]{};
    GenerateSecureRandomBytes(salt, sizeof(salt));

    std::vector<unsigned char> envelope;
    try {
        envelope.resize(16 + 32 + pt_len);
    } catch (...) {
        return -1;
    }

    std::memcpy(envelope.data(), salt, 16);

    unsigned char hmac_tag[32]{};
    HmacSha256(
        reinterpret_cast<const unsigned char*>(use_key),
        std::strlen(use_key),
        reinterpret_cast<const unsigned char*>(plaintext),
        pt_len,
        hmac_tag
    );
    std::memcpy(envelope.data() + 16, hmac_tag, 32);

    if (pt_len > 0) {
        std::vector<unsigned char> keystream;
        try {
            keystream.resize(pt_len);
        } catch (...) {
            return -1;
        }
        DeriveKeystream(use_key, salt, 16, keystream.data(), pt_len);
        for (std::size_t i = 0; i < pt_len; ++i) {
            envelope[48 + i] = static_cast<unsigned char>(plaintext[i]) ^ keystream[i];
        }
        SecureWipe(keystream.data(), keystream.size());
    }

    return Base64Encode(envelope.data(), envelope.size(), out_b64, static_cast<std::size_t>(max_out_len));
}

CRYPTO_API int NativeDecryptSchedule(const char* in_b64, const char* master_key, char* out_plaintext, int max_out_len) {
    if (in_b64 == nullptr || out_plaintext == nullptr || max_out_len <= 0) {
        return -1;
    }
    const char* use_key = (master_key != nullptr && master_key[0] != '\0') ? master_key : kDefaultMasterSalt;

    const std::size_t in_len = std::strlen(in_b64);
    if (in_len == 0) {
        return -1;
    }

    std::vector<unsigned char> decoded;
    try {
        decoded.resize(in_len);
    } catch (...) {
        return -1;
    }

    const int decoded_len = Base64Decode(in_b64, decoded.data(), decoded.size());
    if (decoded_len < 48) {
        return -1;
    }

    unsigned char salt[16]{};
    unsigned char expected_hmac[32]{};
    std::memcpy(salt, decoded.data(), 16);
    std::memcpy(expected_hmac, decoded.data() + 16, 32);

    const std::size_t pt_len = static_cast<std::size_t>(decoded_len - 48);
    if (pt_len + 1 > static_cast<std::size_t>(max_out_len)) {
        return -1;
    }

    if (pt_len > 0) {
        std::vector<unsigned char> keystream;
        try {
            keystream.resize(pt_len);
        } catch (...) {
            return -1;
        }
        DeriveKeystream(use_key, salt, 16, keystream.data(), pt_len);
        for (std::size_t i = 0; i < pt_len; ++i) {
            out_plaintext[i] = static_cast<char>(decoded[48 + i] ^ keystream[i]);
        }
        SecureWipe(keystream.data(), keystream.size());
    }
    out_plaintext[pt_len] = '\0';

    // Verify HMAC integrity in constant time.
    unsigned char computed_hmac[32]{};
    HmacSha256(
        reinterpret_cast<const unsigned char*>(use_key),
        std::strlen(use_key),
        reinterpret_cast<const unsigned char*>(out_plaintext),
        pt_len,
        computed_hmac
    );
    if (!ConstantTimeCompare(reinterpret_cast<const char*>(expected_hmac), reinterpret_cast<const char*>(computed_hmac), 32)) {
        SecureWipe(out_plaintext, static_cast<std::size_t>(max_out_len));
        return -2;  // Tampered or corrupted data error.
    }

    return static_cast<int>(pt_len);
}
