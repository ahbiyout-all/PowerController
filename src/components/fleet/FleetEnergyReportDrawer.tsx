import React, { useMemo, useState } from 'react';
import { Download, Leaf, X } from 'lucide-react';
import {
  buildEnergyReportCsv,
  DEFAULT_ENERGY_INPUT,
  estimateEnergySavings,
} from '../../utils/energyReport';

export interface FleetEnergyReportDrawerProps {
  L: (ko: string, en: string) => string;
  hostCount: number;
  cardSurface: string;
  inputSurface: string;
  subtleBtn: string;
  subText: string;
  dividerBorder: string;
  onClose: () => void;
}

export const FleetEnergyReportDrawer: React.FC<FleetEnergyReportDrawerProps> = ({
  L,
  hostCount,
  cardSurface,
  inputSurface,
  subtleBtn,
  subText,
  dividerBorder,
  onClose,
}) => {
  const [avgActiveWatts, setAvgActiveWatts] = useState(DEFAULT_ENERGY_INPUT.avgActiveWatts);
  const [avgStandbyWatts, setAvgStandbyWatts] = useState(DEFAULT_ENERGY_INPUT.avgStandbyWatts);
  const [savedHoursPerDay, setSavedHoursPerDay] = useState(DEFAULT_ENERGY_INPUT.savedHoursPerDay);
  const [operatingDaysPerMonth, setOperatingDaysPerMonth] = useState(
    DEFAULT_ENERGY_INPUT.operatingDaysPerMonth
  );
  const [electricityRate, setElectricityRate] = useState(
    DEFAULT_ENERGY_INPUT.electricityRateKrwPerKwh
  );

  const report = useMemo(
    () =>
      estimateEnergySavings({
        hostCount: Math.max(0, hostCount),
        avgActiveWatts,
        avgStandbyWatts,
        savedHoursPerDay,
        operatingDaysPerMonth,
        electricityRateKrwPerKwh: electricityRate,
      }),
    [avgActiveWatts, avgStandbyWatts, electricityRate, hostCount, operatingDaysPerMonth, savedHoursPerDay]
  );

  const handleDownloadCsv = () => {
    const csv = buildEnergyReportCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `powercontroller_energy_report_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={`border rounded-lg p-3 space-y-2.5 text-[11px] ${cardSurface}`}>
      <div className={`flex items-center justify-between pb-2 border-b ${dividerBorder}`}>
        <div className="font-bold flex items-center gap-1.5">
          <Leaf className="w-3.5 h-3.5 text-emerald-500" />
          <span>{L('예상 절전량 · 전기요금 절감 리포트', 'Estimated Power & Cost Savings Report')}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleDownloadCsv}
            className={`px-2 py-0.5 rounded border font-semibold inline-flex items-center gap-1 cursor-pointer ${subtleBtn}`}
          >
            <Download className="w-3 h-3 text-emerald-500" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label={L('리포트 닫기', 'Close report')}
            className={`p-1 rounded border cursor-pointer ${subtleBtn}`}
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <label className="space-y-1">
          <span className={`block text-[10px] font-semibold ${subText}`}>
            {L('평균 소비전력 (W)', 'Avg Power (W)')}
          </span>
          <input
            type="number"
            min={5}
            max={1500}
            value={avgActiveWatts}
            onChange={e => setAvgActiveWatts(Number(e.target.value) || 0)}
            className={`w-full border rounded px-2 py-1 font-mono tabular-nums ${inputSurface}`}
          />
        </label>
        <label className="space-y-1">
          <span className={`block text-[10px] font-semibold ${subText}`}>
            {L('대기전력 (W)', 'Standby (W)')}
          </span>
          <input
            type="number"
            min={0}
            max={100}
            step={0.5}
            value={avgStandbyWatts}
            onChange={e => setAvgStandbyWatts(Math.max(0, Number(e.target.value) || 0))}
            className={`w-full border rounded px-2 py-1 font-mono tabular-nums ${inputSurface}`}
          />
        </label>
        <label className="space-y-1">
          <span className={`block text-[10px] font-semibold ${subText}`}>
            {L('일일 절전 시간 (h)', 'Saved Hrs/Day')}
          </span>
          <input
            type="number"
            min={0}
            max={24}
            step={0.5}
            value={savedHoursPerDay}
            onChange={e => setSavedHoursPerDay(Number(e.target.value) || 0)}
            className={`w-full border rounded px-2 py-1 font-mono tabular-nums ${inputSurface}`}
          />
        </label>
        <label className="space-y-1">
          <span className={`block text-[10px] font-semibold ${subText}`}>
            {L('월 운영일 (일)', 'Days/Month')}
          </span>
          <input
            type="number"
            min={1}
            max={31}
            value={operatingDaysPerMonth}
            onChange={e => setOperatingDaysPerMonth(Number(e.target.value) || 1)}
            className={`w-full border rounded px-2 py-1 font-mono tabular-nums ${inputSurface}`}
          />
        </label>
        <label className="space-y-1">
          <span className={`block text-[10px] font-semibold ${subText}`}>
            {L('전기요금 (원/kWh)', 'Rate (KRW/kWh)')}
          </span>
          <input
            type="number"
            min={10}
            max={2000}
            value={electricityRate}
            onChange={e => setElectricityRate(Number(e.target.value) || 10)}
            className={`w-full border rounded px-2 py-1 font-mono tabular-nums ${inputSurface}`}
          />
        </label>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono tabular-nums">
        <div className={`border rounded p-2 ${dividerBorder}`}>
          <div className={`text-[10px] font-sans ${subText}`}>{L('기준 대수', 'PC Count')}</div>
          <div className="text-sm font-bold">{report.assumptions.hostCount}대</div>
        </div>
        <div className={`border rounded p-2 ${dividerBorder}`}>
          <div className={`text-[10px] font-sans ${subText}`}>{L('월 절전량', 'Monthly kWh')}</div>
          <div className="text-sm font-bold text-emerald-500">{report.monthlySavedKwh.toLocaleString()} kWh</div>
        </div>
        <div className={`border rounded p-2 ${dividerBorder}`}>
          <div className={`text-[10px] font-sans ${subText}`}>{L('연간 예상 절감액', 'Yearly Savings')}</div>
          <div className="text-sm font-bold text-blue-500">
            ₩{report.yearlySavedKrw.toLocaleString()}
          </div>
        </div>
        <div className={`border rounded p-2 ${dividerBorder}`}>
          <div className={`text-[10px] font-sans ${subText}`}>{L('연간 CO₂ 저감', 'CO₂ Reduction')}</div>
          <div className="text-sm font-bold text-teal-500">{report.yearlyCo2Kg.toLocaleString()} kg</div>
        </div>
      </div>

      {hostCount === 0 && (
        <p className="text-[10.5px] text-amber-500 font-medium">
          {L(
            '등록된 PC가 0대여서 절감량이 0으로 표시됩니다. 먼저 PC를 등록하거나 스캔하세요.',
            'No PCs registered yet (showing 0 savings). Register or scan PCs first.'
          )}
        </p>
      )}

      <p className={`text-[10px] ${subText}`}>
        {L(
          `※ 등록된 PC 대수와 입력한 평균 소비전력(대기전력 ${avgStandbyWatts}W 가정) 기반 추정치이며 실제 계측값과 다를 수 있습니다.`,
          `Note: Estimate based on registered PC count and average wattage (${avgStandbyWatts}W standby assumed), not a metered reading.`
        )}
      </p>
    </div>
  );
};
