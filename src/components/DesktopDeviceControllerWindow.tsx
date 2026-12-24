import React, { useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Cpu,
  LogOut,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  Power,
  RotateCw,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import { APP_VERSION, LabDevice, LabDeviceStatus } from '../types';
import { invokeCppHostRpc, isCppWebView2Runtime, postCppHostRpc } from '../utils/cppWebViewBridge';

export interface DesktopDeviceControllerWindowProps {
  isLight: boolean;
  isEn: boolean;
  L: (ko: string, en: string) => string;
  isWindowMaximized: boolean;
  setIsWindowMaximized: React.Dispatch<React.SetStateAction<boolean>>;
  onSwitchApp: (target: 'main' | 'network') => void;
  showToast: string | null;
  labDevices: LabDevice[];
  setLabDevices: React.Dispatch<React.SetStateAction<LabDevice[]>>;
  networkReceive: boolean;
  secretStatus: { configured: boolean; secretLength: number; fingerprint: string } | null;
  schedulerAuthToken: string;
  remoteControlLogs: string[];
  appendRemoteLog: (line: string) => void;
  clearRemoteLogs: () => void;
  playSoundEffect: (trigger: 'actionSuccess' | 'warningTick' | 'timerAlarm') => void;
  showInAppToast: (msg: string) => void;
  windowBg: string;
  titleBarBg: string;
  panelBg: string;
  cardBg: string;
  inputFieldBg: string;
  primaryText: string;
  secondaryText: string;
  subtleBtnBg: string;
  subtleDivider: string;
}

/**
 * Window 4: DeviceController.exe — Dedicated per-device remote control panel (TCP 9988 & WOL).
 */
export const DesktopDeviceControllerWindow: React.FC<DesktopDeviceControllerWindowProps> = ({
  isLight,
  isEn,
  L,
  isWindowMaximized,
  setIsWindowMaximized,
  onSwitchApp,
  showToast,
  labDevices,
  setLabDevices,
  networkReceive,
  secretStatus,
  schedulerAuthToken,
  remoteControlLogs,
  appendRemoteLog,
  clearRemoteLogs,
  playSoundEffect,
  showInAppToast,
  windowBg,
  titleBarBg,
  panelBg,
  cardBg,
  inputFieldBg,
  primaryText,
  secondaryText,
  subtleBtnBg,
  subtleDivider,
}) => {
  const [deviceFilterQuery, setDeviceFilterQuery] = useState('');
  const [deviceStatusFilter, setDeviceStatusFilter] = useState<'all' | 'online' | 'offline' | 'failed'>('all');

  return (
    <div
      className={`w-full max-w-[880px] rounded-lg overflow-hidden flex flex-col border font-sans ${windowBg} ${
        isWindowMaximized ? 'fixed inset-3 max-w-none z-40 overflow-y-auto' : ''
      }`}
    >
      <div className={`border-b px-4 py-2 flex items-center justify-between text-xs select-none ${titleBarBg}`}>
        <div className={`flex items-center gap-2 font-bold ${primaryText}`}>
          <Cpu className="w-4 h-4 text-emerald-500" />
          <span>DeviceController v{APP_VERSION} · {L('개별 디바이스 원격 제어판', 'Individual Device Remote Control')} ({labDevices.length}{L('대', ' PCs')})</span>
        </div>
        <div className={`flex items-center gap-1.5 ${secondaryText}`}>
          <button
            type="button"
            onClick={() => onSwitchApp('main')}
            className={`px-2 py-1 rounded text-[11px] font-bold border cursor-pointer whitespace-nowrap ${subtleBtnBg}`}
          >
            {L('메인 컨트롤러', 'Main Controller')}
          </button>
          <button
            type="button"
            onClick={() => onSwitchApp('network')}
            className={`px-2 py-1 rounded text-[11px] font-bold border cursor-pointer whitespace-nowrap ${
              isLight ? 'bg-blue-50 text-blue-700 border-blue-300 hover:bg-blue-100' : 'bg-blue-500/20 text-blue-300 border-blue-500/40 hover:bg-blue-500/30'
            }`}
          >
            {L('50대 관제 그리드', '50-PC Grid')}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsWindowMaximized(prev => !prev);
              if (isCppWebView2Runtime()) postCppHostRpc('window_action', { action: 'maximize' });
            }}
            className={`p-1 rounded cursor-pointer ${subtleBtnBg}`}
            title={L('최대화', 'Maximize')}
            aria-label={isWindowMaximized ? L('창 원래 크기로 복원', 'Restore window size') : L('창 최대화', 'Maximize window')}
          >
            {isWindowMaximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => onSwitchApp('main')}
            className="p-1 hover:bg-red-600 hover:text-white rounded cursor-pointer"
            title={L('닫기', 'Close')}
            aria-label={L('장치 컨트롤러 창 닫기', 'Close device controller window')}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {showToast && (
        <div role="status" aria-live="polite" className="bg-blue-600 text-white px-3 py-1.5 text-xs font-semibold text-center">
          {showToast}
        </div>
      )}

      <div className="p-4 space-y-3 text-xs">
        <div className={`border p-3 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${panelBg}`}>
          <div>
            <div className={`font-bold flex items-center gap-1.5 ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
              <Wifi className="w-4 h-4" />
              <span>{L('개별 디바이스 직접 제어 타워 (TCP 9988)', 'Direct Per-Device Control Tower (TCP 9988)')}</span>
            </div>
            <div className={`text-[11px] mt-0.5 ${secondaryText}`}>
              {L(
                '오프라인 PC는 WOL 매직 패킷으로 먼저 기상해야 하며, 호스트 PC(#01)는 포트 9988 수신 및 보안 토큰 검증을 통과해야 제어됩니다.',
                'Offline PCs must be woken via WOL first; Host PC (#01) enforces TCP 9988 listener & security token verification.'
              )}
            </div>
          </div>
          <div className="text-right space-y-0.5 whitespace-nowrap font-mono tabular-nums">
            <div className={`text-[11px] font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
              {L('온라인', 'Online')}: {labDevices.filter(d => d.status === 'online').length} / {labDevices.length}
            </div>
            <div className={`text-[10.5px] ${!networkReceive ? 'text-rose-500' : secretStatus?.configured ? 'text-emerald-500' : 'text-amber-500'}`}>
              {!networkReceive
                ? L('Host 9988 차단', 'Host 9988 Locked')
                : secretStatus?.configured
                ? `HMAC: #${secretStatus.fingerprint.slice(0, 6)}`
                : L('HMAC 키 확인 중', 'Checking Key')}
            </div>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={deviceFilterQuery}
            onChange={(e) => setDeviceFilterQuery(e.target.value)}
            placeholder={L('좌석 번호, IP, 호스트명 검색...', 'Search seat, IP, or hostname...')}
            className={`flex-1 min-w-[160px] border rounded px-2.5 py-1.5 text-xs ${inputFieldBg}`}
          />
          {(['all', 'online', 'offline', 'failed'] as const).map(st => {
            const count = st === 'all' ? labDevices.length : labDevices.filter(d => d.status === st).length;
            return (
              <button
                key={st}
                type="button"
                onClick={() => setDeviceStatusFilter(st)}
                className={`px-2.5 py-1.5 rounded text-[11px] font-bold border cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                  deviceStatusFilter === st
                    ? 'bg-blue-600 text-white border-blue-500'
                    : subtleBtnBg
                }`}
              >
                {st === 'all' ? L('전체', 'All') : st === 'online' ? L('온라인', 'Online') : st === 'offline' ? L('오프라인', 'Offline') : L('실패', 'Failed')} ({count})
              </button>
            );
          })}
        </div>

        {/* Individual Device Cards List */}
        <div className="space-y-2 max-h-[54vh] overflow-y-auto pr-1">
          {labDevices
            .filter(pc => {
              if (deviceStatusFilter !== 'all' && pc.status !== deviceStatusFilter) return false;
              const q = deviceFilterQuery.trim().toLowerCase();
              if (!q) return true;
              return (
                pc.ip.toLowerCase().includes(q) ||
                pc.hostname.toLowerCase().includes(q) ||
                pc.seatNo.toLowerCase().includes(q) ||
                pc.group.toLowerCase().includes(q)
              );
            })
            .map((pc) => {
              const statusLabel =
                pc.status === 'online'
                  ? L('온라인', 'Online')
                  : pc.status === 'offline'
                  ? L('오프라인', 'Offline')
                  : L('오류', 'Failed');
              const statusBadgeCls =
                pc.status === 'online'
                  ? isLight ? 'bg-emerald-100 text-emerald-800' : 'bg-emerald-500/20 text-emerald-300'
                  : pc.status === 'failed'
                  ? isLight ? 'bg-red-100 text-red-800' : 'bg-red-500/20 text-red-400'
                  : isLight ? 'bg-slate-200 text-slate-700' : 'bg-slate-700/60 text-slate-300';

              const wakeOfflineDevice = async () => {
                const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');
                if (!pc.mac) {
                  appendRemoteLog(`[${ts}] [WOL] #${pc.seatNo} ${pc.hostname} (${pc.ip}) MAC missing [ERR]`);
                  showInAppToast(L('MAC 주소가 등록되어 있지 않아 WOL을 전송할 수 없습니다.', 'Missing MAC address for WOL.'));
                  return;
                }
                try {
                  if (isCppWebView2Runtime()) {
                    const resp = await invokeCppHostRpc<{ id: string; ok: boolean; sent?: number; message?: string }>('dispatch_wol_batch', {
                      macs_csv: pc.mac,
                      step_ms: 200,
                    });
                    if (!resp?.ok || (resp.sent ?? 0) < 1) {
                      throw new Error(resp?.message || 'C++ WOL transmission failed');
                    }
                  } else {
                    const res = await fetch('/api/fleet/wol', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ targets: [{ ip: pc.ip, mac: pc.mac }], stepMs: 200 }),
                    });
                    const data = await res.json();
                    if (!res.ok || !data.ok || (data.sent ?? 0) < 1) {
                      throw new Error(data.message || 'WOL UDP transmission failed');
                    }
                  }
                  playSoundEffect('actionSuccess');
                  appendRemoteLog(`[${ts}] [WOL] #${pc.seatNo} ${pc.hostname} (${pc.ip}) Magic Packet (${pc.mac}) [SENT]`);
                  setLabDevices(prev =>
                    prev.map(d =>
                      d.ip === pc.ip
                        ? { ...d, lastAck: 'WOL 패킷 송출됨 (부팅 확인 필요)', lastError: undefined }
                        : d
                    )
                  );
                  showInAppToast(L(`[#${pc.seatNo} ${pc.hostname}] WOL 매직 패킷 송출 완료`, `[#${pc.seatNo} ${pc.hostname}] WOL magic packet sent`));
                } catch (err) {
                  const errText = err instanceof Error ? err.message : String(err);
                  playSoundEffect('warningTick');
                  appendRemoteLog(`[${ts}] [WOL] #${pc.seatNo} ${pc.hostname} (${pc.ip}) [ERR: ${errText}]`);
                  showInAppToast(errText);
                }
              };

              const triggerDeviceCmd = async (
                actionKey: 'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm',
                koTag: string,
                enTag: string,
                toastMsg: string,
                sound: 'actionSuccess' | 'timerAlarm' = 'actionSuccess'
              ) => {
                const ts = new Date().toLocaleTimeString(isEn ? 'en-US' : 'ko-KR');

                if (pc.status === 'offline') {
                  playSoundEffect('warningTick');
                  const errText = L('TCP 9988 무응답 (오프라인)', 'TCP 9988 timeout (offline)');
                  appendRemoteLog(`[${ts}] [${L(koTag, enTag)}] #${pc.seatNo} ${pc.hostname} (${pc.ip}) [ERR: ${errText}]`);
                  setLabDevices(prev =>
                    prev.map(d =>
                      d.ip === pc.ip ? { ...d, status: 'failed' as LabDeviceStatus, lastError: errText } : d
                    )
                  );
                  showInAppToast(L(`[#${pc.seatNo} ${pc.hostname}] 오프라인 상태입니다. 먼저 WOL 기상을 실행하세요.`, `[#${pc.seatNo}] is offline. Wake via WOL first.`));
                  return;
                }

                try {
                  let ok = false;
                  let message = '';
                  if (isCppWebView2Runtime()) {
                    const resp = await invokeCppHostRpc<{
                      id: string;
                      ok: boolean;
                      succeeded?: number;
                      results?: { ip: string; ok: boolean; message?: string }[];
                    }>('dispatch_fleet_batch', {
                      targets_csv: `${pc.ip}:${pc.port || 9988}`,
                      cmd: actionKey === 'restart' ? 'reboot' : actionKey,
                      kind: 'power',
                      rule_name: enTag,
                    });
                    const item = resp?.results?.[0];
                    ok = Boolean(resp?.ok && (item ? item.ok : (resp?.succeeded ?? 0) > 0));
                    message = item?.message || (ok ? 'v3.0 ACK' : 'TCP 9988 Timeout/NACK');
                  } else {
                    const res = await fetch('/api/fleet/dispatch', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        targets: [pc.ip],
                        kind: 'power',
                        cmd: actionKey === 'restart' ? 'reboot' : actionKey,
                        ruleName: enTag,
                        authToken: schedulerAuthToken || undefined,
                      }),
                    });
                    const data = await res.json();
                    const item = data?.results?.[0];
                    ok = Boolean(res.ok && data.ok && item?.ok);
                    message = item?.message || data?.message || 'TCP 9988 dispatch error';
                  }

                  if (!ok) {
                    throw new Error(message);
                  }

                  playSoundEffect(sound);
                  appendRemoteLog(`[${ts}] [${L(koTag, enTag)}] #${pc.seatNo} ${pc.hostname} (${pc.ip}) [OK: ${message}]`);
                  setLabDevices(prev =>
                    prev.map(d =>
                      d.ip === pc.ip
                        ? {
                            ...d,
                            status: actionKey === 'shutdown' || actionKey === 'sleep' ? 'offline' : 'online',
                            lastAck: message || `${enTag} ACK`,
                            lastError: undefined,
                          }
                        : d
                    )
                  );
                  showInAppToast(toastMsg);
                } catch (err) {
                  const errText = err instanceof Error ? err.message : String(err);
                  playSoundEffect('warningTick');
                  appendRemoteLog(`[${ts}] [${L(koTag, enTag)}] #${pc.seatNo} ${pc.hostname} (${pc.ip}) [ERR: ${errText}]`);
                  setLabDevices(prev =>
                    prev.map(d =>
                      d.ip === pc.ip ? { ...d, status: 'failed' as LabDeviceStatus, lastError: errText } : d
                    )
                  );
                  showInAppToast(errText);
                }
              };

              return (
                <div
                  key={pc.ip}
                  className={`border hover:border-blue-500/50 p-2.5 rounded-lg flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 transition-colors ${panelBg}`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-9 h-9 rounded-md border flex flex-col items-center justify-center font-bold shrink-0 ${cardBg}`}>
                      <Cpu className={`w-3.5 h-3.5 ${pc.status === 'online' ? (isLight ? 'text-blue-600' : 'text-blue-400') : secondaryText}`} />
                      <span className="text-[9px] font-mono tabular-nums">{pc.seatNo}</span>
                    </div>
                    <div className="min-w-0">
                      <div className={`font-bold flex items-center gap-1.5 flex-wrap ${primaryText}`}>
                        <span>{pc.hostname}</span>
                        {pc.isSelf && (
                          <span className={`px-1.5 py-0.5 border rounded text-[9px] font-bold ${isLight ? 'bg-amber-100 text-amber-800 border-amber-300' : 'bg-amber-500/20 text-amber-300 border-amber-500/40'}`}>
                            {L('교사용 PC', 'Host PC')}
                          </span>
                        )}
                        <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${statusBadgeCls}`}>
                          {statusLabel}
                        </span>
                        {pc.timerRunning && (pc.remainingSeconds || 0) > 0 && (
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-mono tabular-nums font-bold bg-blue-500/20 text-blue-400">
                            {Math.floor((pc.remainingSeconds || 0) / 60)}m
                          </span>
                        )}
                        {pc.rulesCount > 0 && (
                          <span className={`text-[10px] font-mono tabular-nums ${secondaryText}`}>
                            ({pc.rulesCount} {L('규칙', 'rules')})
                          </span>
                        )}
                      </div>
                      <div className={`text-[10.5px] font-mono tabular-nums mt-0.5 truncate ${secondaryText}`}>
                        {pc.ip} · MAC {pc.mac} · {pc.group}
                      </div>
                      {pc.lastError && (
                        <div className="text-[10px] text-rose-500 font-semibold truncate flex items-center gap-1 mt-0.5">
                          <AlertTriangle className="w-3 h-3 shrink-0" />
                          <span>{pc.lastError}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 w-full sm:w-auto justify-end flex-wrap shrink-0">
                    {pc.status !== 'online' && (
                      <button
                        type="button"
                        onClick={wakeOfflineDevice}
                        className="px-2 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <Zap className="w-3 h-3" />
                        <span>{L('WOL 기상', 'WOL Wake')}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        triggerDeviceCmd(
                          'shutdown',
                          '개별 종료',
                          'Shutdown',
                          L(`[#${pc.seatNo} ${pc.hostname}] 즉시 전원 종료 명령을 전송했습니다.`, `Shutdown command sent to [#${pc.seatNo} ${pc.hostname}].`)
                        )
                      }
                      className="px-2 py-1 bg-red-600 hover:bg-red-500 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <Power className="w-3 h-3" />
                      <span>{L('종료', 'Shutdown')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerDeviceCmd(
                          'restart',
                          '개별 재시작',
                          'Restart',
                          L(`[#${pc.seatNo} ${pc.hostname}] 즉시 재시작 명령을 전송했습니다.`, `Restart command sent to [#${pc.seatNo} ${pc.hostname}].`)
                        )
                      }
                      className="px-2 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <RotateCw className="w-3 h-3" />
                      <span>{L('재시작', 'Restart')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerDeviceCmd(
                          'sleep',
                          '개별 절전',
                          'Sleep',
                          L(`[#${pc.seatNo} ${pc.hostname}] 절전 모드 전환 명령을 전송했습니다.`, `Sleep command sent to [#${pc.seatNo} ${pc.hostname}].`)
                        )
                      }
                      className="px-2 py-1 bg-indigo-600 hover:bg-indigo-500 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <Moon className="w-3 h-3" />
                      <span>{L('절전', 'Sleep')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerDeviceCmd(
                          'screenoff',
                          '화면 끄기',
                          'Screen Off',
                          L(`[#${pc.seatNo} ${pc.hostname}] 화면 끄기 명령을 전송했습니다.`, `Screen Off sent to [#${pc.seatNo} ${pc.hostname}].`)
                        )
                      }
                      className="px-2 py-1 bg-slate-700 hover:bg-slate-600 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <Monitor className="w-3 h-3" />
                      <span>{L('화면끔', 'Screen Off')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerDeviceCmd(
                          'logout',
                          '로그아웃',
                          'Logout',
                          L(`[#${pc.seatNo} ${pc.hostname}] 세션 로그아웃 명령을 전송했습니다.`, `Sign-out sent to [#${pc.seatNo} ${pc.hostname}].`)
                        )
                      }
                      className="px-2 py-1 bg-cyan-700 hover:bg-cyan-600 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <LogOut className="w-3 h-3" />
                      <span>{L('로그아웃', 'Logout')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerDeviceCmd(
                          'alarm',
                          '비상 알람',
                          'Alarm',
                          L(`[#${pc.seatNo} ${pc.hostname}] 긴급 알람을 송출했습니다.`, `Emergency alarm sent to [#${pc.seatNo} ${pc.hostname}].`),
                          'timerAlarm'
                        )
                      }
                      className="px-2 py-1 bg-rose-600 hover:bg-rose-500 text-white rounded font-bold text-[11px] flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                    >
                      <Bell className="w-3 h-3" />
                      <span>{L('알람', 'Alarm')}</span>
                    </button>
                  </div>
                </div>
              );
            })}
        </div>

        {/* Realtime Execution Log for Individual Device Control */}
        <div className={`border rounded p-2.5 text-[10.5px] font-mono tabular-nums space-y-1 max-h-28 overflow-y-auto ${panelBg}`}>
          <div className={`font-bold flex items-center justify-between pb-1 border-b ${subtleDivider} ${secondaryText}`}>
            <span>{L('개별 디바이스 원격 제어 실시간 실행 콘솔', 'Per-Device Remote Execution Console')}</span>
            <button
              type="button"
              onClick={clearRemoteLogs}
              className="cursor-pointer hover:underline"
            >
              {L('지우기', 'Clear')}
            </button>
          </div>
          {remoteControlLogs.map((log, lIdx) => (
            <div key={lIdx} className={`whitespace-nowrap overflow-hidden text-ellipsis ${isLight ? 'text-emerald-700' : 'text-emerald-400/90'}`}>
              {log}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
