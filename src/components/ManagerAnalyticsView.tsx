import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertTriangle,
  Award,
  BarChart3,
  Clock,
  DollarSign,
  Download,
  FileSpreadsheet,
  Gauge,
  PackageSearch,
  ShieldAlert,
  SlidersHorizontal,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import type {
  DamageReport,
  Machine,
  MachineHistoryEntry,
  ManagerAnalyticsRates,
  ServiceSchedule,
  SparePart,
  TelemetryLog,
  UserRole,
} from '../types/cmms';
import {
  computeMttrMtbfMetrics,
  computeOeeMetrics,
  exportManagerExecutiveExcel,
  exportManagerExecutivePDF,
} from '../utils/exportReports';

interface ManagerAnalyticsViewProps {
  role: UserRole;
  machines: Machine[];
  telemetryLogs: TelemetryLog[];
  reports: DamageReport[];
  schedules: ServiceSchedule[];
  spareParts: SparePart[];
  histories: MachineHistoryEntry[];
}

const RATES_STORAGE_KEY = 'mm_manager_analytics_rates_v1';

const DEFAULT_RATES: ManagerAnalyticsRates = {
  downtimeCostPerHourIdr: 2500000,
  electricityCostPerKwhIdr: 1444,
  operatingHoursPerDay: 16,
};

function loadSavedRates(): ManagerAnalyticsRates {
  try {
    const raw = localStorage.getItem(RATES_STORAGE_KEY);
    if (!raw) return DEFAULT_RATES;
    const parsed = JSON.parse(raw) as Partial<ManagerAnalyticsRates>;
    return {
      downtimeCostPerHourIdr:
        typeof parsed.downtimeCostPerHourIdr === 'number' && parsed.downtimeCostPerHourIdr >= 0
          ? parsed.downtimeCostPerHourIdr
          : DEFAULT_RATES.downtimeCostPerHourIdr,
      electricityCostPerKwhIdr:
        typeof parsed.electricityCostPerKwhIdr === 'number' && parsed.electricityCostPerKwhIdr >= 0
          ? parsed.electricityCostPerKwhIdr
          : DEFAULT_RATES.electricityCostPerKwhIdr,
      operatingHoursPerDay:
        typeof parsed.operatingHoursPerDay === 'number' && parsed.operatingHoursPerDay >= 1
          ? Math.min(24, parsed.operatingHoursPerDay)
          : DEFAULT_RATES.operatingHoursPerDay,
    };
  } catch {
    return DEFAULT_RATES;
  }
}

