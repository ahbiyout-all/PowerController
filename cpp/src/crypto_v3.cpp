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

namespace {

using U256 = std::array<uint32_t, 8>;  // little-endian limbs: [0]=LSB .. [7]=MSB

constexpr U256 P256_P = {
    0xffffffffU, 0xffffffffU, 0xffffffffU, 0x00000000U,
    0x00000000U, 0x00000000U, 0x00000001U, 0xffffffffU
};
constexpr U256 P256_N = {
    0xfc632551U, 0xf3b9cac2U, 0xa7179e84U, 0xbce6faadU,
    0xffffffffU, 0xffffffffU, 0x00000000U, 0xffffffffU
};
constexpr U256 P256_B = {
    0x27d2604bU, 0x3bce3c3eU, 0xcc53b0f6U, 0x651d06b0U,
    0x769886bcU, 0xb3ebbd55U, 0xaa3a93e7U, 0x5ac635d8U
};
constexpr U256 P256_GX = {
    0xd898c296U, 0xf4a13945U, 0x2deb33a0U, 0x77037d81U,
    0x63a440f2U, 0xf8bce6e5U, 0xe12c4247U, 0x6b17d1f2U
};
constexpr U256 P256_GY = {
    0x37bf51f5U, 0xcbb64068U, 0x6b315eceU, 0x2bce3357U,
    0x7c0f9e16U, 0x8ee7eb4aU, 0xfe1a7f9bU, 0x4fe342e2U
};

bool u256IsZero(const U256& a) {
    for (uint32_t w : a) {
        if (w != 0) return false;
    }
    return true;
}

int u256Cmp(const U256& a, const U256& b) {
    for (int i = 7; i >= 0; --i) {
        if (a[i] < b[i]) return -1;
        if (a[i] > b[i]) return 1;
    }
    return 0;
}

bool u256GetBit(const U256& a, int bit) {
    return ((a[bit >> 5] >> (bit & 31)) & 1U) != 0;
}

U256 u256SubRaw(const U256& a, const U256& b, uint32_t* borrow_out = nullptr) {
    U256 r{};
    uint64_t borrow = 0;
    for (int i = 0; i < 8; ++i) {
        uint64_t diff = static_cast<uint64_t>(a[i]) - static_cast<uint64_t>(b[i]) - borrow;
        r[i] = static_cast<uint32_t>(diff & 0xFFFFFFFFULL);
        borrow = (diff >> 63) & 1ULL;
    }
    if (borrow_out) *borrow_out = static_cast<uint32_t>(borrow);
    return r;
}

U256 feAdd(const U256& a, const U256& b, const U256& mod = P256_P) {
    U256 r{};
    uint64_t carry = 0;
    for (int i = 0; i < 8; ++i) {
        uint64_t sum = static_cast<uint64_t>(a[i]) + static_cast<uint64_t>(b[i]) + carry;
        r[i] = static_cast<uint32_t>(sum & 0xFFFFFFFFULL);
        carry = sum >> 32;
    }
    if (carry || u256Cmp(r, mod) >= 0) {
        r = u256SubRaw(r, mod);
    }
    return r;
}

U256 feSub(const U256& a, const U256& b, const U256& mod = P256_P) {
    uint32_t borrow = 0;
    U256 r = u256SubRaw(a, b, &borrow);
    if (borrow) {
        uint64_t carry = 0;
        for (int i = 0; i < 8; ++i) {
            uint64_t sum = static_cast<uint64_t>(r[i]) + static_cast<uint64_t>(mod[i]) + carry;
            r[i] = static_cast<uint32_t>(sum & 0xFFFFFFFFULL);
            carry = sum >> 32;
        }
    }
    return r;
}

U256 feMul(const U256& a, const U256& b, const U256& mod = P256_P) {
    U256 res{};
    for (int i = 255; i >= 0; --i) {
        res = feAdd(res, res, mod);
        if (u256GetBit(b, i)) {
            res = feAdd(res, a, mod);
        }
    }
    return res;
}

U256 feSqr(const U256& a) {
    return feMul(a, a, P256_P);
}

// Compute a^(P256_P - 2) mod P256_P
U256 feInv(const U256& a) {
    U256 two{2, 0, 0, 0, 0, 0, 0, 0};
    U256 exp = u256SubRaw(P256_P, two);
    U256 res{1, 0, 0, 0, 0, 0, 0, 0};
    U256 base = a;
    for (int i = 0; i < 256; ++i) {
        if (u256GetBit(exp, i)) {
            res = feMul(res, base, P256_P);
        }
        base = feSqr(base);
    }
    return res;
}

struct JacPoint {
    U256 x{};
    U256 y{};
    U256 z{};
    bool isInfinity() const { return u256IsZero(z); }
};

JacPoint jacInfinity() {
    return JacPoint{{1, 0, 0, 0, 0, 0, 0, 0}, {1, 0, 0, 0, 0, 0, 0, 0}, {0}};
}

JacPoint jacDouble(const JacPoint& p) {
    if (p.isInfinity() || u256IsZero(p.y)) return jacInfinity();
    U256 y2 = feSqr(p.y);
    U256 xy2 = feMul(p.x, y2);
    U256 s = feAdd(xy2, xy2);
    s = feAdd(s, s);  // 4*X*Y^2

    U256 z2 = feSqr(p.z);
    U256 xp = feAdd(p.x, z2);
    U256 xm = feSub(p.x, z2);
    U256 xp_xm = feMul(xp, xm);
    U256 m = feAdd(feAdd(xp_xm, xp_xm), xp_xm);  // 3*(X - Z^2)*(X + Z^2)

    U256 m2 = feSqr(m);
    U256 s2 = feAdd(s, s);
    U256 x3 = feSub(m2, s2);

    U256 y4 = feSqr(y2);
    U256 y4_2 = feAdd(y4, y4);
    U256 y4_4 = feAdd(y4_2, y4_2);
    U256 y4_8 = feAdd(y4_4, y4_4);
    U256 y3 = feSub(feMul(m, feSub(s, x3)), y4_8);

    U256 yz = feMul(p.y, p.z);
    U256 z3 = feAdd(yz, yz);
    return JacPoint{x3, y3, z3};
}

JacPoint jacAdd(const JacPoint& p, const JacPoint& q) {
    if (p.isInfinity()) return q;
    if (q.isInfinity()) return p;

    U256 z1_2 = feSqr(p.z);
    U256 z2_2 = feSqr(q.z);
    U256 u1 = feMul(p.x, z2_2);
    U256 u2 = feMul(q.x, z1_2);

    U256 z1_3 = feMul(z1_2, p.z);
    U256 z2_3 = feMul(z2_2, q.z);
    U256 s1 = feMul(p.y, z2_3);
    U256 s2 = feMul(q.y, z1_3);

    if (u256Cmp(u1, u2) == 0) {
        if (u256Cmp(s1, s2) != 0) return jacInfinity();
        return jacDouble(p);
    }

    U256 h = feSub(u2, u1);
    U256 r = feSub(s2, s1);
    U256 h2 = feSqr(h);
    U256 h3 = feMul(h, h2);
    U256 v = feMul(u1, h2);

    U256 r2 = feSqr(r);
    U256 v2 = feAdd(v, v);
    U256 x3 = feSub(feSub(r2, h3), v2);
    U256 y3 = feSub(feMul(r, feSub(v, x3)), feMul(s1, h3));
    U256 z3 = feMul(feMul(h, p.z), q.z);
    return JacPoint{x3, y3, z3};
}

bool jacScalarMult(const U256& scalar, const U256& px, const U256& py, U256& out_x, U256& out_y) {
    JacPoint r0 = jacInfinity();
    JacPoint r1{px, py, {1, 0, 0, 0, 0, 0, 0, 0}};
    for (int i = 255; i >= 0; --i) {
        if (u256GetBit(scalar, i)) {
            r0 = jacAdd(r0, r1);
            r1 = jacDouble(r1);
        } else {
            r1 = jacAdd(r0, r1);
            r0 = jacDouble(r0);
        }
    }
    if (r0.isInfinity()) return false;
    U256 zinv = feInv(r0.z);
    U256 zinv2 = feSqr(zinv);
    U256 zinv3 = feMul(zinv2, zinv);
    out_x = feMul(r0.x, zinv2);
    out_y = feMul(r0.y, zinv3);
    return true;
}

bool isOnP256Curve(const U256& x, const U256& y) {
    if (u256Cmp(x, P256_P) >= 0 || u256Cmp(y, P256_P) >= 0) return false;
    U256 y2 = feSqr(y);
    U256 x2 = feSqr(x);
    U256 x3 = feMul(x2, x);
    U256 three_x = feAdd(feAdd(x, x), x);
    U256 rhs = feAdd(feSub(x3, three_x), P256_B);
    return u256Cmp(y2, rhs) == 0;
}

std::string u256ToHexBE(const U256& a) {
    std::array<uint8_t, 32> bytes{};
    for (int i = 0; i < 8; ++i) {
        uint32_t w = a[7 - i];
        bytes[i * 4 + 0] = static_cast<uint8_t>((w >> 24) & 0xFF);
        bytes[i * 4 + 1] = static_cast<uint8_t>((w >> 16) & 0xFF);
        bytes[i * 4 + 2] = static_cast<uint8_t>((w >> 8) & 0xFF);
        bytes[i * 4 + 3] = static_cast<uint8_t>(w & 0xFF);
    }
    return CryptoV3::bytesToHex(bytes.data(), bytes.size());
}

std::optional<U256> hexBEToU256(const std::string& hex) {
    if (hex.size() != 64) return std::nullopt;
    std::array<uint8_t, 32> bytes{};
    auto hexVal = [](unsigned char c) -> int {
        if (c >= '0' && c <= '9') return c - '0';
        if (c >= 'a' && c <= 'f') return c - 'a' + 10;
        if (c >= 'A' && c <= 'F') return c - 'A' + 10;
        return -1;
    };
    for (size_t i = 0; i < 32; ++i) {
        int hi = hexVal(static_cast<unsigned char>(hex[i * 2]));
        int lo = hexVal(static_cast<unsigned char>(hex[i * 2 + 1]));
        if (hi < 0 || lo < 0) return std::nullopt;
        bytes[i] = static_cast<uint8_t>((hi << 4) | lo);
    }
    U256 a{};
    for (int i = 0; i < 8; ++i) {
        a[7 - i] = (uint32_t(bytes[i * 4 + 0]) << 24) |
                   (uint32_t(bytes[i * 4 + 1]) << 16) |
                   (uint32_t(bytes[i * 4 + 2]) << 8) |
                   uint32_t(bytes[i * 4 + 3]);
    }
    return a;
}

std::string toLowerCopy(std::string s) {
    for (char& ch : s) ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
    return s;
}

}  // namespace

