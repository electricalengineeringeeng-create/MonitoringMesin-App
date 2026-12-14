import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CalendarClock,
  Camera,
  Clock,
  Cpu,
  Download,
  FileSpreadsheet,
  Gauge,
  History,
  Pencil,
  Plus,
  Search,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  HISTORY_TYPE_META,
  MACHINE_PHOTO_PRESETS,
  MACHINE_STATUS_META,
  type DamageReport,
  type Machine,
  type MachineHistoryEntry,
  type MachineHistoryType,
  type ServiceSchedule,
  type SparePart,
  type TelemetryLog,
  type UserProfile,
  type UserRole,
} from '../types/cmms';
import {
  computeOeeMetrics,
  exportMachineHistoryToExcel,
  exportMachineHistoryToPDF,
} from '../utils/exportReports';
import { PhotoEditorModal } from './PhotoEditorModal';

interface MachineHistoryViewProps {
  role: UserRole;
  userProfile: UserProfile;
  machines: Machine[];
  spareParts: SparePart[];
  histories: MachineHistoryEntry[];
  reports: DamageReport[];
  decryptedNotes: Record<string, string>;
  schedules: ServiceSchedule[];
  telemetryLogs: TelemetryLog[];
  selectedMachineId: string;
  onSelectMachineId: (machineId: string) => void;
  onAddHistory: (input: {
    machine: Machine;
    eventDate: string;
    category: MachineHistoryType;
    title: string;
    notes: string;
    technicianName: string;
    downtimeMinutes: number;
    partsUsed?: string;
    costIdr?: number;
    photoDataUrl?: string;
  }) => Promise<void>;
  onUpdateHistory: (
    historyId: string,
    machineId: string,
    input: {
      eventDate: string;
      category: MachineHistoryType;
      title: string;
      notes: string;
      technicianName: string;
      downtimeMinutes: number;
      partsUsed?: string;
      costIdr?: number;
      photoDataUrl?: string;
    }
  ) => Promise<void>;
  onDeleteHistory: (historyId: string) => Promise<void>;
}

type TimelineItem = {
  id: string;
  sortTime: number;
  dateLabel: string;
  source: 'history' | 'report' | 'schedule' | 'telemetry';
  machineCode: string;
  machineName: string;
  title: string;
  detail: string;
  badgeLabel: string;
  badgeClass: string;
  meta: string;
  historyEntry?: MachineHistoryEntry;
};

