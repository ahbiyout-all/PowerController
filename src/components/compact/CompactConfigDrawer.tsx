import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Eye } from 'lucide-react';
import { COMPACT_DESIGN_OPTIONS, type CompactWidgetDesign } from './CompactWidgetShared';

export interface CompactConfigDrawerProps {
  open: boolean;
  lightDrawer: boolean;
  lang: 'ko' | 'en';
  widgetDesign: CompactWidgetDesign;
  setWidgetDesign: (design: CompactWidgetDesign) => void;
  widgetWidth: number;
  setWidgetWidth: (w: number) => void;
  clockFontSize: number;
  setClockFontSize: (s: number) => void;
  timerFontSize: number;
  setTimerFontSize: (s: number) => void;
  widgetOpacity: number;
  handleWidgetOpacityChange: (op: number) => void;
  showCurrentTimeCompact: boolean;
  handleShowCurrentTimeCompactChange: (show: boolean) => void;
}

export const CompactConfigDrawer: React.FC<CompactConfigDrawerProps> = ({
  open,
  lightDrawer,
  lang,
  widgetDesign,
  setWidgetDesign,
  widgetWidth,
  setWidgetWidth,
  clockFontSize,
  setClockFontSize,
  timerFontSize,
  setTimerFontSize,
  widgetOpacity,
  handleWidgetOpacityChange,
  showCurrentTimeCompact,
  handleShowCurrentTimeCompactChange,
}) => {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="region"
          aria-label={lang === 'en' ? 'Widget configuration' : '위젯 설정'}
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          className={`border-t p-3 text-[13.5px] space-y-2.5 overflow-hidden ${
            lightDrawer
              ? 'border-black/10 bg-black/5 text-slate-800'
              : 'border-gray-500/15 bg-black/40 text-gray-200'
          }`}
        >
          {/* Design Style Selector */}
          <div>
            <span className={`block font-bold mb-1 ${lightDrawer ? 'text-slate-600' : 'text-gray-400'}`}>
              {lang === 'en' ? 'Widget Design' : '창 디자인 스타일'}
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {COMPACT_DESIGN_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = widgetDesign === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setWidgetDesign(opt.id)}
                    className={`py-1 rounded text-center font-bold flex flex-col items-center gap-0.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-blue-600 text-white shadow'
                        : lightDrawer
                        ? 'bg-white/80 hover:bg-white text-slate-700 border border-black/10'
                        : 'bg-gray-800/80 hover:bg-gray-700 text-gray-400'
                    }`}
                  >
                    <Icon className="w-3 h-3" />
                    <span className="text-[11px] truncate max-w-full px-0.5">
                      {lang === 'en' ? opt.labelEn : opt.labelKo}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Window Width Slider */}
          <div>
            <div
              className={`flex items-center justify-between font-medium mb-1 ${
                lightDrawer ? 'text-slate-700' : 'text-gray-400'
              }`}
            >
              <span>{lang === 'en' ? 'Window Width' : '상단창 가로 크기'}</span>
              <span className={`font-mono font-bold ${lightDrawer ? 'text-blue-700' : 'text-blue-400'}`}>
                {widgetWidth}px
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className={`text-[13.5px] ${lightDrawer ? 'text-slate-500' : 'text-gray-500'}`}>260</span>
              <input
                type="range"
                aria-label={lang === 'en' ? 'Widget width' : '상단창 가로 크기'}
                min={260}
                max={440}
                step={10}
                value={widgetWidth}
                onChange={(e) => {
                  const v = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(v)) setWidgetWidth(v);
                }}
                className={`flex-1 h-1 rounded-lg appearance-none cursor-pointer accent-blue-500 ${
                  lightDrawer ? 'bg-slate-300' : 'bg-gray-700'
                }`}
              />
              <span className={`text-[13.5px] ${lightDrawer ? 'text-slate-500' : 'text-gray-500'}`}>440</span>
            </div>
          </div>

          {/* Clock & Timer Font Size Sliders */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <div
                className={`flex items-center justify-between font-medium mb-1 ${
                  lightDrawer ? 'text-slate-700' : 'text-gray-400'
                }`}
              >
                <span>{lang === 'en' ? 'Clock Size' : '시계 크기'}</span>
                <span className={`font-mono font-bold ${lightDrawer ? 'text-blue-700' : 'text-blue-400'}`}>
                  {clockFontSize}px
                </span>
              </div>
              <input
                type="range"
                aria-label={lang === 'en' ? 'Clock font size' : '시계 크기'}
                min={8}
                max={28}
                step={1}
                value={clockFontSize}
                onChange={(e) => {
                  const v = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(v)) setClockFontSize(v);
                }}
                className={`w-full h-1 rounded-lg appearance-none cursor-pointer accent-blue-500 ${
                  lightDrawer ? 'bg-slate-300' : 'bg-gray-700'
                }`}
              />
            </div>
            <div>
              <div
                className={`flex items-center justify-between font-medium mb-1 ${
                  lightDrawer ? 'text-slate-700' : 'text-gray-400'
                }`}
              >
                <span>{lang === 'en' ? 'Timer Size' : '타이머 크기'}</span>
                <span className={`font-mono font-bold ${lightDrawer ? 'text-blue-700' : 'text-blue-400'}`}>
                  {timerFontSize}px
                </span>
              </div>
              <input
                type="range"
                aria-label={lang === 'en' ? 'Timer font size' : '타이머 크기'}
                min={16}
                max={38}
                step={1}
                value={timerFontSize}
                onChange={(e) => {
                  const v = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(v)) setTimerFontSize(v);
                }}
                className={`w-full h-1 rounded-lg appearance-none cursor-pointer accent-blue-500 ${
                  lightDrawer ? 'bg-slate-300' : 'bg-gray-700'
                }`}
              />
            </div>
          </div>

          {/* Opacity & Current Time Toggle */}
          <div
            className={`flex items-center justify-between pt-1 border-t ${
              lightDrawer ? 'border-black/10' : 'border-gray-700/50'
            }`}
          >
            <div className={`flex items-center gap-1.5 ${lightDrawer ? 'text-slate-700' : 'text-gray-400'}`}>
              <Eye className="w-3 h-3 text-blue-500" />
              <span>{widgetOpacity}%</span>
              <input
                type="range"
                aria-label={lang === 'en' ? 'Widget opacity' : '위젯 투명도'}
                min={20}
                max={100}
                step={5}
                value={widgetOpacity}
                onChange={(e) => {
                  const v = Number.parseInt(e.target.value, 10);
                  if (Number.isFinite(v)) handleWidgetOpacityChange(v);
                }}
                className={`w-16 h-1 rounded-lg appearance-none cursor-pointer accent-blue-500 ${
                  lightDrawer ? 'bg-slate-300' : 'bg-gray-700'
                }`}
              />
            </div>

            <label
              className={`flex items-center gap-1.5 cursor-pointer ${
                lightDrawer ? 'text-slate-700' : 'text-gray-300'
              }`}
            >
              <input
                type="checkbox"
                checked={showCurrentTimeCompact}
                onChange={(e) => handleShowCurrentTimeCompactChange(e.target.checked)}
                className="rounded accent-blue-500"
              />
              <span>{lang === 'en' ? 'Show Clock' : '시계 표시'}</span>
            </label>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