EcdhKeyPair CryptoV3::generateEcdhP256KeyPair() {
    U256 priv{};
    while (true) {
        auto rnd = generateRandomBytes(32);
        for (int i = 0; i < 8; ++i) {
            priv[7 - i] = (uint32_t(rnd[i * 4 + 0]) << 24) |
                          (uint32_t(rnd[i * 4 + 1]) << 16) |
                          (uint32_t(rnd[i * 4 + 2]) << 8) |
                          uint32_t(rnd[i * 4 + 3]);
        }
        if (!u256IsZero(priv) && u256Cmp(priv, P256_N) < 0) {
            U256 px{}, py{};
            if (jacScalarMult(priv, P256_GX, P256_GY, px, py)) {
                EcdhKeyPair kp;
                kp.private_key_hex = u256ToHexBE(priv);
                kp.public_key_hex = "04" + u256ToHexBE(px) + u256ToHexBE(py);
                return kp;
            }
        }
    }
}

std::optional<std::string> CryptoV3::computeEcdhP256SharedSecretHex(
    const std::string& private_key_hex,
    const std::string& peer_public_key_hex
) {
    auto priv_opt = hexBEToU256(private_key_hex);
    if (!priv_opt || u256IsZero(*priv_opt) || u256Cmp(*priv_opt, P256_N) >= 0) {
        return std::nullopt;
    }
    if (peer_public_key_hex.size() != 130 ||
        peer_public_key_hex[0] != '0' || peer_public_key_hex[1] != '4') {
        return std::nullopt;
    }
    auto px_opt = hexBEToU256(peer_public_key_hex.substr(2, 64));
    auto py_opt = hexBEToU256(peer_public_key_hex.substr(66, 64));
    if (!px_opt || !py_opt || !isOnP256Curve(*px_opt, *py_opt)) {
        return std::nullopt;
    }
    U256 sx{}, sy{};
    if (!jacScalarMult(*priv_opt, *px_opt, *py_opt, sx, sy)) {
        return std::nullopt;
    }
    return u256ToHexBE(sx);
}

