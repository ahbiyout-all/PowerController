/*
 * commander_ping_scanner.cpp
 * PowerController Commander Pure Custom Native ICMP/ARP Subnet Live PC Scanner
 * (커맨더 전용 초고속 C++ ICMP/ARP 사내망 PC 생존 스캐너)
 *
 * Copyright (c) 2026 PowerController Project. All rights reserved.
 * Licensed under the Apache License, Version 2.0.
 *
 * Description:
 *  - High-speed async multi-threaded ICMP Echo (IcmpSendEcho) & ARP probe (SendARP)
 *  - Scans an entire /24 subnet (254 IPs) with RAII handle/buffer/socket guards
 *  - Preserves exact extern "C" ABI for Python/C++ callers
 */

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <winsock2.h>
#include <ws2tcpip.h>
#include <iphlpapi.h>
#include <icmpapi.h>
#include <algorithm>
#include <array>
#include <atomic>
#include <cstdio>
#include <cstring>
#include <vector>

#define COMMANDER_SCAN_API extern "C" __declspec(dllexport)

extern "C" {

typedef struct {
    char ip[64];
    BOOL is_online;
    DWORD round_trip_ms;
    char mac_address[32];
} TargetPcStatus;

}  // extern "C"

namespace {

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

class ScopedIcmpHandle {
public:
    explicit ScopedIcmpHandle(HANDLE handle) noexcept : handle_(handle) {}
    ~ScopedIcmpHandle() noexcept {
        if (valid()) {
            IcmpCloseHandle(handle_);
        }
    }
    ScopedIcmpHandle(const ScopedIcmpHandle&) = delete;
    ScopedIcmpHandle& operator=(const ScopedIcmpHandle&) = delete;

