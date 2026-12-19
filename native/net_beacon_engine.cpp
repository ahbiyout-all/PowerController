/*
 * net_beacon_engine.cpp
 * PowerController Pure Custom Native UDP Beacon & Discovery Engine (순수 창작 고속 비콘 I/O 엔진)
 *
 * Copyright (c) 2026 PowerController Project. All rights reserved.
 * Licensed under the Apache License, Version 2.0.
 *
 * Description:
 *  - High-performance Winsock2 asynchronous UDP listener for LAN PC Discovery (Port 9986 / 9985)
 *  - Thread-safe in-memory Ring Buffer (FIFO queue) with zero GIL overhead
 *  - Uses RAII ScopedCsLock, ScopedSocket, std::array, and std::atomic while preserving extern "C" ABI
 */

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <winsock2.h>
#include <ws2tcpip.h>
#include <algorithm>
#include <array>
#include <atomic>
#include <cstddef>
#include <cstring>

#define BEACON_API extern "C" __declspec(dllexport)

namespace {

constexpr int kMaxPacketPayload = 4096;
constexpr int kRingBufferCapacity = 512;

struct BeaconPacket {
    char sender_ip[64];
    int sender_port;
    int payload_len;
    char payload[kMaxPacketPayload];
};

class ScopedCsLock {
public:
    explicit ScopedCsLock(CRITICAL_SECTION& cs) noexcept : cs_(cs) {
        EnterCriticalSection(&cs_);
    }
    ~ScopedCsLock() noexcept {
        LeaveCriticalSection(&cs_);
    }
    ScopedCsLock(const ScopedCsLock&) = delete;
    ScopedCsLock& operator=(const ScopedCsLock&) = delete;

private:
    CRITICAL_SECTION& cs_;
};

class ScopedSocket {
public:
    explicit ScopedSocket(SOCKET sock) noexcept : sock_(sock) {}
    ~ScopedSocket() noexcept {
        if (valid()) {
            closesocket(sock_);
        }
    }
    ScopedSocket(const ScopedSocket&) = delete;
    ScopedSocket& operator=(const ScopedSocket&) = delete;