std::string CryptoV3::computePairingSasCode(
    const std::string& pub_a_hex,
    const std::string& pub_b_hex,
    const std::string& scheduler_hwid,
    const std::string& client_hwid
) {
    std::string a = toLowerCopy(pub_a_hex);
    std::string b = toLowerCopy(pub_b_hex);
    if (b < a) std::swap(a, b);
    std::string material = "PC_V3_SAS:" + a + ":" + b + ":" +
                           toLowerCopy(scheduler_hwid) + ":" + toLowerCopy(client_hwid);
    auto digest = sha256(reinterpret_cast<const uint8_t*>(material.data()), material.size());
    uint32_t num = ((uint32_t(digest[0]) << 8) | uint32_t(digest[1])) % 10000U;
    char buf[8];
    std::snprintf(buf, sizeof(buf), "%04u", num);
    return std::string(buf);
}

std::string CryptoV3::derivePairingWrapKey(
    const std::string& shared_x_hex,
    const std::string& scheduler_hwid,
    const std::string& client_hwid
) {
    return sha256Hex(
        "PC_V3_PAIR_WRAP:" + toLowerCopy(shared_x_hex) + ":" +
        toLowerCopy(scheduler_hwid) + ":" + toLowerCopy(client_hwid)
    );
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
        res.error_message = "Rejected: Timestamp outside +/-" + std::to_string(max_clock_skew_sec_) + "s anti-replay window";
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

bool isValidUtf8(const std::string& s) {
    const size_t len = s.size();
    size_t i = 0;
    while (i < len) {
        unsigned char c = static_cast<unsigned char>(s[i]);
        if (c <= 0x7F) {
            ++i;
            continue;
        }
        size_t seq_len = 0;
        uint32_t cp = 0;
        uint32_t min_cp = 0;
        if ((c & 0xE0) == 0xC0) {
            seq_len = 2;
            cp = c & 0x1F;
            min_cp = 0x80;
        } else if ((c & 0xF0) == 0xE0) {
            seq_len = 3;
            cp = c & 0x0F;
            min_cp = 0x800;
        } else if ((c & 0xF8) == 0xF0) {
            seq_len = 4;
            cp = c & 0x07;
            min_cp = 0x10000;
        } else {
            return false;
        }
        if (i + seq_len > len) return false;
        for (size_t j = 1; j < seq_len; ++j) {
            unsigned char cc = static_cast<unsigned char>(s[i + j]);
            if ((cc & 0xC0) != 0x80) return false;
            cp = (cp << 6) | (cc & 0x3F);
        }
        if (cp < min_cp || cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)) {
            return false;
        }
        i += seq_len;
    }
    return true;
}

