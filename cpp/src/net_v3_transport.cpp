#include "pc_v3/net_v3_transport.hpp"

#include <algorithm>
#include <array>
#include <cctype>
#include <chrono>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <future>
#include <iomanip>
#include <mutex>
#include <sstream>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef NOMINMAX
#define NOMINMAX
#endif
#include <winsock2.h>
#include <ws2tcpip.h>
#include <iphlpapi.h>
#pragma comment(lib, "ws2_32.lib")
#pragma comment(lib, "iphlpapi.lib")
#else
#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <ifaddrs.h>
#include <net/if.h>
#include <netdb.h>
#include <netinet/in.h>
#include <netpacket/packet.h>
#include <poll.h>
#include <sys/socket.h>
#include <unistd.h>
#endif

namespace pc_v3 {

namespace {

#ifdef _WIN32
using NativeSocket = SOCKET;
void closeSocket(uintptr_t s) {
    if (s != INVALID_SOCKET) {
        ::shutdown(static_cast<SOCKET>(s), SD_BOTH);
        closesocket(static_cast<SOCKET>(s));
    }
}
void setSocketTimeouts(SOCKET s, int ms) {
    DWORD tv = static_cast<DWORD>(ms);
    setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, reinterpret_cast<const char*>(&tv), sizeof(tv));
    setsockopt(s, SOL_SOCKET, SO_SNDTIMEO, reinterpret_cast<const char*>(&tv), sizeof(tv));
}
#else
using NativeSocket = int;
void closeSocket(int s) {
    if (s >= 0) {
        ::shutdown(s, SHUT_RDWR);
        ::close(s);
    }
}
void setSocketTimeouts(int s, int ms) {
    struct timeval tv{};
    tv.tv_sec = ms / 1000;
    tv.tv_usec = (ms % 1000) * 1000;
    setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
    setsockopt(s, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));
}
#endif

std::string ipToString(const sockaddr_in& addr) {
    char buf[INET_ADDRSTRLEN]{};
    inet_ntop(AF_INET, &addr.sin_addr, buf, sizeof(buf));
    return std::string(buf);
}

bool sendAll(NativeSocket s, const char* data, size_t len) {
    size_t sent = 0;
    while (sent < len) {
#ifdef _WIN32
        int n = ::send(s, data + sent, static_cast<int>(len - sent), 0);
#else
        ssize_t n = ::send(s, data + sent, len - sent, MSG_NOSIGNAL);
#endif
        if (n <= 0) return false;
        sent += static_cast<size_t>(n);
    }
    return true;
}

std::string recvUntilCloseOrNewline(NativeSocket s, size_t max_bytes = 65536) {
    std::string buf;
    char tmp[2048];
    while (buf.size() < max_bytes) {
#ifdef _WIN32
        int n = ::recv(s, tmp, sizeof(tmp), 0);
#else
        ssize_t n = ::recv(s, tmp, sizeof(tmp), 0);
#endif
        if (n <= 0) break;
        buf.append(tmp, static_cast<size_t>(n));
        if (buf.find('\n') != std::string::npos) break;
    }
    while (!buf.empty() && (buf.back() == '\n' || buf.back() == '\r')) {
        buf.pop_back();
    }
    return buf;
}

bool connectWithTimeout(NativeSocket s, const sockaddr_in& addr, int timeout_ms) {
#ifdef _WIN32
    u_long nonblock = 1;
    ioctlsocket(s, FIONBIO, &nonblock);
    int rc = ::connect(s, reinterpret_cast<const sockaddr*>(&addr), sizeof(addr));
    if (rc == 0) {
        nonblock = 0;
        ioctlsocket(s, FIONBIO, &nonblock);
        return true;
    }
    int err = WSAGetLastError();
    if (err != WSAEWOULDBLOCK) return false;
    fd_set wfds;
    FD_ZERO(&wfds);
    FD_SET(s, &wfds);
    timeval tv{ timeout_ms / 1000, (timeout_ms % 1000) * 1000 };
    rc = ::select(0, nullptr, &wfds, nullptr, &tv);
    nonblock = 0;
    ioctlsocket(s, FIONBIO, &nonblock);
    if (rc <= 0) return false;
    int so_err = 0;
    int len = sizeof(so_err);
    getsockopt(s, SOL_SOCKET, SO_ERROR, reinterpret_cast<char*>(&so_err), &len);
    return so_err == 0;
#else
    int flags = fcntl(s, F_GETFL, 0);
    fcntl(s, F_SETFL, flags | O_NONBLOCK);
    int rc = ::connect(s, reinterpret_cast<const sockaddr*>(&addr), sizeof(addr));
    if (rc == 0) {
        fcntl(s, F_SETFL, flags);
        return true;
    }
    if (errno != EINPROGRESS) return false;
    pollfd pfd{};
    pfd.fd = s;
    pfd.events = POLLOUT;
    rc = ::poll(&pfd, 1, timeout_ms);
    fcntl(s, F_SETFL, flags);
    if (rc <= 0) return false;
    int so_err = 0;
    socklen_t len = sizeof(so_err);
    getsockopt(s, SOL_SOCKET, SO_ERROR, &so_err, &len);
    return so_err == 0;
#endif
}

}  // namespace

