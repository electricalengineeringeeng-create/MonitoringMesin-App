import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  AlertOctagon,
  CalendarClock,
  CheckCircle2,
  Clock,
  Database,
  Download,
  FileSpreadsheet,
  Gauge,
  Lock,
  Mail,
  MessageCircle,
  Monitor,
  Pencil,
  Radio,
  RefreshCw,
  Send,
  ShieldCheck,
  TrendingUp,
  Wrench,
  X,
} from 'lucide-react';
import type {
  DamageReport,
  EmergencyAlert,
  LotoRecord,
  Machine,
  MachineHistoryEntry,
  ServiceSchedule,
  SparePart,
  TelemetryLog,
  UserRole,
} from '../types/cmms';
import {
  computeMttrMtbfMetrics,
  computeOeeMetrics,
  exportAnalyticsAndDamageToPDF,
  exportFullReportToExcel,
} from '../utils/exportReports';
import {
  buildEmailAlertHref,
  buildWhatsAppAlertHref,
  getEscalationSettings,
  sendTelegramNotification,
} from '../utils/notifications';

interface DashboardOverviewProps {
  role: UserRole;
  machines: Machine[];
  telemetryLogs: TelemetryLog[];
  reports: DamageReport[];
  histories?: MachineHistoryEntry[];
  decryptedNotes: Record<string, string>;
  schedules: ServiceSchedule[];
  spareParts: SparePart[];
  alerts: EmergencyAlert[];
  lotoRecords?: LotoRecord[];
  hasMoreTelemetry?: boolean;
  loadingMoreTelemetry?: boolean;
  onLoadMoreTelemetry?: () => Promise<void>;
  onSeedData: () => Promise<void>;
  onSimulateTick: (machine: Machine) => Promise<void>;
  onAcknowledgeAlert: (alertId: string) => Promise<void>;
  onUpdateAlert?: (
    alertId: string,
    updates: { severity: 'warning' | 'emergency'; message: string; acknowledged?: boolean }
  ) => Promise<void>;
  onOpenPlantTv?: () => void;
  onNavigateTab: (tab: string) => void;
}