    bool valid() const noexcept { return sock_ != INVALID_SOCKET; }
    SOCKET get() const noexcept { return sock_; }

private:
    SOCKET sock_;
};

std::array<BeaconPacket, kRingBufferCapacity> g_RingBuffer{};
int g_QueueHead = 0;
int g_QueueTail = 0;
int g_QueueCount = 0;
CRITICAL_SECTION g_csQueue;
BOOL g_csInitialized = FALSE;

SOCKET g_ListenSocket = INVALID_SOCKET;
HANDLE g_hListenThread = nullptr;
HANDLE g_hBindEvent = nullptr;
std::atomic<bool> g_BindSuccess{false};
std::atomic<bool> g_IsRunning{false};
int g_CurrentListenPort = 0;
std::atomic<bool> g_WsaReady{false};

void EnsureQueueCSInitialized() noexcept {
    if (!g_csInitialized) {
        InitializeCriticalSection(&g_csQueue);
        g_csInitialized = TRUE;
    }
}

bool InitWinsockIfNeeded() noexcept {
    if (g_WsaReady.load(std::memory_order_acquire)) {
        return true;
    }
    EnsureQueueCSInitialized();
    ScopedCsLock lock(g_csQueue);
    if (!g_WsaReady.load(std::memory_order_relaxed)) {
        WSADATA wsaData{};
        if (WSAStartup(MAKEWORD(2, 2), &wsaData) == 0) {
            g_WsaReady.store(true, std::memory_order_release);
        }
    }
    return g_WsaReady.load(std::memory_order_acquire);
}

DWORD WINAPI BeaconListenerWorker(LPVOID lpParam) {
    const int port = static_cast<int>(reinterpret_cast<INT_PTR>(lpParam));
    SOCKET s = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (s == INVALID_SOCKET) {
        g_BindSuccess.store(false, std::memory_order_release);
        g_IsRunning.store(false, std::memory_order_release);
        if (g_hBindEvent != nullptr) SetEvent(g_hBindEvent);
        return 1;
    }

    BOOL opt_reuse = TRUE;
    setsockopt(s, SOL_SOCKET, SO_REUSEADDR, reinterpret_cast<const char*>(&opt_reuse), sizeof(opt_reuse));

    BOOL opt_broadcast = TRUE;
    setsockopt(s, SOL_SOCKET, SO_BROADCAST, reinterpret_cast<const char*>(&opt_broadcast), sizeof(opt_broadcast));

    // Set socket receive timeout to 500ms so thread can check g_IsRunning periodically.
    const DWORD recv_timeout = 500;
    setsockopt(s, SOL_SOCKET, SO_RCVTIMEO, reinterpret_cast<const char*>(&recv_timeout), sizeof(recv_timeout));

    struct sockaddr_in bindAddr{};
    bindAddr.sin_family = AF_INET;
    bindAddr.sin_port = htons(static_cast<u_short>(port));
    bindAddr.sin_addr.s_addr = INADDR_ANY;

    if (bind(s, reinterpret_cast<struct sockaddr*>(&bindAddr), sizeof(bindAddr)) == SOCKET_ERROR) {
        closesocket(s);
        g_BindSuccess.store(false, std::memory_order_release);
        g_IsRunning.store(false, std::memory_order_release);
        if (g_hBindEvent != nullptr) SetEvent(g_hBindEvent);
        return 2;
    }

    g_ListenSocket = s;
    g_BindSuccess.store(true, std::memory_order_release);
    if (g_hBindEvent != nullptr) SetEvent(g_hBindEvent);

    std::array<char, kMaxPacketPayload> recv_buf{};
    struct sockaddr_in clientAddr{};
    int clientAddrLen = static_cast<int>(sizeof(clientAddr));

    while (g_IsRunning.load(std::memory_order_acquire)) {
        clientAddrLen = static_cast<int>(sizeof(clientAddr));
        const int bytes = recvfrom(
            s,
            recv_buf.data(),
            kMaxPacketPayload - 1,
            0,
            reinterpret_cast<struct sockaddr*>(&clientAddr),
            &clientAddrLen
        );
        if (bytes > 0) {
            recv_buf[static_cast<std::size_t>(bytes)] = '\0';

            char ipStr[64]{};
            if (inet_ntop(AF_INET, &clientAddr.sin_addr, ipStr, sizeof(ipStr)) == nullptr) {
                std::strncpy(ipStr, "0.0.0.0", sizeof(ipStr) - 1);
                ipStr[sizeof(ipStr) - 1] = '\0';
            }

            const int clientPort = ntohs(clientAddr.sin_port);

            ScopedCsLock lock(g_csQueue);
            if (g_QueueCount >= kRingBufferCapacity) {
                g_QueueHead = (g_QueueHead + 1) % kRingBufferCapacity;
                --g_QueueCount;
            }
            BeaconPacket& pkt = g_RingBuffer[static_cast<std::size_t>(g_QueueTail)];
            std::strncpy(pkt.sender_ip, ipStr, sizeof(pkt.sender_ip) - 1);
            pkt.sender_ip[sizeof(pkt.sender_ip) - 1] = '\0';
            pkt.sender_port = clientPort;
            pkt.payload_len = bytes;
            std::memcpy(pkt.payload, recv_buf.data(), static_cast<std::size_t>(bytes));
            pkt.payload[bytes] = '\0';

            g_QueueTail = (g_QueueTail + 1) % kRingBufferCapacity;
            ++g_QueueCount;
        }
    }

    closesocket(s);
    g_ListenSocket = INVALID_SOCKET;
    return 0;
}

}  // namespace

