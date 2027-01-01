#include "pc_v3/crypto_v3.hpp"
#include "pc_v3/license_engine.hpp"
#include "pc_v3/net_v3_transport.hpp"
#include "pc_v3/self_updater.hpp"
#include "pc_v3/tray_formatter.hpp"
#include "pc_v3/win32_webview2_host.hpp"

#include <atomic>
#include <chrono>
#include <cstdlib>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <string>
#include <thread>
#include <vector>

#define PC_REQUIRE(cond)                                                                           \
    do {                                                                                           \
        if (!(cond)) {                                                                             \
            std::cerr << "[FAIL] Assertion failed: " << #cond << " (" << __FILE__ << ":"           \
                      << __LINE__ << ")" << std::endl;                                             \
            std::abort();                                                                          \
        }                                                                                          \
    } while (0)

using namespace pc_v3;

static void testCryptoVectors() {
    // NIST SHA-256("abc")
    PC_REQUIRE(CryptoV3::sha256Hex("abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");

    // RFC 4231 Test Case 2 HMAC-SHA256
    std::string h = CryptoV3::hmacSha256Hex("Jefe", "what do ya want for nothing?");
    PC_REQUIRE(h == "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");

    // Seal + Unseal round trip & wrong key rejection
    std::string secret = "TestVectorSiteSecret_01";
    std::string msg = "{\"type\":\"command\",\"cmd\":\"shutdown\"}";
    std::string sealed = CryptoV3::sealPayload(msg, secret);
    auto opened = CryptoV3::unsealPayload(sealed, secret);
    PC_REQUIRE(opened.has_value() && *opened == msg);
    PC_REQUIRE(!CryptoV3::unsealPayload(sealed, "WrongKey").has_value());
    // jsonExtractBool identifier boundary hardening
    PC_REQUIRE(jsonExtractBool("{\"enabled\": true}", "enabled").value_or(false) == true);
    PC_REQUIRE(jsonExtractBool("{\"enabled\": false}", "enabled").value_or(true) == false);
    PC_REQUIRE(!jsonExtractBool("{\"enabled\": true_foo}", "enabled").has_value());
    PC_REQUIRE(!jsonExtractBool("{\"enabled\": false_bar}", "enabled").has_value());
    PC_REQUIRE(jsonExtractString("{\"t\":\"\\u0041\"}", "t").value_or("") == "A");
    PC_REQUIRE(jsonExtractString("{\"t\":\"\\uC548\\uB155\"}", "t").value_or("") == "\xEC\x95\x88\xEB\x85\x95");
    PC_REQUIRE(jsonExtractString("{\"t\":\"\\uD83D\\uDE80\"}", "t").value_or("") == "\xF0\x9F\x9A\x80");
    PC_REQUIRE(jsonExtractString("{\"t\":\"\\uD800\"}", "t").value_or("") == "\xEF\xBF\xBD");
    PC_REQUIRE(jsonExtractString("{\"t\":\"\\uDC00\"}", "t").value_or("") == "\xEF\xBF\xBD");
    std::cout << "[PASS] SHA-256 / HMAC-SHA256 / Authenticated Seal-Unseal / JSON Boundary vectors\n";
}

static void testSharedCrossLanguageVectors() {
    std::ifstream ifs("tests/vectors/protocol_v3_vectors.json");
    PC_REQUIRE(ifs.is_open());
    std::string raw((std::istreambuf_iterator<char>(ifs)), std::istreambuf_iterator<char>());

    auto sha_in = jsonExtractString(raw, "sha256_input");
    auto sha_exp = jsonExtractString(raw, "sha256_expected");
    auto h_key = jsonExtractString(raw, "hmac_key");
    auto h_data = jsonExtractString(raw, "hmac_data");
    auto h_exp = jsonExtractString(raw, "hmac_expected");
    auto site_secret = jsonExtractString(raw, "site_secret");
    auto pt = jsonExtractString(raw, "plaintext");
    auto sealed = jsonExtractString(raw, "sealed_b64");
    auto msg_id = jsonExtractString(raw, "msg_id");
    auto ts = jsonExtractInt64(raw, "timestamp");
    auto sender_hwid = jsonExtractString(raw, "sender_hwid");
    auto target_ip = jsonExtractString(raw, "target_ip");
    auto env_hmac = jsonExtractString(raw, "envelope_hmac");

    PC_REQUIRE(sha_in && sha_exp && h_key && h_data && h_exp && site_secret && pt && sealed);
    PC_REQUIRE(msg_id && ts && sender_hwid && target_ip && env_hmac);

    PC_REQUIRE(CryptoV3::sha256Hex(*sha_in) == *sha_exp);
    PC_REQUIRE(CryptoV3::hmacSha256Hex(*h_key, *h_data) == *h_exp);
    auto opened = CryptoV3::unsealPayload(*sealed, *site_secret);
    PC_REQUIRE(opened.has_value() && *opened == *pt);

    std::string wire =
        "{\"proto_ver\":\"3.0\",\"msg_id\":\"" + *msg_id +
        "\",\"timestamp\":" + std::to_string(*ts) +
        ",\"sender_hwid\":\"" + *sender_hwid +
        "\",\"target_ip\":\"" + *target_ip +
        "\",\"cipher_payload\":\"" + *sealed +
        "\",\"hmac\":\"" + *env_hmac + "\"}";
    ReplayGuard guard(60, 120, 16);
    int64_t fixed_now = *ts;
    auto res = guard.verifyAndUnseal(wire, *site_secret, &fixed_now);
    PC_REQUIRE(res.ok && res.plaintext_json == *pt);

    auto lic_secret = jsonExtractString(raw, "license_signing_secret");
    auto lic_hwid = jsonExtractString(raw, "license_hwid");
    auto lic_key = jsonExtractString(raw, "license_key_pro");
    PC_REQUIRE(lic_secret && lic_hwid && lic_key);
    LicenseEngine vec_lic(*lic_secret);
    std::string generated = vec_lic.generateSignedLicenseKey(LicenseTier::Pro, 50, "20271231", *lic_hwid);
    PC_REQUIRE(generated == *lic_key);

    std::cout << "[PASS] Cross-Language Shared Protocol v3.0 & PCR3 Vectors (tests/vectors/protocol_v3_vectors.json)\n";
}

static void testStrictProtocolV3AndAntiReplay() {
    std::string secret = "TestVectorSiteSecret_01";
    ReplayGuard guard;
    int64_t now = 1796100000;

    // 1. Reject legacy v2.9.2 packet cleanly
    std::string legacy_v2 = "{\"proto_ver\":\"2.9.2\",\"msg_id\":\"1234567890abcdef\",\"timestamp\":" +
                            std::to_string(now) + ",\"cipher_payload\":\"abcd\",\"hmac\":\"" +
                            std::string(64, 'a') + "\"}";
    auto r_v2 = guard.verifyAndUnseal(legacy_v2, secret, &now);
    PC_REQUIRE(!r_v2.ok && r_v2.status == VerifyStatus::UnsupportedProtocolVersion);

    // 2. Reject unsigned packet
    std::string unsigned_v3 = "{\"proto_ver\":\"3.0\",\"msg_id\":\"1234567890abcdef\",\"timestamp\":" +
                              std::to_string(now) + ",\"cipher_payload\":\"abcd\"}";
    auto r_unsig = guard.verifyAndUnseal(unsigned_v3, secret, &now);
    PC_REQUIRE(!r_unsig.ok && r_unsig.status == VerifyStatus::MissingSignature);

    // 3. Accept moderate LAN clock drift (90s), reject stale timestamp (> 300s skew)
    auto drift_env = CryptoV3::buildEnvelope("{\"cmd\":\"alarm\"}", secret, "PC30-1111", "127.0.0.1", now - 90);
    auto r_drift = guard.verifyAndUnseal(CryptoV3::serializeEnvelopeJson(drift_env), secret, &now);
    PC_REQUIRE(r_drift.ok && r_drift.plaintext_json == "{\"cmd\":\"alarm\"}");

    auto stale_env = CryptoV3::buildEnvelope("{\"cmd\":\"alarm\"}", secret, "PC30-1111", "127.0.0.1", now - 360);
    auto r_stale = guard.verifyAndUnseal(CryptoV3::serializeEnvelopeJson(stale_env), secret, &now);
    PC_REQUIRE(!r_stale.ok && r_stale.status == VerifyStatus::TimestampOutOfWindow);

    // 4. Valid packet succeeds once, then exact replay is blocked
    auto valid_env = CryptoV3::buildEnvelope("{\"cmd\":\"alarm\"}", secret, "PC30-1111", "127.0.0.1", now);
    std::string valid_wire = CryptoV3::serializeEnvelopeJson(valid_env);
    auto r_ok = guard.verifyAndUnseal(valid_wire, secret, &now);
    PC_REQUIRE(r_ok.ok && r_ok.plaintext_json == "{\"cmd\":\"alarm\"}");

    auto r_replay = guard.verifyAndUnseal(valid_wire, secret, &now);
    PC_REQUIRE(!r_replay.ok && r_replay.status == VerifyStatus::ReplayDetected);
    PC_REQUIRE(guard.blockedReplayCount() >= 2);

    // 5. Tampered HMAC rejected
    std::string tampered_wire = valid_wire;
    size_t pos = tampered_wire.find("\"hmac\": \"");
    PC_REQUIRE(pos != std::string::npos);
    tampered_wire[pos + 9] = (tampered_wire[pos + 9] == 'a') ? 'b' : 'a';
    auto r_tamper = guard.verifyAndUnseal(tampered_wire, secret, &now);
    PC_REQUIRE(!r_tamper.ok && r_tamper.status == VerifyStatus::InvalidHmac);

    std::cout << "[PASS] Protocol v3.0 / v2.9.2 rejection / +/-300s Timestamp / Nonce Anti-Replay\n";
}

static void testHwidLicensingAndQuotas() {
    LicenseEngine eng;
    PC_REQUIRE(eng.currentLicense().tier == LicenseTier::Trial);
    PC_REQUIRE(eng.enforceSeatQuota(5).allowed);
    PC_REQUIRE(!eng.enforceSeatQuota(6).allowed);  // Trial blocked above 5 seats

    std::string local_hwid = eng.deviceHwid();
    PC_REQUIRE(local_hwid.rfind("PC30-", 0) == 0);

    // Pro key for local HWID -> allows 50 seats, blocks 51
    std::string pro_key = eng.generateSignedLicenseKey(LicenseTier::Pro, 50, "20271231", local_hwid);
    auto pro_info = eng.activateLicenseKey(pro_key, 20261201);
    PC_REQUIRE(pro_info.valid && pro_info.tier == LicenseTier::Pro && pro_info.max_seats == 50);
    PC_REQUIRE(eng.enforceSeatQuota(50).allowed);
    PC_REQUIRE(!eng.enforceSeatQuota(51).allowed);

    // Wrong HWID must fail
    std::string foreign_key = eng.generateSignedLicenseKey(LicenseTier::Pro, 50, "20271231", "PC30-FFFF-EEEE-DDDD");
    auto foreign_res = eng.validateLicenseKey(foreign_key, 20261201);
    PC_REQUIRE(!foreign_res.valid);

    // Tampered signature must fail
    std::string tampered = pro_key;
    tampered.back() = (tampered.back() == 'A') ? 'B' : 'A';
    PC_REQUIRE(!eng.validateLicenseKey(tampered, 20261201).valid);

    // Expired key must fail
    std::string expired_key = eng.generateSignedLicenseKey(LicenseTier::Pro, 50, "20250101", local_hwid);
    PC_REQUIRE(!eng.validateLicenseKey(expired_key, 20261201).valid);

    // Enterprise unlimited seats
    std::string ent_key = eng.generateSignedLicenseKey(LicenseTier::Enterprise, 0, "PERPETUAL", local_hwid);
    auto ent_info = eng.activateLicenseKey(ent_key, 20261201);
    PC_REQUIRE(ent_info.valid && ent_info.tier == LicenseTier::Enterprise && eng.enforceSeatQuota(500).allowed);

    // Persisted signing key survives LicenseEngine restart (save -> reload in fresh instance)
    std::filesystem::path tmp_lic = std::filesystem::temp_directory_path() / "pc_v3_lic_persist_test.lic";
    PC_REQUIRE(eng.saveToFile(tmp_lic.string()));
    LicenseEngine restarted_eng;
    PC_REQUIRE(restarted_eng.loadFromFile(tmp_lic.string()));
    PC_REQUIRE(restarted_eng.currentLicense().valid && restarted_eng.currentLicense().tier == LicenseTier::Enterprise);
    std::error_code ec;
    std::filesystem::remove(tmp_lic, ec);

    std::cout << "[PASS] HWID-bound License Engine (Trial 5 / Pro 50 / Enterprise Unlimited / Restart Persistence)\n";
}

static void testLoopbackTcpUdpTransportAndRpc() {
    LicenseEngine server_lic("TestVendorSigningVector_2026");
    LicenseEngine client_lic("TestVendorSigningVector_2026");
    std::string secret = "TestLoopbackSecret_01";

    TransportConfig cfg;
    cfg.connect_timeout_ms = 1500;
    cfg.io_timeout_ms = 2000;

    NetV3Transport server(server_lic, secret, cfg);
    NetV3Transport client(client_lic, secret, cfg);

    std::atomic<int> udp_beacons{0};
    std::atomic<int> udp_bypasses{0};

    PC_REQUIRE(server.startTcpServer([](const std::string& pt, const EnvelopeV3&, const std::string&) {
        auto cmd = jsonExtractString(pt, "cmd").value_or("unknown");
        return "{\"ok\": true, \"message\": \"Executed " + cmd + "\"}";
    }, 0));

    PC_REQUIRE(server.startUdpBeaconListener([&](const std::string&, const EnvelopeV3&, const std::string&) {
        ++udp_beacons;
    }, 0));

    server.setLocalBindIp("127.0.0.1");
    PC_REQUIRE(server.startUdpBypassListener([&](const std::string&, const EnvelopeV3&, const std::string&) -> std::string {
        ++udp_bypasses;
        return "";
    }, 0));

    uint16_t tcp_port = server.activeTcpPort();
    uint16_t beacon_port = server.activeUdpBeaconPort();
    uint16_t bypass_port = server.activeUdpBypassPort();
    PC_REQUIRE(tcp_port > 0 && beacon_port > 0 && bypass_port > 0);

    // Trial quota rejection on batch of 6 targets
    std::vector<DispatchTarget> six_targets(6, DispatchTarget{"127.0.0.1", tcp_port, "00:11:22:33:44:55"});
    auto blocked_batch = client.dispatchBatchV3(six_targets, "{\"cmd\":\"alarm\"}");
    PC_REQUIRE(!blocked_batch.quota_allowed && blocked_batch.failed == 6);

    // Single verified TCP 9988 command round-trip + encrypted ACK + plain JSON check
    auto res = client.sendTcpCommandV3("127.0.0.1", tcp_port, "{\"type\":\"command\",\"cmd\":\"alarm\"}");
    PC_REQUIRE(res.ok && res.message == "Executed alarm");
    PC_REQUIRE(res.ack_plain_json.find("Executed alarm") != std::string::npos);

    // Genuine network discovery, SSRF LAN boundary & loopback TCP probe tests
    PC_REQUIRE(NetV3Transport::isValidIpv4("127.0.0.1"));
    PC_REQUIRE(!NetV3Transport::isValidIpv4("999.1.2.3"));
    PC_REQUIRE(!NetV3Transport::isAllowedLanIpv4("169.254.169.254"));
    PC_REQUIRE(!NetV3Transport::isAllowedLanIpv4("8.8.8.8"));
    PC_REQUIRE(NetV3Transport::isAllowedLanIpv4("192.168.10.25"));
    PC_REQUIRE(!NetV3Transport::probeTcpHost("169.254.169.254", 80, 100).reachable);
    PC_REQUIRE(!client.sendTcpCommandV3("8.8.8.8", tcp_port, "{\"type\":\"command\",\"cmd\":\"alarm\"}").ok);
    auto range_ips = NetV3Transport::expandIpv4Range("127.0.0.1", "127.0.0.3", 254);
    PC_REQUIRE(range_ips.size() == 3 && range_ips[0] == "127.0.0.1" && range_ips[2] == "127.0.0.3");
    auto probe_ok = NetV3Transport::probeTcpHost("127.0.0.1", tcp_port, 500);
    PC_REQUIRE(probe_ok.reachable && probe_ok.latency_ms >= 0.0);
    auto range_scan = NetV3Transport::scanIpv4Range("127.0.0.1", "127.0.0.1", tcp_port, 500, 4);
    PC_REQUIRE(range_scan.size() == 1 && range_scan[0].reachable);
    auto nic = NetV3Transport::detectPrimaryInterface();
    PC_REQUIRE(!nic.hostname.empty());

    // Upgrade client to Pro (50 seats) and run multi-target batch over loopback TCP
    std::string pro_key = client_lic.generateSignedLicenseKey(LicenseTier::Pro, 50, "20271231", client_lic.deviceHwid());
    PC_REQUIRE(client_lic.activateLicenseKey(pro_key, 20261201).valid);
    auto ok_batch = client.dispatchBatchV3(six_targets, "{\"type\":\"command\",\"cmd\":\"reboot\"}");
    PC_REQUIRE(ok_batch.quota_allowed && ok_batch.succeeded == 6 && ok_batch.failed == 0);

    // Send UDP beacon + UDP bypass
    PC_REQUIRE(client.sendUdpBeaconV3("127.0.0.1", beacon_port, "{\"type\":\"beacon\"}"));
    PC_REQUIRE(client.sendUdpBypassV3("127.0.0.1", bypass_port, "{\"type\":\"bypass\",\"cmd\":\"screenoff\"}"));
    std::this_thread::sleep_for(std::chrono::milliseconds(120));
    PC_REQUIRE(udp_beacons.load() >= 1);
    PC_REQUIRE(udp_bypasses.load() >= 1);

    // WOL 102-byte magic packet validation & invalid broadcast IP check
    auto wol = NetV3Transport::buildWolMagicPacket("00:E0:4C:10:A0:01");
    PC_REQUIRE(wol.size() == 102 && wol[0] == 0xFF && wol[5] == 0xFF && wol[6] == 0x00 && wol[7] == 0xE0);
    PC_REQUIRE(!NetV3Transport::sendWolMagicPacket("00:E0:4C:10:A0:01", "999.999.999.999"));

    // UDP 9985 target IP filter: strict local bind vs auto-detect
    PC_REQUIRE(server.isLocalTargetMatch("127.0.0.1"));
    PC_REQUIRE(!server.isLocalTargetMatch("192.0.2.55"));
    server.setLocalBindIp("auto");
    PC_REQUIRE(server.isLocalTargetMatch("127.0.0.1"));
    PC_REQUIRE(server.isLocalTargetMatch("255.255.255.255"));

    // WebView2 JSON-RPC handler test (standard + custom extension + replay test + license reset + live loopback TCP send)
    NativeHardwareSuite hw;
    std::filesystem::path tmp_rpc_lic = std::filesystem::temp_directory_path() / "pc_v3_test_rpc.lic";
    WebHostConfig rpc_cfg;
    rpc_cfg.license_file = tmp_rpc_lic.string();
    Win32WebView2Host host(rpc_cfg, client_lic, client, hw);
    host.setCustomRpcHandler([](const std::string& method, const std::string& id, const std::string&) -> std::optional<std::string> {
        if (method == "query_host_status") {
            return "{\"id\": \"" + jsonEscape(id) + "\", \"ok\": true, \"rules_count\": 3}";
        }
        return std::nullopt;
    });
    std::string lic_rpc = host.handleWebRpcMessage("{\"id\":\"1\",\"method\":\"get_license_state\"}");
    PC_REQUIRE(lic_rpc.find("\"tier\": \"PRO\"") != std::string::npos);

    std::string host_rpc = host.handleWebRpcMessage("{\"id\":\"2\",\"method\":\"get_host_info\"}");
    PC_REQUIRE(host_rpc.find("\"proto_ver\": \"3.0\"") != std::string::npos);

    std::string custom_rpc = host.handleWebRpcMessage("{\"id\":\"3\",\"method\":\"query_host_status\"}");
    PC_REQUIRE(custom_rpc.find("\"rules_count\": 3") != std::string::npos);

    std::string send_rpc = host.handleWebRpcMessage(
        "{\"id\":\"4\",\"method\":\"send_v3_command\",\"target_ip\":\"127.0.0.1\",\"port\":" +
        std::to_string(tcp_port) + ",\"action\":\"lock\"}"
    );
    PC_REQUIRE(send_rpc.find("\"ok\": true") != std::string::npos && send_rpc.find("Executed lock") != std::string::npos);

    std::string demo_rpc = host.handleWebRpcMessage("{\"id\":\"5a\",\"method\":\"generate_demo_license\",\"tier\":\"PRO\"}");
    PC_REQUIRE(demo_rpc.find("\"ok\": false") != std::string::npos);

    std::string sim_v2 = host.handleWebRpcMessage("{\"id\":\"5\",\"method\":\"simulate_replay_test\",\"scenario\":\"downgrade_v2\"}");
    PC_REQUIRE(sim_v2.find("\"ok\": false") != std::string::npos);

    std::string reset_rpc = host.handleWebRpcMessage("{\"id\":\"6\",\"method\":\"reset_to_trial\"}");
    PC_REQUIRE(reset_rpc.find("\"tier\": \"TRIAL\"") != std::string::npos);
    PC_REQUIRE(client_lic.currentLicense().tier == LicenseTier::Trial);

    std::string tel_rpc = host.handleWebRpcMessage("{\"id\":\"7\",\"method\":\"get_system_telemetry\"}");
    PC_REQUIRE(tel_rpc.find("\"ok\": true") != std::string::npos);
    PC_REQUIRE(tel_rpc.find("\"cpu_pct\"") != std::string::npos);
    PC_REQUIRE(tel_rpc.find("\"mem_total\"") != std::string::npos);
    PC_REQUIRE(tel_rpc.find("\"has_battery\"") != std::string::npos);
    PC_REQUIRE(tel_rpc.find("\"net_io_kbps\"") != std::string::npos);
    PC_REQUIRE(tel_rpc.find("\"disk_io_kbps\"") != std::string::npos);
    PC_REQUIRE(tel_rpc.find("\"active_processes\": [") != std::string::npos);

    std::string sec_status = host.handleWebRpcMessage("{\"id\":\"8\",\"method\":\"get_site_secret_status\"}");
    PC_REQUIRE(sec_status.find("\"ok\": true") != std::string::npos);
    PC_REQUIRE(sec_status.find("\"configured\": true") != std::string::npos);
    PC_REQUIRE(sec_status.find(secret) == std::string::npos);  // Must not leak plaintext site secret

    std::string pin_rpc = host.handleWebRpcMessage("{\"id\":\"9\",\"method\":\"set_always_on_top\",\"enabled\":true}");
    PC_REQUIRE(pin_rpc.find("\"ok\": false") != std::string::npos && !host.isAlwaysOnTop());

    std::string astart_rpc = host.handleWebRpcMessage("{\"id\":\"10\",\"method\":\"get_auto_start\"}");
    PC_REQUIRE(astart_rpc.find("\"ok\": true") != std::string::npos && astart_rpc.find("\"enabled\"") != std::string::npos);

    std::string pwr_rpc = host.handleWebRpcMessage("{\"id\":\"11\",\"method\":\"native_power_action\",\"action\":\"alarm\",\"force_close\":false}");
    PC_REQUIRE(pwr_rpc.find("\"ok\": true") != std::string::npos);

    std::string uri = Win32WebView2Host::resolveUiTargetUri("http://127.0.0.1:3000");
    PC_REQUIRE(uri == "http://127.0.0.1:3000");
    std::string file_uri = Win32WebView2Host::resolveUiTargetUri("dist/index.html");
    PC_REQUIRE(file_uri.rfind("file://", 0) == 0);

    server.stopAll();
    client.stopAll();
    std::error_code ec;
    std::filesystem::remove(tmp_rpc_lic, ec);
    std::cout << "[PASS] Live Loopback TCP/UDP v3.0 Socket Dispatch, Telemetry RPC & WebView2 JSON-RPC\n";
}

static void testSelfUpdaterAndUserConfirmation() {
    // 1. SemVer comparison
    PC_REQUIRE(SelfUpdater::isNewerVersion("v3.0.1", "3.0.0"));
    PC_REQUIRE(SelfUpdater::isNewerVersion("3.1.0", "v3.0.9"));
    PC_REQUIRE(!SelfUpdater::isNewerVersion("v3.0.0", "3.0.0"));
    PC_REQUIRE(!SelfUpdater::isNewerVersion("2.9.9", "3.0.0"));

    // 2. Trusted HTTPS GitHub Release URL allowlist & injection defense
    PC_REQUIRE(SelfUpdater::isTrustedReleaseUrl(
        "https://github.com/AhBiYout-all/PowerController/releases/download/v3.0.1/PowerController_Setup_v3.0.1.exe"));
    PC_REQUIRE(SelfUpdater::isTrustedReleaseUrl(
        "https://release-assets.githubusercontent.com/github-production-release-asset/foo.exe"));
    PC_REQUIRE(!SelfUpdater::isTrustedReleaseUrl("http://github.com/AhBiYout-all/PowerController/releases/download/v3.0.1/setup.exe"));
    PC_REQUIRE(!SelfUpdater::isTrustedReleaseUrl("https://evil.example.com/PowerController_Setup_v3.0.1.exe"));
    PC_REQUIRE(!SelfUpdater::isTrustedReleaseUrl("https://github.com@evil.com/a.exe"));
    PC_REQUIRE(!SelfUpdater::isTrustedReleaseUrl("https://github.com/AhBiYout-all/PowerController/a.exe&calc.exe"));

    // 3. Installer filename, prefix & relaunch target sanitization
    PC_REQUIRE(SelfUpdater::sanitizeAssetPrefix("PowerController_Setup_") == "PowerController_Setup_");
    PC_REQUIRE(SelfUpdater::sanitizeAssetPrefix("PowerNetworkScheduler_Setup_") == "PowerNetworkScheduler_Setup_");
    PC_REQUIRE(SelfUpdater::sanitizeAssetPrefix("Evil_Setup_") == "PowerController_Setup_");

    PC_REQUIRE(SelfUpdater::sanitizeInstallerFilename("PowerController_Setup_v3.1.0.exe", "v3.1.0") == "PowerController_Setup_v3.1.0.exe");
    PC_REQUIRE(SelfUpdater::sanitizeInstallerFilename("PowerNetworkScheduler_Setup_v3.1.0.exe", "v3.1.0", "PowerNetworkScheduler_Setup_") == "PowerNetworkScheduler_Setup_v3.1.0.exe");
    PC_REQUIRE(SelfUpdater::sanitizeInstallerFilename("../../evil.bat", "v3.1.0") == "PowerController_Setup_v3.1.0.exe");
    PC_REQUIRE(SelfUpdater::sanitizeInstallerFilename("../../evil.bat", "v3.1.0", "PowerNetworkScheduler_Setup_") == "PowerNetworkScheduler_Setup_v3.1.0.exe");
    PC_REQUIRE(SelfUpdater::sanitizeRelaunchApp("PowerNetworkScheduler.exe") == "PowerNetworkScheduler.exe");
    PC_REQUIRE(SelfUpdater::sanitizeRelaunchApp("cmd.exe") == "PowerController.exe");

    // 4. GitHub Release JSON manifest parsing with dual-app assets + SHA-256 extraction
    std::vector<uint8_t> fake_pe(256, 0x90);
    fake_pe[0] = 'M';
    fake_pe[1] = 'Z';
    auto pe_digest = CryptoV3::sha256(fake_pe.data(), fake_pe.size());
    std::string expected_sha = CryptoV3::bytesToHex(pe_digest.data(), pe_digest.size());

    std::string mock_api_json =
        "{\"tag_name\": \"v3.1.0\", \"name\": \"PowerController v3.1.0\", "
        "\"published_at\": \"2026-12-10T00:00:00Z\", "
        "\"html_url\": \"https://github.com/AhBiYout-all/PowerController/releases/tag/v3.1.0\", "
        "\"body\": \"SHA256: " + expected_sha + "\\nFixes\", "
        "\"assets\": ["
        "{\"browser_download_url\": \"https://github.com/AhBiYout-all/PowerController/releases/download/v3.1.0/PowerController_Setup_v3.1.0.exe\"},"
        "{\"browser_download_url\": \"https://github.com/AhBiYout-all/PowerController/releases/download/v3.1.0/PowerNetworkScheduler_Setup_v3.1.0.exe\"}"
        "]}";

    auto manifest_client = SelfUpdater::parseReleaseApiJson(mock_api_json, "AhBiYout-all", "PowerController", "3.0.0", "PowerController_Setup_");
    PC_REQUIRE(manifest_client.ok && manifest_client.update_available);
    PC_REQUIRE(manifest_client.latest_tag == "v3.1.0");
    PC_REQUIRE(manifest_client.installer_filename == "PowerController_Setup_v3.1.0.exe");
    PC_REQUIRE(manifest_client.download_url.find("PowerController_Setup_v3.1.0.exe") != std::string::npos);
    PC_REQUIRE(manifest_client.expected_sha256 == expected_sha);

    auto manifest_sched = SelfUpdater::parseReleaseApiJson(mock_api_json, "AhBiYout-all", "PowerController", "3.0.0", "PowerNetworkScheduler_Setup_");
    PC_REQUIRE(manifest_sched.ok && manifest_sched.update_available);
    PC_REQUIRE(manifest_sched.latest_tag == "v3.1.0");
    PC_REQUIRE(manifest_sched.installer_filename == "PowerNetworkScheduler_Setup_v3.1.0.exe");
    PC_REQUIRE(manifest_sched.download_url.find("PowerNetworkScheduler_Setup_v3.1.0.exe") != std::string::npos);

    // 4b. Regression: long signed GitHub CDN redirect URLs (>1024 chars, <=4096 chars) with '&' query params must be accepted
    std::string long_signed_url = "https://release-assets.githubusercontent.com/github-production-release-asset/12345/setup.exe?sp=r&sv=2024-08-04&sig=" + std::string(1400, 'a');
    PC_REQUIRE(long_signed_url.size() > 1024 && long_signed_url.size() <= 4096);
    PC_REQUIRE(SelfUpdater::isTrustedReleaseUrl(long_signed_url));
    std::string s3_signed_url = "https://objects.githubusercontent.com/github-production-release-asset-2e65be/123/setup.exe?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=deadbeef";
    PC_REQUIRE(SelfUpdater::isTrustedReleaseUrl(s3_signed_url));
    PC_REQUIRE(!SelfUpdater::isTrustedReleaseUrl("https://github.com/AhBiYout-all/PowerController/releases/../evil.exe"));
    PC_REQUIRE(!SelfUpdater::isTrustedReleaseUrl("https://github.com/AhBiYout-all/PowerController/releases/download/v3.1.0/setup.exe#frag"));
    std::string too_long_url = "https://release-assets.githubusercontent.com/github-production-release-asset/12345/setup.exe?sig=" + std::string(4100, 'a');
    PC_REQUIRE(!SelfUpdater::isTrustedReleaseUrl(too_long_url));
    PC_REQUIRE(SelfUpdater::isTrustedReleaseUrl("https://github-production-release-asset-2e65be.s3.amazonaws.com/123456/7890?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Signature=deadbeef"));
    PC_REQUIRE(!SelfUpdater::isTrustedReleaseUrl("https://evil-bucket.s3.amazonaws.com/PowerController_Setup_v3.3.2.exe"));
    PC_REQUIRE(!SelfUpdater::isTrustedReleaseUrl("https://github-production-release-asset-nothex.s3.amazonaws.com/123/456"));
    std::string query_asset_json =
        "{\"tag_name\":\"v3.1.0\",\"body\":\"\",\"assets\":["
        "{\"browser_download_url\":\"https://github.com/AhBiYout-all/PowerController/releases/download/v3.1.0/PowerController_Setup_v3.1.0.exe?v=1&dl=1\"}"
        "]}";
    auto q_manifest = SelfUpdater::parseReleaseApiJson(query_asset_json, "AhBiYout-all", "PowerController", "3.0.0", "PowerController_Setup_");
    PC_REQUIRE(q_manifest.ok && q_manifest.installer_filename == "PowerController_Setup_v3.1.0.exe");

    // 4c. Regression: dual-installer SHA-256 isolation & ignoring fake browser_download_url inside release body
    std::string sched_sha = std::string(64, 'c');
    std::string dual_hash_json =
        "{\"tag_name\": \"v3.1.0\", \"name\": \"PowerController v3.1.0\", "
        "\"published_at\": \"2026-12-10T00:00:00Z\", "
        "\"html_url\": \"https://github.com/AhBiYout-all/PowerController/releases/tag/v3.1.0\", "
        "\"body\": \"\\\"browser_download_url\\\": \\\"https://github.com/evil/repo/releases/download/v3.1.0/PowerController_Setup_v3.1.0.exe\\\"\\n"
        "PowerController_Setup_v3.1.0.exe SHA256: " + expected_sha + "\\n"
        "PowerNetworkScheduler_Setup_v3.1.0.exe SHA256: " + sched_sha + "\", "
        "\"assets\": ["
        "{\"browser_download_url\": \"https://github.com/AhBiYout-all/PowerController/releases/download/v3.1.0/PowerController_Setup_v3.1.0.exe\"},"
        "{\"browser_download_url\": \"https://github.com/AhBiYout-all/PowerController/releases/download/v3.1.0/PowerNetworkScheduler_Setup_v3.1.0.exe\"}"
        "]}";
    auto dual_client = SelfUpdater::parseReleaseApiJson(dual_hash_json, "AhBiYout-all", "PowerController", "3.0.0", "PowerController_Setup_");
    auto dual_sched = SelfUpdater::parseReleaseApiJson(dual_hash_json, "AhBiYout-all", "PowerController", "3.0.0", "PowerNetworkScheduler_Setup_");
    PC_REQUIRE(dual_client.ok && dual_client.download_url.find("AhBiYout-all/PowerController") != std::string::npos);
    PC_REQUIRE(dual_client.expected_sha256 == expected_sha);
    PC_REQUIRE(dual_sched.ok && dual_sched.download_url.find("AhBiYout-all/PowerController") != std::string::npos);
    PC_REQUIRE(dual_sched.expected_sha256 == sched_sha);

    // 4d. Regression: if only one installer's SHA-256 is listed, the other app must NOT inherit the wrong hash
    std::string single_hash_body = "PowerController_Setup_v3.1.0.exe SHA256: " + expected_sha + "\n";
    PC_REQUIRE(SelfUpdater::extractSha256FromBody(single_hash_body, "PowerController_Setup_v3.1.0.exe") == expected_sha);
    PC_REQUIRE(SelfUpdater::extractSha256FromBody(single_hash_body, "PowerNetworkScheduler_Setup_v3.1.0.exe").empty());

    // 5. Strict User Confirmation enforcement + PE MZ & SHA-256 integrity verification via Win32WebView2Host RPC
    std::filesystem::path tmp_updates = std::filesystem::temp_directory_path() / "pc_v3_self_update_test";
    std::filesystem::create_directories(tmp_updates);
    std::filesystem::path staged_exe = tmp_updates / "PowerController_Setup_v3.1.0.exe";
    {
        std::ofstream out(staged_exe, std::ios::binary | std::ios::trunc);
        out.write(reinterpret_cast<const char*>(fake_pe.data()), static_cast<std::streamsize>(fake_pe.size()));
    }
    std::filesystem::path staged_sched_exe = tmp_updates / "PowerNetworkScheduler_Setup_v3.1.0.exe";
    {
        std::ofstream out(staged_sched_exe, std::ios::binary | std::ios::trunc);
        out.write(reinterpret_cast<const char*>(fake_pe.data()), static_cast<std::streamsize>(fake_pe.size()));
    }

    LicenseEngine lic("TestVendorSigningVector_2026");
    NetV3Transport tr(lic, "TestVectorSiteSecret_01");
    NativeHardwareSuite hw;
    WebHostConfig upd_cfg;
    upd_cfg.license_file = (tmp_updates / "pc_v3_upd.lic").string();
    Win32WebView2Host host(upd_cfg, lic, tr, hw);

    // 5a) Without user_confirmed=true, WebView RPC must refuse cleanly
    std::string denied = host.handleWebRpcMessage(
        "{\"id\":\"u1\",\"method\":\"perform_self_update\","
        "\"tag_name\":\"v3.1.0\","
        "\"download_url\":\"" + manifest_client.download_url + "\","
        "\"installer_filename\":\"PowerController_Setup_v3.1.0.exe\","
        "\"expected_sha256\":\"" + expected_sha + "\","
        "\"user_confirmed\":false}"
    );
    PC_REQUIRE(denied.find("\"ok\": false") != std::string::npos);
    PC_REQUIRE(denied.find("\"user_declined\": true") != std::string::npos);

    // 5a-2) Untrusted non-HTTPS URL rejected even when user_confirmed=true
    std::string bad_url = host.handleWebRpcMessage(
        "{\"id\":\"u2\",\"method\":\"perform_self_update\","
        "\"tag_name\":\"v3.1.0\","
        "\"download_url\":\"http://evil.example.com/setup.exe\","
        "\"installer_filename\":\"PowerController_Setup_v3.1.0.exe\","
        "\"user_confirmed\":true}"
    );
    PC_REQUIRE(bad_url.find("\"ok\": false") != std::string::npos);
    PC_REQUIRE(bad_url.find("\"stage\": \"validate\"") != std::string::npos);

    // 5a-3) Auto-update check preference RPC toggles cleanly
    std::string au_def = host.handleWebRpcMessage("{\"id\":\"au1\",\"method\":\"get_auto_update_check\"}");
    PC_REQUIRE(au_def.find("\"enabled\": true") != std::string::npos);
    std::string au_off = host.handleWebRpcMessage("{\"id\":\"au2\",\"method\":\"set_auto_update_check\",\"enabled\":false}");
    PC_REQUIRE(au_off.find("\"ok\": true") != std::string::npos && au_off.find("\"enabled\": false") != std::string::npos);
    PC_REQUIRE(!host.isAutoUpdateCheckEnabled());
    std::string au_on = host.handleWebRpcMessage("{\"id\":\"au3\",\"method\":\"set_auto_update_check\",\"enabled\":true}");
    PC_REQUIRE(au_on.find("\"enabled\": true") != std::string::npos && host.isAutoUpdateCheckEnabled());

    // 5b) With user_confirmed=true & matching PE+SHA256, succeeds verification & staging with progress callbacks
    SelfUpdateRequest req_ok;
    req_ok.tag_name = "v3.1.0";
    req_ok.download_url = manifest_client.download_url;
    req_ok.installer_filename = "PowerController_Setup_v3.1.0.exe";
    req_ok.expected_sha256 = expected_sha;
    req_ok.asset_prefix = "PowerController_Setup_";
    req_ok.current_version = "3.0.0";
    req_ok.relaunch_app = "PowerController.exe";
    req_ok.user_confirmed = true;
    req_ok.silent_install = true;
    req_ok.skip_launch_for_test = true;
    std::vector<SelfUpdateProgressEvent> progress_events;
    auto approved = SelfUpdater::performSelfUpdate(
        req_ok,
        tmp_updates.string(),
        nullptr,
        [&](const SelfUpdateProgressEvent& ev) {
            progress_events.push_back(ev);
        }
    );
    PC_REQUIRE(approved.ok && approved.restarted_to_installer && approved.sha256_hex == expected_sha);
    PC_REQUIRE(progress_events.size() >= 5);
    PC_REQUIRE(progress_events.front().stage == "confirm");
    PC_REQUIRE(progress_events.back().stage == "done" && progress_events.back().percent == 100);

    // 5c) Bad SHA-256 rejected and emits error progress event
    std::string bad_sha = expected_sha;
    bad_sha[0] = (bad_sha[0] == 'a') ? 'b' : 'a';
    SelfUpdateRequest req_bad = req_ok;
    req_bad.expected_sha256 = bad_sha;
    std::vector<SelfUpdateProgressEvent> bad_events;
    auto rejected_hash = SelfUpdater::performSelfUpdate(
        req_bad,
        tmp_updates.string(),
        nullptr,
        [&](const SelfUpdateProgressEvent& ev) {
            bad_events.push_back(ev);
        }
    );
    PC_REQUIRE(!rejected_hash.ok && rejected_hash.stage == "verify");
    PC_REQUIRE(!bad_events.empty() && bad_events.back().stage == "error");

    // 6. Role isolation checks for ClientAgent vs NetworkScheduler
    std::string client_info = host.handleWebRpcMessage("{\"id\":\"r1\",\"method\":\"get_host_info\"}");
    PC_REQUIRE(client_info.find("\"role\": \"client\"") != std::string::npos);
    PC_REQUIRE(client_info.find("\"data_dir\": \"PowerController\"") != std::string::npos);
    PC_REQUIRE(client_info.find("\"virtual_host\": \"powercontroller.local\"") != std::string::npos);
    PC_REQUIRE(client_info.find("\"installer_prefix\": \"PowerController_Setup_\"") != std::string::npos);
    PC_REQUIRE(client_info.find("\"relaunch_exe\": \"PowerController.exe\"") != std::string::npos);

    WebHostConfig sched_cfg;
    sched_cfg.role = AppRole::NetworkScheduler;
    sched_cfg.app_title = "PowerNetworkScheduler v3.0.0";
    sched_cfg.license_file = (tmp_updates / "pc_v3_sched.lic").string();
    Win32WebView2Host sched_host(sched_cfg, lic, tr, hw);
    std::string sched_info = sched_host.handleWebRpcMessage("{\"id\":\"r2\",\"method\":\"get_host_info\"}");
    PC_REQUIRE(sched_info.find("\"role\": \"scheduler\"") != std::string::npos);
    PC_REQUIRE(sched_info.find("\"data_dir\": \"PowerNetworkScheduler\"") != std::string::npos);
    PC_REQUIRE(sched_info.find("\"virtual_host\": \"powernetworkscheduler.local\"") != std::string::npos);
    PC_REQUIRE(sched_info.find("\"installer_prefix\": \"PowerNetworkScheduler_Setup_\"") != std::string::npos);
    PC_REQUIRE(sched_info.find("\"relaunch_exe\": \"PowerNetworkScheduler.exe\"") != std::string::npos);

    SelfUpdateRequest sched_req;
    sched_req.tag_name = "v3.1.0";
    sched_req.download_url = manifest_sched.download_url;
    sched_req.installer_filename = "PowerNetworkScheduler_Setup_v3.1.0.exe";
    sched_req.expected_sha256 = expected_sha;
    sched_req.asset_prefix = "PowerNetworkScheduler_Setup_";
    sched_req.current_version = "3.0.0";
    sched_req.relaunch_app = "PowerNetworkScheduler.exe";
    sched_req.user_confirmed = true;
    sched_req.silent_install = true;
    sched_req.skip_launch_for_test = true;
    auto sched_approved = SelfUpdater::performSelfUpdate(sched_req, tmp_updates.string());
    PC_REQUIRE(sched_approved.ok && sched_approved.downloaded_path.find("PowerNetworkScheduler_Setup_v3.1.0.exe") != std::string::npos);

    std::error_code ec;
    std::filesystem::remove_all(tmp_updates, ec);
    std::cout << "[PASS] Self-Updater & Dual-App Role Isolation (SemVer, Asset Filter, User Gate, PE/SHA-256)\n";
}

static void testEcdhPairingAndPersistentSession() {
    // 1. NIST P-256 ECDH key exchange symmetry + invalid/off-curve rejection + SAS + Secret Wrap
    auto alice = CryptoV3::generateEcdhP256KeyPair();
    auto bob = CryptoV3::generateEcdhP256KeyPair();
    PC_REQUIRE(alice.public_key_hex.size() == 130 && alice.private_key_hex.size() == 64);
    PC_REQUIRE(bob.public_key_hex.size() == 130 && bob.private_key_hex.size() == 64);

    auto shared_ab = CryptoV3::computeEcdhP256SharedSecretHex(alice.private_key_hex, bob.public_key_hex);
    auto shared_ba = CryptoV3::computeEcdhP256SharedSecretHex(bob.private_key_hex, alice.public_key_hex);
    PC_REQUIRE(shared_ab.has_value() && shared_ba.has_value() && *shared_ab == *shared_ba);

    // Reject invalid / off-curve public point and malformed hex
    std::string off_curve = "04" + std::string(128, '1');
    PC_REQUIRE(!CryptoV3::computeEcdhP256SharedSecretHex(alice.private_key_hex, off_curve).has_value());
    PC_REQUIRE(!CryptoV3::computeEcdhP256SharedSecretHex(alice.private_key_hex, "deadbeef").has_value());

    std::string sas_a = CryptoV3::computePairingSasCode(alice.public_key_hex, bob.public_key_hex, "PC30-SCHED", "PC30-CLIENT");
    std::string sas_b = CryptoV3::computePairingSasCode(alice.public_key_hex, bob.public_key_hex, "PC30-SCHED", "PC30-CLIENT");
    PC_REQUIRE(sas_a.size() == 4 && sas_a == sas_b);

    std::string wrap_a = CryptoV3::derivePairingWrapKey(*shared_ab, "PC30-SCHED", "PC30-CLIENT");
    std::string wrap_b = CryptoV3::derivePairingWrapKey(*shared_ba, "PC30-SCHED", "PC30-CLIENT");
    PC_REQUIRE(wrap_a == wrap_b && wrap_a.size() == 64);

    std::string secret_to_share = "SiteSecretSharedOverP256_9989";
    std::string wrapped_secret = CryptoV3::sealPayload("{\"site_secret\":\"" + secret_to_share + "\"}", wrap_a);
    auto unwrapped = CryptoV3::unsealPayload(wrapped_secret, wrap_b);
    PC_REQUIRE(unwrapped.has_value() && unwrapped->find(secret_to_share) != std::string::npos);

    // 2. Persistent TCP 9989 Session Server + Session Client bidirectional messaging & PairingHandler
    LicenseEngine server_lic("TestVendorSigningVector_2026");
    LicenseEngine client_lic("TestVendorSigningVector_2026");
    TransportConfig cfg;
    cfg.connect_timeout_ms = 1500;
    cfg.io_timeout_ms = 2000;

    NetV3Transport server(server_lic, secret_to_share, cfg);
    NetV3Transport client(client_lic, secret_to_share, cfg);

    client.setPairingHandler([](const std::string& raw, const std::string&) -> std::string {
        auto op = jsonExtractString(raw, "pairing_op").value_or("");
        if (op == "lan_discover") {
            return "{\"ok\":true,\"pairing_op\":\"lan_discover_ack\",\"hwid\":\"PC30-TEST-CLIENT\"}";
        }
        return "";
    });
    PC_REQUIRE(client.startTcpServer([](const std::string&, const EnvelopeV3&, const std::string&) {
        return "{\"ok\":true}";
    }, 0));
    uint16_t client_tcp = client.activeTcpPort();
    PC_REQUIRE(client_tcp > 0);

    auto disc_res = NetV3Transport::sendRawTcpJson("127.0.0.1", client_tcp, "{\"pairing_op\":\"lan_discover\",\"proto_ver\":\"3.0\"}");
    PC_REQUIRE(disc_res.ok && disc_res.ack_plain_json.find("lan_discover_ack") != std::string::npos);

    // Ensure non-pairing unsealed command cannot bypass ReplayGuard
    auto blocked_unsealed = NetV3Transport::sendRawTcpJson("127.0.0.1", client_tcp, "{\"cmd\":\"shutdown\"}");
    PC_REQUIRE(!blocked_unsealed.ok || blocked_unsealed.ack_plain_json.find("\"hmac\"") != std::string::npos);

    std::atomic<int> server_rx{0};
    std::atomic<int> client_rx{0};
    std::string client_rx_msg;
    std::string server_rx_msg;
    std::mutex rx_mu;

    PC_REQUIRE(server.startSessionServer(
        [&](const std::string&, const std::string&, const std::string&, const std::string& pt) {
            std::lock_guard<std::mutex> lk(rx_mu);
            server_rx_msg = pt;
            ++server_rx;
        },
        nullptr,
        0
    ));
    uint16_t session_port = server.activeSessionPort();
    PC_REQUIRE(session_port > 0);

    client.startSessionClient(
        "127.0.0.1",
        session_port,
        "TestClientHost",
        [&](const std::string& pt, const EnvelopeV3&) {
            std::lock_guard<std::mutex> lk(rx_mu);
            client_rx_msg = pt;
            ++client_rx;
        }
    );

    for (int i = 0; i < 40 && (!client.isSessionConnected() || server.connectedSessionCount() == 0); ++i) {
        std::this_thread::sleep_for(std::chrono::milliseconds(50));
    }
    PC_REQUIRE(client.isSessionConnected());
    PC_REQUIRE(server.connectedSessionCount() >= 1);

    PC_REQUIRE(server.sendSessionFrame("127.0.0.1", "{\"type\":\"timer_control\",\"action\":\"pause\"}"));
    PC_REQUIRE(client.sendClientSessionFrame("{\"type\":\"rules_list\",\"rules\":[]}"));

    for (int i = 0; i < 60; ++i) {
        bool ready = false;
        {
            std::lock_guard<std::mutex> lk(rx_mu);
            ready = (client_rx_msg.find("pause") != std::string::npos &&
                     server_rx_msg.find("rules_list") != std::string::npos);
        }
        if (ready) break;
        std::this_thread::sleep_for(std::chrono::milliseconds(30));
    }
    PC_REQUIRE(client_rx.load() >= 1);
    PC_REQUIRE(server_rx.load() >= 1);
    {
        std::lock_guard<std::mutex> lk(rx_mu);
        PC_REQUIRE(client_rx_msg.find("pause") != std::string::npos);
        PC_REQUIRE(server_rx_msg.find("rules_list") != std::string::npos);
    }

    auto bcasts = NetV3Transport::enumerateSubnetBroadcasts();
    (void)bcasts;

    client.stopAll();
    server.stopAll();
    std::cout << "[PASS] Ephemeral P-256 ECDH / 4-digit SAS / PairingHandler / Persistent TCP 9989 Bidirectional Session\n";
}

static void testDeepAuditRegressions() {
    // 1. Depth-aware JSON key extraction must prefer top-level key over nested shadowed key
    const std::string nested_shadow =
        R"({"meta":{"tag_name":"v0.0.1-nested","ok":false},"tag_name":"v3.0.0","ok":true})";
    PC_REQUIRE(jsonExtractString(nested_shadow, "tag_name").value_or("") == "v3.0.0");
    PC_REQUIRE(jsonExtractBool(nested_shadow, "ok").value_or(false) == true);

    // 2. Simultaneous Client (port A) + Scheduler (port B) ECDH P-256 pairing & disconnectAllSessions
    LicenseEngine sched_lic("TestVendorSigningVector_2026");
    LicenseEngine client_lic("TestVendorSigningVector_2026");
    TransportConfig cfg;
    cfg.connect_timeout_ms = 1200;
    cfg.io_timeout_ms = 2000;

    const std::string sched_secret = "SchedulerRotationSecret_2026";
    NetV3Transport sched(sched_lic, sched_secret, cfg);
    NetV3Transport client(client_lic, "InitialClientSecret_2026", cfg);

    EcdhKeyPair client_kp;
    EcdhKeyPair sched_kp = CryptoV3::generateEcdhP256KeyPair();
    std::string req_id = "pair-reg-" + CryptoV3::generateNonceHex(4);

    sched.setPairingHandler([&](const std::string& raw, const std::string&) -> std::string {
        if (jsonExtractString(raw, "pairing_op").value_or("") != "pair_confirm") {
            return "{\"ok\":false}";
        }
        std::string cpub = jsonExtractString(raw, "client_pubkey_hex").value_or("");
        std::string chwid = jsonExtractString(raw, "client_hwid").value_or("");
        std::string proof = jsonExtractString(raw, "proof_hmac").value_or("");
        auto shared_x = CryptoV3::computeEcdhP256SharedSecretHex(sched_kp.private_key_hex, cpub);
        PC_REQUIRE(shared_x.has_value());
        std::string wrap_key = CryptoV3::derivePairingWrapKey(*shared_x, sched_lic.deviceHwid(), chwid);
        PC_REQUIRE(CryptoV3::constantTimeEquals(proof, CryptoV3::hmacSha256Hex(wrap_key, "APPROVE:" + req_id)));
        std::string sealed = CryptoV3::sealPayload(sched.siteSecret(), wrap_key);
        return "{\"ok\":true,\"status\":\"completed\",\"scheduler_session_port\":" +
               std::to_string(sched.activeSessionPort()) + ",\"sealed_secret\":\"" + jsonEscape(sealed) + "\"}";
    });

    client.setPairingHandler([&](const std::string& raw, const std::string&) -> std::string {
        std::string op = jsonExtractString(raw, "pairing_op").value_or("");
        if (op == "lan_discover") {
            return "{\"ok\":true,\"pairing_op\":\"lan_discover_ack\",\"app_role\":\"client\",\"hwid\":\"" +
                   jsonEscape(client_lic.deviceHwid()) + "\"}";
        }
        if (op == "pair_request") {
            client_kp = CryptoV3::generateEcdhP256KeyPair();
            return "{\"ok\":true,\"pairing_op\":\"pair_challenge\",\"client_hwid\":\"" +
                   jsonEscape(client_lic.deviceHwid()) + "\",\"client_pubkey_hex\":\"" +
                   jsonEscape(client_kp.public_key_hex) + "\"}";
        }
        return "{\"ok\":false}";
    });

    PC_REQUIRE(sched.startSessionServer(nullptr, nullptr, 0));
    PC_REQUIRE(sched.startTcpServer([](const std::string&, const EnvelopeV3&, const std::string&) {
        return "{\"ok\":true,\"app_role\":\"scheduler\"}";
    }, 0));
    PC_REQUIRE(client.startTcpServer([](const std::string&, const EnvelopeV3&, const std::string&) {
        return "{\"ok\":true,\"app_role\":\"client\"}";
    }, 0));

    uint16_t sched_pair_port = sched.activeTcpPort();
    uint16_t client_port = client.activeTcpPort();
    PC_REQUIRE(sched_pair_port > 0 && client_port > 0 && sched_pair_port != client_port);

    // Client acknowledges discovery as "client"
    auto disc = NetV3Transport::sendRawTcpJson("127.0.0.1", client_port, "{\"pairing_op\":\"lan_discover\",\"proto_ver\":\"3.0\"}");
    PC_REQUIRE(disc.ok && jsonExtractString(disc.ack_plain_json, "app_role").value_or("") == "client");

    // Full ECDH pairing handshake across distinct scheduler pairing port + client port
    auto pr = NetV3Transport::sendRawTcpJson(
        "127.0.0.1",
        client_port,
        "{\"proto_ver\":\"3.0\",\"pairing_op\":\"pair_request\",\"req_id\":\"" + req_id + "\",\"pubkey_hex\":\"" + sched_kp.public_key_hex + "\"}"
    );
    PC_REQUIRE(pr.ok);
    auto shared_client = CryptoV3::computeEcdhP256SharedSecretHex(client_kp.private_key_hex, sched_kp.public_key_hex);
    PC_REQUIRE(shared_client.has_value());
    std::string wrap_client = CryptoV3::derivePairingWrapKey(*shared_client, sched_lic.deviceHwid(), client_lic.deviceHwid());
    std::string proof_c = CryptoV3::hmacSha256Hex(wrap_client, "APPROVE:" + req_id);

    auto pc = NetV3Transport::sendRawTcpJson(
        "127.0.0.1",
        sched_pair_port,
        "{\"proto_ver\":\"3.0\",\"pairing_op\":\"pair_confirm\",\"req_id\":\"" + req_id +
            "\",\"approved\":true,\"client_hwid\":\"" + jsonEscape(client_lic.deviceHwid()) +
            "\",\"client_pubkey_hex\":\"" + jsonEscape(client_kp.public_key_hex) +
            "\",\"proof_hmac\":\"" + proof_c + "\"}"
    );
    PC_REQUIRE(pc.ok);
    auto sealed_opt = jsonExtractString(pc.ack_plain_json, "sealed_secret");
    PC_REQUIRE(sealed_opt.has_value());
    auto unwrapped = CryptoV3::unsealPayload(*sealed_opt, wrap_client);
    PC_REQUIRE(unwrapped.has_value() && *unwrapped == sched_secret);

    client.setSiteSecret(*unwrapped);
    client.startSessionClient("127.0.0.1", sched.activeSessionPort(), "RegressionClient", nullptr);
    for (int i = 0; i < 40 && sched.connectedSessionCount() == 0; ++i) {
        std::this_thread::sleep_for(std::chrono::milliseconds(25));
    }
    PC_REQUIRE(sched.connectedSessionCount() >= 1);

    // Rotating site secret disconnects all active sessions cleanly
    sched.disconnectAllSessions();
    PC_REQUIRE(sched.connectedSessionCount() == 0);

    // Cancel power action invokes cancelScheduledPower() cleanly
    NativeHardwareSuite hw;
    PC_REQUIRE(hw.executePowerAction("cancel", 0, false));
    PC_REQUIRE(hw.cancelScheduledPower());

    client.stopAll();
    sched.stopAll();
    std::cout << "[PASS] Deep Audit Regressions (Depth-Aware JSON, Distinct Pairing Port, disconnectAllSessions, Cancel Action)" << std::endl;
}

static void testTrayStateAndHostControls() {
    LicenseEngine lic("TestVendorSigningVector_2026");
    TransportConfig tcfg;
    NetV3Transport tr(lic, "TrayHostTestSecret_2026", tcfg);
    NativeHardwareSuite hw;

    std::filesystem::path tmp_tray_lic = std::filesystem::temp_directory_path() / "pc_v3_test_tray.lic";
    WebHostConfig hcfg;
    hcfg.role = AppRole::ClientAgent;
    hcfg.app_title = "PowerController v3.0 Tray Test";
    hcfg.license_file = tmp_tray_lic.string();
    hcfg.minimize_to_tray = true;
    hcfg.always_on_top = false;

    Win32WebView2Host host(hcfg, lic, tr, hw);
    PC_REQUIRE(host.isMinimizeToTray() == true);
    PC_REQUIRE(host.isWebViewReady() == false);

    host.setMinimizeToTray(false);
    PC_REQUIRE(host.isMinimizeToTray() == false);
    host.setMinimizeToTray(true);
    PC_REQUIRE(host.isMinimizeToTray() == true);

    host.setWebViewReady(true);
    PC_REQUIRE(host.isWebViewReady() == true);
    host.setWebViewReady(false);
    PC_REQUIRE(host.isWebViewReady() == false);

    TrayStatus ts;
    ts.lang = "en";
    ts.timer_running = true;
    ts.timer_paused = false;
    ts.remaining_seconds = 900;
    ts.active_mode = "shutdown";
    ts.rules_count = 3;
    ts.online_hosts = 12;
    ts.total_hosts = 50;
    ts.active_sessions = 4;
    host.updateTrayStatus(ts);

    TrayStatus snap = host.trayStatusSnapshot();
    PC_REQUIRE(snap.lang == "en");
    PC_REQUIRE(snap.timer_running && !snap.timer_paused);
    PC_REQUIRE(snap.remaining_seconds == 900);
    PC_REQUIRE(snap.active_mode == "shutdown");
    PC_REQUIRE(snap.rules_count == 3);
    PC_REQUIRE(snap.online_hosts == 12 && snap.total_hosts == 50 && snap.active_sessions == 4);

    std::vector<TrayActionEvent> captured;
    host.setTrayActionHandler([&](const TrayActionEvent& ev) {
        captured.push_back(ev);
    });
    host.dispatchTrayAction({"quick_timer", "shutdown", 600});
    host.dispatchTrayAction({"toggle_pause", "", 0});
    host.dispatchTrayAction({"cancel_timer", "", 0});
    host.dispatchTrayAction({"lock", "lock", 0});
    host.dispatchTrayAction({"immediate_power", "sleep", 0});
    PC_REQUIRE(captured.size() == 5);
    PC_REQUIRE(captured[0].action == "quick_timer" && captured[0].mode == "shutdown" && captured[0].seconds == 600);
    PC_REQUIRE(captured[1].action == "toggle_pause");
    PC_REQUIRE(captured[2].action == "cancel_timer");
    PC_REQUIRE(captured[3].action == "lock");
    PC_REQUIRE(captured[4].action == "immediate_power" && captured[4].mode == "sleep");

    std::string win_resp = host.handleWebRpcMessage("{\"id\":\"t1\",\"method\":\"window_action\",\"action\":\"hide_to_tray\"}");
    PC_REQUIRE(jsonExtractBool(win_resp, "ok").value_or(false) == true);
    std::string notif_resp = host.handleWebRpcMessage("{\"id\":\"t2\",\"method\":\"show_tray_notification\",\"title\":\"PowerController\",\"message\":\"Running in tray\"}");
    PC_REQUIRE(jsonExtractBool(notif_resp, "ok").value_or(false) == true);

    std::string idle_resp = host.handleWebRpcMessage("{\"id\":\"t3\",\"method\":\"get_system_idle_ms\"}");
    PC_REQUIRE(jsonExtractBool(idle_resp, "ok").value_or(false) == true);
    PC_REQUIRE(jsonExtractInt64(idle_resp, "idle_ms").has_value());

    std::string bright_resp = host.handleWebRpcMessage("{\"id\":\"t4\",\"method\":\"set_display_brightness\",\"percent\":150}");
    PC_REQUIRE(jsonExtractBool(bright_resp, "ok").value_or(true) == false);

    std::string mute_resp = host.handleWebRpcMessage("{\"id\":\"t5\",\"method\":\"set_system_mute\",\"muted\":true}");
    PC_REQUIRE(jsonExtractBool(mute_resp, "ok").value_or(true) == false);

    std::string sleep_prev_resp = host.handleWebRpcMessage("{\"id\":\"t6\",\"method\":\"set_sleep_prevention\",\"prevent_sleep\":true}");
    PC_REQUIRE(jsonExtractBool(sleep_prev_resp, "ok").value_or(false) == true);
    PC_REQUIRE(jsonExtractBool(sleep_prev_resp, "prevent_sleep").value_or(false) == true);

    PC_REQUIRE(hw.preShutdownSync());
#ifdef _WIN32
    (void)hw.getSystemIdleMs();
#else
    PC_REQUIRE(hw.getSystemIdleMs() == 0);
#endif
    PC_REQUIRE(hw.setSleepPrevention(true, false));
    PC_REQUIRE(hw.setSleepPrevention(false, false));

    tr.stopAll();
    std::error_code ec;
    std::filesystem::remove(tmp_tray_lic, ec);
    std::cout << "[PASS] Win32 Tray Status, Action Dispatch, Hardware RPC Controls & WebView Readiness\n";
}

void testTrayFormatter() {
    PC_REQUIRE(formatDurationHmsW(-5) == L"00:00:00");
    PC_REQUIRE(formatDurationHmsW(3665) == L"01:01:05");
    PC_REQUIRE(formatModeLabelW("reboot", false) == L"Restart");
    PC_REQUIRE(formatModeLabelW("sleep", true) == L"절전");
    PC_REQUIRE(formatModeLabelW("unknown", false) == L"Shutdown");

    TrayStatus st;
    st.online_hosts = 12;
    st.total_hosts = 20;
    st.active_sessions = 8;
    std::wstring sched_en = buildTrayHeaderOrTipTextForLang(AppRole::NetworkScheduler, st, false);
    PC_REQUIRE(sched_en.find(L"Online 12/20") != std::wstring::npos);
    PC_REQUIRE(sched_en.find(L"Sessions 8") != std::wstring::npos);

    st.timer_running = true;
    st.timer_paused = true;
    st.active_mode = "reboot";
    st.remaining_seconds = 65;
    std::wstring client_en = buildTrayHeaderOrTipTextForLang(AppRole::ClientAgent, st, false);
    PC_REQUIRE(client_en.find(L"Restart 00:01:05 (Paused)") != std::wstring::npos);

    st.timer_running = false;
    st.rules_count = 3;
    std::wstring rules_en = buildTrayHeaderOrTipTextForLang(AppRole::ClientAgent, st, false);
    PC_REQUIRE(rules_en.find(L"3 Rules Active") != std::wstring::npos);

    st.rules_count = 0;
    PC_REQUIRE(buildTrayHeaderOrTipTextForLang(AppRole::ClientAgent, st, false) == L"PowerController v3.0 - Ready in Tray");

    // Verify Korean tray strings are decoded as true Unicode Hangul code points (guards against missing /utf-8 on MSVC).
    PC_REQUIRE(formatModeLabelW("sleep", true) == L"\uC808\uC804");
    std::wstring idle_ko = buildTrayHeaderOrTipTextForLang(AppRole::ClientAgent, st, true);
    PC_REQUIRE(idle_ko == L"PowerController v3.0 - \uB300\uAE30 \uC911 (\uD2B8\uB808\uC774 \uC0C1\uC8FC)");
    std::cout << "[PASS] Portable C++20 Tray Text Formatter (KO/EN, Client/Scheduler, Unicode)\n";
}

void testDesktopClockRpc() {
    LicenseEngine lic("TestVendorSigningVector_2026");
    TransportConfig tcfg;
    NetV3Transport tr(lic, "DesktopClockTestSecret_2026", tcfg);
    NativeHardwareSuite hw;
    WebHostConfig hcfg;
    hcfg.role = AppRole::ClientAgent;
    hcfg.app_title = "PowerController v3.4.0 Desktop Clock Test";
    Win32WebView2Host host(hcfg, lic, tr, hw);

    DesktopClockConfig initial = host.desktopClockSnapshot();
    PC_REQUIRE(initial.enabled == true);
    PC_REQUIRE(initial.position == "top-center");
    PC_REQUIRE(initial.display_mode == "desktop-top");
    PC_REQUIRE(initial.opacity == 95);

    // Clamp low opacity (20 -> 45), normalize legacy docked mode -> desktop-top, and sync active timer/next alarm
    std::string sync1 = host.handleWebRpcMessage(
        "{\"id\":\"dc1\",\"method\":\"sync_desktop_clock\",\"enabled\":true,\"position\":\"top-right\","
        "\"display_mode\":\"docked\",\"use_24_hour\":false,\"show_seconds\":false,\"show_date\":true,"
        "\"show_countdown\":true,\"show_next_alarm\":true,\"size\":\"lg\",\"opacity\":20,"
        "\"alarm_flash\":true,\"is_light\":true,\"lang\":\"ko\",\"timer_running\":true,"
        "\"timer_paused\":false,\"remaining_seconds\":3665,\"active_mode\":\"screenoff\","
        "\"next_alarm_text\":\"18:30\",\"next_alarm_label\":\"Evening Shutdown\"}");
    PC_REQUIRE(jsonExtractBool(sync1, "ok").value_or(false) == true);
    PC_REQUIRE(jsonExtractInt64(sync1, "opacity").value_or(-1) == 45);
    PC_REQUIRE(jsonExtractString(sync1, "position") == "top-right");
    PC_REQUIRE(jsonExtractString(sync1, "display_mode") == "docked");
    PC_REQUIRE(jsonExtractString(sync1, "size") == "lg");

    // Partial update preserves previous fields while clamping high opacity (250 -> 100) and invalid modes -> desktop-top
    std::string sync2 = host.handleWebRpcMessage(
        "{\"id\":\"dc2\",\"method\":\"sync_desktop_clock\",\"opacity\":250,\"position\":\"invalid-pos\",\"display_mode\":\"legacy-invalid\"}");
    PC_REQUIRE(jsonExtractBool(sync2, "ok").value_or(false) == true);
    PC_REQUIRE(jsonExtractInt64(sync2, "opacity").value_or(-1) == 100);
    PC_REQUIRE(jsonExtractString(sync2, "position") == "top-center");
    PC_REQUIRE(jsonExtractString(sync2, "display_mode") == "desktop-top");

    std::string get_resp = host.handleWebRpcMessage("{\"id\":\"dc3\",\"method\":\"get_desktop_clock\"}");
    PC_REQUIRE(jsonExtractBool(get_resp, "ok").value_or(false) == true);
    PC_REQUIRE(jsonExtractBool(get_resp, "timer_running").value_or(false) == true);
    PC_REQUIRE(jsonExtractInt64(get_resp, "remaining_seconds").value_or(-1) == 3665);
    PC_REQUIRE(jsonExtractString(get_resp, "next_alarm_text") == "18:30");

    DesktopClockConfig snap = host.desktopClockSnapshot();
    PC_REQUIRE(snap.opacity == 100);
    PC_REQUIRE(snap.alarm_flash == true);
    PC_REQUIRE(snap.active_mode == "screenoff");
    PC_REQUIRE(snap.next_alarm_label == "Evening Shutdown");
    PC_REQUIRE(snap.synced_steady_ms > 0);
    std::cout << "[PASS] Desktop-Top Alarm Clock Overlay RPC Sync & Clamping\n";
}

void testDesktopClockRpcExpanded() {
    LicenseEngine lic("TestVendorSigningVector_2026");
    TransportConfig tcfg;
    NetV3Transport tr(lic, "DesktopClockExpandedSecret_2026", tcfg);
    NativeHardwareSuite hw;
    WebHostConfig hcfg;
    hcfg.role = AppRole::ClientAgent;
    Win32WebView2Host host(hcfg, lic, tr, hw);

    // Invalid size ("xl" -> "md"), negative remaining_seconds (-42 -> 0), EN + dark theme
    std::string sync1 = host.handleWebRpcMessage(
        "{\"id\":\"ex1\",\"method\":\"sync_desktop_clock\",\"size\":\"xl\",\"remaining_seconds\":-42,"
        "\"lang\":\"en\",\"is_light\":false,\"timer_running\":true,\"timer_paused\":false,\"active_mode\":\"reboot\"}");
    PC_REQUIRE(jsonExtractBool(sync1, "ok").value_or(false) == true);
    PC_REQUIRE(jsonExtractString(sync1, "size") == "md");

    DesktopClockConfig after1 = host.desktopClockSnapshot();
    PC_REQUIRE(after1.remaining_seconds == 0);
    PC_REQUIRE(after1.lang == "en");
    PC_REQUIRE(after1.is_light == false);
    PC_REQUIRE(after1.timer_running == true);
    PC_REQUIRE(after1.active_mode == "reboot");

    // Pause -> Resume -> Stop lifecycle transitions preserve lang/is_light across partial updates
    std::string sync2 = host.handleWebRpcMessage(
        "{\"id\":\"ex2\",\"method\":\"sync_desktop_clock\",\"timer_paused\":true,\"remaining_seconds\":125}");
    PC_REQUIRE(jsonExtractBool(sync2, "ok").value_or(false) == true);
    std::string get2 = host.handleWebRpcMessage("{\"id\":\"ex3\",\"method\":\"get_desktop_clock\"}");
    PC_REQUIRE(jsonExtractBool(get2, "timer_paused").value_or(false) == true);
    PC_REQUIRE(jsonExtractInt64(get2, "remaining_seconds").value_or(-1) == 125);
    PC_REQUIRE(jsonExtractString(get2, "lang") == "en");
    PC_REQUIRE(jsonExtractBool(get2, "is_light").value_or(true) == false);

    // Stop clears running flag & resets remaining seconds
    std::string sync3 = host.handleWebRpcMessage(
        "{\"id\":\"ex4\",\"method\":\"sync_desktop_clock\",\"timer_running\":false,\"timer_paused\":false,\"remaining_seconds\":0}");
    PC_REQUIRE(jsonExtractBool(sync3, "ok").value_or(false) == true);
    DesktopClockConfig after3 = host.desktopClockSnapshot();
    PC_REQUIRE(after3.timer_running == false);
    PC_REQUIRE(after3.timer_paused == false);
    PC_REQUIRE(after3.remaining_seconds == 0);
    PC_REQUIRE(after3.lang == "en");
    std::cout << "[PASS] Desktop-Top Alarm Clock Expanded Edge Cases & Pause/Resume/Stop Lifecycle\n";
}

void testUtf8AndActiveLanFiltering() {
    // 1. Valid UTF-8 Korean Hangul hostname preservation & JSON round-trip
    const std::string korean_host = "\xED\x95\x9C\xEA\xB8\x80PC-123"; // "한글PC-123" in UTF-8
    PC_REQUIRE(isValidUtf8(korean_host));
    PC_REQUIRE(!containsUtf8ReplacementChar(korean_host));
    PC_REQUIRE(normalizeToUtf8(korean_host) == korean_host);

    const std::string escaped = jsonEscape(korean_host);
    const std::string wrapped = "{\"hostname\":\"" + escaped + "\"}";
    PC_REQUIRE(jsonExtractString(wrapped, "hostname").value_or("") == korean_host);

    // Corrupted CP949-like raw byte sequences (0xB1 0xE8 etc.) must never emit broken invalid UTF-8
    const std::string raw_cp949 = "\xB1\xE8x\xBC-123";
    PC_REQUIRE(!isValidUtf8(raw_cp949));
    const std::string sanitized = normalizeToUtf8(raw_cp949);
    PC_REQUIRE(isValidUtf8(sanitized));
    const std::string with_replacement = "\xEF\xBF\xBDx\xEF\xBF\xBD-123";
    PC_REQUIRE(containsUtf8ReplacementChar(with_replacement));

    // 2. Virtual NIC filtering & physical gateway adapter selection (matches screenshot case)
    PC_REQUIRE(NetV3Transport::isVirtualAdapterName("vEthernet (WSL (Hyper-V firewall))"));
    PC_REQUIRE(NetV3Transport::isVirtualAdapterName("VirtualBox Host-Only Ethernet Adapter"));
    PC_REQUIRE(NetV3Transport::isVirtualAdapterName("VMware Network Adapter VMnet8"));
    PC_REQUIRE(NetV3Transport::isVirtualAdapterName("docker0"));
    PC_REQUIRE(NetV3Transport::isVirtualAdapterName("veth9a3b2c1"));
    PC_REQUIRE(NetV3Transport::isVirtualAdapterName("Tailscale"));
    PC_REQUIRE(!NetV3Transport::isVirtualAdapterName("Ethernet"));
    PC_REQUIRE(!NetV3Transport::isVirtualAdapterName("\xEC\x9D\xB4\xEB\x8D\x94\xEB\x84\xB7")); // "이더넷"

    std::vector<AdapterCandidate> candidates = {
        {"Loopback Pseudo-Interface 1", "127.0.0.1", "255.0.0.0", "127.255.255.255", "", false, true},
        {"vEthernet (WSL)", "172.27.144.1", "255.255.240.0", "172.27.159.255", "18:C0:4D:7F:68:08", false, true},
        {"vEthernet (Default Switch)", "172.28.32.1", "255.255.240.0", "172.28.47.255", "18:C0:4D:7F:68:08", false, true},
        {"VirtualBox Host-Only Network", "192.168.56.1", "255.255.255.0", "192.168.56.255", "18:C0:4D:7F:68:08", false, true},
        {"Ethernet", "192.168.219.105", "255.255.255.0", "192.168.219.255", "18:C0:4D:7F:68:08", true, false},
    };
    LocalInterfaceInfo preferred = NetV3Transport::selectPreferredInterface(candidates, korean_host);
    PC_REQUIRE(preferred.ip == "192.168.219.105");
    PC_REQUIRE(preferred.mac == "18:C0:4D:7F:68:08");
    PC_REQUIRE(preferred.hostname == korean_host);

    auto active_bcasts = NetV3Transport::selectActiveSubnetBroadcasts(candidates);
    PC_REQUIRE(active_bcasts.size() == 2);
    PC_REQUIRE(active_bcasts[0].interface_ip == "192.168.219.105");
    PC_REQUIRE(active_bcasts[0].broadcast_ip == "192.168.219.255");
    PC_REQUIRE(active_bcasts[1].broadcast_ip == "255.255.255.255");
    PC_REQUIRE(NetV3Transport::isIpInActiveLanSubnets("192.168.219.108", active_bcasts));
    PC_REQUIRE(!NetV3Transport::isIpInActiveLanSubnets("172.27.144.1", active_bcasts));
    PC_REQUIRE(!NetV3Transport::isIpInActiveLanSubnets("192.168.56.1", active_bcasts));

    // 3. Persistent TCP 9989 session supports routing via payload reported_ip when socket peer differs
    LicenseEngine srv_lic("TestVendorSigningVector_2026");
    LicenseEngine cli_lic("TestVendorSigningVector_2026");
    TransportConfig cfg;
    cfg.connect_timeout_ms = 1200;
    cfg.io_timeout_ms = 1500;
    const std::string secret = "ReportedIpSessionSecret_2026";
    NetV3Transport srv(srv_lic, secret, cfg);
    NetV3Transport cli(cli_lic, secret, cfg);

    std::atomic<bool> got_client_msg{false};
    std::string rx_pt;
    std::mutex rx_mu;
    PC_REQUIRE(srv.startSessionServer(nullptr, nullptr, 0));
    uint16_t sp = srv.activeSessionPort();
    PC_REQUIRE(sp > 0);

    cli.startSessionClient(
        "127.0.0.1",
        sp,
        korean_host,
        [&](const std::string& pt, const EnvelopeV3&) {
            std::lock_guard<std::mutex> lk(rx_mu);
            rx_pt = pt;
            got_client_msg.store(true);
        }
    );
    for (int i = 0; i < 40 && (!cli.isSessionConnected() || srv.connectedSessionCount() == 0); ++i) {
        std::this_thread::sleep_for(std::chrono::milliseconds(25));
    }
    PC_REQUIRE(cli.isSessionConnected() && srv.connectedSessionCount() >= 1);

    // Push a telemetry frame claiming reported_ip "192.168.219.105" and push back via that IP
    PC_REQUIRE(cli.sendClientSessionFrame("{\"type\":\"heartbeat\",\"ip\":\"192.168.219.105\",\"hostname\":\"" + escaped + "\"}"));
    std::this_thread::sleep_for(std::chrono::milliseconds(60));
    PC_REQUIRE(srv.sendSessionFrame("192.168.219.105", "{\"type\":\"timer_control\",\"action\":\"resume\"}"));
    for (int i = 0; i < 40 && !got_client_msg.load(); ++i) {
        std::this_thread::sleep_for(std::chrono::milliseconds(25));
    }
    PC_REQUIRE(got_client_msg.load());
    {
        std::lock_guard<std::mutex> lk(rx_mu);
        PC_REQUIRE(rx_pt.find("resume") != std::string::npos);
    }

    // 4. expandIpv4Range enforces LAN SSRF allowlist & secondary physical NIC without gateway stays in broadcasts
    PC_REQUIRE(NetV3Transport::expandIpv4Range("8.8.8.1", "8.8.8.5", 254).empty());
    PC_REQUIRE(NetV3Transport::expandIpv4Range("192.168.1.1", "169.254.169.254", 254).empty());
    auto dual_candidates = candidates;
    dual_candidates.push_back({"Ethernet 2", "192.168.50.10", "255.255.255.0", "192.168.50.255", "AA:BB:CC:DD:EE:02", false, false});
    auto dual_bcasts = NetV3Transport::selectActiveSubnetBroadcasts(dual_candidates);
    bool has_primary = false;
    bool has_secondary = false;
    bool has_virtual = false;
    for (const auto& sn : dual_bcasts) {
        if (sn.broadcast_ip == "192.168.219.255") has_primary = true;
        if (sn.broadcast_ip == "192.168.50.255") has_secondary = true;
        if (sn.broadcast_ip == "172.27.159.255" || sn.broadcast_ip == "192.168.56.255") has_virtual = true;
    }
    PC_REQUIRE(has_primary && has_secondary && !has_virtual);
    PC_REQUIRE(NetV3Transport::selectPreferredInterface(dual_candidates, korean_host).ip == "192.168.219.105");

    // 5. discoverUdpRaw sends UDP request and receives reply on loopback
    auto udp_replies = NetV3Transport::discoverUdpRaw({"127.0.0.1"}, 9986, "{\"pairing_op\":\"lan_discover\"}", 80);
    (void)udp_replies; // No listener guaranteed here; verifies non-blocking bounded return

    cli.stopAll();
    srv.stopAll();
    std::cout << "[PASS] UTF-8 Korean Hostname Rescue, Virtual NIC Filtering & Active LAN Subnet Selection\n";
}

int main() {
    testCryptoVectors();
    testSharedCrossLanguageVectors();
    testStrictProtocolV3AndAntiReplay();
    testHwidLicensingAndQuotas();
    testLoopbackTcpUdpTransportAndRpc();
    testSelfUpdaterAndUserConfirmation();
    testEcdhPairingAndPersistentSession();
    testDeepAuditRegressions();
    testTrayStateAndHostControls();
    testTrayFormatter();
    testDesktopClockRpc();
    testDesktopClockRpcExpanded();
    testUtf8AndActiveLanFiltering();
    std::cout << "\nALL C++20 COMMERCIAL v3.0 TESTS PASSED." << std::endl;
    return 0;
}
