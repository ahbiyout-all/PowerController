import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import {
  LicenseInfo,
  LicenseTier,
  ReplayGuardStats,
  SecurityAuditEvent,
  ThemeType,
} from '../types';
import { AppLang } from '../utils/i18n';
import { buildEnvelopeV3, ReplayGuardV3 } from '../utils/protocolV3';
import { invokeCppHostRpc, isCppWebView2Runtime } from '../utils/cppWebViewBridge';

interface CommercialLicenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: AppLang;
  theme: ThemeType;
  deviceHwid: string;
  licenseInfo: LicenseInfo;
  siteSecret: string;
  replayStats: ReplayGuardStats;
  securityEvents: SecurityAuditEvent[];
  onActivateLicense: (key: string) => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string };
  onIssueDemoKey: (tier: LicenseTier) => Promise<{ ok: boolean; key?: string; message: string }>;
  onResetToTrial: () => void;
  onSiteSecretChange: (
    nextSecret: string
  ) => Promise<{ ok: boolean; message: string } | void> | { ok: boolean; message: string } | void;
  onRecordAuditEvent: (evt: SecurityAuditEvent) => void;
  onReplayGuardTest: (scenario: 'replay' | 'downgrade_v2' | 'bad_hmac') => void;
  runtimeModeLabel: string;
}