BOOL WINAPI DllMain(HINSTANCE hinstDLL, DWORD fdwReason, LPVOID lpvReserved) {
    switch (fdwReason) {
        case DLL_PROCESS_ATTACH:
            DisableThreadLibraryCalls(hinstDLL);
            EnsureQueueCSInitialized();
            break;
        case DLL_PROCESS_DETACH:
            g_IsRunning.store(false, std::memory_order_release);
            if (lpvReserved == nullptr) {
                if (g_ListenSocket != INVALID_SOCKET) {
                    closesocket(g_ListenSocket);
                    g_ListenSocket = INVALID_SOCKET;
                }
                if (g_hListenThread != nullptr) {
                    WaitForSingleObject(g_hListenThread, 1000);
                    CloseHandle(g_hListenThread);
                    g_hListenThread = nullptr;
                }
                if (g_WsaReady.load(std::memory_order_acquire)) {
                    WSACleanup();
                    g_WsaReady.store(false, std::memory_order_release);
                }
                if (g_csInitialized) {
                    DeleteCriticalSection(&g_csQueue);
                    g_csInitialized = FALSE;
                }
            }
            break;
    }
    return TRUE;
}

/* --------------------------------------------------------------------------
 * Exported C ABI Functions
 * -------------------------------------------------------------------------- */

BEACON_API BOOL NativeStartBeaconListener(int port) {
    if (port <= 0 || port > 65535) {
        return FALSE;
    }
    EnsureQueueCSInitialized();
    if (!InitWinsockIfNeeded()) {
        return FALSE;
    }

    if (g_IsRunning.load(std::memory_order_acquire)) {
        if (g_CurrentListenPort == port) {
            return TRUE;  // Already listening on same port.
        }
        g_IsRunning.store(false, std::memory_order_release);
        if (g_ListenSocket != INVALID_SOCKET) {
            closesocket(g_ListenSocket);
            g_ListenSocket = INVALID_SOCKET;
        }
        if (g_hListenThread != nullptr) {
            WaitForSingleObject(g_hListenThread, 1000);
            CloseHandle(g_hListenThread);
            g_hListenThread = nullptr;
        }
    }

    {
        ScopedCsLock lock(g_csQueue);
        g_QueueHead = 0;
        g_QueueTail = 0;
        g_QueueCount = 0;
    }

    g_BindSuccess.store(false, std::memory_order_release);
    g_hBindEvent = CreateEvent(nullptr, TRUE, FALSE, nullptr);
    g_IsRunning.store(true, std::memory_order_release);
    g_CurrentListenPort = port;

    g_hListenThread = CreateThread(
        nullptr,
        0,
        BeaconListenerWorker,
        reinterpret_cast<LPVOID>(static_cast<INT_PTR>(port)),
        0,
        nullptr
    );

    if (g_hListenThread == nullptr) {
        g_IsRunning.store(false, std::memory_order_release);
        if (g_hBindEvent != nullptr) {
            CloseHandle(g_hBindEvent);
            g_hBindEvent = nullptr;
        }
        return FALSE;
    }

    if (g_hBindEvent != nullptr) {
        WaitForSingleObject(g_hBindEvent, 1500);
        CloseHandle(g_hBindEvent);
        g_hBindEvent = nullptr;
    }

    if (!g_BindSuccess.load(std::memory_order_acquire)) {
        g_IsRunning.store(false, std::memory_order_release);
        if (g_hListenThread != nullptr) {
            WaitForSingleObject(g_hListenThread, 500);
            CloseHandle(g_hListenThread);
            g_hListenThread = nullptr;
        }
        return FALSE;
    }

    return TRUE;
}

BEACON_API BOOL NativeStopBeaconListener(void) {
    if (!g_IsRunning.load(std::memory_order_acquire)) {
        return TRUE;
    }

    g_IsRunning.store(false, std::memory_order_release);
    if (g_ListenSocket != INVALID_SOCKET) {
        closesocket(g_ListenSocket);
        g_ListenSocket = INVALID_SOCKET;
    }

    if (g_hListenThread != nullptr) {
        WaitForSingleObject(g_hListenThread, 1200);
        CloseHandle(g_hListenThread);
        g_hListenThread = nullptr;
    }

    g_CurrentListenPort = 0;
    return TRUE;
}

