#pragma once

#include "pc_v3/crypto_v3.hpp"
#include "pc_v3/license_engine.hpp"

#include <atomic>
#include <condition_variable>
#include <cstdint>
#include <functional>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

namespace pc_v3 {

struct DispatchTarget {
    std::string ip;
    uint16_t port = 9988;
    std::string mac;
};

struct DispatchItemResult {
    std::string ip;
    bool ok = false;
    std::string message;
    std::string ack_plain_json;
    VerifyStatus status = VerifyStatus::Ok;
    double elapsed_ms = 0.0;
};

struct LocalInterfaceInfo {
    std::string ip = "127.0.0.1";
    std::string mac;
    std::string hostname = "localhost";
};

struct SubnetBroadcastInfo {
    std::string interface_ip;
    std::string netmask;
    std::string broadcast_ip;
};

struct AdapterCandidate {
    std::string name;
    std::string ip;
    std::string netmask = "255.255.255.0";
    std::string broadcast_ip;
    std::string mac;
    bool has_gateway = false;
    bool is_virtual = false;
};

struct SessionPeerInfo {
    std::string session_id;
    std::string peer_ip;
    std::string peer_hwid;
    std::string hostname;
    int64_t connected_utc = 0;
    int64_t last_seen_utc = 0;
};

struct HostProbeResult {
    std::string ip;
    uint16_t port = 9988;
    bool reachable = false;
    double latency_ms = 0.0;
    std::string mac;
    std::string hostname;
    std::string error_message;
};

struct BatchDispatchSummary {
    bool quota_allowed = true;
    std::string quota_reason;
    size_t total_targets = 0;
    size_t succeeded = 0;
    size_t failed = 0;
    std::vector<DispatchItemResult> items;
};

struct TransportConfig {
    uint16_t tcp_port = 9988;
    uint16_t session_port = 9989;
    uint16_t udp_bypass_port = 9985;
    uint16_t udp_beacon_port = 9986;
    int connect_timeout_ms = 2000;
    int io_timeout_ms = 3000;
    size_t max_workers = 24;
};

using CommandHandler = std::function<std::string(
    const std::string& plaintext_json,
    const EnvelopeV3& env,
    const std::string& peer_ip
)>;

using BeaconHandler = std::function<void(
    const std::string& plaintext_json,
    const EnvelopeV3& env,
    const std::string& peer_ip
)>;

// Handles strictly scoped pre-pairing discovery / ECDH handshake frames (never command execution)
using PairingHandler = std::function<std::string(
    const std::string& raw_json,
    const std::string& peer_ip
)>;

using SessionMessageHandler = std::function<void(
    const std::string& session_id,
    const std::string& peer_ip,
    const std::string& peer_hwid,
    const std::string& plaintext_json
)>;

using SessionEventHandler = std::function<void(
    const std::string& session_id,
    const std::string& peer_ip,
    const std::string& peer_hwid,
    bool connected
)>;

using ClientSessionMessageHandler = std::function<void(
    const std::string& plaintext_json,
    const EnvelopeV3& env
)>;

using ClientSessionStateHandler = std::function<void(
    bool connected,
    const std::string& scheduler_ip
)>;

class NetV3Transport {
public:
    NetV3Transport(
        LicenseEngine& license_engine,
        std::string site_secret,
        TransportConfig config = TransportConfig{}
    );
    ~NetV3Transport();

    NetV3Transport(const NetV3Transport&) = delete;
    NetV3Transport& operator=(const NetV3Transport&) = delete;

    void setSiteSecret(std::string site_secret);
    std::string siteSecret() const;

    void setLocalBindIp(std::string ip);
    std::string localBindIp() const;

    void setPairingHandler(PairingHandler handler);

    // Server lifecycle (TCP command server + UDP beacon/bypass listeners + Persistent TCP 9989 Session Hub)
    // Pass override_port = -1 to use TransportConfig port, or 0 for OS-assigned ephemeral port
    bool startTcpServer(CommandHandler handler, int32_t override_port = -1);
    bool startUdpBeaconListener(BeaconHandler handler, int32_t override_port = -1);
    bool startUdpBypassListener(CommandHandler handler, int32_t override_port = -1);
    bool startSessionServer(
        SessionMessageHandler on_message,
        SessionEventHandler on_state_change = nullptr,
        int32_t override_port = -1
    );
    void stopAll();

    uint16_t activeTcpPort() const;
    uint16_t activeSessionPort() const;
    uint16_t activeUdpBeaconPort() const;
    uint16_t activeUdpBypassPort() const;

    // Persistent Session Hub (Scheduler side)
    bool sendSessionFrame(const std::string& peer_ip_or_hwid, const std::string& plaintext_json);
    std::vector<SessionPeerInfo> connectedSessions() const;
    size_t connectedSessionCount() const;

    // Persistent Session Client (ClientAgent side)
    void startSessionClient(
        std::string scheduler_ip,
        uint16_t session_port,
        std::string hostname,
        ClientSessionMessageHandler on_message,
        ClientSessionStateHandler on_state = nullptr
    );
    void stopSessionClient();
    void disconnectAllSessions();
    bool sendClientSessionFrame(const std::string& plaintext_json);
    bool isSessionConnected() const;
    std::string sessionSchedulerIp() const;

    // Client v3.0 dispatch
    DispatchItemResult sendTcpCommandV3(
        const std::string& target_ip,
        uint16_t port,
        const std::string& plaintext_json
    );

    BatchDispatchSummary dispatchBatchV3(
        const std::vector<DispatchTarget>& targets,
        const std::string& plaintext_json
    );

    bool sendUdpBeaconV3(
        const std::string& scheduler_ip,
        uint16_t port,
        const std::string& telemetry_json
    );

