import React, { useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { X } from 'lucide-react';
import type { AppLang } from '../utils/i18n';

export interface LicenseTermsModalProps {
  isOpen: boolean;
  onClose: () => void;
  lang: AppLang;
  onChangeLang: (lang: AppLang) => void;
  variant: 'desktop' | 'web';
  themeClasses?: {
    windowBg: string;
    border: string;
    text: string;
    logsInnerBg: string;
  };
}

const LICENSE_TEXT_EN = `[End User License Agreement & Open Source Notice]

Before installing and using this software (PowerController), please review and agree to the license terms and open-source software component disclosures below.

--------------------------------------------------
1. Software Standard License (MIT License)
--------------------------------------------------
Copyright (c) 2026 AhBiYout

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

--------------------------------------------------
2. Open Source Libraries & Native Engine Disclosures
--------------------------------------------------
PowerController v3.0 incorporates C++20 native modules and runtime components:

■ C++20 Win32 Host & WebView2 Runtime (Microsoft Edge WebView2)
  - Role: Hardware-accelerated native desktop frame, single-instance lock, and tray monitoring

■ NetV3Transport (Winsock2 TCP 9988, UDP 9985/9986)
  - Role: Encrypted LAN power command dispatch, Wake-on-LAN, and beacon discovery

■ CryptoV3 (SHA-256, HMAC-SHA256, ReplayGuard)
  - Role: Digital signature authentication, nonce anti-replay verification, and integrity checks

■ Hardware Telemetry Suite (Win32 GetSystemPowerStatus, PDH/GetSystemTimes, Win32 Run registry)
  - Role: Real-time CPU, memory, disk, and battery telemetry

By proceeding with the installation, you acknowledge and agree to the license agreement and third-party notices above.`;

const LICENSE_TEXT_KO = `[사용권 계약 및 오픈소스 라이선스 약관 고지]

본 프로그램(PowerController)을 설치하여 사용하기 전, 아래의 사용권 및 사용된 오픈소스 소프트웨어 구성 정보를 확인하고 동의해주시기 바랍니다.

--------------------------------------------------
1. 프로그램 표준 라이선스 (MIT License)
--------------------------------------------------
Copyright (c) 2026 AhBiYout

이 소프트웨어의 복제본과 관련된 문서 파일(이하 "소프트웨어")을 획득하는 모든 사람에게 소프트웨어를 제한 없이 사용할 수 있는 권한을 부여합니다. 여기에는 소프트웨어의 사본을 사용, 복제, 수정, 병합, 게시, 배포, 서브라이선스 부여 및/또는 판매할 수 있는 권한이 포함되며, 이를 위해 다음 조건을 충족해야 합니다:

상기 저작권 고시와 본 허용 고시가 소프트웨어의 모든 복제본 또는 상당 부분에 포함되어야 합니다.

소프트웨어는 "있는 그대로" 제공되며, 상품성, 특정 목적에의 적합성 및 비침해에 대한 보증을 포함하되 이에 국한되지 않고 명시적이거나 묵시적인 어떠한 보증도 제공하지 않습니다. 저작권자는 소프트웨어 사용과 관련하여 발생하는 어떠한 청구, 손해 또는 기타 책임에 대해 책임을 지지 않습니다.

--------------------------------------------------
2. 사용된 네이티브 엔진 및 런타임 구성
--------------------------------------------------
본 소프트웨어는 C++20 Win32 네이티브 프레임과 Microsoft Edge WebView2 기반 상용 v3.0 아키텍처로 구동됩니다:

■ Win32WebView2Host & System Tray Engine
  - 사용 목적: 윈도우 작업 표시줄 시스템 트레이 백그라운드 상주 및 퀵 메뉴 제어

■ NetV3Transport & Winsock2 Engine
  - 사용 목적: TCP 9988 원격 제어 및 UDP 9986 비콘/WOL 패킷 송수신

■ CryptoV3 & Hardware Telemetry
  - 사용 목적: HMAC-SHA256 서명 검증, 리플레이 방지 및 OS 전원/하드웨어 상태 계측

설치를 계속 진행하시면, 상위 라이선스 계약서와 고지사항에 동의하시는 것으로 간주됩니다.`;

export const LicenseTermsModal: React.FC<LicenseTermsModalProps> = ({
  isOpen,
  onClose,
  lang,
  onChangeLang,
  variant,
  themeClasses,
}) => {
  const isDesktop = variant === 'desktop';
  const dialogClass = isDesktop
    ? 'w-full max-w-[540px] rounded-lg border border-gray-700 bg-gray-900 shadow-2xl p-5 flex flex-col max-h-[90vh] text-slate-100'
    : `w-full max-w-[506px] rounded-lg border shadow-2xl p-5 flex flex-col max-h-[90vh] transition-colors duration-300 ${themeClasses?.windowBg ?? 'bg-gray-900'} ${themeClasses?.border ?? 'border-gray-700'}`;

  const bodyClass = isDesktop
    ? 'flex-1 overflow-y-auto my-4 p-3 rounded font-mono text-[12.5px] select-text leading-relaxed whitespace-pre-wrap bg-gray-950 text-gray-300 border border-gray-800 max-h-[60vh]'
    : `flex-1 overflow-y-auto my-4 p-3 rounded font-mono text-[13.5px] select-text leading-relaxed whitespace-pre-wrap ${themeClasses?.logsInnerBg ?? 'bg-gray-950'} ${themeClasses?.text ?? 'text-gray-300'}`;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className={`fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 ${
            isDesktop ? 'backdrop-blur-xs' : 'backdrop-blur-sm'
          }`}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={lang === 'en' ? 'License & Terms Agreement Notice' : '사용권 계약 및 오픈소스 라이선스 약관 고지'}
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            className={dialogClass}
          >
            <div
              className={`flex items-center justify-between pb-3 border-b ${
                isDesktop ? 'border-gray-800' : 'border-gray-500/10'
              }`}
            >
              <span
                className={`text-sm font-bold flex items-center gap-1.5 ${
                  isDesktop ? 'text-white' : (themeClasses?.text ?? 'text-white')
                }`}
              >
                {lang === 'en'
                  ? 'License & Terms Agreement Notice'
                  : '사용권 계약 및 오픈소스 라이선스 약관 고지'}
              </span>
              <div className="flex items-center gap-2">
                <div
                  className={`flex items-center rounded p-0.5 border text-xs ${
                    isDesktop
                      ? 'bg-gray-800 border-gray-700'
                      : 'bg-gray-800/80 border-gray-700/50'
                  }`}
                >
                  <button
                    onClick={() => onChangeLang('ko')}
                    className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                      lang === 'ko'
                        ? 'bg-blue-600 text-white font-bold'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    한국어 (KO)
                  </button>
                  <button
                    onClick={() => onChangeLang('en')}
                    className={`px-2 py-0.5 rounded cursor-pointer transition-colors ${
                      lang === 'en'
                        ? 'bg-blue-600 text-white font-bold'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    English (EN)
                  </button>
                </div>
                <button
                  type="button"
                  aria-label={lang === 'en' ? 'Close' : '닫기'}
                  onClick={onClose}
                  className={`p-1 hover:bg-white/10 text-gray-400 hover:text-white cursor-pointer ${
                    isDesktop ? 'rounded' : 'rounded-full'
                  }`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className={bodyClass}>
              {lang === 'en' ? LICENSE_TEXT_EN : LICENSE_TEXT_KO}
            </div>

            {isDesktop ? (
              <div className="pt-3 border-t border-gray-800 flex justify-end">
                <button
                  onClick={onClose}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
                >
                  {lang === 'ko' ? '확인 (닫기)' : 'Close'}
                </button>
              </div>
            ) : (
              <>
                <div className="text-center text-[13.5px] text-rose-400 font-bold mb-3">
                  {lang === 'en'
                    ? 'Active timer has been stopped due to license viewing.'
                    : '고지서 열람으로 인해 가동 중이던 타이머가 즉시 정지되었습니다.'}
                </div>
                <button
                  onClick={onClose}
                  className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white rounded font-bold text-[13.5px] cursor-pointer transition-colors"
                >
                  {lang === 'en' ? 'OK' : '확인'}
                </button>
              </>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