export function ManagerAnalyticsView({
  role,
  machines,
  telemetryLogs,
  reports,
  schedules,
  spareParts,
  histories,
}: ManagerAnalyticsViewProps) {
  const [selectedDivision, setSelectedDivision] = useState<string>('all');
  const [rates, setRates] = useState<ManagerAnalyticsRates>(() => loadSavedRates());
  const [showRatesPanel, setShowRatesPanel] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(RATES_STORAGE_KEY, JSON.stringify(rates));
    } catch {
      // Ignore storage quota errors
    }
  }, [rates]);

  const divisions = useMemo(() => {
    const set = new Set<string>();
    machines.forEach((m) => set.add(m.division?.trim() || 'Divisi Umum'));
    return Array.from(set).sort();
  }, [machines]);

  const scopedMachines = useMemo(() => {
    if (selectedDivision === 'all') return machines;
    return machines.filter((m) => (m.division?.trim() || 'Divisi Umum') === selectedDivision);
  }, [machines, selectedDivision]);

  const scopedMachineIds = useMemo(() => new Set(scopedMachines.map((m) => m.id)), [scopedMachines]);

  const scopedHistories = useMemo(
    () => histories.filter((h) => scopedMachineIds.has(h.machineId)),
    [histories, scopedMachineIds]
  );

  const scopedReports = useMemo(
    () => reports.filter((r) => scopedMachineIds.has(r.machineId)),
    [reports, scopedMachineIds]
  );

  const scopedSchedules = useMemo(
    () => schedules.filter((s) => scopedMachineIds.has(s.machineId)),
    [schedules, scopedMachineIds]
  );

  const scopedTelemetry = useMemo(
    () => telemetryLogs.filter((t) => scopedMachineIds.has(t.machineId)),
    [telemetryLogs, scopedMachineIds]
  );

  const mttrMtbf = useMemo(
    () => computeMttrMtbfMetrics(scopedMachines, scopedReports),
    [scopedMachines, scopedReports]
  );

  const oeeMetrics = useMemo(
    () => computeOeeMetrics(scopedMachines, scopedHistories, scopedReports),
    [scopedMachines, scopedHistories, scopedReports]
  );

  // 1 & 2. Cost (TCO) & Downtime Production Loss Analysis + Bad Actors
  const costAndBadActors = useMemo(() => {
    let preventiveCost = 0;
    let correctiveCost = 0;
    const perMachine = new Map<
      string,
      {
        id: string;
        code: string;
        name: string;
        division: string;
        incidents: number;
        downtimeMinutes: number;
        maintCostIdr: number;
      }
    >();

    scopedMachines.forEach((m) => {
      perMachine.set(m.id, {
        id: m.id,
        code: m.code,
        name: m.name,
        division: m.division?.trim() || 'Divisi Umum',
        incidents: 0,
        downtimeMinutes: 0,
        maintCostIdr: 0,
      });
    });

    const loggedReportIds = new Set<string>();
    scopedHistories.forEach((h) => {
      if (h.id.startsWith('rep_')) {
        loggedReportIds.add(h.id.slice(4));
      }
      const cost = h.costIdr || 0;
      if (h.category === 'preventive' || h.category === 'calibration' || h.category === 'inspection') {
        preventiveCost += cost;
      } else {
        correctiveCost += cost;
      }
      const row = perMachine.get(h.machineId);
      if (row) {
        row.maintCostIdr += cost;
        row.downtimeMinutes += h.downtimeMinutes || 0;
        if (h.category === 'corrective') {
          row.incidents += 1;
        }
      }
    });

    scopedReports.forEach((r) => {
      const row = perMachine.get(r.machineId);
      if (!row) return;
      if (!loggedReportIds.has(r.id)) {
        row.incidents += 1;
        if (typeof r.repairMinutes === 'number' && r.repairMinutes > 0) {
          row.downtimeMinutes += r.repairMinutes;
        }
      }
    });

    const badActors = Array.from(perMachine.values())
      .map((item) => {
        const downtimeLossIdr = Math.round(
          (item.downtimeMinutes / 60) * rates.downtimeCostPerHourIdr
        );
        return {
          ...item,
          downtimeLossIdr,
          totalImpactIdr: item.maintCostIdr + downtimeLossIdr,
        };
      })
      .sort((a, b) => b.totalImpactIdr - a.totalImpactIdr || b.incidents - a.incidents);

    const totalMaintCostIdr = preventiveCost + correctiveCost;
    const totalDowntimeMinutes = badActors.reduce((s, x) => s + x.downtimeMinutes, 0);
    const totalDowntimeLossIdr = badActors.reduce((s, x) => s + x.downtimeLossIdr, 0);

    const costComparisonChart = [
      { name: 'Preventive / Kalibrasi', biaya: preventiveCost },
      { name: 'Corrective / Perbaikan', biaya: correctiveCost },
      { name: 'Kerugian Downtime', biaya: totalDowntimeLossIdr },
    ];

    const divisionDowntimeMap = new Map<string, { division: string; minutes: number; lossIdr: number }>();
    badActors.forEach((b) => {
      const cur = divisionDowntimeMap.get(b.division) || {
        division: b.division,
        minutes: 0,
        lossIdr: 0,
      };
      cur.minutes += b.downtimeMinutes;
      cur.lossIdr += b.downtimeLossIdr;
      divisionDowntimeMap.set(b.division, cur);
    });

    return {
      preventiveCost,
      correctiveCost,
      totalMaintCostIdr,
      totalDowntimeMinutes,
      totalDowntimeLossIdr,
      badActors,
      costComparisonChart,
      divisionDowntime: Array.from(divisionDowntimeMap.values()).sort((a, b) => b.lossIdr - a.lossIdr),
    };
  }, [scopedMachines, scopedHistories, scopedReports, rates.downtimeCostPerHourIdr]);

  // 3. Predictive Maintenance Risk Analysis (Telemetry Slope & Threshold Distance)
  const predictiveRows = useMemo(() => {
    return scopedMachines
      .map((m) => {
        const logs = scopedTelemetry
          .filter((t) => t.machineId === m.id)
          .slice(0, 10)
          .reverse(); // oldest -> newest
        let tempSlope = 0;
        let vibSlope = 0;
        if (logs.length >= 2) {
          const first = logs[0];
          const last = logs[logs.length - 1];
          const steps = Math.max(1, logs.length - 1);
          tempSlope = (last.temperature - first.temperature) / steps;
          vibSlope = (last.vibration - first.vibration) / steps;
        }

        const tempProximity = Math.max(0, Math.min(1, (m.temperature - 35) / (78 - 35)));
        const vibProximity = Math.max(0, Math.min(1, (m.vibration - 0.8) / (6.5 - 0.8)));
        const healthPenalty = (100 - m.healthScore) / 100;
        const slopePenalty = Math.max(0, tempSlope * 0.04) + Math.max(0, vibSlope * 0.08);

        let riskScore = Math.round(
          Math.min(100, (tempProximity * 0.35 + vibProximity * 0.35 + healthPenalty * 0.25 + slopePenalty) * 100)
        );
        if (m.status === 'critical') riskScore = Math.max(riskScore, 85);

        let trendLabel: 'Meningkat' | 'Stabil' | 'Membaik' = 'Stabil';
        if (tempSlope > 0.6 || vibSlope > 0.15) trendLabel = 'Meningkat';
        else if (tempSlope < -0.5 && vibSlope <= 0) trendLabel = 'Membaik';

        let estDaysToThreshold = 'Aman (> 30 hari)';
        if (m.temperature >= 78 || m.vibration >= 6.5 || m.status === 'critical') {
          estDaysToThreshold = 'Sudah Melampaui Ambang';
        } else if (tempSlope > 0.3 || vibSlope > 0.08) {
          const tempDays = tempSlope > 0.3 ? (78 - m.temperature) / (tempSlope * 2) : 999;
          const vibDays = vibSlope > 0.08 ? (6.5 - m.vibration) / (vibSlope * 2) : 999;
          const minDays = Math.max(1, Math.round(Math.min(tempDays, vibDays)));
          estDaysToThreshold = minDays <= 30 ? `~${minDays} hari lagi` : '> 30 hari';
        } else if (riskScore >= 65) {
          estDaysToThreshold = 'Pantau Intensif (< 14 hari)';
        }

        return {
          id: m.id,
          code: m.code,
          name: m.name,
          tempNow: m.temperature,
          vibNow: m.vibration,
          healthNow: m.healthScore,
          tempSlope,
          vibSlope,
          riskScore,
          trendLabel,
          estDaysToThreshold,
        };
      })
      .sort((a, b) => b.riskScore - a.riskScore);
  }, [scopedMachines, scopedTelemetry]);

  // 4. Pareto 80/20 Analysis (Downtime + Incidents per Machine)
  const paretoData = useMemo(() => {
    const items = costAndBadActors.badActors
      .map((b) => ({
        name: b.code,
        value: b.downtimeMinutes > 0 ? b.downtimeMinutes : b.incidents * 30,
        incidents: b.incidents,
      }))
      .filter((x) => x.value > 0)
      .sort((a, b) => b.value - a.value);

    const grandTotal = items.reduce((s, x) => s + x.value, 0);
    let cumulative = 0;
    return items.slice(0, 8).map((x) => {
      cumulative += x.value;
      return {
        name: x.name,
        menitDowntime: x.value,
        kumulatifPersen: grandTotal > 0 ? Math.round((cumulative / grandTotal) * 100) : 0,
      };
    });
  }, [costAndBadActors.badActors]);

  // 5. Technician SLA & Schedule Compliance Analysis
  const teamPerformance = useMemo(() => {
    const techMap = new Map<
      string,
      { name: string; resolvedCount: number; totalMinutes: number; measured: number; withinSla: number }
    >();

    scopedReports
      .filter((r) => r.status === 'resolved' || r.status === 'closed')
      .forEach((r) => {
        const pic = (r.assignedTo || r.reporterName || 'Tim Teknisi').trim();
        const row = techMap.get(pic) || {
          name: pic,
          resolvedCount: 0,
          totalMinutes: 0,
          measured: 0,
          withinSla: 0,
        };
        row.resolvedCount += 1;
        if (typeof r.repairMinutes === 'number' && r.repairMinutes > 0) {
          row.totalMinutes += r.repairMinutes;
          row.measured += 1;
          if (r.repairMinutes <= 240) row.withinSla += 1;
        }
        techMap.set(pic, row);
      });

    const technicianRows = Array.from(techMap.values())
      .map((t) => ({
        name: t.name,
        resolvedCount: t.resolvedCount,
        avgMttrMinutes: t.measured > 0 ? Math.round(t.totalMinutes / t.measured) : 0,
        slaPercent: t.measured > 0 ? Math.round((t.withinSla / t.measured) * 100) : 100,
      }))
      .sort((a, b) => b.resolvedCount - a.resolvedCount);

    const today = new Date().toISOString().slice(0, 10);
    const totalSched = scopedSchedules.length;
    const completedSched = scopedSchedules.filter((s) => s.status === 'completed').length;
    const overdueSched = scopedSchedules.filter(
      (s) => s.status !== 'completed' && (s.status === 'overdue' || s.dueDate < today)
    ).length;
    const compliancePercent =
      totalSched > 0 ? Math.round(((totalSched - overdueSched) / totalSched) * 100) : 100;

    return {
      technicianRows,
      totalSched,
      completedSched,
      overdueSched,
      compliancePercent,
    };
  }, [scopedReports, scopedSchedules]);

  // 6. Energy Consumption & Efficiency Analysis
  const energyAnalysis = useMemo(() => {
    const divMap = new Map<
      string,
      { division: string; totalKw: number; dailyKwh: number; monthlyCostIdr: number; unitCount: number }
    >();

    scopedMachines.forEach((m) => {
      const divName = m.division?.trim() || 'Divisi Umum';
      const activeFactor = m.status === 'maintenance' ? 0.15 : 1;
      const effectiveKw = m.powerKw * activeFactor;
      const dailyKwh = effectiveKw * rates.operatingHoursPerDay;
      const monthlyCostIdr = Math.round(dailyKwh * 26 * rates.electricityCostPerKwhIdr);

      const cur = divMap.get(divName) || {
        division: divName,
        totalKw: 0,
        dailyKwh: 0,
        monthlyCostIdr: 0,
        unitCount: 0,
      };
      cur.totalKw += effectiveKw;
      cur.dailyKwh += dailyKwh;
      cur.monthlyCostIdr += monthlyCostIdr;
      cur.unitCount += 1;
      divMap.set(divName, cur);
    });

    const byDivision = Array.from(divMap.values()).sort((a, b) => b.monthlyCostIdr - a.monthlyCostIdr);
    const totalDailyKwh = Math.round(byDivision.reduce((s, d) => s + d.dailyKwh, 0));
    const monthlyEnergyCostIdr = byDivision.reduce((s, d) => s + d.monthlyCostIdr, 0);

    const anomalies = scopedMachines.filter((m) => m.powerKw >= 15 && m.healthScore < 80);

    return {
      byDivision,
      totalDailyKwh,
      monthlyEnergyCostIdr,
      anomalies,
    };
  }, [scopedMachines, rates.operatingHoursPerDay, rates.electricityCostPerKwhIdr]);

  // 7. Spare Parts Turnover (Fast-Moving vs Dead Stock)
  const partTurnover = useMemo(() => {
    const usageTexts = [
      ...histories.map((h) => h.partsUsed || ''),
      ...reports.map((r) => r.partsUsedSummary || ''),
    ].map((s) => s.toLowerCase());

    const rows = spareParts.map((p) => {
      const pn = p.partNumber.toLowerCase();
      const nm = p.name.toLowerCase();
      const usageCount = usageTexts.filter((txt) => txt.includes(pn) || txt.includes(nm)).length;
      let classification: 'Fast-Moving' | 'Normal' | 'Dead Stock' = 'Dead Stock';
      if (usageCount >= 2) classification = 'Fast-Moving';
      else if (usageCount === 1) classification = 'Normal';

      return {
        id: p.id,
        partNumber: p.partNumber,
        name: p.name,
        stock: p.stock,
        minStock: p.minStock,
        unit: p.unit,
        usageCount,
        classification,
        capitalIdr: p.stock * p.unitPrice,
      };
    });

    const deadStockCapitalIdr = rows
      .filter((r) => r.classification === 'Dead Stock')
      .reduce((s, r) => s + r.capitalIdr, 0);

    return {
      rows: rows.sort((a, b) => b.usageCount - a.usageCount || b.capitalIdr - a.capitalIdr),
      fastCount: rows.filter((r) => r.classification === 'Fast-Moving').length,
      deadCount: rows.filter((r) => r.classification === 'Dead Stock').length,
      deadStockCapitalIdr,
    };
  }, [spareParts, histories, reports]);

  if (role !== 'manager') {
    return (
      <div className="p-10 rounded-2xl border border-rose-200 dark:border-rose-900/60 surface-glass text-center max-w-lg mx-auto my-8">
        <ShieldAlert className="w-10 h-10 text-rose-500 mx-auto mb-3" />
        <h2 className="text-lg font-bold text-slate-900 dark:text-white">
          Akses Analitik Terbatas Khusus Manager
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-300 mt-1.5">
          Seluruh analitik biaya, prediksi kerusakan, Pareto, energi, dan kinerja tim hanya dapat diakses oleh akun dengan peran Manager.
        </p>
      </div>
    );
  }

  const buildExportPayload = () => ({
    scopeLabel: selectedDivision === 'all' ? 'Semua Divisi' : selectedDivision,
    oeePercent: oeeMetrics.oeePercent,
    mttrMinutes: mttrMtbf.mttrMinutes,
    mtbfHours: mttrMtbf.mtbfHours,
    totalMaintCostIdr: costAndBadActors.totalMaintCostIdr,
    totalDowntimeLossIdr: costAndBadActors.totalDowntimeLossIdr,
    monthlyEnergyCostIdr: energyAnalysis.monthlyEnergyCostIdr,
    deadStockCapitalIdr: partTurnover.deadStockCapitalIdr,
    badActors: costAndBadActors.badActors.slice(0, 10),
    predictiveRows,
    technicianRows: teamPerformance.technicianRows,
    partTurnoverRows: partTurnover.rows,
  });

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight grad-text">
            Pusat Analitik Eksekutif Manager
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
            Analisa biaya TCO, kerugian downtime, prediksi kerusakan, Pareto 80/20, SLA teknisi, energi, dan perputaran stok
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedDivision}
            onChange={(e) => setSelectedDivision(e.target.value)}
            aria-label="Filter analitik eksekutif menurut divisi"
            className="min-h-[40px] px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 surface-glass text-xs font-medium"
          >
            <option value="all">Semua Divisi ({machines.length} Mesin)</option>
            {divisions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setShowRatesPanel((p) => !p)}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 surface-glass text-xs font-medium text-slate-700 dark:text-slate-200"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-500" />
            Atur Tarif Biaya & Listrik
          </button>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={async () => {
              setExportingPdf(true);
              try {
                await exportManagerExecutivePDF(buildExportPayload());
              } finally {
                setExportingPdf(false);
              }
            }}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-200/80 dark:border-rose-800/60 bg-rose-50/80 dark:bg-rose-950/30 text-xs font-medium text-rose-700 dark:text-rose-200"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingPdf ? 'PDF...' : 'Export PDF Eksekutif'}
          </button>

          <button
            type="button"
            disabled={exportingExcel}
            onClick={async () => {
              setExportingExcel(true);
              try {
                await exportManagerExecutiveExcel(buildExportPayload());
              } finally {
                setExportingExcel(false);
              }
            }}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl grad-btn-primary text-white text-xs font-semibold"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            {exportingExcel ? 'Excel...' : 'Export Excel'}
          </button>
        </div>
      </div>

      {/* Configurable Financial & Energy Assumptions */}
      {showRatesPanel && (
        <div className="p-4 rounded-2xl border border-indigo-200/80 dark:border-indigo-800/60 surface-glass grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Biaya Kerugian Downtime / Jam (Rp)
            </label>
            <input
              type="number"
              min={0}
              step={50000}
              value={rates.downtimeCostPerHourIdr}
              onChange={(e) =>
                setRates((prev) => ({
                  ...prev,
                  downtimeCostPerHourIdr: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Tarif Listrik Industri / kWh (Rp)
            </label>
            <input
              type="number"
              min={0}
              step={50}
              value={rates.electricityCostPerKwhIdr}
              onChange={(e) =>
                setRates((prev) => ({
                  ...prev,
                  electricityCostPerKwhIdr: Math.max(0, Number(e.target.value) || 0),
                }))
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Jam Operasi Produksi / Hari
            </label>
            <input
              type="number"
              min={1}
              max={24}
              value={rates.operatingHoursPerDay}
              onChange={(e) =>
                setRates((prev) => ({
                  ...prev,
                  operatingHoursPerDay: Math.max(1, Math.min(24, Number(e.target.value) || 16)),
                }))
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
            />
          </div>
        </div>
      )}

      {/* Executive KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="p-5 rounded-2xl border border-rose-200/70 dark:border-rose-900/50 surface-glass bg-gradient-to-br from-rose-50/75 via-white/80 to-orange-50/60 dark:from-rose-950/35 dark:via-slate-900/80 dark:to-orange-950/25">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
            <span>Total Dampak Biaya (TCO + Downtime)</span>
            <DollarSign className="w-4 h-4 text-rose-500" />
          </div>
          <div className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
            Rp {(costAndBadActors.totalMaintCostIdr + costAndBadActors.totalDowntimeLossIdr).toLocaleString('id-ID')}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            Servis Rp {costAndBadActors.totalMaintCostIdr.toLocaleString('id-ID')} · Loss {costAndBadActors.totalDowntimeMinutes} mnt
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-indigo-200/70 dark:border-indigo-900/50 surface-glass bg-gradient-to-br from-indigo-50/75 via-white/80 to-cyan-50/60 dark:from-indigo-950/35 dark:via-slate-900/80 dark:to-cyan-950/25">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
            <span>OEE & Reliabilitas Armada</span>
            <Gauge className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="font-mono text-xl font-bold grad-text tabular-nums">
            OEE {oeeMetrics.oeePercent}%
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            MTTR {mttrMtbf.mttrMinutes} mnt · MTBF {mttrMtbf.mtbfHours} jam
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-amber-200/70 dark:border-amber-900/50 surface-glass bg-gradient-to-br from-amber-50/75 via-white/80 to-yellow-50/60 dark:from-amber-950/35 dark:via-slate-900/80 dark:to-yellow-950/25">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
            <span>Risiko Prediktif Tertinggi</span>
            <TrendingUp className="w-4 h-4 text-amber-500" />
          </div>
          <div className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
            {predictiveRows[0] ? `${predictiveRows[0].code} (${predictiveRows[0].riskScore}%)` : 'Aman'}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {predictiveRows.filter((p) => p.riskScore >= 65).length} unit butuh perhatian prediktif
          </p>
        </div>

        <div className="p-5 rounded-2xl border border-emerald-200/70 dark:border-emerald-900/50 surface-glass bg-gradient-to-br from-emerald-50/75 via-white/80 to-teal-50/60 dark:from-emerald-950/35 dark:via-slate-900/80 dark:to-teal-950/25">
          <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5">
            <span>Energi Bulanan & Dead Stock</span>
            <Zap className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="font-mono text-xl font-bold text-slate-900 dark:text-white tabular-nums">
            Rp {energyAnalysis.monthlyEnergyCostIdr.toLocaleString('id-ID')}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {energyAnalysis.totalDailyKwh} kWh/hr · Dead Stock Rp {partTurnover.deadStockCapitalIdr.toLocaleString('id-ID')}
          </p>
        </div>
      </div>

      {/* 1 & 2. Biaya Perawatan (TCO) + Pareto 80/20 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-indigo-500" />
                1. Analisa Biaya Perawatan (Preventive vs Corrective) & Downtime
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Perbandingan pengeluaran servis terjadwal, perbaikan dadakan, dan kerugian produksi
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={costAndBadActors.costComparisonChart} margin={{ top: 8, right: 12, left: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                <YAxis
                  tick={{ fontSize: 11 }}
                  stroke="#94a3b8"
                  tickFormatter={(v: number) => `${Math.round(v / 1000000)}jt`}
                />
                <Tooltip
                  formatter={(value) => `Rp ${Number(value ?? 0).toLocaleString('id-ID')}`}
                  contentStyle={{
                    backgroundColor: 'rgba(15, 23, 42, 0.94)',
                    border: '1px solid rgba(99, 102, 241, 0.45)',
                    borderRadius: '12px',
                    color: '#f8fafc',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="biaya" name="Nilai (Rp)" fill="#6366f1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass shadow-sm">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-rose-500" />
              2. Analisa Pareto Masalah (80/20)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Menemukan ~20% mesin penyumbang terbesar total downtime & insiden pabrik
            </p>
          </div>
          <div className="h-64 w-full">
            {paretoData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={paretoData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <YAxis yAxisId="left" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                  <YAxis yAxisId="right" orientation="right" domain={[0, 100]} tick={{ fontSize: 11 }} stroke="#f97316" />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'rgba(15, 23, 42, 0.94)',
                      border: '1px solid rgba(99, 102, 241, 0.45)',
                      borderRadius: '12px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                  />
                  <Bar yAxisId="left" dataKey="menitDowntime" name="Downtime (Menit)" fill="#0ea5e9" radius={[6, 6, 0, 0]} />
                  <Line yAxisId="right" type="monotone" dataKey="kumulatifPersen" name="Kumulatif (%)" stroke="#f97316" strokeWidth={2.5} />
                </ComposedChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                Belum ada catatan downtime untuk kurva Pareto.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 3. Bad Actors & Downtime Loss Table */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-slate-200/70 dark:border-slate-800/70 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-rose-500" />
              3. Peringkat Bad Actors & Kerugian Downtime Produksi per Unit
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Tarif kerugian downtime aktif: Rp {rates.downtimeCostPerHourIdr.toLocaleString('id-ID')} / jam
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/70 dark:border-slate-800/70 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Mesin</th>
                <th className="py-3 px-4">Divisi</th>
                <th className="py-3 px-4 text-right">Insiden</th>
                <th className="py-3 px-4 text-right">Total Downtime</th>
                <th className="py-3 px-4 text-right">Biaya Servis</th>
                <th className="py-3 px-4 text-right">Kerugian Downtime</th>
                <th className="py-3 px-4 text-right">Total Dampak (TCO)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100/80 dark:divide-slate-800/80 text-sm">
              {costAndBadActors.badActors.slice(0, 6).map((b) => (
                <tr key={b.id} className="hover:bg-indigo-50/40 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                      {b.code}
                    </span>
                    <p className="text-xs font-medium text-slate-900 dark:text-white">{b.name}</p>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">{b.division}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{b.incidents}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{b.downtimeMinutes} mnt</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    Rp {b.maintCostIdr.toLocaleString('id-ID')}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                    Rp {b.downtimeLossIdr.toLocaleString('id-ID')}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-slate-900 dark:text-white">
                    Rp {b.totalImpactIdr.toLocaleString('id-ID')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 4. Predictive Maintenance Risk Analysis */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-slate-200/70 dark:border-slate-800/70">
          <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-amber-500" />
            4. Analisa Prediksi Kerusakan (Predictive Maintenance)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Menghitung tren laju kenaikan suhu & vibrasi dari riwayat log telemetry untuk mendeteksi potensi kerusakan dini
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/70 dark:border-slate-800/70 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Mesin</th>
                <th className="py-3 px-4 text-right">Suhu / Vibrasi</th>
                <th className="py-3 px-4 text-right">Health</th>
                <th className="py-3 px-4">Tren Sensor</th>
                <th className="py-3 px-4 text-right">Skor Risiko</th>
                <th className="py-3 px-4 text-right">Estimasi Batas Kritis</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100/80 dark:divide-slate-800/80 text-sm">
              {predictiveRows.map((p) => (
                <tr key={p.id} className="hover:bg-indigo-50/40 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4">
                    <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                      {p.code}
                    </span>
                    <p className="text-xs font-medium text-slate-900 dark:text-white">{p.name}</p>
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                    {p.tempNow.toFixed(1)} °C · {p.vibNow.toFixed(2)} mm/s
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{p.healthNow}%</td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                        p.trendLabel === 'Meningkat'
                          ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800'
                          : p.trendLabel === 'Membaik'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                            : 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                      }`}
                    >
                      {p.trendLabel}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold tabular-nums">
                    <span
                      className={
                        p.riskScore >= 70
                          ? 'text-rose-600 dark:text-rose-400'
                          : p.riskScore >= 45
                            ? 'text-amber-600 dark:text-amber-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                      }
                    >
                      {p.riskScore}%
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right text-xs font-medium text-slate-700 dark:text-slate-200">
                    {p.estDaysToThreshold}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 5 & 6. Technician SLA + Energy Consumption */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-indigo-500" />
                5. Kinerja Tim Teknisi, SLA & Kepatuhan Jadwal
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Kecepatan pemulihan per teknisi (target SLA &le; 4 jam) & kepatuhan jadwal servis
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className="font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">
                {teamPerformance.compliancePercent}%
              </span>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Kepatuhan Jadwal ({teamPerformance.overdueSched} terlambat)
              </p>
            </div>
          </div>

          {teamPerformance.technicianRows.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
              Belum ada tiket kerusakan berstatus selesai untuk diukur SLA-nya.
            </p>
          ) : (
            <div className="divide-y divide-slate-100/80 dark:divide-slate-800/80 text-xs">
              {teamPerformance.technicianRows.map((t) => (
                <div key={t.name} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <Award className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span className="font-semibold text-slate-900 dark:text-white truncate">
                      {t.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono tabular-nums shrink-0">
                    <span>{t.resolvedCount} tiket</span>
                    <span className="text-slate-400">·</span>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3 h-3 text-slate-400" />
                      {t.avgMttrMinutes > 0 ? `${t.avgMttrMinutes} mnt` : '-'}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400">
                      SLA {t.slaPercent}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass shadow-sm space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-500" />
                6. Analisa Konsumsi Daya & Efisiensi Energi (kWh)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Basis {rates.operatingHoursPerDay} jam/hari · Tarif Rp {rates.electricityCostPerKwhIdr.toLocaleString('id-ID')}/kWh
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100/80 dark:divide-slate-800/80 text-xs">
            {energyAnalysis.byDivision.map((d) => (
              <div key={d.division} className="py-2.5 flex items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">{d.division}</p>
                  <p className="text-slate-500 dark:text-slate-400 font-mono">
                    {d.unitCount} unit · {d.totalKw.toFixed(1)} kW aktif · {Math.round(d.dailyKwh)} kWh/hari
                  </p>
                </div>
                <span className="font-mono font-bold text-indigo-600 dark:text-indigo-400 tabular-nums shrink-0">
                  Rp {d.monthlyCostIdr.toLocaleString('id-ID')}/bln
                </span>
              </div>
            ))}
          </div>

          {energyAnalysis.anomalies.length > 0 && (
            <div className="p-3 rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200">
              <strong>Deteksi Boros Energi:</strong> {energyAnalysis.anomalies.map((m) => m.code).join(', ')} menarik daya tinggi (&ge;15 kW) namun Health Score di bawah 80%.
            </div>
          )}
        </div>
      </div>

      {/* 7. Spare Parts Turnover (Fast-Moving vs Dead Stock) */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass overflow-hidden shadow-sm">
        <div className="px-5 py-4 border-b border-slate-200/70 dark:border-slate-800/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <PackageSearch className="w-4 h-4 text-emerald-500" />
              7. Analisa Perputaran Suku Cadang (Fast-Moving vs Dead Stock)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {partTurnover.fastCount} Fast-Moving · {partTurnover.deadCount} Dead Stock (Modal mengendap Rp{' '}
              {partTurnover.deadStockCapitalIdr.toLocaleString('id-ID')})
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200/70 dark:border-slate-800/70 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Part Number</th>
                <th className="py-3 px-4">Komponen</th>
                <th className="py-3 px-4 text-right">Stok</th>
                <th className="py-3 px-4 text-right">Frekuensi Pakai</th>
                <th className="py-3 px-4">Klasifikasi</th>
                <th className="py-3 px-4 text-right">Nilai Modal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100/80 dark:divide-slate-800/80 text-sm">
              {partTurnover.rows.map((r) => (
                <tr key={r.id} className="hover:bg-indigo-50/40 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-white">
                    {r.partNumber}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium text-slate-900 dark:text-white">{r.name}</td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                    {r.stock} {r.unit}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{r.usageCount}x</td>
                  <td className="py-3 px-4">
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                        r.classification === 'Fast-Moving'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                          : r.classification === 'Normal'
                            ? 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800'
                            : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                      }`}
                    >
                      {r.classification}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-xs tabular-nums">
                    Rp {r.capitalIdr.toLocaleString('id-ID')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
