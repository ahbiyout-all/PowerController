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
#include <netinet/tcp.h>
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

std::string recvUntilCloseOrNewline(NativeSocket s, size_t max_bytes = 65536, std::string* trailing_out = nullptr) {
    if (trailing_out) trailing_out->clear();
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
        size_t nl = buf.find('\n');
        if (nl != std::string::npos) {
            if (trailing_out && nl + 1 < buf.size()) {
                *trailing_out = buf.substr(nl + 1);
            }
            buf.resize(nl);
            break;
        }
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

void enableTcpKeepAliveAndNoDelay(NativeSocket s) {
    int opt = 1;
    setsockopt(s, IPPROTO_TCP, TCP_NODELAY, reinterpret_cast<const char*>(&opt), sizeof(opt));
    setsockopt(s, SOL_SOCKET, SO_KEEPALIVE, reinterpret_cast<const char*>(&opt), sizeof(opt));
}

// Returns >0 if readable, 0 on timeout, -1 on error
int waitSocketReadable(NativeSocket s, int timeout_ms) {
#ifdef _WIN32
    fd_set rfds;
    FD_ZERO(&rfds);
    FD_SET(s, &rfds);
    timeval tv{ timeout_ms / 1000, (timeout_ms % 1000) * 1000 };
    int rc = ::select(0, &rfds, nullptr, nullptr, &tv);
    return rc;
#else
    pollfd pfd{};
    pfd.fd = s;
    pfd.events = POLLIN;
    return ::poll(&pfd, 1, timeout_ms);
#endif
}

bool isAllowedPairingOp(const std::string& op) {
    return op == "lan_discover" || op == "pair_request" ||
           op == "pair_confirm" || op == "pair_status";
}

}  // namespace

struct NetV3Transport::ActiveSession {
    std::string session_id;
    std::string peer_ip;
    std::string peer_hwid;
    std::string hostname;
    int64_t connected_utc = 0;
    std::atomic<int64_t> last_seen_utc{0};
    SocketHandle sock = INVALID_SOCK;
    std::mutex send_mutex;
    std::atomic<bool> alive{true};
};

struct NetV3Transport::WorkerGuard {
    NetV3Transport& owner;
    explicit WorkerGuard(NetV3Transport& o) : owner(o) {}
    ~WorkerGuard() {
        if (owner.active_worker_threads_.fetch_sub(1, std::memory_order_acq_rel) == 1) {
            std::lock_guard<std::mutex> lk(owner.worker_mutex_);
            owner.worker_cv_.notify_all();
        }
    }
};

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

