import React from 'react';
import { Download, ExternalLink } from 'lucide-react';
import {
  APP_VERSION,
  COMPANY_NAME_EN,
  COMPANY_NAME_KO,
  COMPANY_URL,
  COPYRIGHT_OWNER,
  DEVELOPER_NAME,
  GITHUB_PROFILE_URL,
  OFFICIAL_BLOG_URL,
} from '../../types';

export interface DesktopSettingsInfoSectionsProps {
  L: (ko: string, en: string) => string;
  isEn: boolean;
  isLight: boolean;
  panelBg: string;
  primaryText: string;
  secondaryText: string;
  inputFieldBg: string;
  subtleBtnBg: string;
  subtleDivider: string;
  powerSavingToggle: boolean;
  onPowerSavingToggle: (val: boolean) => void;
  idleLockEnabled: boolean;
  onIdleLockToggle: (val: boolean) => void;
  idleLockMinutes: number;
  onIdleLockMinutesChange: (mins: number) => void;
  autoCheckUpdates: boolean;
  onAutoCheckUpdatesChange: (enabled: boolean) => void;
  skippedUpdateVersion: string;
  onClearSkippedUpdate?: () => void;
  onOpenUpdateModal: () => void;
}

export const DesktopSettingsInfoSections: React.FC<DesktopSettingsInfoSectionsProps> = ({
  L,
  isEn,
  isLight,
  panelBg,
  primaryText,
  secondaryText,
  inputFieldBg,
  subtleBtnBg,
  subtleDivider,
  powerSavingToggle,
  onPowerSavingToggle,
  idleLockEnabled,
  onIdleLockToggle,
  idleLockMinutes,
  onIdleLockMinutesChange,
  autoCheckUpdates,
  onAutoCheckUpdatesChange,
  skippedUpdateVersion,
  onClearSkippedUpdate,
  onOpenUpdateModal,
}) => {
  return (
    <>
      {/* 5. Smart Power Saving Mode */}
      <div className={`${panelBg} p-3 rounded space-y-2 border`}>
        <div className="flex items-center justify-between">
          <span className={`font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
            {L('5. 스마트 절전 모드 (배터리 20% 이하 감지)', '5. Smart Eco Mode (<20% Battery Auto Dim)')}
          </span>
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={powerSavingToggle}
              onChange={(e) => onPowerSavingToggle(e.target.checked)}
              className="sr-only peer"
            />
            <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-emerald-600"></div>
          </label>
        </div>
        <div className={`text-[11px] leading-relaxed ${secondaryText}`}>
          {L(
            '배터리 잔량이 20% 이하로 떨어지면 플로팅 위젯의 투명도를 자동으로 낮춥니다 (모니터 하드웨어 밝기는 변경하지 않습니다).',
            'Automatically lowers floating widget opacity when battery drops below 20% (does not change OS monitor brightness).'
          )}
        </div>
      </div>

      {/* 6. Auto-Lock Desktop Session on Idle */}
      <div className={`${panelBg} p-3 rounded space-y-2 border`}>
        <div className="flex items-center justify-between">
          <span className={`font-bold ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
            {L('6. 타이머 가동 중 자동 화면 잠금 (Auto-Lock)', '6. Auto-Lock Desktop Session on Idle')}
          </span>
          <label className="flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={idleLockEnabled}
              onChange={(e) => onIdleLockToggle(e.target.checked)}
              className="sr-only peer"
            />
            <div className="relative w-7 h-4 bg-gray-700 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-blue-600"></div>
          </label>
        </div>
        <div className={`text-[11px] leading-relaxed ${secondaryText}`}>
          {L(
            '타이머 가동 중 지정된 시간 동안 입력이 없으면 Windows 세션을 자동으로 잠급니다(Win + L). 실제 OS 화면 잠금은 Windows 데스크톱 앱(PowerController.exe)에서만 동작합니다.',
            'Automatically locks the Windows session (Win + L) after idle timeout while a timer is active. Real OS locking requires the Windows desktop app (PowerController.exe).'
          )}
        </div>
        <div className={`flex items-center justify-between gap-2 pt-1 border-t ${subtleDivider}`}>
          <span className={`text-xs ${secondaryText}`}>{L('유휴 감지 시간:', 'Idle Timeout:')}</span>
          <select
            value={idleLockMinutes}
            onChange={(e) => onIdleLockMinutesChange(parseInt(e.target.value, 10))}
            disabled={!idleLockEnabled}
            className={`text-xs font-semibold rounded px-2.5 py-1 border cursor-pointer ${inputFieldBg} ${
              !idleLockEnabled ? 'opacity-50 cursor-not-allowed' : ''
            }`}
          >
            <option value="1">{L('1분 (1 min)', '1 min')}</option>
            <option value="2">{L('2분 (2 mins)', '2 mins')}</option>
            <option value="3">{L('3분 (3 mins)', '3 mins')}</option>
            <option value="5">{L('5분 (5 mins - 기본)', '5 mins (Default)')}</option>
            <option value="10">{L('10분 (10 mins)', '10 mins')}</option>
            <option value="15">{L('15분 (15 mins)', '15 mins')}</option>
            <option value="30">{L('30분 (30 mins)', '30 mins')}</option>
          </select>
        </div>
      </div>

      {/* 7. Real-time Update Section */}
      <div className={`p-3 rounded space-y-2 border ${panelBg}`}>
        <div className="flex items-center justify-between">
          <span className={`font-bold flex items-center gap-1.5 ${isLight ? 'text-blue-700' : 'text-blue-300'}`}>
            <Download className="w-3.5 h-3.5" />
            <span>{L('7. GitHub 실시간 업데이트 & 버전 정보', '7. GitHub Live Updates & Version Info')}</span>
          </span>
          <span className={`font-mono tabular-nums font-bold ${isLight ? 'text-blue-700' : 'text-blue-400'}`}>
            v{APP_VERSION}
          </span>
        </div>
        <label className="flex items-center justify-between gap-2 cursor-pointer">
          <span className={secondaryText}>
            {L(
              '자동 업데이트 확인 (새 버전 감지 시 사용자 확인 후 셀프 업데이트)',
              'Auto-check updates on startup (asks user confirmation before updating)'
            )}
          </span>
          <input
            type="checkbox"
            checked={autoCheckUpdates}
            onChange={(e) => onAutoCheckUpdatesChange(e.target.checked)}
            className="rounded cursor-pointer shrink-0"
          />
        </label>
        {skippedUpdateVersion && onClearSkippedUpdate && (
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className={secondaryText}>
              {L(`건너뛴 버전: ${skippedUpdateVersion}`, `Skipped version: ${skippedUpdateVersion}`)}
            </span>
            <button
              type="button"
              onClick={onClearSkippedUpdate}
              className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold cursor-pointer ${subtleBtnBg}`}
            >
              {L('초기화', 'Reset')}
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={onOpenUpdateModal}
          className="w-full py-2 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded transition-colors flex items-center justify-center gap-2 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{L('업데이트 확인 및 릴리스 노트 열기', 'Check for Updates & Open Release Notes')}</span>
        </button>
      </div>

      {/* 8. Developer & Official Channels */}
      <div className={`p-3 rounded space-y-1.5 border ${panelBg}`}>
        <div className={`flex items-center justify-between pb-1 border-b ${subtleDivider}`}>
          <span className={`font-bold ${primaryText}`}>
            {L('8. 제작자 및 공식 채널 안내', '8. Developer & Official Channels')}
          </span>
          <span className={`font-semibold ${primaryText}`}>{DEVELOPER_NAME}</span>
        </div>
        <div className="space-y-1 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <span className={secondaryText}>{L('개발자 / 저작권:', 'Developer / Copyright:')}</span>
            <span className={`font-semibold ${primaryText}`}>
              {DEVELOPER_NAME} / {COPYRIGHT_OWNER}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className={secondaryText}>{L('소속회사:', 'Company:')}</span>
            <span className={`font-semibold ${primaryText}`}>
              {isEn ? `${COMPANY_NAME_EN} (${COMPANY_NAME_KO})` : COMPANY_NAME_KO}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className={secondaryText}>{L('GitHub 저장소:', 'GitHub Repository:')}</span>
            <a
              href={GITHUB_PROFILE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1 hover:underline font-mono ${
                isLight ? 'text-blue-700' : 'text-blue-400'
              }`}
            >
              <span>{GITHUB_PROFILE_URL}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className={secondaryText}>{L('공식 구글 블로그:', 'Official Google Blog:')}</span>
            <a
              href={OFFICIAL_BLOG_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1 hover:underline font-mono ${
                isLight ? 'text-blue-700' : 'text-blue-400'
              }`}
            >
              <span>{OFFICIAL_BLOG_URL}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className={secondaryText}>{L('소속:', 'Affiliation:')}</span>
            <a
              href={COMPANY_URL}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1 hover:underline font-mono ${
                isLight ? 'text-blue-700' : 'text-blue-400'
              }`}
            >
              <span>{COMPANY_URL}</span>
              <ExternalLink className="w-3 h-3 shrink-0" />
            </a>
          </div>
        </div>
      </div>
    </>
  );
};
