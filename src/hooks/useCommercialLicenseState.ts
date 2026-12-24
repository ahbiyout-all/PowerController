import { useEffect, useState } from 'react';
import type { LicenseInfo } from '../types';
import {
  createTrialLicense,
  getOrCreateDeviceHwid,
  getSavedLicenseKey,
  issueDemoLicenseKeyRemote,
  loadSavedLicense,
  saveLicenseKey,
  verifyLicenseKeyRemote,
} from '../utils/licenseV3';
import {
  invokeCppHostRpc,
  isCppWebView2Runtime,
  postCppHostRpc,
} from '../utils/cppWebViewBridge';
import type { AppLang } from '../utils/i18n';

export interface UseCommercialLicenseStateParams {
  lang: AppLang;
  addLog: (msg: string) => void;
  triggerNotification: (message: string, type?: 'info' | 'error' | 'success') => void;
}

export function useCommercialLicenseState({
  lang,
  addLog,
  triggerNotification,
}: UseCommercialLicenseStateParams) {
  const [deviceHwid, setDeviceHwid] = useState<string>(() => getOrCreateDeviceHwid());
  const [licenseInfo, setLicenseInfo] = useState<LicenseInfo>(() => loadSavedLicense(getOrCreateDeviceHwid()));
  const [isCommercialLicenseOpen, setIsCommercialLicenseOpen] = useState<boolean>(false);

  useEffect(() => {
    if (isCppWebView2Runtime()) return;
    let cancelled = false;
    (async () => {
      const savedKey = getSavedLicenseKey();
      if (savedKey) {
        const verified = await verifyLicenseKeyRemote(savedKey, deviceHwid);
        if (!cancelled && verified.valid) {
          setLicenseInfo(verified);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [deviceHwid]);

  const handleActivateCommercialLicense = async (rawKey: string): Promise<{ ok: boolean; message: string }> => {
    const res = await verifyLicenseKeyRemote(rawKey, deviceHwid);
    if (!res.valid) {
      addLog(`[License v3.0] ${res.statusMessage}`);
      return { ok: false, message: res.statusMessage };
    }
    setLicenseInfo(res);
    saveLicenseKey(res.licenseKey);
    addLog(`[License v3.0] ${res.statusMessage}`);
    triggerNotification(
      lang === 'en'
        ? `Activated ${res.tier} License (${res.maxSeats === 0 ? 'Unlimited' : res.maxSeats} seats)`
        : `${res.tier} 상용 라이선스 인증 완료 (${res.maxSeats === 0 ? '무제한' : `${res.maxSeats}대`})`,
      'success'
    );
    return { ok: true, message: res.statusMessage };
  };

  const handleIssueDemoLicenseKey = async (
    tier: LicenseInfo['tier']
  ): Promise<{ ok: boolean; key?: string; message: string }> => {
    const res = await issueDemoLicenseKeyRemote(tier, deviceHwid);
    return { ok: res.ok, key: res.licenseKey, message: res.message };
  };

  const handleResetToTrialLicense = () => {
    const trial = createTrialLicense(deviceHwid);
    setLicenseInfo(trial);
    saveLicenseKey('');
    if (isCppWebView2Runtime()) {
      postCppHostRpc('reset_to_trial');
    }
    addLog('[License v3.0] Reset to Commercial Trial Edition (5 seats).');
  };

  const hydrateNativeLicense = async (isCancelled: () => boolean) => {
    const licResp = await invokeCppHostRpc<{
      id: string;
      ok: boolean;
      hwid?: string;
      tier?: string;
      max_seats?: number;
      expires_at?: string;
      license_key?: string;
      valid?: boolean;
      message?: string;
    }>('get_license_state');
    if (!isCancelled() && licResp?.ok && licResp.hwid) {
      setDeviceHwid(licResp.hwid);
      const tier =
        licResp.tier === 'ENTERPRISE' || licResp.tier === 'PRO' || licResp.tier === 'TRIAL'
          ? licResp.tier
          : 'TRIAL';
      setLicenseInfo({
        valid: Boolean(licResp.valid),
        tier,
        maxSeats:
          typeof licResp.max_seats === 'number'
            ? licResp.max_seats
            : tier === 'ENTERPRISE'
            ? 0
            : tier === 'PRO'
            ? 50
            : 5,
        expiresAt: licResp.expires_at || 'TRIAL',
        boundHwid: licResp.hwid,
        licenseKey: licResp.license_key || '',
        statusMessage: licResp.message || 'C++20 Native License Hydrated',
      });
    }
  };

  return {
    deviceHwid,
    licenseInfo,
    isCommercialLicenseOpen,
    setIsCommercialLicenseOpen,
    handleActivateCommercialLicense,
    handleIssueDemoLicenseKey,
    handleResetToTrialLicense,
    hydrateNativeLicense,
  };
}
