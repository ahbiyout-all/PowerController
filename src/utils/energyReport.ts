export interface EnergyReportInput {
  hostCount: number;
  avgActiveWatts: number;
  avgStandbyWatts: number;
  savedHoursPerDay: number;
  operatingDaysPerMonth: number;
  electricityRateKrwPerKwh: number;
}

export interface EnergyReportResult {
  dailySavedKwh: number;
  monthlySavedKwh: number;
  yearlySavedKwh: number;
  monthlySavedKrw: number;
  yearlySavedKrw: number;
  yearlyCo2Kg: number;
  assumptions: EnergyReportInput;
}

export const DEFAULT_ENERGY_INPUT: EnergyReportInput = {
  hostCount: 30,
  avgActiveWatts: 95,
  avgStandbyWatts: 3,
  savedHoursPerDay: 12,
  operatingDaysPerMonth: 22,
  electricityRateKrwPerKwh: 150,
};

// South Korea standard grid emission factor approximation (kg CO2 / kWh)
const CO2_KG_PER_KWH = 0.4594;

export function estimateEnergySavings(raw: Partial<EnergyReportInput>): EnergyReportResult {
  const hostCount = Math.min(5000, Math.max(0, Math.round(raw.hostCount ?? DEFAULT_ENERGY_INPUT.hostCount)));
  const avgActiveWatts = Math.min(1500, Math.max(5, Number(raw.avgActiveWatts ?? DEFAULT_ENERGY_INPUT.avgActiveWatts)));
  const avgStandbyWatts = Math.min(avgActiveWatts, Math.max(0, Number(raw.avgStandbyWatts ?? DEFAULT_ENERGY_INPUT.avgStandbyWatts)));
  const savedHoursPerDay = Math.min(24, Math.max(0, Number(raw.savedHoursPerDay ?? DEFAULT_ENERGY_INPUT.savedHoursPerDay)));
  const operatingDaysPerMonth = Math.min(31, Math.max(1, Math.round(raw.operatingDaysPerMonth ?? DEFAULT_ENERGY_INPUT.operatingDaysPerMonth)));
  const electricityRateKrwPerKwh = Math.min(2000, Math.max(10, Number(raw.electricityRateKrwPerKwh ?? DEFAULT_ENERGY_INPUT.electricityRateKrwPerKwh)));

  const deltaKwPerHost = Math.max(0, (avgActiveWatts - avgStandbyWatts) / 1000);
  const dailySavedKwh = deltaKwPerHost * savedHoursPerDay * hostCount;
  const monthlySavedKwh = dailySavedKwh * operatingDaysPerMonth;
  const yearlySavedKwh = monthlySavedKwh * 12;
  const monthlySavedKrw = Math.round(monthlySavedKwh * electricityRateKrwPerKwh);
  const yearlySavedKrw = Math.round(yearlySavedKwh * electricityRateKrwPerKwh);
  const yearlyCo2Kg = yearlySavedKwh * CO2_KG_PER_KWH;

  return {
    dailySavedKwh: Number(dailySavedKwh.toFixed(2)),
    monthlySavedKwh: Number(monthlySavedKwh.toFixed(1)),
    yearlySavedKwh: Number(yearlySavedKwh.toFixed(1)),
    monthlySavedKrw,
    yearlySavedKrw,
    yearlyCo2Kg: Number(yearlyCo2Kg.toFixed(1)),
    assumptions: {
      hostCount,
      avgActiveWatts,
      avgStandbyWatts,
      savedHoursPerDay,
      operatingDaysPerMonth,
      electricityRateKrwPerKwh,
    },
  };
}

export function buildEnergyReportCsv(result: EnergyReportResult): string {
  const a = result.assumptions;
  const lines = [
    'metric,value,unit',
    `host_count,${a.hostCount},PCs`,
    `avg_active_watts,${a.avgActiveWatts},W`,
    `avg_standby_watts,${a.avgStandbyWatts},W`,
    `saved_hours_per_day,${a.savedHoursPerDay},hours`,
    `operating_days_per_month,${a.operatingDaysPerMonth},days`,
    `electricity_rate,${a.electricityRateKrwPerKwh},KRW/kWh`,
    `daily_saved_energy,${result.dailySavedKwh},kWh`,
    `monthly_saved_energy,${result.monthlySavedKwh},kWh`,
    `yearly_saved_energy,${result.yearlySavedKwh},kWh`,
    `monthly_saved_cost,${result.monthlySavedKrw},KRW`,
    `yearly_saved_cost,${result.yearlySavedKrw},KRW`,
    `yearly_co2_reduction,${result.yearlyCo2Kg},kgCO2`,
  ];
  return `\uFEFF${lines.join('\n')}`;
}