void NetV3Transport::ensureSocketsInit() {
#ifdef _WIN32
    static std::once_flag flag;
    std::call_once(flag, []() {
        WSADATA wsa{};
        WSAStartup(MAKEWORD(2, 2), &wsa);
    });
#endif
}

NetV3Transport::NetV3Transport(
    LicenseEngine& license_engine,
    std::string site_secret,
    TransportConfig config
)
    : license_engine_(license_engine),
      site_secret_(std::move(site_secret)),
      config_(config),
      replay_guard_(60, 120, 8192) {
    ensureSocketsInit();
}

NetV3Transport::~NetV3Transport() {
    stopAll();
}

void NetV3Transport::setSiteSecret(std::string site_secret) {
    std::lock_guard<std::mutex> lk(secret_mutex_);
    site_secret_ = std::move(site_secret);
}

std::string NetV3Transport::siteSecret() const {
    std::lock_guard<std::mutex> lk(secret_mutex_);
    return site_secret_;
}

void NetV3Transport::setLocalBindIp(std::string ip) {
    std::lock_guard<std::mutex> lk(secret_mutex_);
    local_bind_ip_ = std::move(ip);
}

std::string NetV3Transport::localBindIp() const {
    std::lock_guard<std::mutex> lk(secret_mutex_);
    return local_bind_ip_;
}

bool NetV3Transport::isLocalTargetMatch(const std::string& target_ip) const {
    if (target_ip.empty() || target_ip == "*" || target_ip == "255.255.255.255") {
        return true;
    }
    std::string bind_ip = localBindIp();
    if (bind_ip != "auto" && !bind_ip.empty()) {
        return target_ip == bind_ip;
    }
    if (target_ip == "127.0.0.1" || target_ip == "localhost") {
        return true;
    }
#ifdef _WIN32
    ULONG bufLen = 15000;
    std::vector<uint8_t> adaptBuf(bufLen);
    auto* addrs = reinterpret_cast<IP_ADAPTER_ADDRESSES*>(adaptBuf.data());
    if (GetAdaptersAddresses(AF_INET, GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST, nullptr, addrs, &bufLen) == NO_ERROR) {
        for (auto* p = addrs; p != nullptr; p = p->Next) {
            for (auto* ua = p->FirstUnicastAddress; ua != nullptr; ua = ua->Next) {
                if (ua->Address.lpSockaddr && ua->Address.lpSockaddr->sa_family == AF_INET) {
                    auto* sin = reinterpret_cast<sockaddr_in*>(ua->Address.lpSockaddr);
                    if (ipToString(*sin) == target_ip) return true;
                }
            }
        }
    }
#else
    struct ifaddrs* ifa = nullptr;
    if (getifaddrs(&ifa) == 0 && ifa) {
        for (auto* p = ifa; p != nullptr; p = p->ifa_next) {
            if (p->ifa_addr && p->ifa_addr->sa_family == AF_INET) {
                auto* sin = reinterpret_cast<sockaddr_in*>(p->ifa_addr);
                if (ipToString(*sin) == target_ip) {
                    freeifaddrs(ifa);
                    return true;
                }
            }
        }
        freeifaddrs(ifa);
    }
#endif
    return false;
}

bool NetV3Transport::startTcpServer(CommandHandler handler, int32_t override_port) {
    uint16_t port = (override_port >= 0) ? static_cast<uint16_t>(override_port) : config_.tcp_port;
    NativeSocket sock = ::socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
#ifdef _WIN32
    if (sock == INVALID_SOCKET) return false;
#else
    if (sock < 0) return false;
#endif
    int opt = 1;
    setsockopt(sock, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char*>(&opt), sizeof(opt));

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_ANY);
    addr.sin_port = htons(port);

    if (::bind(sock, reinterpret_cast<const sockaddr*>(&addr), sizeof(addr)) != 0 ||
        ::listen(sock, 128) != 0) {
        closeSocket(sock);
        return false;
    }

    sockaddr_in bound{};
#ifdef _WIN32
    int blen = sizeof(bound);
#else
    socklen_t blen = sizeof(bound);