function toMillis(ts: unknown, fallbackDate?: string): number {
  if (ts && typeof ts === 'object') {
    if ('toMillis' in ts && typeof (ts as { toMillis: () => number }).toMillis === 'function') {
      return (ts as { toMillis: () => number }).toMillis();
    }
    if ('seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
      return (ts as { seconds: number }).seconds * 1000;
    }
  }
  if (fallbackDate) {
    const parsed = Date.parse(fallbackDate);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

function formatDateFromTs(ts: unknown, fallback = '-'): string {
  const ms = toMillis(ts);
  if (!ms) return fallback;
  return new Date(ms).toISOString().slice(0, 10);
}

export function MachineHistoryView({
  role,
  userProfile,
  machines,
  spareParts,
  histories,
  reports,
  decryptedNotes,
  schedules,
  telemetryLogs,
  selectedMachineId,
  onSelectMachineId,
  onAddHistory,
  onUpdateHistory,
  onDeleteHistory,
}: MachineHistoryViewProps) {
  const [viewMode, setViewMode] = useState<'records' | 'timeline' | 'analytics'>('records');
  const [trendRange, setTrendRange] = useState<'7d' | '30d' | 'all'>('30d');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MachineHistoryType>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [exportingType, setExportingType] = useState<'pdf' | 'excel' | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingEntry, setEditingEntry] = useState<MachineHistoryEntry | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Modal form fields
  const [formMachineId, setFormMachineId] = useState<string>('');
  const [formDate, setFormDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [formCategory, setFormCategory] = useState<MachineHistoryType>('preventive');
  const [formTitle, setFormTitle] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formTech, setFormTech] = useState(userProfile.displayName || '');
  const [formDowntime, setFormDowntime] = useState('30');
  const [formPartsUsed, setFormPartsUsed] = useState('');
  const [formCostIdr, setFormCostIdr] = useState('0');
  const [formPhotoUrl, setFormPhotoUrl] = useState('');

  // Photo editors (inside modal or directly on existing card)
  const [editingFormPhoto, setEditingFormPhoto] = useState(false);
  const [directPhotoEntry, setDirectPhotoEntry] = useState<MachineHistoryEntry | null>(null);

  const canEdit =
    role === 'admin' || role === 'manager' || role === 'supervisor' || role === 'technician';
  const canDelete = role === 'admin' || role === 'manager';

  const selectedMachine = useMemo(
    () => machines.find((m) => m.id === selectedMachineId) || null,
    [machines, selectedMachineId]
  );

  const machineMap = useMemo(() => new Map(machines.map((m) => [m.id, m])), [machines]);

  const filteredHistories = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return histories.filter((h) => {
      const matchMachine = selectedMachineId === 'all' || h.machineId === selectedMachineId;
      const matchCat = categoryFilter === 'all' || h.category === categoryFilter;
      const matchQuery =
        !q ||
        h.title.toLowerCase().includes(q) ||
        h.notes.toLowerCase().includes(q) ||
        h.machineCode.toLowerCase().includes(q) ||
        h.machineName.toLowerCase().includes(q) ||
        h.technicianName.toLowerCase().includes(q) ||
        (h.partsUsed || '').toLowerCase().includes(q);
      return matchMachine && matchCat && matchQuery;
    });
  }, [histories, selectedMachineId, categoryFilter, searchTerm]);

  const scopedReports = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return reports.filter((r) => {
      const matchMachine = selectedMachineId === 'all' || r.machineId === selectedMachineId;
      const note = (decryptedNotes[r.id] || '').toLowerCase();
      const matchQuery =
        !q ||
        r.title.toLowerCase().includes(q) ||
        r.machineCode.toLowerCase().includes(q) ||
        r.machineName.toLowerCase().includes(q) ||
        note.includes(q);
      return matchMachine && matchQuery;
    });
  }, [reports, selectedMachineId, searchTerm, decryptedNotes]);

  const scopedSchedules = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return schedules.filter((s) => {
      const matchMachine = selectedMachineId === 'all' || s.machineId === selectedMachineId;
      const matchQuery =
        !q ||
        s.title.toLowerCase().includes(q) ||
        s.machineCode.toLowerCase().includes(q) ||
        s.machineName.toLowerCase().includes(q) ||
        (s.notes || '').toLowerCase().includes(q);
      return matchMachine && matchQuery;
    });
  }, [schedules, selectedMachineId, searchTerm]);

  const scopedTelemetry = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return telemetryLogs.filter((t) => {
      const matchMachine = selectedMachineId === 'all' || t.machineId === selectedMachineId;
      const matchQuery =
        !q ||
        t.machineId.toLowerCase().includes(q) ||
        t.machineName.toLowerCase().includes(q);
      return matchMachine && matchQuery;
    });
  }, [telemetryLogs, selectedMachineId, searchTerm]);

  const timelineItems = useMemo<TimelineItem[]>(() => {
    const items: TimelineItem[] = [];

    filteredHistories.forEach((h) => {
      const meta = HISTORY_TYPE_META[h.category];
      items.push({
        id: `hist-${h.id}`,
        sortTime: Date.parse(h.eventDate) || toMillis(h.updatedAt) || toMillis(h.createdAt),
        dateLabel: h.eventDate,
        source: 'history',
        machineCode: h.machineCode,
        machineName: h.machineName,
        title: h.title,
        detail: h.notes,
        badgeLabel: meta?.label || h.category,
        badgeClass: meta?.badgeClass || 'bg-slate-100 text-slate-700 border-slate-200',
        meta: `Teknisi: ${h.technicianName} · Downtime ${h.downtimeMinutes || 0} mnt${
          h.costIdr ? ` · Rp ${h.costIdr.toLocaleString('id-ID')}` : ''
        }`,
        historyEntry: h,
      });
    });

    scopedReports.forEach((r) => {
      const dLabel = formatDateFromTs(r.createdAt, '-');
      items.push({
        id: `rep-${r.id}`,
        sortTime: toMillis(r.createdAt),
        dateLabel: dLabel,
        source: 'report',
        machineCode: r.machineCode,
        machineName: r.machineName,
        title: `Insiden: ${r.title}`,
        detail: decryptedNotes[r.id] || '[Catatan terenkripsi E2EE]',
        badgeLabel: `Kerusakan · ${r.status.toUpperCase()}`,
        badgeClass:
          'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
        meta: `Pelapor: ${r.reporterName}${r.assignedTo ? ` · PIC: ${r.assignedTo}` : ''}${
          r.repairMinutes ? ` · Perbaikan ${r.repairMinutes} mnt` : ''
        }`,
      });
    });

    scopedSchedules.forEach((s) => {
      items.push({
        id: `sch-${s.id}`,
        sortTime: Date.parse(s.dueDate) || toMillis(s.updatedAt),
        dateLabel: s.dueDate,
        source: 'schedule',
        machineCode: s.machineCode,
        machineName: s.machineName,
        title: `Jadwal Servis: ${s.title}`,
        detail: s.notes || `Pemeliharaan tipe ${s.maintenanceType}.`,
        badgeLabel: `Jadwal · ${s.status.toUpperCase()}`,
        badgeClass:
          'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
        meta: `Tipe: ${s.maintenanceType} · Prioritas: ${s.priority}${
          s.assignedTo ? ` · PIC: ${s.assignedTo}` : ''
        }`,
      });
    });

    scopedTelemetry.slice(0, 25).forEach((t) => {
      const m = machineMap.get(t.machineId);
      items.push({
        id: `tel-${t.id}`,
        sortTime: toMillis(t.recordedAt, t.dateKey),
        dateLabel: t.dateKey,
        source: 'telemetry',
        machineCode: m?.code || t.machineId,
        machineName: t.machineName,
        title: `Rekam Sensor IoT — Health ${t.healthScore}%`,
        detail: `Suhu ${t.temperature.toFixed(1)}°C · Vibrasi ${t.vibration.toFixed(2)} mm/s · Tekanan ${t.pressure.toFixed(1)} Bar · ${t.rpm} RPM · ${t.powerKw.toFixed(1)} kW`,
        badgeLabel: 'Log Telemetry',
        badgeClass:
          'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        meta: `Health Score: ${t.healthScore}%`,
      });
    });

    return items.sort((a, b) => b.sortTime - a.sortTime);
  }, [filteredHistories, scopedReports, scopedSchedules, scopedTelemetry, decryptedNotes, machineMap]);

  const totalDowntimeMinutes = useMemo(
    () => filteredHistories.reduce((sum, h) => sum + (h.downtimeMinutes || 0), 0),
    [filteredHistories]
  );

  const totalCostIdr = useMemo(
    () => filteredHistories.reduce((sum, h) => sum + (h.costIdr || 0), 0),
    [filteredHistories]
  );

  const scopedMachines = useMemo(() => {
    if (selectedMachineId === 'all') return machines;
    return machines.filter((m) => m.id === selectedMachineId);
  }, [machines, selectedMachineId]);

  const oeeMetrics = useMemo(
    () => computeOeeMetrics(scopedMachines, filteredHistories, scopedReports),
    [scopedMachines, filteredHistories, scopedReports]
  );

  const trendSeries = useMemo(() => {
    const now = Date.now();
    const cutoff =
      trendRange === '7d'
        ? now - 7 * 86400000
        : trendRange === '30d'
          ? now - 30 * 86400000
          : 0;

    const filtered = scopedTelemetry.filter((t) => {
      if (cutoff === 0) return true;
      const ms = toMillis(t.recordedAt, t.dateKey);
      return ms === 0 || ms >= cutoff;
    });

    return [...filtered]
      .reverse()
      .map((t) => {
        const machineCode = machineMap.get(t.machineId)?.code || t.machineId;
        return {
          label: `${t.dateKey} · ${machineCode}`,
          temperature: Number(t.temperature.toFixed(1)),
          vibration: Number((t.vibration * 10).toFixed(1)),
          healthScore: t.healthScore,
          pressure: Number(t.pressure.toFixed(1)),
          powerKw: Number(t.powerKw.toFixed(1)),
        };
      });
  }, [scopedTelemetry, trendRange, machineMap]);

  const divisionCostSummary = useMemo(() => {
    const map = new Map<
      string,
      { divName: string; unitCount: number; recordCount: number; downtimeMinutes: number; costIdr: number }
    >();
    machines.forEach((m) => {
      const divName = m.division?.trim() || 'Divisi Umum';
      const entry = map.get(divName) || {
        divName,
        unitCount: 0,
        recordCount: 0,
        downtimeMinutes: 0,
        costIdr: 0,
      };
      entry.unitCount += 1;
      map.set(divName, entry);
    });
    filteredHistories.forEach((h) => {
      const divName = machineMap.get(h.machineId)?.division?.trim() || 'Divisi Umum';
      const entry = map.get(divName) || {
        divName,
        unitCount: 0,
        recordCount: 0,
        downtimeMinutes: 0,
        costIdr: 0,
      };
      entry.recordCount += 1;
      entry.downtimeMinutes += h.downtimeMinutes || 0;
      entry.costIdr += h.costIdr || 0;
      map.set(divName, entry);
    });
    return Array.from(map.values()).sort((a, b) => b.costIdr - a.costIdr || b.downtimeMinutes - a.downtimeMinutes);
  }, [machines, filteredHistories, machineMap]);

  const openAddModal = () => {
    const defaultMachine = selectedMachine || machines[0] || null;
    setEditingEntry(null);
    setFormMachineId(defaultMachine?.id || '');
    setFormDate(new Date().toISOString().slice(0, 10));
    setFormCategory('preventive');
    setFormTitle('');
    setFormNotes('');
    setFormTech(userProfile.displayName || 'Teknisi');
    setFormDowntime('30');
    setFormPartsUsed('');
    setFormCostIdr('0');
    setFormPhotoUrl('');
    setModalOpen(true);
  };

  const openEditModal = (entry: MachineHistoryEntry) => {
    setEditingEntry(entry);
    setFormMachineId(entry.machineId);
    setFormDate(entry.eventDate || new Date().toISOString().slice(0, 10));
    setFormCategory(entry.category);
    setFormTitle(entry.title);
    setFormNotes(entry.notes);
    setFormTech(entry.technicianName);
    setFormDowntime(String(entry.downtimeMinutes ?? 0));
    setFormPartsUsed(entry.partsUsed || '');
    setFormCostIdr(String(entry.costIdr ?? 0));
    setFormPhotoUrl(entry.photoDataUrl || '');
    setModalOpen(true);
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || !formNotes.trim()) return;
    setSaving(true);
    try {
      if (editingEntry) {
        await onUpdateHistory(editingEntry.id, editingEntry.machineId, {
          eventDate: formDate,
          category: formCategory,
          title: formTitle,
          notes: formNotes,
          technicianName: formTech,
          downtimeMinutes: Number(formDowntime) || 0,
          partsUsed: formPartsUsed,
          costIdr: Number(formCostIdr) || 0,
          photoDataUrl: formPhotoUrl,
        });
      } else {
        const targetMachine = machines.find((m) => m.id === formMachineId);
        if (!targetMachine) return;
        await onAddHistory({
          machine: targetMachine,
          eventDate: formDate,
          category: formCategory,
          title: formTitle,
          notes: formNotes,
          technicianName: formTech,
          downtimeMinutes: Number(formDowntime) || 0,
          partsUsed: formPartsUsed,
          costIdr: Number(formCostIdr) || 0,
          photoDataUrl: formPhotoUrl,
        });
      }
      setModalOpen(false);
      setEditingEntry(null);
    } finally {
      setSaving(false);
    }
  };

  const handleInsertPart = (partId: string) => {
    if (!partId) return;
    const part = spareParts.find((p) => p.id === partId);
    if (!part) return;
    const snippet = `1 ${part.unit} ${part.name} (${part.partNumber})`;
    setFormPartsUsed((prev) => (prev.trim() ? `${prev.trim()}, ${snippet}` : snippet).slice(0, 300));
    if (!formCostIdr || Number(formCostIdr) === 0) {
      setFormCostIdr(String(part.unitPrice || 0));
    }
  };

  const scopeLabel = selectedMachine
    ? `${selectedMachine.code} — ${selectedMachine.name}`
    : 'Semua Mesin';

  const handleExportPdf = async () => {
    setExportingType('pdf');
    try {
      await exportMachineHistoryToPDF({
        scopeLabel,
        histories: filteredHistories,
        reports: scopedReports,
        schedules: scopedSchedules,
        decryptedNotes,
      });
    } catch (err) {
      console.warn('Gagal ekspor histori PDF:', err);
    } finally {
      setExportingType(null);
    }
  };

  const handleExportExcel = async () => {
    setExportingType('excel');
    try {
      await exportMachineHistoryToExcel({
        scopeLabel,
        histories: filteredHistories,
        reports: scopedReports,
        schedules: scopedSchedules,
        decryptedNotes,
      });
    } catch (err) {
      console.warn('Gagal ekspor histori Excel:', err);
    } finally {
      setExportingType(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight grad-text">
            Histori Mesin & Jejak Perawatan
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
            Rekam jejak perbaikan, servis rutin, penggantian suku cadang, kalibrasi, serta timeline terpadu per mesin
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={exportingType !== null}
            onClick={handleExportPdf}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 surface-glass hover:border-indigo-300 disabled:opacity-60 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
            {exportingType === 'pdf' ? 'Menyiapkan PDF...' : 'Ekspor PDF'}
          </button>
          <button
            type="button"
            disabled={exportingType !== null}
            onClick={handleExportExcel}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 surface-glass hover:border-emerald-300 disabled:opacity-60 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            {exportingType === 'excel' ? 'Menyiapkan Excel...' : 'Ekspor Excel'}
          </button>

          {canEdit && (
            <button
              type="button"
              disabled={machines.length === 0}
              onClick={openAddModal}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl grad-btn-primary disabled:opacity-50 text-white text-xs sm:text-sm font-semibold"
            >
              <Plus className="w-4 h-4" />
              Tambah Catatan Histori
            </button>
          )}
        </div>
      </div>

      {/* Selected Machine Banner */}
      {selectedMachine && (
        <div className="p-4 rounded-2xl border border-indigo-200/80 dark:border-indigo-800/60 surface-glass bg-gradient-to-r from-indigo-50/80 via-sky-50/60 to-emerald-50/70 dark:from-indigo-950/40 dark:via-slate-900/80 dark:to-emerald-950/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-16 h-12 rounded-xl overflow-hidden bg-slate-200 dark:bg-slate-800 shrink-0 flex items-center justify-center">
              {selectedMachine.imageUrl ? (
                <img
                  src={selectedMachine.imageUrl}
                  alt={selectedMachine.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Cpu className="w-5 h-5 text-slate-400" />
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <p className="font-mono text-xs text-indigo-700 dark:text-indigo-300">
                  {selectedMachine.code} · {selectedMachine.barcode} · {selectedMachine.division || 'Divisi Umum'}
                </p>
                <span
                  className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                    MACHINE_STATUS_META[selectedMachine.status].badgeClass
                  }`}
                >
                  {MACHINE_STATUS_META[selectedMachine.status].label}
                </span>
              </div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white truncate">
                {selectedMachine.name}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                {selectedMachine.location} · Health {selectedMachine.healthScore}% · Servis terakhir{' '}
                {selectedMachine.lastServiceDate}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onSelectMachineId('all')}
            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-indigo-300 dark:border-indigo-700 surface-glass text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 shrink-0"
          >
            Tampilkan Semua Mesin
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 rounded-2xl border border-indigo-200/70 dark:border-indigo-900/50 surface-glass bg-gradient-to-br from-indigo-50/70 via-white/80 to-cyan-50/60 dark:from-indigo-950/35 dark:via-slate-900/80 dark:to-cyan-950/25">
          <p className="text-xs text-slate-600 dark:text-slate-300">Catatan Histori</p>
          <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            {filteredHistories.length}
          </p>
        </div>
        <div className="p-4 rounded-2xl border border-amber-200/70 dark:border-amber-900/50 surface-glass bg-gradient-to-br from-amber-50/70 via-white/80 to-orange-50/60 dark:from-amber-950/35 dark:via-slate-900/80 dark:to-orange-950/25">
          <p className="text-xs text-slate-600 dark:text-slate-300">Total Downtime</p>
          <p className="font-mono text-2xl font-bold text-amber-600 dark:text-amber-400 tabular-nums mt-1">
            {totalDowntimeMinutes} mnt
          </p>
        </div>
        <div className="p-4 rounded-2xl border border-violet-200/70 dark:border-violet-900/50 surface-glass bg-gradient-to-br from-violet-50/70 via-white/80 to-fuchsia-50/60 dark:from-violet-950/35 dark:via-slate-900/80 dark:to-fuchsia-950/25">
          <p className="text-xs text-slate-600 dark:text-slate-300">Estimasi Biaya</p>
          <p className="font-mono text-xl sm:text-2xl font-bold text-indigo-600 dark:text-indigo-400 tabular-nums mt-1 truncate">
            Rp {totalCostIdr.toLocaleString('id-ID')}
          </p>
        </div>
        <div className="p-4 rounded-2xl border border-emerald-200/70 dark:border-emerald-900/50 surface-glass bg-gradient-to-br from-emerald-50/70 via-white/80 to-teal-50/60 dark:from-emerald-950/35 dark:via-slate-900/80 dark:to-teal-950/25">
          <p className="text-xs text-slate-600 dark:text-slate-300">Insiden & Jadwal Terkait</p>
          <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums mt-1">
            {scopedReports.length + scopedSchedules.length}
          </p>
        </div>
      </div>

      {/* Filters & Mode Toggle */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
          <select
            value={selectedMachineId}
            onChange={(e) => onSelectMachineId(e.target.value)}
            aria-label="Filter mesin histori"
            className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200"
          >
            <option value="all">Semua Mesin ({machines.length} unit)</option>
            {machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.code} — {m.name}
              </option>
            ))}
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | MachineHistoryType)}
            aria-label="Filter kategori histori"
            className="min-h-[40px] px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200"
          >
            <option value="all">Semua Kategori</option>
            {(Object.keys(HISTORY_TYPE_META) as MachineHistoryType[]).map((cat) => (
              <option key={cat} value={cat}>
                {HISTORY_TYPE_META[cat].label}
              </option>
            ))}
          </select>

          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari judul, teknisi, part, atau catatan..."
              className="w-full min-h-[40px] pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs sm:text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:flex items-center gap-1 p-1 rounded-xl surface-glass border border-slate-200/80 dark:border-slate-800/80 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('records')}
            className={`min-h-[34px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
              viewMode === 'records'
                ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            Catatan Histori ({filteredHistories.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('timeline')}
            className={`min-h-[34px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
              viewMode === 'timeline'
                ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            Timeline Terpadu ({timelineItems.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('analytics')}
            className={`min-h-[34px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap ${
              viewMode === 'analytics'
                ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Tren Sensor & OEE
          </button>
        </div>
      </div>

      {/* Content */}
      {viewMode === 'records' ? (
        filteredHistories.length === 0 ? (
          <div className="p-10 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass text-center space-y-3">
            <History className="w-10 h-10 text-indigo-400 mx-auto" />
            <div>
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                Belum ada catatan histori mesin untuk filter ini
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Catat riwayat servis, perbaikan, penggantian suku cadang, atau kalibrasi agar seluruh tim dapat melacak kondisi mesin dari waktu ke waktu.
              </p>
            </div>
            {canEdit && machines.length > 0 && (
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl grad-btn-primary text-white text-xs font-semibold"
              >
                <Plus className="w-4 h-4" />
                Buat Catatan Pertama
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {filteredHistories.map((entry) => {
              const catMeta = HISTORY_TYPE_META[entry.category];
              return (
                <article
                  key={entry.id}
                  className="p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass shadow-sm space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                            catMeta?.badgeClass || ''
                          }`}
                        >
                          {catMeta?.label || entry.category}
                        </span>
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {entry.eventDate}
                        </span>
                        <button
                          type="button"
                          onClick={() => onSelectMachineId(entry.machineId)}
                          className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          {entry.machineCode} · {entry.machineName}
                        </button>
                      </div>
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                        {entry.title}
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => openEditModal(entry)}
                          className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </button>
                      )}
                      {canDelete &&
                        (confirmDeleteId === entry.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await onDeleteHistory(entry.id);
                                setConfirmDeleteId(null);
                              }}
                              className="min-h-[36px] px-2.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium"
                            >
                              Yakin Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(entry.id)}
                            aria-label={`Hapus histori ${entry.title}`}
                            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ))}
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                    {entry.notes}
                  </p>

                  {entry.photoDataUrl ? (
                    <div className="relative inline-block">
                      <img
                        src={entry.photoDataUrl}
                        alt={`Foto ${entry.title}`}
                        className="h-36 w-auto max-w-full rounded-lg border border-slate-200 dark:border-slate-700 object-cover"
                      />
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => setDirectPhotoEntry(entry)}
                          className="absolute top-2 right-2 min-h-[30px] inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-950/75 hover:bg-slate-950/90 text-white text-[11px] font-medium border border-white/15"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit Foto
                        </button>
                      )}
                    </div>
                  ) : (
                    canEdit && (
                      <div>
                        <button
                          type="button"
                          onClick={() => setDirectPhotoEntry(entry)}
                          className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-400 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                        >
                          <Camera className="w-3.5 h-3.5" />
                          Tambah Foto Dokumentasi
                        </button>
                      </div>
                    )
                  )}

                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                    <span>
                      Teknisi:{' '}
                      <strong className="text-slate-800 dark:text-slate-200">
                        {entry.technicianName}
                      </strong>
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                      <Clock className="w-3.5 h-3.5 text-amber-500" />
                      Downtime {entry.downtimeMinutes || 0} menit
                    </span>
                    <span className="font-mono tabular-nums">
                      Biaya: Rp {(entry.costIdr || 0).toLocaleString('id-ID')}
                    </span>
                    {entry.partsUsed && (
                      <span>
                        Part:{' '}
                        <span className="text-slate-800 dark:text-slate-200">{entry.partsUsed}</span>
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : viewMode === 'timeline' ? (
        timelineItems.length === 0 ? (
          <div className="p-10 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass text-center">
            <History className="w-10 h-10 text-indigo-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
              Belum ada peristiwa pada timeline untuk filter ini.
            </p>
          </div>
        ) : (
          <div className="relative pl-6 sm:pl-8 space-y-4 before:content-[''] before:absolute before:left-2.5 sm:before:left-3.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-gradient-to-b before:from-indigo-400/50 before:via-cyan-400/40 before:to-emerald-400/50">
            {timelineItems.map((item) => {
              const dotColor =
                item.source === 'history'
                  ? 'bg-gradient-to-br from-indigo-500 to-violet-600'
                  : item.source === 'report'
                  ? 'bg-gradient-to-br from-rose-500 to-orange-500'
                  : item.source === 'schedule'
                  ? 'bg-gradient-to-br from-sky-500 to-cyan-500'
                  : 'bg-gradient-to-br from-emerald-500 to-teal-500';

              const SourceIcon =
                item.source === 'history'
                  ? Wrench
                  : item.source === 'report'
                  ? AlertTriangle
                  : item.source === 'schedule'
                  ? CalendarClock
                  : Activity;

              return (
                <div key={item.id} className="relative">
                  <span
                    className={`absolute -left-6 sm:-left-8 top-4 w-5 h-5 rounded-full ${dotColor} text-white flex items-center justify-center ring-4 ring-white/80 dark:ring-slate-950 shadow-xs`}
                  >
                    <SourceIcon className="w-3 h-3" />
                  </span>
                  <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass space-y-2 shadow-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${item.badgeClass}`}
                        >
                          {item.badgeLabel}
                        </span>
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                          {item.dateLabel}
                        </span>
                        <span className="font-mono text-xs font-semibold text-slate-800 dark:text-slate-200">
                          {item.machineCode} · {item.machineName}
                        </span>
                      </div>

                      {item.historyEntry && canEdit && (
                        <button
                          type="button"
                          onClick={() => openEditModal(item.historyEntry!)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200/80 dark:border-slate-700/80 hover:bg-indigo-50/70 dark:hover:bg-slate-800 text-xs font-medium"
                        >
                          <Pencil className="w-3 h-3" />
                          Edit
                        </button>
                      )}
                    </div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      {item.title}
                    </h4>
                    <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {item.detail}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{item.meta}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )
      ) : (
        <div className="space-y-6">
          {/* 4-Card OEE Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="p-4 rounded-2xl border border-indigo-200/80 dark:border-indigo-900/60 surface-glass bg-gradient-to-br from-indigo-50/80 via-sky-50/60 to-fuchsia-50/60 dark:from-indigo-950/40 dark:via-slate-900/80 dark:to-fuchsia-950/25">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-indigo-700 dark:text-indigo-300">OEE Total</p>
                <Gauge className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              </div>
              <p className="font-mono text-2xl font-bold grad-text tabular-nums mt-1">
                {oeeMetrics.oeePercent}%
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                Overall Equipment Effectiveness ({scopedMachines.length} unit)
              </p>
            </div>
            <div className="p-4 rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 surface-glass bg-gradient-to-br from-emerald-50/75 via-white/80 to-teal-50/60 dark:from-emerald-950/35 dark:via-slate-900/80 dark:to-teal-950/25">
              <p className="text-xs text-slate-600 dark:text-slate-300">Availability</p>
              <p className="font-mono text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-1">
                {oeeMetrics.availabilityPercent}%
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                Downtime terukur {oeeMetrics.totalDowntimeMinutes} menit
              </p>
            </div>
            <div className="p-4 rounded-2xl border border-sky-200/80 dark:border-sky-900/50 surface-glass bg-gradient-to-br from-sky-50/75 via-white/80 to-cyan-50/60 dark:from-sky-950/35 dark:via-slate-900/80 dark:to-cyan-950/25">
              <p className="text-xs text-slate-600 dark:text-slate-300">Performance</p>
              <p className="font-mono text-2xl font-bold text-sky-600 dark:text-sky-400 tabular-nums mt-1">
                {oeeMetrics.performancePercent}%
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                Indeks kesehatan & laju operasi unit
              </p>
            </div>
            <div className="p-4 rounded-2xl border border-violet-200/80 dark:border-violet-900/50 surface-glass bg-gradient-to-br from-violet-50/75 via-white/80 to-pink-50/60 dark:from-violet-950/35 dark:via-slate-900/80 dark:to-pink-950/25">
              <p className="text-xs text-slate-600 dark:text-slate-300">Quality</p>
              <p className="font-mono text-2xl font-bold text-violet-600 dark:text-violet-400 tabular-nums mt-1">
                {oeeMetrics.qualityPercent}%
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                Bebas anomali kritis & kerusakan berat
              </p>
            </div>
          </div>

          {/* Sensor Trend Chart */}
          <div className="p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Tren Historis Sensor IoT ({scopeLabel})
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Suhu (°C), Health Score (%), dan Vibrasi (x0.1 mm/s) dari log telemetry tersimpan
                </p>
              </div>
              <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 self-start">
                {(
                  [
                    { key: '7d', label: '7 Hari' },
                    { key: '30d', label: '30 Hari' },
                    { key: 'all', label: 'Semua' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setTrendRange(item.key)}
                    className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                      trendRange === item.key
                        ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="h-64 sm:h-80 w-full">
              {trendSeries.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendSeries} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                    <defs>
                      <linearGradient id="histHealthGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#4f46e5" stopOpacity={0} />
                      </linearGradient>
                      <linearGradient id="histTempGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#f97316" stopOpacity={0.28} />
                        <stop offset="95%" stopColor="#f97316" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <YAxis tick={{ fontSize: 11 }} stroke="#94a3b8" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: 'rgba(15, 23, 42, 0.94)',
                        border: '1px solid rgba(51, 65, 85, 0.8)',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="healthScore"
                      name="Health Score (%)"
                      stroke="#4f46e5"
                      strokeWidth={2}
                      fill="url(#histHealthGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="temperature"
                      name="Suhu (°C)"
                      stroke="#f97316"
                      strokeWidth={2}
                      fill="url(#histTempGrad)"
                    />
                    <Area
                      type="monotone"
                      dataKey="vibration"
                      name="Vibrasi (x0.1 mm/s)"
                      stroke="#10b981"
                      strokeWidth={2}
                      fillOpacity={0}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                  Belum ada log sensor pada rentang waktu yang dipilih.
                </div>
              )}
            </div>
          </div>

          {/* Division Cost & Downtime Summary */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass overflow-hidden shadow-sm">
            <div className="px-5 py-4 border-b border-slate-200/70 dark:border-slate-800/70 bg-gradient-to-r from-indigo-50/50 via-transparent to-cyan-50/50 dark:from-indigo-950/30 dark:via-transparent dark:to-cyan-950/20">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Ringkasan Biaya Perawatan & Downtime per Divisi
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Akumulasi biaya suku cadang, perbaikan, dan downtime dari catatan histori terfilter
              </p>
            </div>

            {divisionCostSummary.length === 0 ? (
              <p className="p-6 text-sm text-slate-500 dark:text-slate-400 text-center">
                Belum ada data divisi untuk diringkas.
              </p>
            ) : (
              <>
                <div className="sm:hidden divide-y divide-slate-100/80 dark:divide-slate-800/80">
                  {divisionCostSummary.map((row) => (
                    <div key={row.divName} className="p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-900 dark:text-white">
                          {row.divName}
                        </span>
                        <span className="font-mono text-xs font-bold text-indigo-600 dark:text-indigo-400">
                          Rp {row.costIdr.toLocaleString('id-ID')}
                        </span>
                      </div>
                      <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                        {row.unitCount} unit · {row.recordCount} histori · {row.downtimeMinutes} mnt downtime
                      </p>
                    </div>
                  ))}
                </div>

                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200/70 dark:border-slate-800/70 text-xs font-medium text-slate-500 dark:text-slate-400">
                        <th className="py-3 px-4">Divisi</th>
                        <th className="py-3 px-4 text-right">Jumlah Mesin</th>
                        <th className="py-3 px-4 text-right">Catatan Histori</th>
                        <th className="py-3 px-4 text-right">Total Downtime</th>
                        <th className="py-3 px-4 text-right">Estimasi Total Biaya</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100/80 dark:divide-slate-800/80 text-sm">
                      {divisionCostSummary.map((row) => (
                        <tr key={row.divName} className="hover:bg-indigo-50/40 dark:hover:bg-slate-800/40">
                          <td className="py-3 px-4 font-medium text-slate-900 dark:text-white">
                            {row.divName}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">{row.unitCount}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">{row.recordCount}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                            {row.downtimeMinutes} mnt
                          </td>
                          <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-indigo-600 dark:text-indigo-400">
                            Rp {row.costIdr.toLocaleString('id-ID')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit History Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 my-8 shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-indigo-600" />
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                  {editingEntry ? 'Edit Catatan Histori Mesin' : 'Tambah Catatan Histori Mesin'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setModalOpen(false);
                  setEditingEntry(null);
                }}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Unit Mesin
                  </label>
                  <select
                    required
                    disabled={Boolean(editingEntry)}
                    value={formMachineId}
                    onChange={(e) => setFormMachineId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-70"
                  >
                    {machines.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.code} — {m.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal Kegiatan
                  </label>
                  <input
                    type="date"
                    required
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kategori Histori
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as MachineHistoryType)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {(Object.keys(HISTORY_TYPE_META) as MachineHistoryType[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {HISTORY_TYPE_META[cat].label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Teknisi / PIC Pelaksana
                  </label>
                  <input
                    required
                    minLength={1}
                    maxLength={120}
                    value={formTech}
                    onChange={(e) => setFormTech(e.target.value)}
                    placeholder="Nama teknisi"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Judul Pekerjaan / Kejadian
                </label>
                <input
                  required
                  minLength={3}
                  maxLength={160}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Contoh: Penggantian bearing spindle & kalibrasi axis"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Teknis & Hasil Pemeriksaan
                </label>
                <textarea
                  required
                  minLength={1}
                  maxLength={2000}
                  rows={3}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder="Jelaskan temuan kerusakan, tindakan perbaikan, parameter pasca-servis..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Downtime (Menit)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={formDowntime}
                    onChange={(e) => setFormDowntime(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Estimasi Biaya (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000000000}
                    value={formCostIdr}
                    onChange={(e) => setFormCostIdr(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Suku Cadang Digunakan (Opsional)
                  </label>
                  {spareParts.length > 0 && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        handleInsertPart(e.target.value);
                        e.target.value = '';
                      }}
                      className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                    >
                      <option value="">+ Sisipkan dari Gudang Suku Cadang...</option>
                      {spareParts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.partNumber} · {p.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <input
                  maxLength={300}
                  value={formPartsUsed}
                  onChange={(e) => setFormPartsUsed(e.target.value)}
                  placeholder="Contoh: 1 pcs SKF Bearing 6208-2RS (SP-BRG-6208)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Foto Dokumentasi Pekerjaan (Opsional — Dapat Diedit / Crop)
                </label>
                <div className="flex items-center gap-3 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70">
                  <div className="w-20 h-14 rounded-md overflow-hidden bg-slate-200 dark:bg-slate-700 shrink-0 flex items-center justify-center">
                    {formPhotoUrl ? (
                      <img
                        src={formPhotoUrl}
                        alt="Pratinjau foto histori"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Camera className="w-5 h-5 text-slate-400" />
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingFormPhoto(true)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      {formPhotoUrl ? 'Edit / Ganti Foto' : 'Pilih / Ambil Foto'}
                    </button>
                    {formPhotoUrl && (
                      <button
                        type="button"
                        onClick={() => setFormPhotoUrl('')}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-medium text-slate-600 dark:text-slate-300"
                      >
                        Hapus Foto
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setModalOpen(false);
                    setEditingEntry(null);
                  }}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-xl grad-btn-primary disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {saving ? 'Menyimpan...' : editingEntry ? 'Simpan Perubahan' : 'Simpan Catatan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Photo Editor inside Add/Edit Modal */}
      <PhotoEditorModal
        isOpen={editingFormPhoto}
        title="Edit Foto Dokumentasi Histori"
        subtitle="Ambil foto kamera, unggah gambar, putar, crop, atau atur kecerahan"
        initialUrl={formPhotoUrl}
        presets={MACHINE_PHOTO_PRESETS}
        allowUrlInput
        allowRemove
        onClose={() => setEditingFormPhoto(false)}
        onSave={(nextUrl) => {
          setFormPhotoUrl(nextUrl);
        }}
      />

      {/* Direct Photo Editor on History Card */}
      <PhotoEditorModal
        isOpen={Boolean(directPhotoEntry)}
        title={directPhotoEntry ? `Edit Foto — ${directPhotoEntry.title}` : 'Edit Foto Histori'}
        subtitle={directPhotoEntry ? `${directPhotoEntry.machineCode} · ${directPhotoEntry.eventDate}` : undefined}
        initialUrl={directPhotoEntry?.photoDataUrl || ''}
        presets={MACHINE_PHOTO_PRESETS}
        allowUrlInput
        allowRemove
        onClose={() => setDirectPhotoEntry(null)}
        onSave={async (nextUrl) => {
          if (!directPhotoEntry) return;
          await onUpdateHistory(directPhotoEntry.id, directPhotoEntry.machineId, {
            eventDate: directPhotoEntry.eventDate,
            category: directPhotoEntry.category,
            title: directPhotoEntry.title,
            notes: directPhotoEntry.notes,
            technicianName: directPhotoEntry.technicianName,
            downtimeMinutes: directPhotoEntry.downtimeMinutes,
            partsUsed: directPhotoEntry.partsUsed || '',
            costIdr: directPhotoEntry.costIdr || 0,
            photoDataUrl: nextUrl,
          });
        }}
      />
    </div>
  );
}
