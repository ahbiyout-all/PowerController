import React, { useEffect, useRef, useState } from 'react';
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
  Terminal,
  X,
} from 'lucide-react';
import {
  LicenseInfo,
  ReplayGuardStats,
  SecurityAuditEvent,
  ThemeType,
} from '../types';
import { AppLang } from '../utils/i18n';
import { isCppWebView2Runtime } from '../utils/cppWebViewBridge';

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
  onResetToTrial: () => void;
  onSiteSecretChange: (
    nextSecret: string
  ) => Promise<{ ok: boolean; message: string } | void> | { ok: boolean; message: string } | void;
  onRecordAuditEvent: (evt: SecurityAuditEvent) => void;
  runtimeModeLabel: string;
  masterKeyRequired?: boolean;
  masterRecoveryKey?: string;
  onMasterRecoveryKeyChange?: (val: string) => void;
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
  onResetToTrial,
  onSiteSecretChange,
  runtimeModeLabel,
  masterKeyRequired = false,
  masterRecoveryKey = '',
  onMasterRecoveryKeyChange,
}) => {
  const isEn = lang === 'en';
  const L = (ko: string, en: string) => (isEn ? en : ko);
  const isLight = theme === 'white' || theme === 'beige';

  const [keyInput, setKeyInput] = useState(licenseInfo.licenseKey || '');
  const [secretInput, setSecretInput] = useState(siteSecret);
  const [showSecret, setShowSecret] = useState(false);
  const [showAdvancedSecurity, setShowAdvancedSecurity] = useState(false);
  const [confirmResetArmed, setConfirmResetArmed] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedHwid, setCopiedHwid] = useState(false);
  const [copiedAudit, setCopiedAudit] = useState(false);
  const copiedHwidTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copiedAuditTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copiedHwidTimerRef.current) clearTimeout(copiedHwidTimerRef.current);
      if (copiedAuditTimerRef.current) clearTimeout(copiedAuditTimerRef.current);
    };
  }, []);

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
      setShowAdvancedSecurity(false);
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
      if (copiedHwidTimerRef.current) clearTimeout(copiedHwidTimerRef.current);
      copiedHwidTimerRef.current = setTimeout(() => {
        setCopiedHwid(false);
        copiedHwidTimerRef.current = null;
      }, 1600);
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

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={L('라이선스 & 보안 설정', 'License & Security Settings')}
        className={`w-full max-w-[720px] rounded-xl border shadow-2xl flex flex-col max-h-[92vh] overflow-hidden ${surfaceBg}`}
      >
        {/* Modal Header */}
        <div className={`px-5 py-3.5 border-b flex items-center justify-between gap-3 ${cardBg}`}>
          <div className="min-w-0">
            <div className="flex items-center gap-2 font-bold text-sm">
              <KeyRound className="w-4 h-4 text-blue-500 shrink-0" />
              <span className="truncate">
                {L('PowerController · 라이선스 & 보안 설정', 'PowerController · License & Security')}
              </span>
            </div>
            <div className={`text-[11px] font-mono tabular-nums mt-0.5 truncate ${mutedText}`}>
              {runtimeModeLabel} · Ed25519 (PCR4) / Legacy PCR3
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
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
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
                {L('가상 어댑터(WSL/VPN)를 제외한 물리 하드웨어 기준', 'Physical hardware fingerprint (virtual adapters excluded)')}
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

          {/* License Key Activation */}
          <div className={`border rounded-lg p-4 space-y-3 ${cardBg}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="font-bold flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-blue-500" />
                <span>{L('상용 라이선스 키 인증 (PCR4 Ed25519 권장)', 'Commercial License Key Activation (PCR4 Ed25519)')}</span>
              </div>
              <span className={`text-[11px] ${mutedText}`}>
                {L('발급받은 정식 키를 입력하세요', 'Enter your issued license key')}
              </span>
            </div>
            <p className={`text-[11px] leading-relaxed rounded border px-2.5 py-2 ${isLight ? 'bg-blue-50 border-blue-200 text-blue-900' : 'bg-blue-950/30 border-blue-500/30 text-blue-200/90'}`}>
              {L(
                'PCR4 키는 공개키(POWERCONTROLLER_LICENSE_PUBLIC_KEY)로만 검증하는 Ed25519 비대칭 서명 방식이라 비밀키 배포 없이 안전합니다. 기존 PCR3 공유키 방식도 하위 호환됩니다.',
                'PCR4 keys use asymmetric Ed25519 public-key verification (POWERCONTROLLER_LICENSE_PUBLIC_KEY) without distributing signing secrets. Legacy PCR3 keys remain supported.'
              )}
              {isCppWebView2Runtime() && (
                <span className="block mt-1 font-semibold text-amber-500">
                  {L(
                    '참고: 현재 독립 실행형 C++20 데스크톱 앱은 PCR3 키만 검증하며, PCR4 (Ed25519) 키는 Express 서버 모드에서 검증됩니다.',
                    'Note: Standalone C++20 desktop mode verifies PCR3 keys only; PCR4 (Ed25519) keys are verified in Express server mode.'
                  )}
                </span>
              )}
            </p>

            <form onSubmit={handleActivate} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={keyInput}
                onChange={e => setKeyInput(e.target.value)}
                placeholder="PCR4-PRO-50-20271231-PC30...-ED25519SIG"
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

          {/* Collapsible Advanced Security & Diagnostics */}
          <div className={`border rounded-lg ${cardBg}`}>
            <button
              type="button"
              onClick={() => setShowAdvancedSecurity(v => !v)}
              className="w-full px-4 py-3 flex items-center justify-between gap-2 font-bold cursor-pointer hover:opacity-85"
            >
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                <span>{L('고급 보안 설정 · 진단 (수동 시크릿 / ReplayGuard)', 'Advanced Security & Diagnostics')}</span>
              </span>
              <span className={`text-[11px] font-semibold ${mutedText}`}>
                {showAdvancedSecurity ? L('접기', 'Hide') : L('펼치기', 'Expand')}
              </span>
            </button>

            {showAdvancedSecurity && (
              <div className="px-4 pb-4 pt-1 border-t border-gray-500/15 space-y-3">
                <p className={`text-[11px] ${mutedText}`}>
                  {L(
                    '일반 환경에서는 ECDH P-256 + 4자리 SAS 자동 페어링을 권장합니다. 수동 공유 비밀키가 필요한 폐쇄망에서만 아래 값을 변경하세요.',
                    'ECDH P-256 + 4-digit SAS pairing is recommended for normal deployments. Only change the shared secret below for air-gapped manual setups.'
                  )}
                </p>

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
                {!isCppWebView2Runtime() && masterKeyRequired && onMasterRecoveryKeyChange && (
                  <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                    <label className="text-[11px] font-semibold text-amber-500 shrink-0">
                      {L('관리자 확인 키 (필수):', 'Operator Key (Required):')}
                    </label>
                    <input
                      type="password"
                      aria-label={L('관리자 확인 키', 'Operator confirm key')}
                      value={masterRecoveryKey}
                      onChange={e => onMasterRecoveryKeyChange(e.target.value)}
                      placeholder={L('POWERCONTROLLER_MASTER_KEY 입력', 'Enter POWERCONTROLLER_MASTER_KEY')}
                      className={`flex-1 min-w-0 border rounded-md px-3 py-1.5 font-mono text-[11.5px] ${inputBg}`}
                    />
                  </div>
                )}

                <div className={`border rounded-md p-2.5 flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums text-[11px] ${inputBg}`}>
                  <span className="text-emerald-500 font-bold">OK: {replayStats.verifiedCount}</span>
                  <span className="text-rose-500 font-bold">Replays: {replayStats.blockedReplays}</span>
                  <span className="text-amber-500 font-bold">BadHMAC: {replayStats.blockedInvalidHmac}</span>
                  <span className={mutedText}>Nonce Cache: {replayStats.cachedNonces} · Skew: ±300s</span>
                </div>

                <div className={`border rounded-md p-2.5 font-mono text-[11px] max-h-36 overflow-y-auto space-y-1 ${inputBg}`}>
                  <div className={`flex items-center justify-between gap-1.5 pb-1 border-b border-gray-500/15 font-bold ${mutedText}`}>
                    <div className="flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5" />
                      <span>{L('로컬 보안 이벤트 스트림', 'Local Security Event Feed')}</span>
                    </div>
                    {securityEvents.length > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          const text = securityEvents
                            .map(ev => `[${ev.timestamp}] [${ev.status}] ${ev.sourceIp} — ${ev.detail}`)
                            .join('\n');
                          try {
                            if (!navigator.clipboard?.writeText) {
                              throw new Error('Clipboard API unavailable');
                            }
                            await navigator.clipboard.writeText(text);
                            setCopiedAudit(true);
                            if (copiedAuditTimerRef.current) clearTimeout(copiedAuditTimerRef.current);
                            copiedAuditTimerRef.current = setTimeout(() => {
                              setCopiedAudit(false);
                              copiedAuditTimerRef.current = null;
                            }, 1800);
                          } catch {
                            setCopiedAudit(false);
                            setFeedback({
                              ok: false,
                              text: L(
                                '클립보드 자동 복사가 차단되었습니다. 감사 로그를 직접 선택해 복사하세요.',
                                'Clipboard copy was blocked. Please select and copy the audit feed manually.'
                              ),
                            });
                          }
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
                      {L('아직 보안 이벤트가 없습니다.', 'No security events yet.')}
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
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