    bool valid() const noexcept {
        return handle_ != nullptr && handle_ != INVALID_HANDLE_VALUE;
    }
    HANDLE get() const noexcept { return handle_; }

private:
    HANDLE handle_;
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

CRITICAL_SECTION g_csScanWsa;
BOOL g_csScanWsaInit = FALSE;
std::atomic<bool> g_ScanWsaReady{false};

void EnsureScanCS() noexcept {
    if (!g_csScanWsaInit) {
        InitializeCriticalSection(&g_csScanWsa);
        g_csScanWsaInit = TRUE;
    }
}

bool EnsureScanWsa() noexcept {
    if (g_ScanWsaReady.load(std::memory_order_acquire)) {
        return true;
    }
    EnsureScanCS();
    ScopedCsLock lock(g_csScanWsa);
    if (!g_ScanWsaReady.load(std::memory_order_relaxed)) {
        WSADATA wsa{};
        if (WSAStartup(MAKEWORD(2, 2), &wsa) == 0) {
            g_ScanWsaReady.store(true, std::memory_order_release);
        }
    }
    return g_ScanWsaReady.load(std::memory_order_acquire);
}

bool ParseIpv4Addr(const char* ip_str, struct in_addr* out_addr) noexcept {
    if (ip_str == nullptr || out_addr == nullptr) {
        return false;
    }
    return (inet_pton(AF_INET, ip_str, out_addr) == 1);
}

bool ParseMacString(const char* mac_hex_str, std::array<unsigned char, 6>& out_mac) noexcept {
    if (mac_hex_str == nullptr) {
        return false;
    }
    unsigned int mac[6]{};
    if (std::sscanf(mac_hex_str, "%02x:%02x:%02x:%02x:%02x:%02x",
            &mac[0], &mac[1], &mac[2], &mac[3], &mac[4], &mac[5]) != 6 &&
        std::sscanf(mac_hex_str, "%02x-%02x-%02x-%02x-%02x-%02x",
            &mac[0], &mac[1], &mac[2], &mac[3], &mac[4], &mac[5]) != 6) {
        return false;
    }
    for (std::size_t i = 0; i < 6; ++i) {
        out_mac[i] = static_cast<unsigned char>(mac[i]);
    }
    return true;
}

struct BatchScanSlice {
    TargetPcStatus* entries;
    int start_idx;
    int end_idx;
    DWORD timeout_ms;
};

}  // namespace

BOOL WINAPI DllMain(HINSTANCE hinstDLL, DWORD fdwReason, LPVOID lpvReserved) {
    switch (fdwReason) {
        case DLL_PROCESS_ATTACH:
            DisableThreadLibraryCalls(hinstDLL);
            EnsureScanCS();
            break;
        case DLL_PROCESS_DETACH:
            if (lpvReserved == nullptr) {
                if (g_ScanWsaReady.load(std::memory_order_acquire)) {
                    WSACleanup();
                    g_ScanWsaReady.store(false, std::memory_order_release);
                }
                if (g_csScanWsaInit) {
                    DeleteCriticalSection(&g_csScanWsa);
                    g_csScanWsaInit = FALSE;
                }
            }
            break;
    }
    return TRUE;
}

COMMANDER_SCAN_API BOOL NativePingSingleTarget(const char* ip_str, DWORD timeout_ms, DWORD* out_rtt_ms) {
    struct in_addr addr{};
    if (!ParseIpv4Addr(ip_str, &addr)) {
        return FALSE;
    }

    ScopedIcmpHandle hIcmpFile(IcmpCreateFile());
    if (!hIcmpFile.valid()) {
        return FALSE;
    }

    char sendData[32] = "PowerCommanderPingDataPacket123";
    const DWORD replySize = static_cast<DWORD>(sizeof(ICMP_ECHO_REPLY) + sizeof(sendData) + 8);
    std::vector<unsigned char> replyBuffer;
    try {
        replyBuffer.resize(replySize);
    } catch (...) {
        return FALSE;
    }

    const DWORD effTimeout = (timeout_ms > 0) ? timeout_ms : 400;
    const DWORD dwRetVal = IcmpSendEcho(
        hIcmpFile.get(),
        static_cast<IPAddr>(addr.s_addr),
        sendData,
        static_cast<WORD>(sizeof(sendData)),
        nullptr,
        replyBuffer.data(),
        replySize,
        effTimeout
    );

    if (dwRetVal != 0) {
        const auto* pEchoReply = reinterpret_cast<const ICMP_ECHO_REPLY*>(replyBuffer.data());
        if (pEchoReply->Status == IP_SUCCESS) {
            if (out_rtt_ms != nullptr) {
                *out_rtt_ms = pEchoReply->RoundTripTime;
            }
            return TRUE;
        }
    }

    return FALSE;
}

COMMANDER_SCAN_API BOOL NativeSendArpProbe(const char* ip_str, char* out_mac_str, int max_mac_len) {
    if (ip_str == nullptr || out_mac_str == nullptr || max_mac_len < 18) {
        return FALSE;
    }

    struct in_addr addr{};
    if (!ParseIpv4Addr(ip_str, &addr)) {
        return FALSE;
    }

    const IPAddr destIp = static_cast<IPAddr>(addr.s_addr);
    const IPAddr srcIp = 0;
    ULONG macAddr[2]{};
    ULONG physAddrLen = 6;

    const DWORD dwRetVal = SendARP(destIp, srcIp, macAddr, &physAddrLen);

    if (dwRetVal == NO_ERROR && physAddrLen == 6) {
        const auto* bMac = reinterpret_cast<const BYTE*>(macAddr);
        std::snprintf(out_mac_str, static_cast<std::size_t>(max_mac_len),
            "%02X:%02X:%02X:%02X:%02X:%02X",
            bMac[0], bMac[1], bMac[2], bMac[3], bMac[4], bMac[5]);
        out_mac_str[max_mac_len - 1] = '\0';
        return TRUE;
    }

    return FALSE;
}

namespace {

DWORD WINAPI BatchScanWorker(LPVOID lpParam) {
    auto* slice = static_cast<BatchScanSlice*>(lpParam);
    if (slice == nullptr || slice->entries == nullptr) {
        return 1;
    }

    for (int i = slice->start_idx; i < slice->end_idx; ++i) {
        TargetPcStatus* item = &slice->entries[i];
        item->is_online = FALSE;
        item->round_trip_ms = 0;
        item->mac_address[0] = '\0';

        DWORD rtt = 0;
        if (NativePingSingleTarget(item->ip, slice->timeout_ms, &rtt)) {
            item->is_online = TRUE;
            item->round_trip_ms = rtt;
            NativeSendArpProbe(item->ip, item->mac_address, static_cast<int>(sizeof(item->mac_address)));
        } else if (NativeSendArpProbe(item->ip, item->mac_address, static_cast<int>(sizeof(item->mac_address)))) {
            // ARP reply proves host is alive on L2 LAN even when Windows Firewall drops ICMP.
            item->is_online = TRUE;
            item->round_trip_ms = 1;
        }
    }
    return 0;
}

}  // namespace

COMMANDER_SCAN_API int NativeBatchScanLanTargets(TargetPcStatus* entries, int count, DWORD timeout_ms) {
    if (entries == nullptr || count <= 0) {
        return 0;
    }

    const int numThreads = (std::min)(count, 32);
    std::array<HANDLE, 32> threads{};
    std::array<BatchScanSlice, 32> slices{};

    const int baseChunk = count / numThreads;
    const int rem = count % numThreads;
    int cursor = 0;
    int started = 0;

    for (int t = 0; t < numThreads; ++t) {
        const int chunk = baseChunk + (t < rem ? 1 : 0);
        if (chunk <= 0) {
            break;
        }

        slices[static_cast<std::size_t>(started)] = BatchScanSlice{
            entries,
            cursor,
            cursor + chunk,
            (timeout_ms > 0) ? timeout_ms : 350,
        };

        HANDLE hThread = CreateThread(nullptr, 0, BatchScanWorker, &slices[static_cast<std::size_t>(started)], 0, nullptr);
        if (hThread == nullptr) {
            BatchScanWorker(&slices[static_cast<std::size_t>(started)]);
        } else {
            threads[static_cast<std::size_t>(started)] = hThread;
            ++started;
        }
        cursor += chunk;
    }

    if (started > 0) {
        WaitForMultipleObjects(static_cast<DWORD>(started), threads.data(), TRUE, INFINITE);
        for (int t = 0; t < started; ++t) {
            CloseHandle(threads[static_cast<std::size_t>(t)]);
        }
    }

    int onlineCount = 0;
    for (int i = 0; i < count; ++i) {
        if (entries[i].is_online) {
            ++onlineCount;
        }
    }
    return onlineCount;
}

COMMANDER_SCAN_API BOOL NativeSendWakeOnLanEx(const char* mac_hex_str, const char* broadcast_ip, int port) {
    std::array<unsigned char, 6> mac{};
    if (!ParseMacString(mac_hex_str, mac)) {
        return FALSE;
    }
    if (!EnsureScanWsa()) {
        return FALSE;
    }

    std::array<unsigned char, 102> packet{};
    std::memset(packet.data(), 0xFF, 6);
    for (std::size_t i = 0; i < 16; ++i) {
        std::memcpy(packet.data() + 6 + i * 6, mac.data(), 6);
    }

    ScopedSocket sock(socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP));
    if (!sock.valid()) {
        return FALSE;
    }