    bool sendUdpBypassV3(
        const std::string& target_ip,
        uint16_t port,
        const std::string& bypass_json
    );

    // Pre-pairing LAN discovery / ECDH handshake raw helpers (scoped strictly to LAN targets)
    static DispatchItemResult sendRawTcpJson(
        const std::string& target_ip,
        uint16_t port,
        const std::string& raw_json,
        int connect_timeout_ms = 900,
        int io_timeout_ms = 2500
    );
    struct UdpRawReply {
        std::string sender_ip;
        std::string payload;
    };
    static bool sendUdpRaw(
        const std::string& target_ip,
        uint16_t port,
        const std::string& raw_json
    );
    static std::vector<UdpRawReply> discoverUdpRaw(
        const std::vector<std::string>& broadcast_ips,
        uint16_t port,
        const std::string& raw_json,
        int wait_ms = 320
    );

    // 102-byte Wake-on-LAN Magic Packet (6x 0xFF + 16x MAC)
    static std::vector<uint8_t> buildWolMagicPacket(const std::string& mac_address);
    static bool sendWolMagicPacket(const std::string& mac_address, const std::string& broadcast_ip = "255.255.255.255", uint16_t port = 9);

    // Genuine network discovery & host identification helpers
    static bool isValidIpv4(const std::string& ip);
    static bool isAllowedLanIpv4(const std::string& ip, bool allow_broadcast = false);
    static std::vector<std::string> expandIpv4Range(
        const std::string& start_ip,
        const std::string& end_ip,
        size_t max_hosts = 254
    );
    static bool isVirtualAdapterName(const std::string& name);
    static int scoreAdapterCandidate(const AdapterCandidate& candidate);
    static LocalInterfaceInfo selectPreferredInterface(
        const std::vector<AdapterCandidate>& candidates,
        const std::string& hostname
    );
    static std::vector<SubnetBroadcastInfo> selectActiveSubnetBroadcasts(
        const std::vector<AdapterCandidate>& candidates
    );
    static bool isIpInSubnet(
        const std::string& ip,
        const std::string& net_ip,
        const std::string& mask_ip
    );
    static bool isIpInActiveLanSubnets(
        const std::string& ip,
        const std::vector<SubnetBroadcastInfo>& subnets
    );
    static LocalInterfaceInfo detectPrimaryInterface();
    static std::vector<SubnetBroadcastInfo> enumerateSubnetBroadcasts();
    static std::string resolveHostname(const std::string& ip);
    static std::string lookupArpMac(const std::string& ip);
    static HostProbeResult probeTcpHost(
        const std::string& ip,
        uint16_t port = 9988,
        int timeout_ms = 450
    );
    static std::vector<HostProbeResult> scanIpv4Range(
        const std::string& start_ip,
        const std::string& end_ip,
        uint16_t port = 9988,
        int timeout_ms = 400,
        size_t max_workers = 32
    );

    bool isLocalTargetMatch(const std::string& target_ip) const;

    const ReplayGuard& replayGuard() const { return replay_guard_; }
    ReplayGuard& replayGuardMutable() { return replay_guard_; }

private:
    struct ActiveSession;
    static void ensureSocketsInit();

    LicenseEngine& license_engine_;
    mutable std::mutex secret_mutex_;
    std::string site_secret_;
    std::string local_bind_ip_ = "auto";
    TransportConfig config_;
    ReplayGuard replay_guard_;

    mutable std::mutex pairing_mutex_;
    PairingHandler pairing_handler_;

    std::atomic<bool> running_{false};
    std::atomic<uint16_t> bound_tcp_port_{0};
    std::atomic<uint16_t> bound_session_port_{0};
    std::atomic<uint16_t> bound_udp_beacon_port_{0};
    std::atomic<uint16_t> bound_udp_bypass_port_{0};

#ifdef _WIN32
    using SocketHandle = uintptr_t;
    static constexpr SocketHandle INVALID_SOCK = static_cast<SocketHandle>(~0ULL);
#else
    using SocketHandle = int;
    static constexpr SocketHandle INVALID_SOCK = -1;
#endif

    SocketHandle tcp_listen_sock_ = INVALID_SOCK;
    SocketHandle session_listen_sock_ = INVALID_SOCK;
    SocketHandle udp_beacon_sock_ = INVALID_SOCK;
    SocketHandle udp_bypass_sock_ = INVALID_SOCK;

    std::thread tcp_thread_;
    std::thread session_accept_thread_;
    std::thread udp_beacon_thread_;
    std::thread udp_bypass_thread_;

    mutable std::mutex sessions_mutex_;
    std::vector<std::shared_ptr<ActiveSession>> active_sessions_;
    SessionMessageHandler session_msg_handler_;
    SessionEventHandler session_event_handler_;

    // Persistent client session worker
    std::atomic<bool> session_client_running_{false};
    std::atomic<bool> session_client_connected_{false};
    std::atomic<uint64_t> session_generation_{0};
    mutable std::mutex client_session_mutex_;
    std::string client_scheduler_ip_;
    uint16_t client_scheduler_port_ = 9989;
    std::string client_hostname_;
    ClientSessionMessageHandler client_msg_handler_;
    ClientSessionStateHandler client_state_handler_;
    SocketHandle client_session_sock_ = INVALID_SOCK;
    std::mutex client_send_mutex_;
    std::condition_variable client_cv_;
    std::thread client_session_thread_;

    struct WorkerGuard;
    std::atomic<int> active_worker_threads_{0};
    std::mutex worker_mutex_;
    std::condition_variable worker_cv_;
};

}  // namespace pc_v3
