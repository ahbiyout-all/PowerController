import React, { Suspense, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  KeyRound,
  Maximize2,
  Minimize2,
  ShieldCheck,
  Wifi,
  X,
} from 'lucide-react';
import {
  APP_VERSION,
  COMPANY_NAME_EN,
  COMPANY_NAME_KO,
  COMPANY_URL,
  DEVELOPER_NAME,
  GITHUB_PROFILE_URL,
  LabDevice,
  LicenseInfo,
  OFFICIAL_BLOG_URL,
  ThemeType,
} from '../types';
import { AppLang } from '../utils/i18n';
import { invokeCppHostRpc, isCppWebView2Runtime, NativeAppRole } from '../utils/cppWebViewBridge';
import { getOperatorAuthHeaders } from '../utils/operatorSession';
import { SoundEffectTrigger } from './DesktopControlTab';

const LabNetworkFleetPanel = React.lazy(() => import('./LabNetworkFleetPanel'));

export interface FleetSecretStatus {
  configured: boolean;
  secretLength: number;
  fingerprint: string;
  masterKeyRequired?: boolean;
}

export interface DesktopNetworkSchedulerWindowProps {
  isLight: boolean;
  isEn: boolean;
  L: (ko: string, en: string) => string;
  lockedRole?: NativeAppRole | null;
  isWindowMaximized: boolean;
  onToggleMaximize: () => void;
  onClose: () => void;
  showToast: string | null;
  currentLang: AppLang;
  currentTheme: ThemeType;
  labDevices: LabDevice[];
  onDevicesChange: React.Dispatch<React.SetStateAction<LabDevice[]>>;
  selectedDeviceIPs: string[];
  onSelectedIpsChange: React.Dispatch<React.SetStateAction<string[]>>;
  remoteControlLogs: string[];
  onAppendConsoleLog: (line: string) => void;
  onClearConsoleLogs: () => void;
  schedulerAuthToken: string;
  onSchedulerAuthTokenChange: (token: string) => void;
  masterRecoveryKey: string;
  onMasterRecoveryKeyChange: (key: string) => void;
  licenseInfo?: LicenseInfo;
  deviceHwid?: string;
  onOpenCommercialLicense?: () => void;
  onOpenMainController?: () => void;
  onOpenLicense?: () => void;
  networkReceive: boolean;
  secretStatus: FleetSecretStatus | null;
  onSecretStatusChange: (status: FleetSecretStatus | null) => void;
  onRefreshSecretStatus: () => Promise<void>;
  onHostAuthTokenSaved: (token: string) => void;
  showInAppToast: (msg: string) => void;
  playSoundEffect: (trigger: SoundEffectTrigger) => void;
  windowBg: string;
  titleBarBg: string;
  cardBg: string;
  inputFieldBg: string;
  primaryText: string;
  secondaryText: string;
  subtleBtnBg: string;
  subtleDivider: string;
}