#endif
    if (::getsockname(sock, reinterpret_cast<sockaddr*>(&bound), &blen) == 0) {
        bound_tcp_port_.store(ntohs(bound.sin_port));
    } else {
        bound_tcp_port_.store(port);
    }

    tcp_listen_sock_ = static_cast<SocketHandle>(sock);
    running_.store(true);

    auto shared_handler = std::make_shared<CommandHandler>(std::move(handler));
    tcp_thread_ = std::thread([this, shared_handler]() {
        while (running_.load()) {
            sockaddr_in peer{};
#ifdef _WIN32
            int plen = sizeof(peer);
            NativeSocket client = ::accept(static_cast<SOCKET>(tcp_listen_sock_), reinterpret_cast<sockaddr*>(&peer), &plen);
            if (client == INVALID_SOCKET) break;
#else
            socklen_t plen = sizeof(peer);
            NativeSocket client = ::accept(tcp_listen_sock_, reinterpret_cast<sockaddr*>(&peer), &plen);
            if (client < 0) break;
#endif
            std::thread([this, client, peer, shared_handler]() {
                setSocketTimeouts(client, config_.io_timeout_ms);
                std::string peer_ip = ipToString(peer);
                std::string raw = recvUntilCloseOrNewline(client);
                std::string sec = siteSecret();
                auto vr = replay_guard_.verifyAndUnseal(raw, sec);
                std::string response_plain;
                if (!vr.ok) {
                    response_plain = "{\"ok\": false, \"status\": \"rejected\", \"message\": \"" +
                                     jsonEscape(vr.error_message) + "\"}";
                } else {
                    response_plain = (*shared_handler)
                        ? (*shared_handler)(vr.plaintext_json, vr.envelope, peer_ip)
                        : "{\"ok\": true, \"message\": \"ACK v3.0\"}";
                }
                auto ack_env = CryptoV3::buildEnvelope(
                    response_plain,
                    sec,
                    license_engine_.deviceHwid(),
                    peer_ip
                );
                std::string ack_wire = CryptoV3::serializeEnvelopeJson(ack_env) + "\n";
                sendAll(client, ack_wire.data(), ack_wire.size());
                closeSocket(client);
            }).detach();
        }
    });
    return true;
}

bool NetV3Transport::startUdpBeaconListener(BeaconHandler handler, int32_t override_port) {
    uint16_t port = (override_port >= 0) ? static_cast<uint16_t>(override_port) : config_.udp_beacon_port;
    NativeSocket sock = ::socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
#ifdef _WIN32
    if (sock == INVALID_SOCKET) return false;
#else
    if (sock < 0) return false;
#endif
    int opt = 1;
    setsockopt(sock, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char*>(&opt), sizeof(opt));

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_ANY);
    addr.sin_port = htons(port);

    if (::bind(sock, reinterpret_cast<const sockaddr*>(&addr), sizeof(addr)) != 0) {
        closeSocket(sock);
        return false;
    }

    sockaddr_in bound{};
#ifdef _WIN32
    int blen = sizeof(bound);
#else
    socklen_t blen = sizeof(bound);
#endif
    if (::getsockname(sock, reinterpret_cast<sockaddr*>(&bound), &blen) == 0) {
        bound_udp_beacon_port_.store(ntohs(bound.sin_port));
    } else {
        bound_udp_beacon_port_.store(port);
    }

    udp_beacon_sock_ = static_cast<SocketHandle>(sock);
    running_.store(true);

    udp_beacon_thread_ = std::thread([this, handler = std::move(handler)]() {
        char buf[8192];
        while (running_.load()) {
            sockaddr_in peer{};
#ifdef _WIN32
            int plen = sizeof(peer);
            int n = ::recvfrom(static_cast<SOCKET>(udp_beacon_sock_), buf, sizeof(buf) - 1, 0,
                               reinterpret_cast<sockaddr*>(&peer), &plen);
#else
            socklen_t plen = sizeof(peer);
            ssize_t n = ::recvfrom(udp_beacon_sock_, buf, sizeof(buf) - 1, 0,
                                   reinterpret_cast<sockaddr*>(&peer), &plen);
#endif
            if (n <= 0) break;
            std::string raw(buf, static_cast<size_t>(n));
            auto vr = replay_guard_.verifyAndUnseal(raw, siteSecret());
            if (vr.ok && handler) {
                handler(vr.plaintext_json, vr.envelope, ipToString(peer));
            }
        }
    });
    return true;
}