bool containsUtf8ReplacementChar(const std::string& s) {
    return s.find("\xEF\xBF\xBD") != std::string::npos;
}

std::string normalizeToUtf8(const std::string& s) {
    if (s.empty() || isValidUtf8(s)) {
        return s;
    }
#ifdef _WIN32
    int wlen = MultiByteToWideChar(CP_ACP, MB_ERR_INVALID_CHARS, s.data(), static_cast<int>(s.size()), nullptr, 0);
    if (wlen <= 0) {
        wlen = MultiByteToWideChar(CP_ACP, 0, s.data(), static_cast<int>(s.size()), nullptr, 0);
    }
    if (wlen > 0) {
        std::wstring wide(static_cast<size_t>(wlen), L'\0');
        MultiByteToWideChar(CP_ACP, 0, s.data(), static_cast<int>(s.size()), wide.data(), wlen);
        int u8len = WideCharToMultiByte(CP_UTF8, 0, wide.data(), wlen, nullptr, 0, nullptr, nullptr);
        if (u8len > 0) {
            std::string u8(static_cast<size_t>(u8len), '\0');
            WideCharToMultiByte(CP_UTF8, 0, wide.data(), wlen, u8.data(), u8len, nullptr, nullptr);
            return u8;
        }
    }
#endif
    // Fallback: preserve valid UTF-8 sequences and replace invalid bytes with clean '?' instead of emitting broken bytes
    std::string out;
    out.reserve(s.size());
    size_t i = 0;
    while (i < s.size()) {
        unsigned char c = static_cast<unsigned char>(s[i]);
        if (c <= 0x7F) {
            out.push_back(static_cast<char>(c));
            ++i;
            continue;
        }
        size_t seq_len = 0;
        uint32_t cp = 0;
        uint32_t min_cp = 0;
        if ((c & 0xE0) == 0xC0) { seq_len = 2; cp = c & 0x1F; min_cp = 0x80; }
        else if ((c & 0xF0) == 0xE0) { seq_len = 3; cp = c & 0x0F; min_cp = 0x800; }
        else if ((c & 0xF8) == 0xF0) { seq_len = 4; cp = c & 0x07; min_cp = 0x10000; }

        bool ok_seq = (seq_len > 0 && i + seq_len <= s.size());
        if (ok_seq) {
            for (size_t j = 1; j < seq_len; ++j) {
                unsigned char cc = static_cast<unsigned char>(s[i + j]);
                if ((cc & 0xC0) != 0x80) { ok_seq = false; break; }
                cp = (cp << 6) | (cc & 0x3F);
            }
            if (ok_seq && (cp < min_cp || cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF))) {
                ok_seq = false;
            }
        }
        if (ok_seq) {
            out.append(s, i, seq_len);
            i += seq_len;
        } else {
            out.push_back('?');
            ++i;
        }
    }
    return out;
}