export function DashboardOverview({
  role,
  machines,
  telemetryLogs,
  reports,
  histories = [],
  decryptedNotes,
  schedules,
  spareParts,
  alerts,
  lotoRecords = [],
  hasMoreTelemetry,
  loadingMoreTelemetry,
  onLoadMoreTelemetry,
  onSeedData,
  onSimulateTick,
  onAcknowledgeAlert,
  onUpdateAlert,
  onOpenPlantTv,
  onNavigateTab,
}: DashboardOverviewProps) {
  const [selectedMachineId, setSelectedMachineId] = useState<string>('all');
  const [selectedDivision, setSelectedDivision] = useState<string>('all');
  const [seeding, setSeeding] = useState(false);
  const [simulating, setSimulating] = useState(false);
  const [autoStream, setAutoStream] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingExcel, setExportingExcel] = useState(false);

  const [editingAlert, setEditingAlert] = useState<EmergencyAlert | null>(null);
  const [editAlertSeverity, setEditAlertSeverity] = useState<'warning' | 'emergency'>('emergency');
  const [editAlertMessage, setEditAlertMessage] = useState('');
  const [editAlertAck, setEditAlertAck] = useState(false);
  const [savingAlert, setSavingAlert] = useState(false);
  const [sendingTgId, setSendingTgId] = useState<string | null>(null);
  const [tgFeedback, setTgFeedback] = useState<Record<string, { type: 'ok' | 'error'; text: string }>>({});

  const isManager = role === 'manager';
  const canManage = role === 'admin' || role === 'manager';
  const canOperateSensors =
    role === 'admin' || role === 'manager' || role === 'supervisor' || role === 'technician';

  const activeLotos = useMemo(
    () => lotoRecords.filter((l) => l.status === 'active'),
    [lotoRecords]
  );

  const escalationSettings = useMemo(() => getEscalationSettings(), []);

  const divisions = useMemo(() => {
    const set = new Set<string>();
    machines.forEach((m) => set.add(m.division?.trim() || 'Divisi Umum'));
    return Array.from(set).sort();
  }, [machines]);

  const scopedMachines = useMemo(() => {
    if (selectedDivision === 'all') return machines;
    return machines.filter((m) => (m.division?.trim() || 'Divisi Umum') === selectedDivision);
  }, [machines, selectedDivision]);

  const scopedReports = useMemo(() => {
    if (selectedDivision === 'all') return reports;
    const ids = new Set(scopedMachines.map((m) => m.id));
    return reports.filter((r) => ids.has(r.machineId));
  }, [reports, scopedMachines, selectedDivision]);

  const scopedHistories = useMemo(() => {
    if (selectedDivision === 'all') return histories;
    const ids = new Set(scopedMachines.map((m) => m.id));
    return histories.filter((h) => ids.has(h.machineId));
  }, [histories, scopedMachines, selectedDivision]);

  const mttrMtbf = useMemo(
    () => computeMttrMtbfMetrics(scopedMachines, scopedReports),
    [scopedMachines, scopedReports]
  );

  const oeeMetrics = useMemo(
    () => computeOeeMetrics(scopedMachines, scopedHistories, scopedReports),
    [scopedMachines, scopedHistories, scopedReports]
  );

  useEffect(() => {
    if (!autoStream || !canOperateSensors || scopedMachines.length === 0) return;
    const timer = window.setInterval(() => {
      const target =
        selectedMachineId === 'all'
          ? scopedMachines[Math.floor(Math.random() * scopedMachines.length)]
          : scopedMachines.find((m) => m.id === selectedMachineId) || scopedMachines[0];
      if (target) {
        void onSimulateTick(target);
      }
    }, 15000);
    return () => window.clearInterval(timer);
  }, [autoStream, canOperateSensors, scopedMachines, selectedMachineId, onSimulateTick]);

  const divisionSummary = useMemo(() => {
    const map = new Map<string, Machine[]>();
    machines.forEach((m) => {
      const divName = m.division?.trim() || 'Divisi Umum';
      const arr = map.get(divName) || [];
      arr.push(m);
      map.set(divName, arr);
    });
    return Array.from(map.entries()).map(([divName, list]) => ({
      divName,
      total: list.length,
      operational: list.filter((m) => m.status === 'operational').length,
      issues: list.filter((m) => m.status === 'warning' || m.status === 'critical').length,
      avgHealth: Math.round(list.reduce((a, b) => a + b.healthScore, 0) / list.length),
      avgTemp: (list.reduce((a, b) => a + b.temperature, 0) / list.length).toFixed(1),
      totalPowerKw: list.reduce((a, b) => a + b.powerKw, 0).toFixed(1),
    }));
  }, [machines]);

  const activeAlerts = useMemo(() => alerts.filter((a) => !a.acknowledged), [alerts]);
  const operationalCount = useMemo(
    () => scopedMachines.filter((m) => m.status === 'operational').length,
    [scopedMachines]
  );
  const avgHealth = useMemo(() => {
    if (scopedMachines.length === 0) return 0;
    return Math.round(scopedMachines.reduce((acc, m) => acc + m.healthScore, 0) / scopedMachines.length);
  }, [scopedMachines]);

  const openReportsCount = useMemo(
    () => scopedReports.filter((r) => r.status === 'open' || r.status === 'in_progress').length,
    [scopedReports]
  );

  const dueSchedules = useMemo(() => {
    const today = new Date().toISOString().slice(0, 10);
    const in7Days = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    return schedules.filter((s) => s.status !== 'completed' && s.dueDate <= in7Days).map((s) => ({
      ...s,
      isOverdue: s.dueDate < today || s.status === 'overdue',
    }));
  }, [schedules]);

  const lowStockParts = useMemo(
    () => spareParts.filter((p) => p.stock <= p.minStock),
    [spareParts]
  );

  const chartSeries = useMemo(() => {
    const allowedIds = new Set(scopedMachines.map((m) => m.id));
    const filtered = telemetryLogs.filter((t) => {
      if (!allowedIds.has(t.machineId)) return false;
      return selectedMachineId === 'all' || t.machineId === selectedMachineId;
    });

    return [...filtered]
      .reverse()
      .slice(-18)
      .map((item, idx) => ({
        label: item.machineName.split(' ')[0] + ` #${idx + 1}`,
        temperature: item.temperature,
        vibration: Number((item.vibration * 10).toFixed(1)),
        healthScore: item.healthScore,
        powerKw: item.powerKw,
      }));
  }, [telemetryLogs, selectedMachineId, scopedMachines]);

  const dailySummarySeries = useMemo(() => {
    return scopedMachines.map((m) => ({
      name: m.code,
      health: m.healthScore,
      powerKw: m.powerKw,
      temperature: m.temperature,
    }));
  }, [scopedMachines]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedData();
    } finally {
      setSeeding(false);
    }
  };

  const handleBatchSimulate = async () => {
    if (machines.length === 0) return;
    setSimulating(true);
    try {
      const target =
        selectedMachineId === 'all'
          ? machines[Math.floor(Math.random() * machines.length)]
          : machines.find((m) => m.id === selectedMachineId) || machines[0];
      await onSimulateTick(target);
    } finally {
      setSimulating(false);
    }
  };

  const openEditAlert = (alertItem: EmergencyAlert) => {
    setEditingAlert(alertItem);
    setEditAlertSeverity(alertItem.severity);
    setEditAlertMessage(alertItem.message);
    setEditAlertAck(alertItem.acknowledged);
  };

  const handleSaveAlertEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAlert || !onUpdateAlert) return;
    setSavingAlert(true);
    try {
      await onUpdateAlert(editingAlert.id, {
        severity: editAlertSeverity,
        message: editAlertMessage,
        acknowledged: editAlertAck,
      });
      setEditingAlert(null);
    } finally {
      setSavingAlert(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Action Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight grad-text">
            {isManager ? 'Dasbor Analitik & Monitoring Harian' : 'Dasbor Operasional & Monitoring Harian'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
            Ringkasan kondisi sensor IoT, jadwal servis, status LOTO, laporan kerusakan, dan kesiapan suku cadang
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 sm:gap-2.5">
          {divisions.length > 0 && (
            <select
              value={selectedDivision}
              onChange={(e) => {
                setSelectedDivision(e.target.value);
                setSelectedMachineId('all');
              }}
              aria-label="Filter berdasarkan divisi"
              className="col-span-2 sm:col-span-1 min-h-[40px] px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 surface-glass text-xs font-medium text-slate-700 dark:text-slate-200"
            >
              <option value="all">Semua Divisi</option>
              {divisions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          )}
          {onOpenPlantTv && (
            <button
              type="button"
              onClick={onOpenPlantTv}
              className="min-h-[40px] inline-flex items-center justify-center gap-2 px-3 sm:px-3.5 py-2 rounded-xl border border-indigo-200/80 dark:border-indigo-800/70 bg-indigo-50/80 dark:bg-indigo-950/30 hover:brightness-95 text-xs font-semibold text-indigo-700 dark:text-indigo-200 transition-all whitespace-nowrap shrink-0"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Mode Layar TV</span>
            </button>
          )}
          {canOperateSensors && machines.length > 0 && (
            <>
              <button
                type="button"
                disabled={simulating}
                onClick={handleBatchSimulate}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 px-3 sm:px-3.5 py-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 surface-glass hover:border-indigo-300 dark:hover:border-indigo-700 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 ${simulating ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">Catat Pembacaan IoT</span>
                <span className="sm:hidden">Catat IoT</span>
              </button>

              <button
                type="button"
                onClick={() => setAutoStream((prev) => !prev)}
                aria-pressed={autoStream}
                className={`min-h-[40px] inline-flex items-center justify-center gap-2 px-3 sm:px-3.5 py-2 rounded-xl border text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
                  autoStream
                    ? 'border-transparent grad-btn-emerald text-white'
                    : 'border-slate-200/80 dark:border-slate-700/80 surface-glass hover:border-emerald-300 dark:hover:border-emerald-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                <span>{autoStream ? 'Live ON (15d)' : 'Live Stream'}</span>
              </button>
            </>
          )}

          {isManager && (
            <>
              <button
                type="button"
                onClick={() => onNavigateTab('executive')}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 px-3 sm:px-3.5 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span>Analitik Eksekutif</span>
              </button>

              <button
                type="button"
                disabled={exportingPdf}
                onClick={async () => {
                  setExportingPdf(true);
                  try {
                    await exportAnalyticsAndDamageToPDF(
                      machines,
                      telemetryLogs,
                      reports,
                      schedules,
                      spareParts,
                      decryptedNotes
                    );
                  } catch (err) {
                    console.warn('Gagal export PDF:', err);
                  } finally {
                    setExportingPdf(false);
                  }
                }}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 px-3 sm:px-3.5 py-2 rounded-xl border border-rose-200/80 dark:border-rose-800/60 bg-gradient-to-r from-rose-50/90 to-orange-50/90 dark:from-rose-950/40 dark:to-orange-950/30 hover:brightness-95 disabled:opacity-60 text-xs font-medium text-rose-700 dark:text-rose-200 transition-all whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                <span className="hidden sm:inline">
                  {exportingPdf ? 'Menyiapkan PDF...' : 'Export Analitik & Kerusakan (PDF)'}
                </span>
                <span className="sm:hidden">{exportingPdf ? 'PDF...' : 'Export PDF'}</span>
              </button>

              <button
                type="button"
                disabled={exportingExcel}
                onClick={async () => {
                  setExportingExcel(true);
                  try {
                    await exportFullReportToExcel(
                      machines,
                      reports,
                      schedules,
                      spareParts,
                      decryptedNotes
                    );
                  } catch (err) {
                    console.warn('Gagal export Excel:', err);
                  } finally {
                    setExportingExcel(false);
                  }
                }}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 px-3 sm:px-3.5 py-2 rounded-xl grad-btn-primary disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>{exportingExcel ? 'Excel...' : 'Export Excel'}</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Empty Facility Onboarding Card */}
      {machines.length === 0 && (
        <div className="p-6 rounded-2xl border border-indigo-200/80 dark:border-indigo-800/60 surface-glass bg-gradient-to-br from-indigo-50/70 via-white/80 to-cyan-50/70 dark:from-indigo-950/40 dark:via-slate-900/80 dark:to-cyan-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Belum Ada Mesin Terdaftar di Database Firestore
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
              {canManage
                ? 'Inisialisasi 4 mesin industri (CNC, Hydraulic Press, Compressor, Robot Arm), jadwal servis, dan stok suku cadang awal.'
                : 'Hubungi Admin atau Manager untuk menambahkan aset mesin ke dalam sistem.'}
            </p>
          </div>
          {canManage && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeed}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl grad-btn-primary text-white text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <Database className="w-4 h-4" />
              {seeding ? 'Mengisi Data...' : 'Inisialisasi Data Pabrik'}
            </button>
          )}
        </div>
      )}

      {/* Emergency Push Alert Banner */}
      {activeAlerts.length > 0 && (
        <div className="rounded-2xl border border-rose-300/80 dark:border-rose-800/70 bg-gradient-to-r from-rose-50 via-red-50 to-orange-50 dark:from-rose-950/60 dark:via-red-950/50 dark:to-orange-950/40 p-4 space-y-2.5 shadow-sm">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 text-rose-700 dark:text-rose-200 font-semibold text-sm">
              <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-rose-500 to-orange-500 text-white flex items-center justify-center shrink-0">
                <AlertOctagon className="w-4 h-4" />
              </span>
              <span>Peringatan Darurat Real-Time ({activeAlerts.length} Aktif)</span>
            </div>
          </div>
          <div className="divide-y divide-rose-200/70 dark:divide-rose-900/50">
            {activeAlerts.slice(0, 3).map((alertItem) => {
              const alertMessage = `[DARURAT MonitoringMesin] ${alertItem.machineName}: ${alertItem.message}`;
              const waHref = buildWhatsAppAlertHref(escalationSettings.whatsappNumber, alertMessage);
              const mailHref = buildEmailAlertHref(
                escalationSettings.escalationEmail,
                `[DARURAT] ${alertItem.machineName}`,
                `${alertMessage}\n\nSegera periksa mesin pada aplikasi MonitoringMesin.`
              );
              return (
                <div
                  key={alertItem.id}
                  className="py-2 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="text-xs sm:text-sm text-rose-950 dark:text-rose-100">
                    <span className="font-semibold">{alertItem.machineName}</span>
                    <span className="mx-2 text-rose-400">·</span>
                    <span>{alertItem.message}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg grad-btn-emerald text-white text-xs font-medium whitespace-nowrap"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                    <button
                      type="button"
                      disabled={sendingTgId === alertItem.id}
                      onClick={async () => {
                        setSendingTgId(alertItem.id);
                        try {
                          const res = await sendTelegramNotification({
                            title:
                              alertItem.severity === 'emergency'
                                ? 'DARURAT MonitoringMesin'
                                : 'Peringatan MonitoringMesin',
                            severity: alertItem.severity,
                            message: alertItem.message,
                            meta: {
                              machineName: alertItem.machineName,
                              eventType: 'Peringatan Dasbor',
                            },
                          });
                          setTgFeedback((prev) => ({
                            ...prev,
                            [alertItem.id]: res.ok
                              ? { type: 'ok', text: 'Terkirim' }
                              : { type: 'error', text: res.error || 'Gagal kirim' },
                          }));
                        } finally {
                          setSendingTgId(null);
                        }
                      }}
                      title={tgFeedback[alertItem.id]?.text || 'Kirim peringatan ini ke Telegram'}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-cyan-500 hover:brightness-95 disabled:opacity-60 text-white text-xs font-medium whitespace-nowrap transition-all"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {sendingTgId === alertItem.id
                        ? 'Mengirim...'
                        : tgFeedback[alertItem.id]?.type === 'ok'
                          ? 'Terkirim ke TG'
                          : 'Telegram'}
                    </button>
                    <a
                      href={mailHref}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg surface-glass border border-slate-200/80 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:brightness-95 transition-all whitespace-nowrap"
                    >
                      <Mail className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                      Email
                    </a>
                    {tgFeedback[alertItem.id]?.type === 'error' && (
                      <span className="text-[11px] text-rose-700 dark:text-rose-300 font-medium">
                        {tgFeedback[alertItem.id].text}
                      </span>
                    )}
                    {canManage && onUpdateAlert && (
                      <button
                        type="button"
                        onClick={() => openEditAlert(alertItem)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg surface-glass border border-slate-200/80 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:brightness-95 transition-all whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        Edit
                      </button>
                    )}
                    {canOperateSensors && (
                      <button
                        type="button"
                        onClick={() => onAcknowledgeAlert(alertItem.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg surface-glass border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-200 hover:bg-rose-100/70 dark:hover:bg-rose-900/40 transition-colors whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Konfirmasi Tangani
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4-Column KPI Strip (2x2 compact on mobile, 4-col on desktop) */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-3.5 sm:p-5 rounded-2xl border border-emerald-200/70 dark:border-emerald-900/50 surface-glass bg-gradient-to-br from-emerald-50/75 via-white/80 to-teal-50/60 dark:from-emerald-950/35 dark:via-slate-900/80 dark:to-teal-950/25">
          <div className="flex items-center justify-between text-[11px] sm:text-xs font-medium text-slate-600 dark:text-slate-300 mb-2 gap-2">
            <span className="truncate">Mesin Operasional</span>
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-500 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Activity className="w-4 h-4" />
            </span>
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {operationalCount} / {scopedMachines.length}
          </div>
          <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 mt-1">
            {scopedMachines.filter((m) => m.status === 'critical').length} kritis · {scopedMachines.filter((m) => m.status === 'warning').length} peringatan
          </p>
        </div>

        <div className="p-3.5 sm:p-5 rounded-2xl border border-indigo-200/70 dark:border-indigo-900/50 surface-glass bg-gradient-to-br from-indigo-50/75 via-white/80 to-sky-50/60 dark:from-indigo-950/35 dark:via-slate-900/80 dark:to-sky-950/25">
          <div className="flex items-center justify-between text-[11px] sm:text-xs font-medium text-slate-600 dark:text-slate-300 mb-2 gap-2">
            <span className="truncate">Rata-Rata Health</span>
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-sky-500 text-white flex items-center justify-center shrink-0 shadow-sm">
              <CheckCircle2 className="w-4 h-4" />
            </span>
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {avgHealth}%
          </div>
          <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 mt-1">
            Suhu, vibrasi, & daya
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('reports')}
          className="text-left p-3.5 sm:p-5 rounded-2xl border border-rose-200/70 dark:border-rose-900/50 surface-glass bg-gradient-to-br from-rose-50/75 via-white/80 to-orange-50/60 dark:from-rose-950/35 dark:via-slate-900/80 dark:to-orange-950/25 hover:border-rose-300 dark:hover:border-rose-700 transition-all"
        >
          <div className="flex items-center justify-between text-[11px] sm:text-xs font-medium text-slate-600 dark:text-slate-300 mb-2 gap-2">
            <span className="truncate">Kerusakan Aktif</span>
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-rose-500 to-orange-500 text-white flex items-center justify-center shrink-0 shadow-sm">
              <Wrench className="w-4 h-4" />
            </span>
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {openReportsCount}
          </div>
          <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 mt-1">
            Total {scopedReports.length} laporan (E2EE)
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('schedules')}
          className="text-left p-3.5 sm:p-5 rounded-2xl border border-amber-200/70 dark:border-amber-900/50 surface-glass bg-gradient-to-br from-amber-50/75 via-white/80 to-yellow-50/60 dark:from-amber-950/35 dark:via-slate-900/80 dark:to-yellow-950/25 hover:border-amber-300 dark:hover:border-amber-700 transition-all"
        >
          <div className="flex items-center justify-between text-[11px] sm:text-xs font-medium text-slate-600 dark:text-slate-300 mb-2 gap-2">
            <span className="truncate">Servis & Stok</span>
            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-500 to-rose-500 text-white flex items-center justify-center shrink-0 shadow-sm">
              <CalendarClock className="w-4 h-4" />
            </span>
          </div>
          <div className="font-mono text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {dueSchedules.length} Jadwal
          </div>
          <p className="text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 mt-1">
            {lowStockParts.length} part stok menipis
          </p>
        </button>
      </div>

      {/* Active LOTO Safety Banner (Visible to all roles) */}
      {activeLotos.length > 0 && (
        <div className="p-4 rounded-2xl border border-amber-300/80 dark:border-amber-800/70 bg-gradient-to-r from-amber-50/90 via-orange-50/80 to-rose-50/80 dark:from-amber-950/40 dark:via-orange-950/30 dark:to-rose-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-amber-500 to-rose-500 text-white flex items-center justify-center shrink-0">
              <Lock className="w-4 h-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-amber-950 dark:text-amber-100">
                {activeLotos.length} Mesin Sedang Dikunci LOTO (Dilarang Dioperasikan)
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-200 mt-0.5">
                {activeLotos
                  .slice(0, 3)
                  .map((l) => `${l.machineCode} (Tag ${l.tagNumber})`)
                  .join(' · ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('operations')}
            className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold whitespace-nowrap shrink-0"
          >
            Buka LOTO & Shift
          </button>
        </div>
      )}

      {/* Manager-Only Reliability Engineering Metrics (MTTR, MTBF & OEE) & Visual Analytics */}
      {isManager && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl border border-violet-200/70 dark:border-violet-900/50 surface-glass bg-gradient-to-br from-indigo-50/65 via-white/80 to-violet-50/65 dark:from-indigo-950/30 dark:via-slate-900/80 dark:to-violet-950/25 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  MTTR (Mean Time To Repair)
                </p>
                <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                  {mttrMtbf.mttrMinutes > 0 ? `${mttrMtbf.mttrMinutes} Menit` : 'Belum Ada Data'}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Rata-rata pemulihan ({mttrMtbf.measuredRepairs} selesai)
                </p>
              </div>
              <span className="w-11 h-11 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                <Clock className="w-6 h-6" />
              </span>
            </div>

            <div className="p-5 rounded-2xl border border-emerald-200/70 dark:border-emerald-900/50 surface-glass bg-gradient-to-br from-emerald-50/65 via-white/80 to-cyan-50/65 dark:from-emerald-950/30 dark:via-slate-900/80 dark:to-cyan-950/25 flex items-center justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  MTBF (Mean Time Between Failures)
                </p>
                <div className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
                  {mttrMtbf.mtbfHours} Jam
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Jeda antar gangguan ({scopedMachines.length} unit aktif)
                </p>
              </div>
              <span className="w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-500 to-cyan-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                <ShieldCheck className="w-6 h-6" />
              </span>
            </div>

            <button
              type="button"
              onClick={() => onNavigateTab('executive')}
              className="text-left p-5 rounded-2xl border border-sky-200/70 dark:border-sky-900/50 surface-glass bg-gradient-to-br from-sky-50/70 via-white/80 to-fuchsia-50/60 dark:from-sky-950/30 dark:via-slate-900/80 dark:to-fuchsia-950/25 hover:border-sky-300 dark:hover:border-sky-700 transition-all flex items-center justify-between gap-4"
            >
              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  OEE Armada
                </p>
                <div className="font-mono text-2xl font-bold grad-text tabular-nums mt-1">
                  {oeeMetrics.oeePercent}%
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 font-mono">
                  Avail {oeeMetrics.availabilityPercent}% · Perf {oeeMetrics.performancePercent}% · Qual {oeeMetrics.qualityPercent}%
                </p>
              </div>
              <span className="w-11 h-11 rounded-xl bg-gradient-to-br from-sky-500 via-indigo-500 to-fuchsia-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                <Gauge className="w-6 h-6" />
              </span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
            <div className="lg:col-span-7 min-w-0 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 sm:mb-5">
                <div>
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                    Grafik Performa Sensor IoT Real-Time
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Tren Suhu (°C), Health Score (%), dan Vibrasi (x10 mm/s)
                  </p>
                </div>
                <select
                  value={selectedMachineId}
                  onChange={(e) => setSelectedMachineId(e.target.value)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  <option value="all">Semua Mesin ({scopedMachines.length})</option>
                  {scopedMachines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} — {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="h-60 sm:h-72 lg:h-80 w-full">
                {chartSeries.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={chartSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                      <defs>
                        <linearGradient id="tempGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#f97316" stopOpacity={0.34} />
                          <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="healthGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#6366f1" stopOpacity={0.34} />
                          <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                        </linearGradient>
                        <linearGradient id="vibGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#14b8a6" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                      <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'rgba(15, 23, 42, 0.94)',
                          border: '1px solid rgba(99, 102, 241, 0.45)',
                          borderRadius: '12px',
                          color: '#f8fafc',
                          fontSize: '12px',
                        }}
                      />
                      <Area
                        type="monotone"
                        dataKey="healthScore"
                        name="Health Score (%)"
                        stroke="#6366f1"
                        strokeWidth={2.2}
                        fill="url(#healthGrad)"
                      />
                      <Area
                        type="monotone"
                        dataKey="temperature"
                        name="Suhu (°C)"
                        stroke="#f97316"
                        strokeWidth={2.2}
                        fill="url(#tempGrad)"
                      />
                      <Area
                        type="monotone"
                        dataKey="vibration"
                        name="Vibrasi (x0.1 mm/s)"
                        stroke="#10b981"
                        strokeWidth={2}
                        fill="url(#vibGrad)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                    Belum ada riwayat pembacaan sensor IoT.
                  </div>
                )}
              </div>

              {hasMoreTelemetry && onLoadMoreTelemetry && (
                <div className="mt-4 pt-3 border-t border-slate-200/70 dark:border-slate-800/70 flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    Menampilkan {telemetryLogs.length} log sensor terbaru
                  </span>
                  <button
                    type="button"
                    disabled={loadingMoreTelemetry}
                    onClick={onLoadMoreTelemetry}
                    className="min-h-[36px] px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 hover:bg-indigo-50/70 dark:hover:bg-indigo-950/30 disabled:opacity-60 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    {loadingMoreTelemetry ? 'Memuat Log...' : 'Muat Log Lebih Lama (+30)'}
                  </button>
                </div>
              )}
            </div>

            <div className="lg:col-span-5 min-w-0 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass shadow-sm">
              <div className="mb-4 sm:mb-5">
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Analitik Harian Beban Daya & Kesehatan Unit
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Perbandingan Health Score (%) vs Daya Listrik (kW) per mesin
                </p>
              </div>

              <div className="h-60 sm:h-72 lg:h-80 w-full">
                {dailySummarySeries.length > 0 ? (
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dailySummarySeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                      <defs>
                        <linearGradient id="healthBarGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#10b981" />
                          <stop offset="100%" stopColor="#06b6d4" />
                        </linearGradient>
                        <linearGradient id="powerBarGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#6366f1" />
                          <stop offset="100%" stopColor="#0ea5e9" />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                      <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: 'rgba(15, 23, 42, 0.94)',
                          border: '1px solid rgba(99, 102, 241, 0.45)',
                          borderRadius: '12px',
                          color: '#f8fafc',
                          fontSize: '12px',
                        }}
                      />
                      <Bar dataKey="health" name="Health (%)" fill="url(#healthBarGrad)" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="powerKw" name="Daya (kW)" fill="url(#powerBarGrad)" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                    Belum ada data mesin untuk analitik harian.
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Pengelompokan Performa per Divisi */}
      {divisionSummary.length > 0 && (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass overflow-hidden shadow-sm">
          <div className="px-5 py-4 border-b border-slate-200/70 dark:border-slate-800/70 bg-gradient-to-r from-indigo-50/50 via-transparent to-cyan-50/50 dark:from-indigo-950/30 dark:via-transparent dark:to-cyan-950/20 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Pengelompokan Mesin & Performa per Divisi
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Klik baris divisi untuk memfilter grafik dasbor berdasarkan divisi tersebut
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('machines')}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
            >
              Kelola Mesin per Divisi
            </button>
          </div>
          {/* Mobile Cards for Divisions */}
          <div className="sm:hidden divide-y divide-slate-100/80 dark:divide-slate-800/80">
            {divisionSummary.map((div) => {
              const isSelected = selectedDivision === div.divName;
              return (
                <button
                  key={div.divName}
                  type="button"
                  onClick={() =>
                    setSelectedDivision((prev) => (prev === div.divName ? 'all' : div.divName))
                  }
                  className={`w-full text-left p-4 transition-colors ${
                    isSelected
                      ? 'bg-gradient-to-r from-indigo-50/90 to-cyan-50/80 dark:from-indigo-950/40 dark:to-cyan-950/30'
                      : 'hover:bg-indigo-50/40 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="font-medium text-sm text-slate-900 dark:text-white truncate">
                      {div.divName}
                    </span>
                    <span className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums shrink-0">
                      Health {div.avgHealth}%
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                    <span>{div.operational}/{div.total} Operasional</span>
                    {div.issues > 0 && (
                      <span className="text-amber-600 dark:text-amber-400">{div.issues} Isu</span>
                    )}
                    <span>{div.avgTemp} °C</span>
                    <span>{div.totalPowerKw} kW</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Desktop Table for Divisions */}
          <div className="hidden sm:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/70 dark:border-slate-800/70 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Divisi</th>
                  <th className="py-3 px-4 text-right">Total Unit</th>
                  <th className="py-3 px-4 text-right">Operasional</th>
                  <th className="py-3 px-4 text-right">Perlu Perhatian</th>
                  <th className="py-3 px-4 text-right">Rata-Rata Health</th>
                  <th className="py-3 px-4 text-right">Suhu Rata-Rata</th>
                  <th className="py-3 px-4 text-right">Total Daya</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/80 dark:divide-slate-800/80 text-sm">
                {divisionSummary.map((div) => {
                  const isSelected = selectedDivision === div.divName;
                  return (
                    <tr
                      key={div.divName}
                      onClick={() =>
                        setSelectedDivision((prev) => (prev === div.divName ? 'all' : div.divName))
                      }
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-gradient-to-r from-indigo-50/90 to-cyan-50/75 dark:from-indigo-950/40 dark:to-cyan-950/30'
                          : 'hover:bg-indigo-50/40 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">
                        {div.divName}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{div.total}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        {div.operational}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                        {div.issues}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums">
                        {div.avgHealth}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{div.avgTemp} °C</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">{div.totalPowerKw} kW</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Bottom Split: Service Reminders + Low Stock Parts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-2xl border border-amber-200/70 dark:border-amber-900/50 surface-glass bg-gradient-to-br from-amber-50/50 via-white/80 to-orange-50/40 dark:from-amber-950/25 dark:via-slate-900/80 dark:to-orange-950/20 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Notifikasi Pengingat Perawatan Berkala
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('schedules')}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Kelola Jadwal
            </button>
          </div>
          {dueSchedules.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
              Semua jadwal servis berkala dalam kondisi aman.
            </p>
          ) : (
            <div className="divide-y divide-slate-100/80 dark:divide-slate-800/80">
              {dueSchedules.slice(0, 5).map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {item.machineCode} · {item.machineName} · Jatuh tempo {item.dueDate}
                    </p>
                  </div>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      item.isOverdue
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  >
                    {item.isOverdue ? 'Terlambat' : 'Segera Servis'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="p-5 rounded-2xl border border-fuchsia-200/70 dark:border-fuchsia-900/50 surface-glass bg-gradient-to-br from-rose-50/45 via-white/80 to-fuchsia-50/45 dark:from-rose-950/25 dark:via-slate-900/80 dark:to-fuchsia-950/20 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Peringatan Stok Suku Cadang Menipis
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('parts')}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              Buka Gudang
            </button>
          </div>
          {lowStockParts.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
              Semua stok suku cadang berada di atas batas minimum.
            </p>
          ) : (
            <div className="divide-y divide-slate-100/80 dark:divide-slate-800/80">
              {lowStockParts.slice(0, 5).map((part) => (
                <div key={part.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {part.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                      {part.partNumber} · {part.location}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono text-sm font-semibold text-red-600 dark:text-red-400 tabular-nums">
                      {part.stock} {part.unit}
                    </span>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Min {part.minStock} {part.unit}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {editingAlert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Edit Peringatan Darurat
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {editingAlert.machineName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAlert(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAlertEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tingkat Peringatan
                </label>
                <select
                  value={editAlertSeverity}
                  onChange={(e) => setEditAlertSeverity(e.target.value as 'warning' | 'emergency')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="warning">Peringatan (Warning)</option>
                  <option value="emergency">Darurat (Emergency)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Pesan Peringatan
                </label>
                <textarea
                  required
                  minLength={3}
                  maxLength={400}
                  rows={3}
                  value={editAlertMessage}
                  onChange={(e) => setEditAlertMessage(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editAlertAck}
                  onChange={(e) => setEditAlertAck(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Tandai sudah ditangani (Tutup dari banner aktif)</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingAlert(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingAlert}
                  className="px-4 py-2 rounded-xl grad-btn-primary disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {savingAlert ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