bool NetV3Transport::startUdpBypassListener(CommandHandler handler, int32_t override_port) {
    uint16_t port = (override_port >= 0) ? static_cast<uint16_t>(override_port) : config_.udp_bypass_port;
    NativeSocket sock = ::socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
#ifdef _WIN32
    if (sock == INVALID_SOCKET) return false;
#else
    if (sock < 0) return false;
#endif
    int opt = 1;
    setsockopt(sock, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char*>(&opt), sizeof(opt));

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_ANY);
    addr.sin_port = htons(port);

    if (::bind(sock, reinterpret_cast<const sockaddr*>(&addr), sizeof(addr)) != 0) {
        closeSocket(sock);
        return false;
    }

    sockaddr_in bound{};
#ifdef _WIN32
    int blen = sizeof(bound);
#else
    socklen_t blen = sizeof(bound);
#endif
    if (::getsockname(sock, reinterpret_cast<sockaddr*>(&bound), &blen) == 0) {
        bound_udp_bypass_port_.store(ntohs(bound.sin_port));
    } else {
        bound_udp_bypass_port_.store(port);
    }

    udp_bypass_sock_ = static_cast<SocketHandle>(sock);
    running_.store(true);

    udp_bypass_thread_ = std::thread([this, handler = std::move(handler)]() {
        char buf[8192];
        while (running_.load()) {
            sockaddr_in peer{};
#ifdef _WIN32
            int plen = sizeof(peer);
            int n = ::recvfrom(static_cast<SOCKET>(udp_bypass_sock_), buf, sizeof(buf) - 1, 0,
                               reinterpret_cast<sockaddr*>(&peer), &plen);
#else
            socklen_t plen = sizeof(peer);
            ssize_t n = ::recvfrom(udp_bypass_sock_, buf, sizeof(buf) - 1, 0,
                                   reinterpret_cast<sockaddr*>(&peer), &plen);
#endif
            if (n <= 0) break;
            std::string raw(buf, static_cast<size_t>(n));
            auto vr = replay_guard_.verifyAndUnseal(raw, siteSecret());
            if (!vr.ok) continue;
            // Strict target_ip scoping on UDP 9985 bypass packets
            if (!isLocalTargetMatch(vr.envelope.target_ip)) {
                continue;
            }
            if (handler) {
                handler(vr.plaintext_json, vr.envelope, ipToString(peer));
            }
        }
    });
    return true;
}

void NetV3Transport::stopAll() {
    running_.store(false);
    if (tcp_listen_sock_ != INVALID_SOCK) {
        closeSocket(tcp_listen_sock_);
        tcp_listen_sock_ = INVALID_SOCK;
    }
    if (udp_beacon_sock_ != INVALID_SOCK) {
        closeSocket(udp_beacon_sock_);
        udp_beacon_sock_ = INVALID_SOCK;
    }
    if (udp_bypass_sock_ != INVALID_SOCK) {
        closeSocket(udp_bypass_sock_);
        udp_bypass_sock_ = INVALID_SOCK;
    }
    if (tcp_thread_.joinable()) tcp_thread_.join();
    if (udp_beacon_thread_.joinable()) udp_beacon_thread_.join();
    if (udp_bypass_thread_.joinable()) udp_bypass_thread_.join();
}

uint16_t NetV3Transport::activeTcpPort() const {
    return bound_tcp_port_.load();
}

uint16_t NetV3Transport::activeUdpBeaconPort() const {
    return bound_udp_beacon_port_.load();
}

uint16_t NetV3Transport::activeUdpBypassPort() const {
    return bound_udp_bypass_port_.load();
}