BEACON_API int NativeGetBeaconQueueCount(void) {
    EnsureQueueCSInitialized();
    ScopedCsLock lock(g_csQueue);
    return g_QueueCount;
}

BEACON_API int NativeGetNextBeaconPacket(char* out_ip, int max_ip_len, int* out_port, char* out_data, int max_data_len) {
    if (out_ip == nullptr || max_ip_len <= 0 || out_port == nullptr || out_data == nullptr || max_data_len <= 0) {
        return 0;
    }

    EnsureQueueCSInitialized();
    ScopedCsLock lock(g_csQueue);

    if (g_QueueCount <= 0) {
        return 0;
    }

    const BeaconPacket& pkt = g_RingBuffer[static_cast<std::size_t>(g_QueueHead)];
    std::strncpy(out_ip, pkt.sender_ip, static_cast<std::size_t>(max_ip_len - 1));
    out_ip[max_ip_len - 1] = '\0';

    *out_port = pkt.sender_port;

    const int copyLen = (std::min)(pkt.payload_len, max_data_len - 1);
    if (copyLen > 0) {
        std::memcpy(out_data, pkt.payload, static_cast<std::size_t>(copyLen));
    }
    out_data[copyLen] = '\0';

    g_QueueHead = (g_QueueHead + 1) % kRingBufferCapacity;
    --g_QueueCount;
    return 1;
}

BEACON_API BOOL NativeSendBroadcast(int port, const char* data, int data_len) {
    if (data == nullptr || data_len <= 0 || port <= 0 || port > 65535) {
        return FALSE;
    }
    if (!InitWinsockIfNeeded()) {
        return FALSE;
    }

    ScopedSocket sock(socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP));
    if (!sock.valid()) {
        return FALSE;
    }

    BOOL opt_broadcast = TRUE;
    setsockopt(sock.get(), SOL_SOCKET, SO_BROADCAST, reinterpret_cast<const char*>(&opt_broadcast), sizeof(opt_broadcast));

    struct sockaddr_in bcastAddr{};
    bcastAddr.sin_family = AF_INET;
    bcastAddr.sin_port = htons(static_cast<u_short>(port));
    bcastAddr.sin_addr.s_addr = htonl(INADDR_BROADCAST);

    const int sentBcast = sendto(
        sock.get(), data, data_len, 0,
        reinterpret_cast<struct sockaddr*>(&bcastAddr), sizeof(bcastAddr)
    );

    struct sockaddr_in loopAddr{};
    loopAddr.sin_family = AF_INET;
    loopAddr.sin_port = htons(static_cast<u_short>(port));
    inet_pton(AF_INET, "127.0.0.1", &loopAddr.sin_addr);

    const int sentLoop = sendto(
        sock.get(), data, data_len, 0,
        reinterpret_cast<struct sockaddr*>(&loopAddr), sizeof(loopAddr)
    );

    return (sentBcast != SOCKET_ERROR || sentLoop != SOCKET_ERROR) ? TRUE : FALSE;
}

BEACON_API BOOL NativeSendDirect(const char* ip, int port, const char* data, int data_len) {
    if (ip == nullptr || data == nullptr || data_len <= 0 || port <= 0 || port > 65535) {
        return FALSE;
    }
    if (!InitWinsockIfNeeded()) {
        return FALSE;
    }

    struct sockaddr_in targetAddr{};
    targetAddr.sin_family = AF_INET;
    targetAddr.sin_port = htons(static_cast<u_short>(port));
    if (inet_pton(AF_INET, ip, &targetAddr.sin_addr) != 1) {
        return FALSE;  // Reject invalid IPv4 safely.
    }

    ScopedSocket sock(socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP));
    if (!sock.valid()) {
        return FALSE;
    }

    const int sent = sendto(
        sock.get(), data, data_len, 0,
        reinterpret_cast<struct sockaddr*>(&targetAddr), sizeof(targetAddr)
    );

    return (sent != SOCKET_ERROR) ? TRUE : FALSE;
}