export const CommercialLicenseModal: React.FC<CommercialLicenseModalProps> = ({
  isOpen,
  onClose,
  lang,
  theme,
  deviceHwid,
  licenseInfo,
  siteSecret,
  replayStats,
  securityEvents,
  onActivateLicense,
  onIssueDemoKey,
  onResetToTrial,
  onSiteSecretChange,
  onReplayGuardTest,
  runtimeModeLabel,
}) => {
  const isEn = lang === 'en';
  const L = (ko: string, en: string) => (isEn ? en : ko);
  const isLight = theme === 'white' || theme === 'beige';

  const [keyInput, setKeyInput] = useState(licenseInfo.licenseKey || '');
  const [secretInput, setSecretInput] = useState(siteSecret);
  const [showSecret, setShowSecret] = useState(false);
  const [confirmResetArmed, setConfirmResetArmed] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedHwid, setCopiedHwid] = useState(false);
  const [copiedAudit, setCopiedAudit] = useState(false);

  useEffect(() => {
    setKeyInput(licenseInfo.licenseKey || '');
  }, [licenseInfo.licenseKey]);

  useEffect(() => {
    setSecretInput(siteSecret);
  }, [siteSecret]);

  useEffect(() => {
    if (isOpen) {
      setFeedback(null);
      setConfirmResetArmed(false);
      setShowSecret(false);
      setCopiedAudit(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!confirmResetArmed) return;
    const t = setTimeout(() => setConfirmResetArmed(false), 4000);
    return () => clearTimeout(t);
  }, [confirmResetArmed]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const surfaceBg = isLight
    ? theme === 'beige'
      ? 'bg-[#f6efe4] border-[#cbb89d] text-[#2c2217]'
      : 'bg-white border-slate-200 text-slate-900'
    : 'bg-slate-950 border-slate-800 text-slate-100';

  const cardBg = isLight
    ? theme === 'beige'
      ? 'bg-[#efe4d4] border-[#cbb89d]'
      : 'bg-slate-50 border-slate-200'
    : 'bg-slate-900/80 border-slate-800';

  const inputBg = isLight
    ? theme === 'beige'
      ? 'bg-[#fbf7f0] border-[#c2aa8b] text-[#2c2217]'
      : 'bg-white border-slate-300 text-slate-900'
    : 'bg-slate-950 border-slate-700 text-slate-100';

  const mutedText = isLight ? (theme === 'beige' ? 'text-[#6c5942]' : 'text-slate-600') : 'text-slate-400';

  const handleCopyHwid = async () => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard API unavailable');
      }
      await navigator.clipboard.writeText(deviceHwid);
      setCopiedHwid(true);
      setTimeout(() => setCopiedHwid(false), 1600);
    } catch {
      setFeedback({
        ok: false,
        text: L(
          '클립보드 자동 복사가 차단되었습니다. HWID를 직접 선택해 복사하세요.',
          'Clipboard copy was blocked. Please select and copy the HWID manually.'
        ),
      });
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await onActivateLicense(keyInput);
    setFeedback({ ok: res.ok, text: res.message });
  };

  const handleIssueAndActivateDemo = async (tier: LicenseTier) => {
    const issued = await onIssueDemoKey(tier);
    if (!issued.ok || !issued.key) {
      setFeedback({ ok: false, text: issued.message });
      return;
    }
    setKeyInput(issued.key);
    const res = await onActivateLicense(issued.key);
    setFeedback({ ok: res.ok, text: res.message });
  };

  const handleApplySecret = async () => {
    const trimmed = secretInput.trim();
    if (trimmed.length < 8) {
      setFeedback({
        ok: false,
        text: L('Site Secret은 최소 8자 이상이어야 합니다.', 'Site secret must be at least 8 characters.'),
      });
      return;
    }
    const res = await onSiteSecretChange(trimmed);
    if (res && typeof res === 'object' && 'ok' in res) {
      setFeedback({ ok: res.ok, text: res.message });
      return;
    }
    setFeedback({
      ok: true,
      text: L(
        'Commercial v3.0 Site Secret이 저장·동기화되었습니다.',
        'Commercial v3.0 Site Secret saved and synchronized.'
      ),
    });
  };

  // Run an instant cryptographic integrity check (native C++ when available + protocolV3 vector)
  const handleRunVectorSelfTest = async () => {
    const testSecret = siteSecret.trim() || `local-selftest-${deviceHwid}`;
    const guard = new ReplayGuardV3(60, 120, 64);
    const sample = buildEnvelopeV3(JSON.stringify({ type: 'ping' }), testSecret, deviceHwid, '127.0.0.1');
    const first = guard.verifyAndUnseal(sample, testSecret);
    const second = guard.verifyAndUnseal(sample, testSecret);
    let nativeOk = true;
    if (isCppWebView2Runtime()) {
      const nativeRes = await invokeCppHostRpc<{ ok: boolean }>('simulate_replay_test', { scenario: 'replay' });
      nativeOk = Boolean(nativeRes?.ok);
    }
    const passed = first.ok && !second.ok && second.status === 'REPLAY_DETECTED' && nativeOk;
    setFeedback({
      ok: passed,
      text: passed
        ? L(
            '자체 무결성 통과: HMAC-SHA256 인증 + 중복 Nonce 리플레이 차단 확인',
            'Self-test passed: HMAC-SHA256 verified + duplicate nonce replay blocked'
          )
        : L('자체 무결성 검증 실패', 'Self-test verification failed'),
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={L('라이선스 & 보안 관제 센터', 'License & Security Center')}
        className={`w-full max-w-[780px] rounded-xl border shadow-2xl flex flex-col max-h-[92vh] overflow-hidden ${surfaceBg}`}
      >
        {/* Modal Header */}
        <div className={`px-5 py-3.5 border-b flex items-center justify-between gap-3 ${cardBg}`}>
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-bold text-sm">
              <KeyRound className="w-4 h-4 text-blue-500 shrink-0" />
              <span className="truncate">
                {L('PowerController v3.0 Commercial · 라이선스 & 보안 관제 센터', 'PowerController v3.0 Commercial · License & Security Center')}
              </span>
            </div>
            <div className={`text-[11px] font-mono tabular-nums mt-0.5 truncate ${mutedText}`}>
              {runtimeModeLabel} · Protocol v3.0 Encrypted · HMAC-SHA256 Mandatory
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={`p-1.5 rounded-md border transition-colors cursor-pointer ${inputBg}`}
            aria-label={L('닫기', 'Close')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Active License + HWID Row */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className={`border rounded-lg p-3.5 ${cardBg}`}>
              <div className={`text-[11px] font-semibold ${mutedText}`}>
                {L('활성 에디션 (Tier)', 'Active Edition')}
              </div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="text-lg font-bold tracking-tight text-blue-500 font-mono">
                  {licenseInfo.tier}
                </span>
                <span className={`text-[11px] font-mono tabular-nums ${mutedText}`}>
                  {licenseInfo.expiresAt}
                </span>
              </div>
              <div className={`mt-1 text-[11px] font-mono tabular-nums ${mutedText}`}>
                {licenseInfo.maxSeats === 0
                  ? L('허용 대수: 무제한 (Enterprise)', 'Seat Quota: Unlimited')
                  : L(`허용 대수: 최대 ${licenseInfo.maxSeats}대`, `Seat Quota: Up to ${licenseInfo.maxSeats} PCs`)}
              </div>
            </div>

            <div className={`border rounded-lg p-3.5 ${cardBg}`}>
              <div className={`text-[11px] font-semibold ${mutedText}`}>
                {L('하드웨어 지문 (HWID Binding)', 'Machine HWID Binding')}
              </div>
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <code className="font-mono tabular-nums text-[12px] font-bold tracking-wide truncate">
                  {deviceHwid}
                </code>
                <button
                  type="button"
                  onClick={handleCopyHwid}
                  className={`px-2 py-1 border rounded text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0 ${inputBg}`}
                >
                  {copiedHwid ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedHwid ? L('복사됨', 'Copied') : L('복사', 'Copy')}</span>
                </button>
              </div>
              <div className={`mt-1 text-[11px] ${mutedText}`}>
                {L('단말별 HWID 서명 검증 잠금 적용됨', 'Cryptographically bound to this workstation')}
              </div>
            </div>

            <div className={`border rounded-lg p-3.5 ${cardBg}`}>
              <div className={`text-[11px] font-semibold ${mutedText}`}>
                {L('리플레이 방어 & HMAC 통계', 'Anti-Replay & HMAC Guard')}
              </div>
              <div className="mt-1 flex items-baseline gap-3 font-mono tabular-nums">
                <div>
                  <span className="text-lg font-bold text-emerald-500">{replayStats.verifiedCount}</span>
                  <span className={`ml-1 text-[10px] ${mutedText}`}>{L('검증', 'OK')}</span>
                </div>
                <div>
                  <span className="text-lg font-bold text-rose-500">{replayStats.blockedReplays}</span>
                  <span className={`ml-1 text-[10px] ${mutedText}`}>{L('재전송 차단', 'Replays')}</span>
                </div>
                <div>
                  <span className="text-lg font-bold text-amber-500">{replayStats.blockedInvalidHmac}</span>
                  <span className={`ml-1 text-[10px] ${mutedText}`}>{L('위변조 차단', 'BadHMAC')}</span>
                </div>
              </div>
              <div className={`mt-1 text-[11px] font-mono tabular-nums ${mutedText}`}>
                Nonce Cache: {replayStats.cachedNonces} · Skew Window: ±60s
              </div>
            </div>
          </div>

          {feedback && (
            <div
              className={`border rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-2 font-medium ${
                feedback.ok
                  ? isLight
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-emerald-950/40 border-emerald-500/40 text-emerald-300'
                  : isLight
                  ? 'bg-rose-50 border-rose-300 text-rose-800'
                  : 'bg-rose-950/40 border-rose-500/40 text-rose-300'
              }`}
            >
              <span className="flex items-center gap-2">
                {feedback.ok ? <ShieldCheck className="w-4 h-4 shrink-0" /> : <ShieldAlert className="w-4 h-4 shrink-0" />}
                <span>{feedback.text}</span>
              </span>
              <button
                type="button"
                aria-label={L('알림 닫기', 'Dismiss feedback')}
                onClick={() => setFeedback(null)}
                className="opacity-70 hover:opacity-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* License Key Input + Instant Tier Issuer */}
          <div className={`border rounded-lg p-4 space-y-3 ${cardBg}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-blue-500" />
                <span>{L('상용 라이선스 키 인증 (HWID 바인딩)', 'Commercial License Key Activation')}</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleIssueAndActivateDemo('TRIAL')}
                  className={`px-2 py-1 border rounded text-[11px] font-semibold cursor-pointer ${inputBg}`}
                >
                  {L('Trial (5대)', 'Trial (5 Seats)')}
                </button>
                <button
                  type="button"
                  onClick={() => handleIssueAndActivateDemo('PRO')}
                  className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>{L('Pro 50대 키 발급·적용', 'Issue Pro (50 Seats)')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleIssueAndActivateDemo('ENTERPRISE')}
                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold cursor-pointer"
                >
                  {L('Enterprise 무제한 발급', 'Issue Enterprise (Unlimited)')}
                </button>
              </div>
            </div>

            <form onSubmit={handleActivate} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={keyInput}
                onChange={e => setKeyInput(e.target.value)}
                placeholder="PCR3-PRO-50-20271231-PC30...-SIGNATURE24"
                className={`flex-1 min-w-0 border rounded-md px-3 py-2 font-mono text-[11.5px] ${inputBg}`}
              />
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="submit"
                  className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-md font-bold cursor-pointer"
                >
                  {L('인증 활성화', 'Activate Key')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (licenseInfo.tier !== 'TRIAL' && !confirmResetArmed) {
                      setConfirmResetArmed(true);
                      return;
                    }
                    setConfirmResetArmed(false);
                    setKeyInput('');
                    onResetToTrial();
                    setFeedback({
                      ok: true,
                      text: L('Trial 에디션(최대 5대)으로 초기화되었습니다.', 'Reset to Trial edition (5 seats).'),
                    });
                  }}
                  className={`px-2.5 py-2 border rounded-md font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                    confirmResetArmed
                      ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-500'
                      : inputBg
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{confirmResetArmed ? L('초기화 확인?', 'Confirm Reset?') : L('초기화', 'Reset')}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Protocol v3.0 Strict Security Controls & Live Attack Diagnostics */}
          <div className={`border rounded-lg p-4 space-y-3 ${cardBg}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                <span>{L('상용 v3.0 암호화 통신 · 엄격 보안 정책', 'Commercial v3.0 Encrypted Protocol & Security Policy')}</span>
              </div>
              <span className={`font-mono text-[11px] ${mutedText}`}>
                proto_ver: &quot;3.0&quot; · Legacy v2.9.x Blocked
              </span>
            </div>

            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
              <label className={`text-[11px] font-semibold shrink-0 ${mutedText}`}>
                {L('Site Shared Secret:', 'Site Shared Secret:')}
              </label>
              <div className="relative flex-1 min-w-0">
                <input
                  type={showSecret ? 'text' : 'password'}
                  aria-label={L('Site Shared Secret', 'Site Shared Secret')}
                  value={secretInput}
                  onChange={e => setSecretInput(e.target.value)}
                  className={`w-full border rounded-md pl-3 pr-9 py-1.5 font-mono text-[11.5px] ${inputBg}`}
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((prev) => !prev)}
                  aria-label={showSecret ? L('비밀키 숨기기', 'Hide secret') : L('비밀키 보기', 'Show secret')}
                  title={showSecret ? L('비밀키 숨기기', 'Hide secret') : L('비밀키 보기', 'Show secret')}
                  className={`absolute right-2 top-1/2 -translate-y-1/2 p-0.5 cursor-pointer hover:opacity-80 ${mutedText}`}
                >
                  {showSecret ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
              <button
                type="button"
                onClick={handleApplySecret}
                className={`px-3 py-1.5 border rounded-md font-bold cursor-pointer shrink-0 ${inputBg}`}
              >
                {L('비밀키 적용', 'Apply Secret')}
              </button>
            </div>

            {/* Interactive Security Verification Triggers */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleRunVectorSelfTest}
                className={`px-2.5 py-1.5 border rounded-md font-semibold cursor-pointer inline-flex items-center gap-1.5 ${inputBg}`}
              >
                <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span>{L('v3.0 자가 무결성 검증', 'Run v3.0 Vector Self-Test')}</span>
              </button>
              <button
                type="button"
                onClick={() => onReplayGuardTest('replay')}
                className="px-2.5 py-1.5 rounded-md bg-rose-600/15 border border-rose-500/40 text-rose-500 hover:bg-rose-600/25 font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>{L('리플레이 공격 차단 테스트', 'Test Replay Attack Block')}</span>
              </button>
              <button
                type="button"
                onClick={() => onReplayGuardTest('downgrade_v2')}
                className="px-2.5 py-1.5 rounded-md bg-amber-600/15 border border-amber-500/40 text-amber-500 hover:bg-amber-600/25 font-bold cursor-pointer inline-flex items-center gap-1.5"
              >
                <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                <span>{L('v2.9.2 다운그레이드 거부 테스트', 'Test v2.9.2 Downgrade Reject')}</span>
              </button>
              <button
                type="button"
                onClick={() => onReplayGuardTest('bad_hmac')}
                className={`px-2.5 py-1.5 border rounded-md font-semibold cursor-pointer inline-flex items-center gap-1.5 ${inputBg}`}
              >
                <Lock className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                <span>{L('위변조 HMAC 차단 테스트', 'Test Tampered HMAC Reject')}</span>
              </button>
            </div>

            {/* Security Audit Log Table */}
            <div className={`border rounded-md p-2.5 font-mono text-[11px] max-h-36 overflow-y-auto space-y-1 ${inputBg}`}>
              <div className={`flex items-center justify-between gap-1.5 pb-1 border-b border-gray-500/15 font-bold ${mutedText}`}>
                <div className="flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5" />
                  <span>{L('보안 감사 이벤트 스트림 (ReplayGuard v3.0)', 'Security Audit Feed (ReplayGuard v3.0)')}</span>
                </div>
                {securityEvents.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const text = securityEvents
                        .map(ev => `[${ev.timestamp}] [${ev.status}] ${ev.sourceIp} — ${ev.detail}`)
                        .join('\n');
                      navigator.clipboard?.writeText(text);
                      setCopiedAudit(true);
                      setTimeout(() => setCopiedAudit(false), 1800);
                    }}
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${inputBg}`}
                    aria-label={L('감사 로그 복사', 'Copy Audit Feed')}
                    title={L('감사 로그 복사', 'Copy Audit Feed')}
                  >
                    {copiedAudit ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedAudit ? L('복사됨', 'Copied') : L('복사', 'Copy')}</span>
                  </button>
                )}
              </div>
              {securityEvents.length === 0 ? (
                <div className={mutedText}>
                  {L('아직 보안 감사 이벤트가 없습니다. 위 테스트 버튼 또는 관제 명령을 실행해 주세요.', 'No security audit events yet. Dispatch a fleet command or run a verification test above.')}
                </div>
              ) : (
                securityEvents.map(ev => (
                  <div key={ev.id} className="flex items-center justify-between gap-2 tabular-nums">
                    <span className={ev.status === 'OK' ? 'text-emerald-500 truncate' : 'text-rose-500 truncate'}>
                      [{ev.timestamp}] [{ev.status}] {ev.sourceIp} — {ev.detail}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