DispatchItemResult NetV3Transport::sendTcpCommandV3(
    const std::string& target_ip,
    uint16_t port,
    const std::string& plaintext_json
) {
    auto t0 = std::chrono::steady_clock::now();
    DispatchItemResult item;
    item.ip = target_ip;

    if (!isAllowedLanIpv4(target_ip, false)) {
        item.ok = false;
        item.message = "Blocked non-LAN IPv4 target";
        return item;
    }

    NativeSocket sock = ::socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
#ifdef _WIN32
    if (sock == INVALID_SOCKET) {
#else
    if (sock < 0) {
#endif
        item.ok = false;
        item.message = "Socket allocation failed";
        return item;
    }

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_port = htons(port > 0 ? port : config_.tcp_port);
    if (inet_pton(AF_INET, target_ip.c_str(), &addr.sin_addr) != 1) {
        closeSocket(sock);
        item.ok = false;
        item.message = "Invalid IPv4 target";
        return item;
    }

    if (!connectWithTimeout(sock, addr, config_.connect_timeout_ms)) {
        closeSocket(sock);
        item.ok = false;
        item.message = "TCP connect timeout / unreachable";
        return item;
    }
    setSocketTimeouts(sock, config_.io_timeout_ms);

    std::string sec = siteSecret();
    auto env = CryptoV3::buildEnvelope(plaintext_json, sec, license_engine_.deviceHwid(), target_ip);
    std::string wire = CryptoV3::serializeEnvelopeJson(env) + "\n";
    if (!sendAll(sock, wire.data(), wire.size())) {
        closeSocket(sock);
        item.ok = false;
        item.message = "Failed writing v3.0 envelope";
        return item;
    }

    std::string ack_raw = recvUntilCloseOrNewline(sock);
    closeSocket(sock);

    auto ack_res = replay_guard_.verifyAndUnseal(ack_raw, sec);
    auto t1 = std::chrono::steady_clock::now();
    item.elapsed_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
    item.status = ack_res.status;
    if (!ack_res.ok) {
        item.ok = false;
        item.message = "ACK verification failed: " + ack_res.error_message;
        return item;
    }

    item.ack_plain_json = ack_res.plaintext_json;
    auto ok_flag = jsonExtractBool(ack_res.plaintext_json, "ok");
    auto msg_flag = jsonExtractString(ack_res.plaintext_json, "message");
    item.ok = ok_flag.value_or(true);
    item.message = msg_flag.value_or(ack_res.plaintext_json);
    return item;
}

BatchDispatchSummary NetV3Transport::dispatchBatchV3(
    const std::vector<DispatchTarget>& targets,
    const std::string& plaintext_json
) {
    BatchDispatchSummary summary;
    summary.total_targets = targets.size();

    auto quota = license_engine_.enforceSeatQuota(targets.size());
    summary.quota_allowed = quota.allowed;
    summary.quota_reason = quota.reason;
    if (!quota.allowed) {
        summary.failed = targets.size();
        for (const auto& t : targets) {
            DispatchItemResult item;
            item.ip = t.ip;
            item.ok = false;
            item.message = quota.reason;
            summary.items.push_back(std::move(item));
        }
        return summary;
    }

    size_t concurrency = std::max<size_t>(1, std::min(config_.max_workers, targets.size()));
    std::atomic<size_t> next_idx{0};
    std::vector<DispatchItemResult> results(targets.size());
    std::vector<std::thread> workers;
    workers.reserve(concurrency);

    for (size_t w = 0; w < concurrency; ++w) {
        workers.emplace_back([&]() {
            while (true) {
                size_t idx = next_idx.fetch_add(1);
                if (idx >= targets.size()) break;
                const auto& tgt = targets[idx];
                results[idx] = sendTcpCommandV3(tgt.ip, tgt.port, plaintext_json);
            }
        });
    }
    for (auto& th : workers) th.join();

    for (const auto& r : results) {
        if (r.ok) ++summary.succeeded;
        else ++summary.failed;
    }
    summary.items = std::move(results);
    return summary;
}

bool NetV3Transport::sendUdpBeaconV3(
    const std::string& scheduler_ip,
    uint16_t port,
    const std::string& telemetry_json
) {
    if (!isAllowedLanIpv4(scheduler_ip, true)) {
        return false;
    }
    NativeSocket sock = ::socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
#ifdef _WIN32
    if (sock == INVALID_SOCKET) return false;
#else
    if (sock < 0) return false;
#endif
    int broadcast = 1;
    setsockopt(sock, SOL_SOCKET, SO_BROADCAST, reinterpret_cast<const char*>(&broadcast), sizeof(broadcast));

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_port = htons(port > 0 ? port : config_.udp_beacon_port);
    if (inet_pton(AF_INET, scheduler_ip.c_str(), &addr.sin_addr) != 1) {
        closeSocket(sock);
        return false;
    }

    auto env = CryptoV3::buildEnvelope(telemetry_json, siteSecret(), license_engine_.deviceHwid(), scheduler_ip);
    std::string wire = CryptoV3::serializeEnvelopeJson(env);
    auto sent = ::sendto(sock, wire.data(), static_cast<int>(wire.size()), 0,
                         reinterpret_cast<const sockaddr*>(&addr), sizeof(addr));
    closeSocket(sock);
    return sent == static_cast<decltype(sent)>(wire.size());
}

bool NetV3Transport::sendUdpBypassV3(
    const std::string& target_ip,
    uint16_t port,
    const std::string& bypass_json
) {
    if (!isAllowedLanIpv4(target_ip, true)) {
        return false;
    }
    NativeSocket sock = ::socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
#ifdef _WIN32
    if (sock == INVALID_SOCKET) return false;
#else
    if (sock < 0) return false;
#endif
    int broadcast = 1;
    setsockopt(sock, SOL_SOCKET, SO_BROADCAST, reinterpret_cast<const char*>(&broadcast), sizeof(broadcast));

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_port = htons(port > 0 ? port : config_.udp_bypass_port);
    if (inet_pton(AF_INET, target_ip.c_str(), &addr.sin_addr) != 1) {
        closeSocket(sock);
        return false;
    }

    auto env = CryptoV3::buildEnvelope(bypass_json, siteSecret(), license_engine_.deviceHwid(), target_ip);
    std::string wire = CryptoV3::serializeEnvelopeJson(env);
    auto sent = ::sendto(sock, wire.data(), static_cast<int>(wire.size()), 0,
                         reinterpret_cast<const sockaddr*>(&addr), sizeof(addr));
    closeSocket(sock);
    return sent == static_cast<decltype(sent)>(wire.size());
}

std::vector<uint8_t> NetV3Transport::buildWolMagicPacket(const std::string& mac_address) {
    std::string hex;
    for (char c : mac_address) {
        if (std::isxdigit(static_cast<unsigned char>(c))) {
            hex.push_back(c);
        }
    }
    if (hex.size() != 12) return {};

    std::array<uint8_t, 6> mac{};
    for (size_t i = 0; i < 6; ++i) {
        mac[i] = static_cast<uint8_t>(std::stoul(hex.substr(i * 2, 2), nullptr, 16));
    }

    std::vector<uint8_t> packet(102, 0xFF);
    for (size_t rep = 0; rep < 16; ++rep) {
        std::memcpy(packet.data() + 6 + rep * 6, mac.data(), 6);
    }
    return packet;
}

bool NetV3Transport::sendWolMagicPacket(
    const std::string& mac_address,
    const std::string& broadcast_ip,
    uint16_t port
) {
    if (!isAllowedLanIpv4(broadcast_ip, true)) return false;
    auto magic = buildWolMagicPacket(mac_address);
    if (magic.size() != 102) return false;
    ensureSocketsInit();
    NativeSocket sock = ::socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
#ifdef _WIN32
    if (sock == INVALID_SOCKET) return false;
#else
    if (sock < 0) return false;
#endif
    int broadcast = 1;
    setsockopt(sock, SOL_SOCKET, SO_BROADCAST, reinterpret_cast<const char*>(&broadcast), sizeof(broadcast));

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_port = htons(port);
    if (inet_pton(AF_INET, broadcast_ip.c_str(), &addr.sin_addr) != 1) {
        closeSocket(sock);
        return false;
    }

    auto sent = ::sendto(sock, reinterpret_cast<const char*>(magic.data()), static_cast<int>(magic.size()), 0,
                         reinterpret_cast<const sockaddr*>(&addr), sizeof(addr));
    closeSocket(sock);
    return sent == 102;
}

bool NetV3Transport::isValidIpv4(const std::string& ip) {
    ensureSocketsInit();
    in_addr addr{};
    return inet_pton(AF_INET, ip.c_str(), &addr) == 1;
}

bool NetV3Transport::isAllowedLanIpv4(const std::string& ip, bool allow_broadcast) {
    ensureSocketsInit();
    in_addr addr{};
    if (inet_pton(AF_INET, ip.c_str(), &addr) != 1) {
        return false;
    }
    uint32_t host = ntohl(addr.s_addr);
    uint8_t b0 = static_cast<uint8_t>((host >> 24) & 0xFF);
    uint8_t b1 = static_cast<uint8_t>((host >> 16) & 0xFF);
    if (allow_broadcast && host == 0xFFFFFFFFu) return true;
    if (b0 == 0 || b0 >= 224) return false;                  // Unspecified, multicast, reserved
    if (b0 == 169 && b1 == 254) return false;                // Link-local / cloud metadata (169.254/16)
    if (b0 == 127) return true;                              // Loopback (127/8)
    if (b0 == 10) return true;                               // RFC1918 10/8
    if (b0 == 172 && b1 >= 16 && b1 <= 31) return true;      // RFC1918 172.16/12
    if (b0 == 192 && b1 == 168) return true;                 // RFC1918 192.168/16
    if (b0 == 100 && b1 >= 64 && b1 <= 127) return true;     // RFC6598 CGNAT / Tailscale 100.64/10
    return false;
}

std::vector<std::string> NetV3Transport::expandIpv4Range(
    const std::string& start_ip,
    const std::string& end_ip,
    size_t max_hosts
) {
    ensureSocketsInit();
    in_addr start_addr{};
    in_addr end_addr{};
    if (inet_pton(AF_INET, start_ip.c_str(), &start_addr) != 1 ||
        inet_pton(AF_INET, end_ip.c_str(), &end_addr) != 1) {
        return {};
    }
    uint32_t s = ntohl(start_addr.s_addr);
    uint32_t e = ntohl(end_addr.s_addr);
    if (e < s) return {};
    uint64_t count = static_cast<uint64_t>(e - s) + 1;
    if (count > max_hosts) {
        count = max_hosts;
    }
    std::vector<std::string> ips;
    ips.reserve(static_cast<size_t>(count));
    for (uint64_t i = 0; i < count; ++i) {
        in_addr cur{};
        cur.s_addr = htonl(static_cast<uint32_t>(s + i));
        char buf[INET_ADDRSTRLEN]{};
        if (inet_ntop(AF_INET, &cur, buf, sizeof(buf))) {
            ips.emplace_back(buf);
        }
    }
    return ips;
}

LocalInterfaceInfo NetV3Transport::detectPrimaryInterface() {
    ensureSocketsInit();
    LocalInterfaceInfo info;
    char hostbuf[256]{};
    if (::gethostname(hostbuf, sizeof(hostbuf) - 1) == 0 && hostbuf[0] != '\0') {
        info.hostname = hostbuf;
    }

#ifdef _WIN32
    ULONG bufLen = 15000;
    std::vector<uint8_t> adaptBuf(bufLen);
    auto* addrs = reinterpret_cast<IP_ADAPTER_ADDRESSES*>(adaptBuf.data());
    ULONG rc = GetAdaptersAddresses(AF_INET, GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST, nullptr, addrs, &bufLen);
    if (rc == ERROR_BUFFER_OVERFLOW) {
        adaptBuf.resize(bufLen);
        addrs = reinterpret_cast<IP_ADAPTER_ADDRESSES*>(adaptBuf.data());
        rc = GetAdaptersAddresses(AF_INET, GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST, nullptr, addrs, &bufLen);
    }
    if (rc == NO_ERROR) {
        for (auto* p = addrs; p != nullptr; p = p->Next) {
            if (p->IfType == IF_TYPE_SOFTWARE_LOOPBACK || p->OperStatus != IfOperStatusUp) continue;
            for (auto* ua = p->FirstUnicastAddress; ua != nullptr; ua = ua->Next) {
                if (ua->Address.lpSockaddr && ua->Address.lpSockaddr->sa_family == AF_INET) {
                    auto* sin = reinterpret_cast<sockaddr_in*>(ua->Address.lpSockaddr);
                    std::string candidate = ipToString(*sin);
                    if (candidate == "127.0.0.1" || candidate.rfind("169.254.", 0) == 0) continue;
                    info.ip = candidate;
                    if (p->PhysicalAddressLength == 6) {
                        std::ostringstream mac_ss;
                        mac_ss << std::uppercase << std::hex << std::setfill('0');
                        for (ULONG i = 0; i < 6; ++i) {
                            if (i > 0) mac_ss << ':';
                            mac_ss << std::setw(2) << static_cast<unsigned int>(p->PhysicalAddress[i]);
                        }
                        info.mac = mac_ss.str();
                    }
                    return info;
                }
            }
        }
    }
#else
    struct ifaddrs* ifa = nullptr;
    if (getifaddrs(&ifa) == 0 && ifa) {
        std::string chosen_ifname;
        for (auto* p = ifa; p != nullptr; p = p->ifa_next) {
            if (!p->ifa_addr || p->ifa_addr->sa_family != AF_INET) continue;
            if ((p->ifa_flags & IFF_LOOPBACK) != 0 || (p->ifa_flags & IFF_UP) == 0) continue;
            auto* sin = reinterpret_cast<sockaddr_in*>(p->ifa_addr);
            std::string candidate = ipToString(*sin);
            if (candidate == "127.0.0.1") continue;
            info.ip = candidate;
            if (p->ifa_name) chosen_ifname = p->ifa_name;
            break;
        }
        if (!chosen_ifname.empty()) {
            for (auto* p = ifa; p != nullptr; p = p->ifa_next) {
                if (!p->ifa_addr || p->ifa_addr->sa_family != AF_PACKET || !p->ifa_name) continue;
                if (chosen_ifname != p->ifa_name) continue;
                auto* sll = reinterpret_cast<sockaddr_ll*>(p->ifa_addr);
                if (sll->sll_halen == 6) {
                    std::ostringstream mac_ss;
                    mac_ss << std::uppercase << std::hex << std::setfill('0');
                    for (int i = 0; i < 6; ++i) {
                        if (i > 0) mac_ss << ':';
                        mac_ss << std::setw(2) << static_cast<unsigned int>(sll->sll_addr[i]);
                    }
                    info.mac = mac_ss.str();
                    break;
                }
            }
        }
        freeifaddrs(ifa);
    }
#endif
    return info;
}

std::string NetV3Transport::resolveHostname(const std::string& ip) {
    ensureSocketsInit();
    sockaddr_in sa{};
    sa.sin_family = AF_INET;
    if (inet_pton(AF_INET, ip.c_str(), &sa.sin_addr) != 1) {
        return "";
    }
    char host[NI_MAXHOST]{};
    if (::getnameinfo(reinterpret_cast<const sockaddr*>(&sa), sizeof(sa),
                      host, sizeof(host), nullptr, 0, NI_NAMEREQD) == 0) {
        return std::string(host);
    }
    return "";
}

std::string NetV3Transport::lookupArpMac(const std::string& ip) {
    ensureSocketsInit();
    if (!isValidIpv4(ip)) return "";

#ifdef _WIN32
    IPAddr dest_ip = 0;
    if (inet_pton(AF_INET, ip.c_str(), &dest_ip) != 1) return "";
    ULONG mac_addr[2]{};
    ULONG phys_len = 6;
    if (SendARP(dest_ip, 0, mac_addr, &phys_len) == NO_ERROR && phys_len == 6) {
        const auto* b = reinterpret_cast<const uint8_t*>(mac_addr);
        std::ostringstream oss;
        oss << std::uppercase << std::hex << std::setfill('0');
        for (int i = 0; i < 6; ++i) {
            if (i > 0) oss << ':';
            oss << std::setw(2) << static_cast<unsigned int>(b[i]);
        }
        return oss.str();
    }
    return "";
#else
    std::ifstream arp("/proc/net/arp");
    if (!arp) return "";
    std::string line;
    std::getline(arp, line);  // skip header
    while (std::getline(arp, line)) {
        std::istringstream iss(line);
        std::string entry_ip, hw_type, flags, hw_addr;
        if (!(iss >> entry_ip >> hw_type >> flags >> hw_addr)) continue;
        if (entry_ip == ip && hw_addr != "00:00:00:00:00:00" && hw_addr.size() == 17) {
            for (char& ch : hw_addr) ch = static_cast<char>(std::toupper(static_cast<unsigned char>(ch)));
            return hw_addr;
        }
    }
    return "";
#endif
}

HostProbeResult NetV3Transport::probeTcpHost(const std::string& ip, uint16_t port, int timeout_ms) {
    ensureSocketsInit();
    HostProbeResult res;
    res.ip = ip;
    res.port = port > 0 ? port : 9988;

    sockaddr_in addr{};
    addr.sin_family = AF_INET;
    addr.sin_port = htons(res.port);
    if (inet_pton(AF_INET, ip.c_str(), &addr.sin_addr) != 1) {
        res.error_message = "Invalid IPv4";
        return res;
    }
    if (!isAllowedLanIpv4(ip, false)) {
        res.error_message = "Blocked non-LAN IPv4 target";
        return res;
    }

    NativeSocket sock = ::socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
#ifdef _WIN32
    if (sock == INVALID_SOCKET) {
#else
    if (sock < 0) {
#endif
        res.error_message = "Socket allocation failed";
        return res;
    }

    auto t0 = std::chrono::steady_clock::now();
    bool ok = connectWithTimeout(sock, addr, std::clamp(timeout_ms, 80, 5000));
    auto t1 = std::chrono::steady_clock::now();
    closeSocket(sock);

    res.latency_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
    res.reachable = ok;
    res.mac = lookupArpMac(ip);
    if (ok) {
        res.hostname = resolveHostname(ip);
    } else {
        res.error_message = "TCP " + std::to_string(res.port) + " unreachable";
    }
    return res;
}

std::vector<HostProbeResult> NetV3Transport::scanIpv4Range(
    const std::string& start_ip,
    const std::string& end_ip,
    uint16_t port,
    int timeout_ms,
    size_t max_workers
) {
    auto ips = expandIpv4Range(start_ip, end_ip, 254);
    if (ips.empty()) return {};

    size_t concurrency = std::max<size_t>(1, std::min(max_workers, ips.size()));
    std::atomic<size_t> next_idx{0};
    std::vector<HostProbeResult> results(ips.size());
    std::vector<std::thread> workers;
    workers.reserve(concurrency);

    for (size_t w = 0; w < concurrency; ++w) {
        workers.emplace_back([&]() {
            while (true) {
                size_t idx = next_idx.fetch_add(1);
                if (idx >= ips.size()) break;
                results[idx] = probeTcpHost(ips[idx], port, timeout_ms);
            }
        });
    }
    for (auto& th : workers) th.join();
    return results;
}

}  // namespace pc_v3