void NetV3Transport::setPairingHandler(PairingHandler handler) {
    std::lock_guard<std::mutex> lk(pairing_mutex_);
    pairing_handler_ = std::move(handler);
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
    DWORD gaRc = GetAdaptersAddresses(AF_INET, GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST, nullptr, addrs, &bufLen);
    if (gaRc == ERROR_BUFFER_OVERFLOW && bufLen > 0 && bufLen <= 1048576) {
        adaptBuf.resize(bufLen);
        addrs = reinterpret_cast<IP_ADAPTER_ADDRESSES*>(adaptBuf.data());
        gaRc = GetAdaptersAddresses(AF_INET, GAA_FLAG_SKIP_ANYCAST | GAA_FLAG_SKIP_MULTICAST, nullptr, addrs, &bufLen);
    }
    if (gaRc == NO_ERROR) {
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

    SocketHandle listen_sock = static_cast<SocketHandle>(sock);
    tcp_listen_sock_ = listen_sock;
    running_.store(true);

    auto shared_handler = std::make_shared<CommandHandler>(std::move(handler));
    tcp_thread_ = std::thread([this, listen_sock, shared_handler]() {
        while (running_.load()) {
            sockaddr_in peer{};
#ifdef _WIN32
            int plen = sizeof(peer);
            NativeSocket client = ::accept(static_cast<SOCKET>(listen_sock), reinterpret_cast<sockaddr*>(&peer), &plen);
            if (client == INVALID_SOCKET) break;
#else
            socklen_t plen = sizeof(peer);
            NativeSocket client = ::accept(listen_sock, reinterpret_cast<sockaddr*>(&peer), &plen);
            if (client < 0) break;
#endif
            active_worker_threads_.fetch_add(1, std::memory_order_acq_rel);
            try {
                std::thread([this, client, peer, shared_handler]() {
                    WorkerGuard worker_guard(*this);
                    setSocketTimeouts(client, config_.io_timeout_ms);
                std::string peer_ip = ipToString(peer);
                std::string raw = recvUntilCloseOrNewline(client);

                // Check strictly scoped pre-pairing discovery/ECDH handshake first
                auto pairing_op_opt = jsonExtractString(raw, "pairing_op");
                if (pairing_op_opt.has_value() &&
                    isAllowedPairingOp(*pairing_op_opt) &&
                    !jsonExtractString(raw, "cipher_payload").has_value()) {
                    PairingHandler pair_cb;
                    {
                        std::lock_guard<std::mutex> lk(pairing_mutex_);
                        pair_cb = pairing_handler_;
                    }
                    std::string pair_resp = pair_cb
                        ? pair_cb(raw, peer_ip)
                        : "{\"ok\": false, \"message\": \"Pairing handler unavailable\"}";
                    pair_resp += "\n";
                    sendAll(client, pair_resp.data(), pair_resp.size());
                    closeSocket(client);
                    return;
                }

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
            } catch (...) {
                closeSocket(client);
                if (active_worker_threads_.fetch_sub(1, std::memory_order_acq_rel) == 1) {
                    std::lock_guard<std::mutex> lk(worker_mutex_);
                    worker_cv_.notify_all();
                }
            }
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

    SocketHandle listen_sock = static_cast<SocketHandle>(sock);
    udp_beacon_sock_ = listen_sock;
    running_.store(true);

    udp_beacon_thread_ = std::thread([this, listen_sock, handler = std::move(handler)]() {
        char buf[8192];
        while (running_.load()) {
            sockaddr_in peer{};
#ifdef _WIN32
            int plen = sizeof(peer);
            int n = ::recvfrom(static_cast<SOCKET>(listen_sock), buf, sizeof(buf) - 1, 0,
                               reinterpret_cast<sockaddr*>(&peer), &plen);
#else
            socklen_t plen = sizeof(peer);
            ssize_t n = ::recvfrom(listen_sock, buf, sizeof(buf) - 1, 0,
                                   reinterpret_cast<sockaddr*>(&peer), &plen);
#endif
            if (n <= 0) break;
            std::string raw(buf, static_cast<size_t>(n));
            std::string peer_ip = ipToString(peer);

            auto pairing_op_opt = jsonExtractString(raw, "pairing_op");
            if (pairing_op_opt.has_value() &&
                *pairing_op_opt == "lan_discover" &&
                !jsonExtractString(raw, "cipher_payload").has_value()) {
                PairingHandler pair_cb;
                {
                    std::lock_guard<std::mutex> lk(pairing_mutex_);
                    pair_cb = pairing_handler_;
                }
                if (pair_cb) {
                    std::string reply = pair_cb(raw, peer_ip);
                    if (!reply.empty()) {
                        int64_t rport = jsonExtractInt64(raw, "reply_port").value_or(0);
                        uint16_t dest_port = (rport > 0 && rport <= 65535)
                            ? static_cast<uint16_t>(rport)
                            : ntohs(peer.sin_port);
                        sendUdpRaw(peer_ip, dest_port, reply);
                    }
                }
                continue;
            }

            auto vr = replay_guard_.verifyAndUnseal(raw, siteSecret());
            if (vr.ok && handler) {
                handler(vr.plaintext_json, vr.envelope, peer_ip);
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

    SocketHandle listen_sock = static_cast<SocketHandle>(sock);
    udp_bypass_sock_ = listen_sock;
    running_.store(true);

    udp_bypass_thread_ = std::thread([this, listen_sock, handler = std::move(handler)]() {
        char buf[8192];
        while (running_.load()) {
            sockaddr_in peer{};
#ifdef _WIN32
            int plen = sizeof(peer);
            int n = ::recvfrom(static_cast<SOCKET>(listen_sock), buf, sizeof(buf) - 1, 0,
                               reinterpret_cast<sockaddr*>(&peer), &plen);
#else
            socklen_t plen = sizeof(peer);
            ssize_t n = ::recvfrom(listen_sock, buf, sizeof(buf) - 1, 0,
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

bool NetV3Transport::startSessionServer(
    SessionMessageHandler on_message,
    SessionEventHandler on_state_change,
    int32_t override_port
) {
    uint16_t port = (override_port >= 0) ? static_cast<uint16_t>(override_port) : config_.session_port;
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
        bound_session_port_.store(ntohs(bound.sin_port));
    } else {
        bound_session_port_.store(port);
    }

    {
        std::lock_guard<std::mutex> lk(sessions_mutex_);
        session_msg_handler_ = std::move(on_message);
        session_event_handler_ = std::move(on_state_change);
    }

    SocketHandle listen_sock = static_cast<SocketHandle>(sock);
    session_listen_sock_ = listen_sock;
    running_.store(true);

    session_accept_thread_ = std::thread([this, listen_sock]() {
        while (running_.load()) {
            sockaddr_in peer{};
#ifdef _WIN32
            int plen = sizeof(peer);
            NativeSocket client = ::accept(static_cast<SOCKET>(listen_sock), reinterpret_cast<sockaddr*>(&peer), &plen);
            if (client == INVALID_SOCKET) break;
#else
            socklen_t plen = sizeof(peer);
            NativeSocket client = ::accept(listen_sock, reinterpret_cast<sockaddr*>(&peer), &plen);
            if (client < 0) break;
#endif
            enableTcpKeepAliveAndNoDelay(client);
            active_worker_threads_.fetch_add(1, std::memory_order_acq_rel);
            try {
                std::thread([this, client, peer]() {
                    WorkerGuard worker_guard(*this);
                    std::string peer_ip = ipToString(peer);
                setSocketTimeouts(client, 15000);
                // First frame MUST be an authenticated v3.0 envelope with type=session_auth
                std::string initial_trailing;
                std::string auth_line = recvUntilCloseOrNewline(client, 65536, &initial_trailing);
                std::string sec = siteSecret();
                auto vr = replay_guard_.verifyAndUnseal(auth_line, sec);
                if (!vr.ok || jsonExtractString(vr.plaintext_json, "type").value_or("") != "session_auth") {
                    auto rej = CryptoV3::buildEnvelope(
                        "{\"type\":\"session_auth_ack\",\"ok\":false,\"message\":\"" +
                            jsonEscape(vr.ok ? "Missing session_auth type" : vr.error_message) + "\"}",
                        sec, license_engine_.deviceHwid(), peer_ip
                    );
                    std::string rej_wire = CryptoV3::serializeEnvelopeJson(rej) + "\n";
                    sendAll(client, rej_wire.data(), rej_wire.size());
                    closeSocket(client);
                    return;
                }

                auto sess = std::make_shared<ActiveSession>();
                sess->session_id = CryptoV3::generateNonceHex(8);
                sess->peer_ip = peer_ip;
                sess->peer_hwid = jsonExtractString(vr.plaintext_json, "hwid").value_or(vr.envelope.sender_hwid);
                sess->hostname = jsonExtractString(vr.plaintext_json, "hostname").value_or("");
                sess->connected_utc = CryptoV3::currentUtcSeconds();
                sess->last_seen_utc.store(sess->connected_utc);
                sess->sock = static_cast<SocketHandle>(client);

                SessionMessageHandler msg_cb;
                SessionEventHandler evt_cb;
                {
                    std::lock_guard<std::mutex> lk(sessions_mutex_);
                    // Supersede older session for same hwid cleanly
                    for (auto& existing : active_sessions_) {
                        if (!sess->peer_hwid.empty() && existing->peer_hwid == sess->peer_hwid) {
                            existing->alive.store(false);
                            std::lock_guard<std::mutex> slk(existing->send_mutex);
                            if (existing->sock != INVALID_SOCK) {
                                closeSocket(static_cast<NativeSocket>(existing->sock));
                                existing->sock = INVALID_SOCK;
                            }
                        }
                    }
                    active_sessions_.erase(
                        std::remove_if(active_sessions_.begin(), active_sessions_.end(),
                                       [](const auto& s) { return !s->alive.load(); }),
                        active_sessions_.end()
                    );
                    active_sessions_.push_back(sess);
                    msg_cb = session_msg_handler_;
                    evt_cb = session_event_handler_;
                }

                {
                    auto ack = CryptoV3::buildEnvelope(
                        "{\"type\":\"session_auth_ack\",\"ok\":true,\"session_id\":\"" +
                            jsonEscape(sess->session_id) + "\"}",
                        sec, license_engine_.deviceHwid(), peer_ip
                    );
                    std::string ack_wire = CryptoV3::serializeEnvelopeJson(ack) + "\n";
                    std::lock_guard<std::mutex> slk(sess->send_mutex);
                    sendAll(client, ack_wire.data(), ack_wire.size());
                }

                if (msg_cb) {
                    msg_cb(sess->session_id, sess->peer_ip, sess->peer_hwid, vr.plaintext_json);
                }
                if (evt_cb) {
                    evt_cb(sess->session_id, sess->peer_ip, sess->peer_hwid, true);
                }

                std::string recv_buf = std::move(initial_trailing);
                auto drainServerFrames = [&]() {
                    size_t nl_pos = std::string::npos;
                    while ((nl_pos = recv_buf.find('\n')) != std::string::npos) {
                        std::string line = recv_buf.substr(0, nl_pos);
                        recv_buf.erase(0, nl_pos + 1);
                        while (!line.empty() && line.back() == '\r') line.pop_back();
                        if (line.empty()) continue;

                        auto frame_vr = replay_guard_.verifyAndUnseal(line, siteSecret());
                        if (!frame_vr.ok) continue;
                        sess->last_seen_utc.store(CryptoV3::currentUtcSeconds());
                        if (msg_cb) {
                            msg_cb(sess->session_id, sess->peer_ip, sess->peer_hwid, frame_vr.plaintext_json);
                        }
                    }
                };
                drainServerFrames();

                char tmp[4096];
                while (running_.load() && sess->alive.load()) {
                    int wrc = waitSocketReadable(client, 500);
                    if (wrc < 0) break;
                    if (wrc == 0) continue;
#ifdef _WIN32
                    int n = ::recv(client, tmp, sizeof(tmp), 0);
#else
                    ssize_t n = ::recv(client, tmp, sizeof(tmp), 0);
#endif
                    if (n <= 0) break;
                    recv_buf.append(tmp, static_cast<size_t>(n));
                    if (recv_buf.size() > 131072) break;  // Drop oversized malformed stream
                    drainServerFrames();
                }

                sess->alive.store(false);
                {
                    std::lock_guard<std::mutex> lk(sessions_mutex_);
                    active_sessions_.erase(
                        std::remove_if(active_sessions_.begin(), active_sessions_.end(),
                                       [&](const auto& s) { return s.get() == sess.get(); }),
                        active_sessions_.end()
                    );
                }
                {
                    std::lock_guard<std::mutex> slk(sess->send_mutex);
                    if (sess->sock != INVALID_SOCK) {
                        closeSocket(static_cast<NativeSocket>(sess->sock));
                        sess->sock = INVALID_SOCK;
                    }
                }
                if (evt_cb) {
                    evt_cb(sess->session_id, sess->peer_ip, sess->peer_hwid, false);
                }
                }).detach();
            } catch (...) {
                closeSocket(client);
                if (active_worker_threads_.fetch_sub(1, std::memory_order_acq_rel) == 1) {
                    std::lock_guard<std::mutex> lk(worker_mutex_);
                    worker_cv_.notify_all();
                }
            }
        }
    });
    return true;
}

bool NetV3Transport::sendSessionFrame(const std::string& peer_ip_or_hwid, const std::string& plaintext_json) {
    std::shared_ptr<ActiveSession> target;
    {
        std::lock_guard<std::mutex> lk(sessions_mutex_);
        for (const auto& s : active_sessions_) {
            if (!s->alive.load() || s->sock == INVALID_SOCK) continue;
            if (s->peer_hwid == peer_ip_or_hwid || s->peer_ip == peer_ip_or_hwid ||
                s->session_id == peer_ip_or_hwid) {
                target = s;
                break;
            }
        }
    }
    if (!target) return false;
    auto env = CryptoV3::buildEnvelope(plaintext_json, siteSecret(), license_engine_.deviceHwid(), target->peer_ip);
    std::string wire = CryptoV3::serializeEnvelopeJson(env) + "\n";
    std::lock_guard<std::mutex> slk(target->send_mutex);
    if (!target->alive.load() || target->sock == INVALID_SOCK) return false;
    return sendAll(static_cast<NativeSocket>(target->sock), wire.data(), wire.size());
}

std::vector<SessionPeerInfo> NetV3Transport::connectedSessions() const {
    std::lock_guard<std::mutex> lk(sessions_mutex_);
    std::vector<SessionPeerInfo> out;
    out.reserve(active_sessions_.size());
    for (const auto& s : active_sessions_) {
        if (!s->alive.load()) continue;
        SessionPeerInfo info;
        info.session_id = s->session_id;
        info.peer_ip = s->peer_ip;
        info.peer_hwid = s->peer_hwid;
        info.hostname = s->hostname;
        info.connected_utc = s->connected_utc;
        info.last_seen_utc = s->last_seen_utc.load();
        out.push_back(std::move(info));
    }
    return out;
}

size_t NetV3Transport::connectedSessionCount() const {
    std::lock_guard<std::mutex> lk(sessions_mutex_);
    size_t count = 0;
    for (const auto& s : active_sessions_) {
        if (s->alive.load()) ++count;
    }
    return count;
}

void NetV3Transport::startSessionClient(
    std::string scheduler_ip,
    uint16_t session_port,
    std::string hostname,
    ClientSessionMessageHandler on_message,
    ClientSessionStateHandler on_state
) {
    stopSessionClient();
    if (!isAllowedLanIpv4(scheduler_ip, false)) {
        return;
    }
    {
        std::lock_guard<std::mutex> lk(client_session_mutex_);
        client_scheduler_ip_ = std::move(scheduler_ip);
        client_scheduler_port_ = session_port > 0 ? session_port : config_.session_port;
        client_hostname_ = std::move(hostname);
        client_msg_handler_ = std::move(on_message);
        client_state_handler_ = std::move(on_state);
    }
    uint64_t my_gen = session_generation_.fetch_add(1) + 1;
    session_client_running_.store(true);

    client_session_thread_ = std::thread([this, my_gen]() {
        int backoff_ms = 1000;
        while (session_client_running_.load() && session_generation_.load() == my_gen) {
            std::string target_ip;
            uint16_t target_port = 9989;
            std::string host;
            ClientSessionMessageHandler msg_cb;
            ClientSessionStateHandler state_cb;
            {
                std::lock_guard<std::mutex> lk(client_session_mutex_);
                target_ip = client_scheduler_ip_;
                target_port = client_scheduler_port_;
                host = client_hostname_;
                msg_cb = client_msg_handler_;
                state_cb = client_state_handler_;
            }

            NativeSocket sock = ::socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
#ifdef _WIN32
            if (sock == INVALID_SOCKET) {
#else
            if (sock < 0) {
#endif
                std::unique_lock<std::mutex> cv_lk(client_session_mutex_);
                client_cv_.wait_for(cv_lk, std::chrono::milliseconds(backoff_ms), [&]() {
                    return !session_client_running_.load() || session_generation_.load() != my_gen;
                });
                backoff_ms = std::min(15000, backoff_ms * 2);
                continue;
            }

            sockaddr_in addr{};
            addr.sin_family = AF_INET;
            addr.sin_port = htons(target_port);
            if (inet_pton(AF_INET, target_ip.c_str(), &addr.sin_addr) != 1 ||
                !connectWithTimeout(sock, addr, std::min(2500, config_.connect_timeout_ms))) {
                closeSocket(sock);
                std::unique_lock<std::mutex> cv_lk(client_session_mutex_);
                client_cv_.wait_for(cv_lk, std::chrono::milliseconds(backoff_ms), [&]() {
                    return !session_client_running_.load() || session_generation_.load() != my_gen;
                });
                backoff_ms = std::min(15000, backoff_ms * 2);
                continue;
            }

            enableTcpKeepAliveAndNoDelay(sock);
            setSocketTimeouts(sock, 8000);
            {
                std::lock_guard<std::mutex> slk(client_send_mutex_);
                client_session_sock_ = static_cast<SocketHandle>(sock);
            }

            std::string auth_plain = "{\"type\":\"session_auth\",\"hwid\":\"" +
                jsonEscape(license_engine_.deviceHwid()) + "\",\"hostname\":\"" +
                jsonEscape(host) + "\",\"tcp_port\":" + std::to_string(activeTcpPort()) + "}";
            auto auth_env = CryptoV3::buildEnvelope(auth_plain, siteSecret(), license_engine_.deviceHwid(), target_ip);
            std::string auth_wire = CryptoV3::serializeEnvelopeJson(auth_env) + "\n";

            bool auth_ok = false;
            {
                std::lock_guard<std::mutex> slk(client_send_mutex_);
                auth_ok = sendAll(sock, auth_wire.data(), auth_wire.size());
            }

            std::string recv_buf;
            if (auth_ok) {
                std::string ack_line = recvUntilCloseOrNewline(sock, 65536, &recv_buf);
                auto ack_vr = replay_guard_.verifyAndUnseal(ack_line, siteSecret());
                auth_ok = ack_vr.ok && jsonExtractBool(ack_vr.plaintext_json, "ok").value_or(false);
            }

            if (!auth_ok) {
                {
                    std::lock_guard<std::mutex> slk(client_send_mutex_);
                    client_session_sock_ = INVALID_SOCK;
                }
                closeSocket(sock);
                std::unique_lock<std::mutex> cv_lk(client_session_mutex_);
                client_cv_.wait_for(cv_lk, std::chrono::milliseconds(backoff_ms), [&]() {
                    return !session_client_running_.load() || session_generation_.load() != my_gen;
                });
                backoff_ms = std::min(15000, backoff_ms * 2);
                continue;
            }

            backoff_ms = 1000;
            session_client_connected_.store(true);
            if (state_cb) state_cb(true, target_ip);

            auto drainClientFrames = [&]() {
                size_t nl_pos = std::string::npos;
                while ((nl_pos = recv_buf.find('\n')) != std::string::npos) {
                    std::string line = recv_buf.substr(0, nl_pos);
                    recv_buf.erase(0, nl_pos + 1);
                    while (!line.empty() && line.back() == '\r') line.pop_back();
                    if (line.empty()) continue;

                    auto frame_vr = replay_guard_.verifyAndUnseal(line, siteSecret());
                    if (frame_vr.ok && msg_cb) {
                        msg_cb(frame_vr.plaintext_json, frame_vr.envelope);
                    }
                }
            };
            drainClientFrames();

            auto last_hb = std::chrono::steady_clock::now();
            char tmp[4096];
            while (session_client_running_.load() && session_generation_.load() == my_gen) {
                int wrc = waitSocketReadable(sock, 350);
                if (wrc < 0) break;
                if (wrc > 0) {
#ifdef _WIN32
                    int n = ::recv(sock, tmp, sizeof(tmp), 0);
#else
                    ssize_t n = ::recv(sock, tmp, sizeof(tmp), 0);
#endif
                    if (n <= 0) break;
                    recv_buf.append(tmp, static_cast<size_t>(n));
                    if (recv_buf.size() > 131072) break;
                    drainClientFrames();
                }

                auto now_tp = std::chrono::steady_clock::now();
                if (std::chrono::duration_cast<std::chrono::seconds>(now_tp - last_hb).count() >= 10) {
                    last_hb = now_tp;
                    std::string hb_plain = "{\"type\":\"heartbeat\",\"hwid\":\"" +
                        jsonEscape(license_engine_.deviceHwid()) + "\",\"hostname\":\"" +
                        jsonEscape(host) + "\"}";
                    if (!sendClientSessionFrame(hb_plain)) {
                        break;
                    }
                }
            }

            session_client_connected_.store(false);
            {
                std::lock_guard<std::mutex> slk(client_send_mutex_);
                if (client_session_sock_ == static_cast<SocketHandle>(sock)) {
                    client_session_sock_ = INVALID_SOCK;
                }
            }
            closeSocket(sock);
            if (state_cb) state_cb(false, target_ip);

            if (!session_client_running_.load() || session_generation_.load() != my_gen) break;
            std::unique_lock<std::mutex> cv_lk(client_session_mutex_);
            client_cv_.wait_for(cv_lk, std::chrono::milliseconds(backoff_ms), [&]() {
                return !session_client_running_.load() || session_generation_.load() != my_gen;
            });
            backoff_ms = std::min(15000, backoff_ms * 2);
        }
    });
}

void NetV3Transport::stopSessionClient() {
    session_client_running_.store(false);
    session_client_connected_.store(false);
    session_generation_.fetch_add(1);
    {
        std::lock_guard<std::mutex> slk(client_send_mutex_);
        if (client_session_sock_ != INVALID_SOCK) {
            closeSocket(static_cast<NativeSocket>(client_session_sock_));
            client_session_sock_ = INVALID_SOCK;
        }
    }
    client_cv_.notify_all();
    if (client_session_thread_.joinable()) {
        client_session_thread_.join();
    }
}

bool NetV3Transport::sendClientSessionFrame(const std::string& plaintext_json) {
    std::string target_ip;
    {
        std::lock_guard<std::mutex> lk(client_session_mutex_);
        target_ip = client_scheduler_ip_;
    }
    if (target_ip.empty()) return false;
    auto env = CryptoV3::buildEnvelope(plaintext_json, siteSecret(), license_engine_.deviceHwid(), target_ip);
    std::string wire = CryptoV3::serializeEnvelopeJson(env) + "\n";

    std::lock_guard<std::mutex> slk(client_send_mutex_);
    if (!session_client_connected_.load() || client_session_sock_ == INVALID_SOCK) return false;
    return sendAll(static_cast<NativeSocket>(client_session_sock_), wire.data(), wire.size());
}

bool NetV3Transport::isSessionConnected() const {
    return session_client_connected_.load();
}

std::string NetV3Transport::sessionSchedulerIp() const {
    std::lock_guard<std::mutex> lk(client_session_mutex_);
    return client_scheduler_ip_;
}

void NetV3Transport::disconnectAllSessions() {
    stopSessionClient();
    std::lock_guard<std::mutex> lk(sessions_mutex_);
    for (auto& s : active_sessions_) {
        s->alive.store(false);
        std::lock_guard<std::mutex> slk(s->send_mutex);
        if (s->sock != INVALID_SOCK) {
            closeSocket(static_cast<NativeSocket>(s->sock));
            s->sock = INVALID_SOCK;
        }
    }
    active_sessions_.clear();
}

void NetV3Transport::stopAll() {
    running_.store(false);
    if (tcp_listen_sock_ != INVALID_SOCK) {
        closeSocket(tcp_listen_sock_);
        tcp_listen_sock_ = INVALID_SOCK;
    }
    if (session_listen_sock_ != INVALID_SOCK) {
        closeSocket(session_listen_sock_);
        session_listen_sock_ = INVALID_SOCK;
    }
    disconnectAllSessions();
    if (udp_beacon_sock_ != INVALID_SOCK) {
        closeSocket(udp_beacon_sock_);
        udp_beacon_sock_ = INVALID_SOCK;
    }
    if (udp_bypass_sock_ != INVALID_SOCK) {
        closeSocket(udp_bypass_sock_);
        udp_bypass_sock_ = INVALID_SOCK;
    }
    if (tcp_thread_.joinable()) tcp_thread_.join();
    if (session_accept_thread_.joinable()) session_accept_thread_.join();
    if (udp_beacon_thread_.joinable()) udp_beacon_thread_.join();
    if (udp_bypass_thread_.joinable()) udp_bypass_thread_.join();
    {
        std::unique_lock<std::mutex> lk(worker_mutex_);
        worker_cv_.wait_for(lk, std::chrono::milliseconds(2000), [this]() {
            return active_worker_threads_.load(std::memory_order_acquire) <= 0;
        });
    }
}

uint16_t NetV3Transport::activeTcpPort() const {
    return bound_tcp_port_.load();
}

uint16_t NetV3Transport::activeSessionPort() const {
    return bound_session_port_.load();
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

DispatchItemResult NetV3Transport::sendRawTcpJson(
    const std::string& target_ip,
    uint16_t port,
    const std::string& raw_json,
    int connect_timeout_ms,
    int io_timeout_ms
) {
    ensureSocketsInit();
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
    addr.sin_port = htons(port > 0 ? port : 9988);
    if (inet_pton(AF_INET, target_ip.c_str(), &addr.sin_addr) != 1) {
        closeSocket(sock);
        item.ok = false;
        item.message = "Invalid IPv4 target";
        return item;
    }
    if (!connectWithTimeout(sock, addr, std::clamp(connect_timeout_ms, 80, 5000))) {
        closeSocket(sock);
        item.ok = false;
        item.message = "TCP connect timeout / unreachable";
        return item;
    }
    setSocketTimeouts(sock, std::clamp(io_timeout_ms, 200, 10000));
    std::string wire = raw_json + "\n";
    if (!sendAll(sock, wire.data(), wire.size())) {
        closeSocket(sock);
        item.ok = false;
        item.message = "Failed writing pairing frame";
        return item;
    }
    std::string resp = recvUntilCloseOrNewline(sock, 65536);
    closeSocket(sock);
    auto t1 = std::chrono::steady_clock::now();
    item.elapsed_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
    item.ack_plain_json = resp;
    if (resp.empty()) {
        item.ok = false;
        item.message = "Empty pairing response";
        return item;
    }
    auto ok_opt = jsonExtractBool(resp, "ok");
    if (ok_opt.has_value()) {
        item.ok = *ok_opt;
    } else {
        bool has_json_obj = (resp.front() == '{');
        item.ok = has_json_obj;
    }
    item.message = jsonExtractString(resp, "message").value_or("OK");
    return item;
}

bool NetV3Transport::sendUdpRaw(
    const std::string& target_ip,
    uint16_t port,
    const std::string& raw_json
) {
    ensureSocketsInit();
    if (!isAllowedLanIpv4(target_ip, true)) return false;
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
    addr.sin_port = htons(port > 0 ? port : 9986);
    if (inet_pton(AF_INET, target_ip.c_str(), &addr.sin_addr) != 1) {
        closeSocket(sock);
        return false;
    }
    auto sent = ::sendto(sock, raw_json.data(), static_cast<int>(raw_json.size()), 0,
                         reinterpret_cast<const sockaddr*>(&addr), sizeof(addr));
    closeSocket(sock);
    return sent == static_cast<decltype(sent)>(raw_json.size());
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

std::vector<SubnetBroadcastInfo> NetV3Transport::enumerateSubnetBroadcasts() {
    ensureSocketsInit();
    std::vector<SubnetBroadcastInfo> list;
    auto pushUnique = [&](const std::string& if_ip, const std::string& mask_ip, const std::string& bcast_ip) {
        if (bcast_ip.empty()) return;
        for (const auto& existing : list) {
            if (existing.broadcast_ip == bcast_ip) return;
        }
        list.push_back(SubnetBroadcastInfo{if_ip, mask_ip, bcast_ip});
    };

#ifdef _WIN32
    ULONG buf_size = 0;
    GetIpAddrTable(nullptr, &buf_size, FALSE);
    if (buf_size > 0) {
        std::vector<uint8_t> table_buf(buf_size);
        auto* tbl = reinterpret_cast<MIB_IPADDRTABLE*>(table_buf.data());
        if (GetIpAddrTable(tbl, &buf_size, FALSE) == NO_ERROR) {
            for (DWORD i = 0; i < tbl->dwNumEntries; ++i) {
                const auto& row = tbl->table[i];
                uint32_t ip_h = ntohl(row.dwAddr);
                uint32_t mask_h = ntohl(row.dwMask);
                if (ip_h == 0 || mask_h == 0) continue;
                uint8_t b0 = static_cast<uint8_t>((ip_h >> 24) & 0xFF);
                uint8_t b1 = static_cast<uint8_t>((ip_h >> 16) & 0xFF);
                if (b0 == 127 || (b0 == 169 && b1 == 254)) continue;
                uint32_t bcast_h = (ip_h & mask_h) | (~mask_h);
                sockaddr_in a_ip{}, a_mask{}, a_bcast{};
                a_ip.sin_addr.s_addr = row.dwAddr;
                a_mask.sin_addr.s_addr = row.dwMask;
                a_bcast.sin_addr.s_addr = htonl(bcast_h);
                pushUnique(ipToString(a_ip), ipToString(a_mask), ipToString(a_bcast));
            }
        }
    }
#else
    struct ifaddrs* ifa = nullptr;
    if (getifaddrs(&ifa) == 0 && ifa) {
        for (auto* p = ifa; p != nullptr; p = p->ifa_next) {
            if (!p->ifa_addr || !p->ifa_netmask || p->ifa_addr->sa_family != AF_INET) continue;
            if ((p->ifa_flags & IFF_LOOPBACK) != 0 || (p->ifa_flags & IFF_UP) == 0) continue;
            auto* sin_ip = reinterpret_cast<sockaddr_in*>(p->ifa_addr);
            auto* sin_mask = reinterpret_cast<sockaddr_in*>(p->ifa_netmask);
            uint32_t ip_h = ntohl(sin_ip->sin_addr.s_addr);
            uint32_t mask_h = ntohl(sin_mask->sin_addr.s_addr);
            if (ip_h == 0 || mask_h == 0) continue;
            uint8_t b0 = static_cast<uint8_t>((ip_h >> 24) & 0xFF);
            uint8_t b1 = static_cast<uint8_t>((ip_h >> 16) & 0xFF);
            if (b0 == 127 || (b0 == 169 && b1 == 254)) continue;
            uint32_t bcast_h = (ip_h & mask_h) | (~mask_h);
            sockaddr_in a_bcast{};
            a_bcast.sin_addr.s_addr = htonl(bcast_h);
            pushUnique(ipToString(*sin_ip), ipToString(*sin_mask), ipToString(a_bcast));
        }
        freeifaddrs(ifa);
    }
#endif
    pushUnique("0.0.0.0", "0.0.0.0", "255.255.255.255");
    return list;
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