    BOOL opt = TRUE;
    setsockopt(sock.get(), SOL_SOCKET, SO_BROADCAST, reinterpret_cast<const char*>(&opt), sizeof(opt));

    const u_short targetPort = static_cast<u_short>(port > 0 ? port : 9);
    int sentRoutes = 0;

    struct sockaddr_in dest{};
    dest.sin_family = AF_INET;
    dest.sin_port = htons(targetPort);
    dest.sin_addr.s_addr = INADDR_BROADCAST;
    if (sendto(sock.get(), reinterpret_cast<const char*>(packet.data()), static_cast<int>(packet.size()),
            0, reinterpret_cast<struct sockaddr*>(&dest), sizeof(dest)) == static_cast<int>(packet.size())) {
        ++sentRoutes;
    }

    if (broadcast_ip != nullptr && broadcast_ip[0] != '\0') {
        struct in_addr subAddr{};
        if (ParseIpv4Addr(broadcast_ip, &subAddr)) {
            dest.sin_addr = subAddr;
            if (sendto(sock.get(), reinterpret_cast<const char*>(packet.data()), static_cast<int>(packet.size()),
                    0, reinterpret_cast<struct sockaddr*>(&dest), sizeof(dest)) == static_cast<int>(packet.size())) {
                ++sentRoutes;
            }
        }
    }

    return (sentRoutes > 0) ? TRUE : FALSE;
}

COMMANDER_SCAN_API BOOL NativeSendWakeOnLan(const char* mac_hex_str, int port) {
    return NativeSendWakeOnLanEx(mac_hex_str, nullptr, port);
}