std::string jsonEscape(const std::string& raw) {
    const std::string normalized = isValidUtf8(raw) ? raw : normalizeToUtf8(raw);
    std::string out;
    out.reserve(normalized.size() + 8);
    for (unsigned char c : normalized) {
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
    int obj_depth = 0;
    int arr_depth = 0;
    std::optional<size_t> nested_fallback;

    bool seen_first_token = false;
    bool is_root_object = false;

    for (size_t i = 0; i < json.size(); ++i) {
        char ch = json[i];
        if (!seen_first_token && !std::isspace(static_cast<unsigned char>(ch))) {
            seen_first_token = true;
            is_root_object = (ch == '{');
        }
        if (in_str) {
            if (ch == '\\') {
                ++i;
            } else if (ch == '\"') {
                in_str = false;
            }
            continue;
        }
        if (ch == '\"') {
            if (json.compare(i, needle.size(), needle) == 0) {
                size_t p = i + needle.size();
                while (p < json.size() && std::isspace(static_cast<unsigned char>(json[p]))) ++p;
                if (p < json.size() && json[p] == ':') {
                    ++p;
                    while (p < json.size() && std::isspace(static_cast<unsigned char>(json[p]))) ++p;
                    if (is_root_object && obj_depth == 1 && arr_depth == 0) {
                        return p;
                    }
                    if (!nested_fallback.has_value()) {
                        nested_fallback = p;
                    }
                }
            }
            in_str = true;
            continue;
        }
        if (ch == '{') {
            ++obj_depth;
        } else if (ch == '}') {
            if (obj_depth > 0) --obj_depth;
        } else if (ch == '[') {
            ++arr_depth;
        } else if (ch == ']') {
            if (arr_depth > 0) --arr_depth;
        }
    }
    return nested_fallback;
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
                case 'u': {
                    auto parseHex4 = [&](size_t pos, uint32_t& val) -> bool {
                        if (pos + 4 > json.size()) return false;
                        val = 0;
                        for (size_t i = 0; i < 4; ++i) {
                            char hc = json[pos + i];
                            val <<= 4;
                            if (hc >= '0' && hc <= '9') val |= static_cast<uint32_t>(hc - '0');
                            else if (hc >= 'a' && hc <= 'f') val |= static_cast<uint32_t>(hc - 'a' + 10);
                            else if (hc >= 'A' && hc <= 'F') val |= static_cast<uint32_t>(hc - 'A' + 10);
                            else return false;
                        }
                        return true;
                    };
                    auto appendUtf8 = [&](uint32_t cp) {
                        if (cp <= 0x7F) {
                            out.push_back(static_cast<char>(cp));
                        } else if (cp <= 0x7FF) {
                            out.push_back(static_cast<char>(0xC0 | (cp >> 6)));
                            out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
                        } else if (cp <= 0xFFFF) {
                            out.push_back(static_cast<char>(0xE0 | (cp >> 12)));
                            out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
                            out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
                        } else if (cp <= 0x10FFFF) {
                            out.push_back(static_cast<char>(0xF0 | (cp >> 18)));
                            out.push_back(static_cast<char>(0x80 | ((cp >> 12) & 0x3F)));
                            out.push_back(static_cast<char>(0x80 | ((cp >> 6) & 0x3F)));
                            out.push_back(static_cast<char>(0x80 | (cp & 0x3F)));
                        }
                    };
                    uint32_t cp = 0;
                    if (!parseHex4(p, cp)) {
                        out.push_back('u');
                        break;
                    }
                    p += 4;
                    if (cp >= 0xD800 && cp <= 0xDBFF) {
                        uint32_t low = 0;
                        if (p + 6 <= json.size() && json[p] == '\\' && json[p + 1] == 'u' &&
                            parseHex4(p + 2, low) && low >= 0xDC00 && low <= 0xDFFF) {
                            cp = 0x10000 + (((cp - 0xD800) << 10) | (low - 0xDC00));
                            p += 6;
                        } else {
                            cp = 0xFFFD;
                        }
                    } else if (cp >= 0xDC00 && cp <= 0xDFFF) {
                        cp = 0xFFFD;
                    }
                    appendUtf8(cp);
                    break;
                }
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

std::optional<std::string> jsonExtractArrayRaw(const std::string& json, const std::string& key) {
    auto pos_opt = findJsonKeyValuePos(json, key);
    if (!pos_opt.has_value()) return std::nullopt;
    size_t p = *pos_opt;
    if (p >= json.size() || json[p] != '[') return std::nullopt;
    int depth = 0;
    bool in_str = false;
    for (size_t i = p; i < json.size(); ++i) {
        char c = json[i];
        if (c == '\\' && in_str) {
            ++i;
            continue;
        }
        if (c == '\"') {
            in_str = !in_str;
            continue;
        }
        if (in_str) continue;
        if (c == '[') ++depth;
        else if (c == ']') {
            --depth;
            if (depth == 0) {
                return json.substr(p, i - p + 1);
            }
        }
    }
    return std::nullopt;
}

}  // namespace pc_v3