export const DesktopNetworkSchedulerWindow: React.FC<DesktopNetworkSchedulerWindowProps> = ({
  isLight,
  isEn,
  L,
  lockedRole,
  isWindowMaximized,
  onToggleMaximize,
  onClose,
  showToast,
  currentLang,
  currentTheme,
  labDevices,
  onDevicesChange,
  selectedDeviceIPs,
  onSelectedIpsChange,
  remoteControlLogs,
  onAppendConsoleLog,
  onClearConsoleLogs,
  schedulerAuthToken,
  onSchedulerAuthTokenChange,
  masterRecoveryKey,
  onMasterRecoveryKeyChange,
  licenseInfo,
  deviceHwid,
  onOpenCommercialLicense,
  onOpenMainController,
  onOpenLicense,
  networkReceive,
  secretStatus,
  onSecretStatusChange,
  onRefreshSecretStatus,
  onHostAuthTokenSaved,
  showInAppToast,
  playSoundEffect,
  windowBg,
  titleBarBg,
  cardBg,
  inputFieldBg,
  primaryText,
  secondaryText,
  subtleBtnBg,
  subtleDivider,
}) => {
  const [showAdminSecurityDrawer, setShowAdminSecurityDrawer] = useState(false);

  return (
    <div
      className={`w-full font-sans ${
        lockedRole === 'scheduler' ? 'max-w-[1440px]' : 'max-w-[1280px]'
      } rounded-lg overflow-hidden flex flex-col border ${windowBg} ${
        isWindowMaximized ? 'fixed inset-3 max-w-none z-40 overflow-y-auto' : ''
      }`}
    >
      {!lockedRole && (
        <div className={`border-b px-4 py-2 flex items-center justify-between text-xs select-none ${titleBarBg}`}>
          <div className={`flex items-center gap-2 font-bold ${primaryText}`}>
            <Wifi className="w-4 h-4 text-blue-500" />
            <span>PowerNetworkScheduler v{APP_VERSION} · {L('네트워크 원격 통합 관제 타워', 'Network Fleet Control Tower')}</span>
          </div>
          <div className={`flex items-center gap-2 ${secondaryText}`}>
            <span className={`text-[11px] font-mono tabular-nums ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
              TCP 9988/9989 · UDP 9986
            </span>
            <button
              type="button"
              onClick={onToggleMaximize}
              className={`p-1 rounded cursor-pointer ${subtleBtnBg}`}
              title={L('창 크기 전환', 'Toggle Maximize')}
              aria-label={isWindowMaximized ? L('창 원래 크기로 복원', 'Restore window size') : L('창 최대화', 'Maximize window')}
            >
              {isWindowMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded hover:bg-red-600 hover:text-white cursor-pointer"
              title={L('닫기', 'Close')}
              aria-label={L('네트워크 관제 창 닫기', 'Close network scheduler window')}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {showToast && (
        <div role="status" aria-live="polite" className="bg-blue-600 text-white px-3 py-1.5 text-xs font-semibold text-center">
          {showToast}
        </div>
      )}

      <div className="p-3 sm:p-4 text-xs">
        <Suspense fallback={<div className="py-12 text-center opacity-60">{L('네트워크 관제 화면 불러오는 중...', 'Loading fleet control tower...')}</div>}>
        <LabNetworkFleetPanel
          lang={currentLang}
          theme={currentTheme}
          devices={labDevices}
          onDevicesChange={onDevicesChange}
          selectedIps={selectedDeviceIPs}
          onSelectedIpsChange={onSelectedIpsChange}
          consoleLogs={remoteControlLogs}
          onAppendConsoleLog={onAppendConsoleLog}
          onClearConsoleLogs={onClearConsoleLogs}
          authToken={schedulerAuthToken}
          masterKey={masterRecoveryKey}
          licenseInfo={licenseInfo}
          senderHwid={deviceHwid}
          onOpenCommercialLicense={onOpenCommercialLicense}
          onOpenMainController={onOpenMainController}
          onToast={(msg) => showInAppToast(msg)}
          onPlaySound={(kind) => playSoundEffect(kind)}
          authToolbarAction={
            <button
              type="button"
              aria-expanded={showAdminSecurityDrawer}
              onClick={() => {
                setShowAdminSecurityDrawer((prev) => !prev);
                playSoundEffect('buttonClick');
              }}
              className={`px-2.5 py-1 rounded text-[11px] font-bold border flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                !networkReceive
                  ? isLight
                    ? 'bg-rose-50 text-rose-700 border-rose-300'
                    : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                  : secretStatus?.configured
                  ? isLight
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-300'
                    : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : isLight
                  ? 'bg-amber-50 text-amber-700 border-amber-300'
                  : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
              }`}
              title={L('관리자 HMAC 보안 키 설정 및 실시간 검증 서랍 열기/닫기', 'Toggle Admin HMAC Secret & Live Verification Drawer')}
            >
              <KeyRound className="w-3.5 h-3.5 shrink-0" />
              <span>
                {!networkReceive
                  ? L('Host 9988 차단', 'Host 9988 Locked')
                  : secretStatus?.configured
                  ? L(`HMAC 키 활성 (#${secretStatus.fingerprint.slice(0, 6)})`, `HMAC Active (#${secretStatus.fingerprint.slice(0, 6)})`)
                  : L('HMAC 키 확인 중', 'Checking HMAC Key')}
              </span>
              {showAdminSecurityDrawer ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            </button>
          }
          authDrawerContent={
            showAdminSecurityDrawer ? (
              <div
                role="region"
                aria-label={L('관리자 HMAC 보안 키 설정', 'Admin HMAC Security Key Settings')}
                className={`border rounded-md p-2.5 space-y-2 ${cardBg}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className={`flex items-center gap-1.5 font-bold text-xs ${primaryText}`}>
                    <ShieldCheck className="w-4 h-4 text-blue-500 shrink-0" />
                    <span>{L('v3.0 HMAC-SHA256 보안 키 관리 (site_secret)', 'v3.0 HMAC-SHA256 Site Secret Management')}</span>
                  </div>
                  <span className={`text-[11px] font-mono ${secondaryText}`}>
                    {!networkReceive
                      ? L('로컬 TCP 9988 수신 꺼짐', 'Local TCP 9988 listener disabled')
                      : secretStatus?.configured
                      ? L(
                          `OS CSPRNG 키 저장됨 · ${secretStatus.secretLength}B · 지문 ${secretStatus.fingerprint}`,
                          `CSPRNG Secret Active · ${secretStatus.secretLength}B · FP ${secretStatus.fingerprint}`
                        )
                      : L('서버/네이티브 보안 상태를 불러오지 못했습니다.', 'Security status unavailable')}
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
                  <input
                    type="password"
                    value={masterRecoveryKey}
                    onChange={(e) => onMasterRecoveryKeyChange(e.target.value)}
                    placeholder={
                      isCppWebView2Runtime()
                        ? L('로컬 확인 키 (네이티브 미검증)', 'Local Key (Not checked natively)')
                        : secretStatus?.masterKeyRequired
                        ? L('관리자 확인 키 (필수)', 'Operator Confirm Key (Required)')
                        : L('관리자 확인 키 (서버 미설정)', 'Operator Key (Server unset)')
                    }
                    aria-label={L('관리자 확인 키', 'Operator confirm key')}
                    title={
                      isCppWebView2Runtime()
                        ? L(
                            '네이티브 데스크톱 호스트의 set_site_secret RPC는 관리자 확인 키를 검증하지 않습니다.',
                            'Native desktop set_site_secret RPC does not validate an operator confirm key.'
                          )
                        : secretStatus?.masterKeyRequired
                        ? L(
                            '서버에 POWERCONTROLLER_MASTER_KEY가 설정되어 있어 보안 키 변경 시 필수입니다.',
                            'Required to rotate the site secret because POWERCONTROLLER_MASTER_KEY is configured on the server.'
                          )
                        : L(
                            '서버에 POWERCONTROLLER_MASTER_KEY가 설정되어 있지 않습니다. 비워 두고 저장하거나 서버 환경변수를 설정하세요.',
                            'POWERCONTROLLER_MASTER_KEY is not configured on the server. Leave blank to save, or set the server env var.'
                          )
                    }
                    className={`md:col-span-3 border px-2.5 py-1.5 rounded font-mono text-xs ${inputFieldBg}`}
                  />
                  <input
                    type="password"
                    value={schedulerAuthToken}
                    onChange={(e) => onSchedulerAuthTokenChange(e.target.value)}
                    placeholder={L('새 공용 사이트 시크릿 (8자 이상)', 'New Shared Site Secret (8+ chars)')}
                    aria-label={L('새 공용 사이트 시크릿', 'New shared site secret')}
                    className={`md:col-span-4 border px-2.5 py-1.5 rounded font-mono text-xs ${inputFieldBg}`}
                  />
                  <div className="md:col-span-5 flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
                        try {
                          if (isCppWebView2Runtime()) {
                            const resp = await invokeCppHostRpc<{ id: string; ok: boolean; elapsed_ms?: number; message?: string }>('send_v3_command', {
                              target_ip: '127.0.0.1',
                              port: 9988,
                              action: 'poll',
                            });
                            if (resp?.ok) {
                              playSoundEffect('actionSuccess');
                              onAppendConsoleLog(`[${ts}] [AUTH] 127.0.0.1:9988 v3.0 HMAC Poll ACK (${resp.elapsed_ms ?? 0}ms) [OK]`);
                              showInAppToast(L('로컬 에이전트(127.0.0.1:9988) HMAC 서명 핸드셰이크 성공', 'Local TCP 9988 HMAC handshake succeeded.'));
                            } else {
                              playSoundEffect('warningTick');
                              onAppendConsoleLog(`[${ts}] [AUTH] 127.0.0.1:9988 handshake failed: ${resp?.message || 'No listener'} [WARN]`);
                              showInAppToast(resp?.message || L('로컬 TCP 9988 응답이 없습니다.', 'No response from 127.0.0.1:9988.'));
                            }
                          } else {
                            const res = await fetch('/api/fleet/poll', {
                              method: 'POST',
                              headers: {
                                'Content-Type': 'application/json',
                                ...getOperatorAuthHeaders(),
                              },
                              body: JSON.stringify({ targets: ['127.0.0.1'] }),
                            });
                            const data = await res.json();
                            const item = data?.results?.[0];
                            if (res.ok && item?.ok) {
                              playSoundEffect('actionSuccess');
                              onAppendConsoleLog(`[${ts}] [AUTH] 127.0.0.1:9988 v3.0 HMAC Poll ACK [OK]`);
                              showInAppToast(L('로컬 에이전트(127.0.0.1:9988) HMAC 서명 핸드셰이크 성공', 'Local TCP 9988 HMAC handshake succeeded.'));
                            } else {
                              playSoundEffect('warningTick');
                              onAppendConsoleLog(`[${ts}] [AUTH] 127.0.0.1:9988 probe: ${item?.message || data?.message || 'Offline'} [INFO]`);
                              showInAppToast(item?.message || L('로컬 TCP 9988 에이전트 미실행 또는 시크릿 불일치', 'Local 9988 agent offline or secret mismatch.'));
                            }
                          }
                        } catch (err) {
                          playSoundEffect('warningTick');
                          showInAppToast(err instanceof Error ? err.message : String(err));
                        }
                      }}
                      className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-[11px] font-bold cursor-pointer whitespace-nowrap"
                    >
                      {L('실시간 핸드셰이크 검증', 'Live HMAC Probe')}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await onRefreshSecretStatus();
                        const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
                        onAppendConsoleLog(`[${ts}] [SECURITY] Refreshed backend site_secret status & SHA-256 fingerprint`);
                        playSoundEffect('actionSuccess');
                        showInAppToast(L('백엔드 보안 키 지문을 새로고침했습니다.', 'Refreshed backend security fingerprint.'));
                      }}
                      className={`px-2.5 py-1.5 rounded text-[11px] font-bold border cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
                    >
                      {L('상태 새로고침', 'Refresh Status')}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
                        const nextToken = schedulerAuthToken.trim();
                        if (nextToken.length < 8) {
                          playSoundEffect('warningTick');
                          showInAppToast(L('새 보안 키는 최소 8자 이상이어야 합니다.', 'Site secret must be at least 8 characters.'));
                          return;
                        }
                        try {
                          if (isCppWebView2Runtime()) {
                            const resp = await invokeCppHostRpc<{ id: string; ok: boolean; fingerprint?: string; message?: string }>('set_site_secret', {
                              site_secret: nextToken,
                            });
                            if (!resp?.ok) throw new Error(resp?.message || 'Failed to update site secret');
                            await onRefreshSecretStatus();
                          } else {
                            const res = await fetch('/api/fleet/security', {
                              method: 'POST',
                              headers: getOperatorAuthHeaders({ 'Content-Type': 'application/json' }),
                              body: JSON.stringify({
                                siteSecret: nextToken,
                                masterKey: masterRecoveryKey.trim() || undefined,
                              }),
                            });
                            const data = await res.json();
                            if (!res.ok || !data.ok) throw new Error(data.message || 'Security update failed');
                            onSecretStatusChange({
                              configured: Boolean(data.configured),
                              secretLength: Number(data.secretLength || nextToken.length),
                              fingerprint: String(data.fingerprint || ''),
                              masterKeyRequired: Boolean(data.masterKeyRequired),
                            });
                          }
                          onHostAuthTokenSaved(nextToken);
                          onAppendConsoleLog(`[${ts}] [SECURITY] v3.0 site_secret updated and persisted [OK]`);
                          playSoundEffect('actionSuccess');
                          showInAppToast(L('새 HMAC-SHA256 보안 키가 저장되었습니다.', 'New HMAC-SHA256 site secret saved.'));
                        } catch (err) {
                          playSoundEffect('warningTick');
                          showInAppToast(err instanceof Error ? err.message : String(err));
                        }
                      }}
                      className="px-2.5 py-1.5 bg-amber-600 hover:bg-amber-500 text-white rounded text-[11px] font-bold cursor-pointer whitespace-nowrap"
                    >
                      {L('보안 키 저장/적용', 'Apply Secret')}
                    </button>
                  </div>
                </div>
              </div>
            ) : null
          }
        />
        </Suspense>
      </div>

      {/* Minimal Scheduler Footer */}
      <div className={`px-4 py-2 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] ${subtleDivider} ${secondaryText}`}>
        <span className="font-mono tabular-nums">
          PowerNetworkScheduler v{APP_VERSION} · {L('개발자/저작권', 'Developer/Copyright')}: {DEVELOPER_NAME} · {isEn ? COMPANY_NAME_EN : COMPANY_NAME_KO}
        </span>
        <div className="flex flex-wrap items-center gap-2.5">
          <a href={GITHUB_PROFILE_URL} target="_blank" rel="noopener noreferrer" className="hover:underline">
            GitHub
          </a>
          <a href={OFFICIAL_BLOG_URL} target="_blank" rel="noopener noreferrer" className="hover:underline">
            {L('공식 블로그', 'Blog')}
          </a>
          <a href={COMPANY_URL} target="_blank" rel="noopener noreferrer" className="hover:underline">
            cisnet.co.kr
          </a>
          {onOpenLicense && (
            <button
              type="button"
              onClick={onOpenLicense}
              className="hover:underline cursor-pointer"
            >
              {L('사용권 약관 (EULA)', 'License & Terms (EULA)')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
