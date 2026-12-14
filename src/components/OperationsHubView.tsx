import { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Lock,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import {
  DEFAULT_DIVISIONS,
  type LotoHazardType,
  type LotoRecord,
  type Machine,
  type ShiftHandover,
  type ShiftName,
  type UserRole,
} from '../types/cmms';
import { PhotoEditorModal } from './PhotoEditorModal';

interface OperationsHubViewProps {
  role: UserRole;
  currentUserUid: string;
  machines: Machine[];
  lotoRecords: LotoRecord[];
  shiftHandovers: ShiftHandover[];
  onCreateLoto: (input: {
    machine: Machine;
    tagNumber: string;
    isolationPoint: string;
    hazardType: LotoHazardType;
    reason: string;
    photoDataUrl?: string;
    setMachineMaintenance?: boolean;
  }) => Promise<void>;
  onUpdateLoto: (
    record: LotoRecord,
    updates: {
      tagNumber?: string;
      isolationPoint?: string;
      hazardType?: LotoHazardType;
      reason?: string;
      photoDataUrl?: string;
    }
  ) => Promise<void>;
  onReleaseLoto: (
    record: LotoRecord,
    releaseNotes: string,
    restoreOperational?: boolean
  ) => Promise<void>;
  onDeleteLoto: (id: string) => Promise<void>;
  onCreateHandover: (input: {
    shiftDate: string;
    shiftName: ShiftName;
    division: string;
    summary: string;
    openIssues: string;
    nextShiftAction: string;
  }) => Promise<void>;
  onUpdateHandover: (
    handover: ShiftHandover,
    updates: {
      shiftDate?: string;
      shiftName?: ShiftName;
      division?: string;
      summary?: string;
      openIssues?: string;
      nextShiftAction?: string;
    }
  ) => Promise<void>;
  onAcknowledgeHandover: (handover: ShiftHandover) => Promise<void>;
  onDeleteHandover: (id: string) => Promise<void>;
}

const HAZARD_META: Record<LotoHazardType, { label: string; badgeClass: string }> = {
  electrical: {
    label: 'Listrik (Electrical)',
    badgeClass:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  },
  hydraulic: {
    label: 'Hidrolik (Tekanan Oli)',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
  },
  mechanical: {
    label: 'Mekanik (Gerak/Putaran)',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800',
  },
  pneumatic: {
    label: 'Pneumatik (Udara Tekan)',
    badgeClass:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
  },
  thermal: {
    label: 'Termal (Panas/Uap)',
    badgeClass:
      'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800',
  },
};

const SHIFT_OPTIONS: ShiftName[] = [
  'Shift 1 (Pagi)',
  'Shift 2 (Siang)',
  'Shift 3 (Malam)',
];

export function OperationsHubView({
  role,
  currentUserUid,
  machines,
  lotoRecords,
  shiftHandovers,
  onCreateLoto,
  onUpdateLoto,
  onReleaseLoto,
  onDeleteLoto,
  onCreateHandover,
  onUpdateHandover,
  onAcknowledgeHandover,
  onDeleteHandover,
}: OperationsHubViewProps) {
  const [subTab, setSubTab] = useState<'loto' | 'shift'>('loto');
  const [searchTerm, setSearchTerm] = useState('');
  const [lotoStatusFilter, setLotoStatusFilter] = useState<'all' | 'active' | 'released'>('all');
  const [shiftStatusFilter, setShiftStatusFilter] = useState<'all' | 'open' | 'acknowledged'>('all');

  const isManagerOrAdmin = role === 'admin' || role === 'manager';
  const isSupervisorOrAbove = isManagerOrAdmin || role === 'supervisor';
  const canOperateLoto = isSupervisorOrAbove || role === 'technician';

  // Create LOTO modal state
  const [showLotoModal, setShowLotoModal] = useState(false);
  const [lotoMachineId, setLotoMachineId] = useState('');
  const [lotoTagNumber, setLotoTagNumber] = useState('');
  const [lotoIsolationPoint, setLotoIsolationPoint] = useState('');
  const [lotoHazard, setLotoHazard] = useState<LotoHazardType>('electrical');
  const [lotoReason, setLotoReason] = useState('');
  const [lotoPhoto, setLotoPhoto] = useState('');
  const [lotoSetMaint, setLotoSetMaint] = useState(true);
  const [showLotoPhotoEditor, setShowLotoPhotoEditor] = useState(false);
  const [submittingLoto, setSubmittingLoto] = useState(false);

  // Edit LOTO modal state
  const [editingLoto, setEditingLoto] = useState<LotoRecord | null>(null);
  const [editLotoTag, setEditLotoTag] = useState('');
  const [editLotoIso, setEditLotoIso] = useState('');
  const [editLotoHazard, setEditLotoHazard] = useState<LotoHazardType>('electrical');
  const [editLotoReason, setEditLotoReason] = useState('');
  const [editLotoPhoto, setEditLotoPhoto] = useState('');
  const [showEditLotoPhotoEditor, setShowEditLotoPhotoEditor] = useState(false);
  const [savingLotoEdit, setSavingLotoEdit] = useState(false);

  // Release LOTO modal state
  const [releasingLoto, setReleasingLoto] = useState<LotoRecord | null>(null);
  const [releaseNotes, setReleaseNotes] = useState('');
  const [restoreOperational, setRestoreOperational] = useState(true);
  const [savingRelease, setSavingRelease] = useState(false);

  // Shift Handover create/edit state
  const [showHandoverModal, setShowHandoverModal] = useState(false);
  const [shiftDate, setShiftDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [shiftName, setShiftName] = useState<ShiftName>('Shift 1 (Pagi)');
  const [shiftDivision, setShiftDivision] = useState<string>(DEFAULT_DIVISIONS[0]);
  const [shiftSummary, setShiftSummary] = useState('');
  const [shiftOpenIssues, setShiftOpenIssues] = useState('');
  const [shiftNextAction, setShiftNextAction] = useState('');
  const [submittingHandover, setSubmittingHandover] = useState(false);

  const [editingHandover, setEditingHandover] = useState<ShiftHandover | null>(null);
  const [editShiftDate, setEditShiftDate] = useState('');
  const [editShiftName, setEditShiftName] = useState<ShiftName>('Shift 1 (Pagi)');
  const [editShiftDiv, setEditShiftDiv] = useState('');
  const [editShiftSummary, setEditShiftSummary] = useState('');
  const [editShiftIssues, setEditShiftIssues] = useState('');
  const [editShiftNext, setEditShiftNext] = useState('');
  const [savingHandoverEdit, setSavingHandoverEdit] = useState(false);

  const activeLotoCount = useMemo(
    () => lotoRecords.filter((l) => l.status === 'active').length,
    [lotoRecords]
  );
  const openHandoverCount = useMemo(
    () => shiftHandovers.filter((h) => h.status === 'open').length,
    [shiftHandovers]
  );

  const divisions = useMemo(() => {
    const set = new Set<string>(DEFAULT_DIVISIONS);
    machines.forEach((m) => {
      if (m.division?.trim()) set.add(m.division.trim());
    });
    return Array.from(set);
  }, [machines]);

  const filteredLotos = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return lotoRecords.filter((item) => {
      if (lotoStatusFilter !== 'all' && item.status !== lotoStatusFilter) return false;
      if (!q) return true;
      return (
        item.machineCode.toLowerCase().includes(q) ||
        item.machineName.toLowerCase().includes(q) ||
        item.tagNumber.toLowerCase().includes(q) ||
        item.isolationPoint.toLowerCase().includes(q) ||
        item.lockedByName.toLowerCase().includes(q)
      );
    });
  }, [lotoRecords, lotoStatusFilter, searchTerm]);

  const filteredHandovers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return shiftHandovers.filter((item) => {
      if (shiftStatusFilter !== 'all' && item.status !== shiftStatusFilter) return false;
      if (!q) return true;
      return (
        item.shiftName.toLowerCase().includes(q) ||
        item.division.toLowerCase().includes(q) ||
        item.outgoingName.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.openIssues.toLowerCase().includes(q)
      );
    });
  }, [shiftHandovers, shiftStatusFilter, searchTerm]);

  const openCreateLoto = () => {
    setLotoMachineId(machines[0]?.id || '');
    setLotoTagNumber(`LOTO-${String(lotoRecords.length + 1).padStart(3, '0')}`);
    setLotoIsolationPoint('');
    setLotoHazard('electrical');
    setLotoReason('');
    setLotoPhoto('');
    setLotoSetMaint(true);
    setShowLotoModal(true);
  };

  const handleCreateLoto = async (e: React.FormEvent) => {
    e.preventDefault();
    const machine = machines.find((m) => m.id === lotoMachineId) || machines[0];
    if (!machine) return;
    setSubmittingLoto(true);
    try {
      await onCreateLoto({
        machine,
        tagNumber: lotoTagNumber,
        isolationPoint: lotoIsolationPoint,
        hazardType: lotoHazard,
        reason: lotoReason,
        photoDataUrl: lotoPhoto || undefined,
        setMachineMaintenance: lotoSetMaint,
      });
      setShowLotoModal(false);
    } finally {
      setSubmittingLoto(false);
    }
  };

  const openEditLoto = (record: LotoRecord) => {
    setEditingLoto(record);
    setEditLotoTag(record.tagNumber);
    setEditLotoIso(record.isolationPoint);
    setEditLotoHazard(record.hazardType);
    setEditLotoReason(record.reason);
    setEditLotoPhoto(record.photoDataUrl || '');
  };

  const handleSaveLotoEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLoto) return;
    setSavingLotoEdit(true);
    try {
      await onUpdateLoto(editingLoto, {
        tagNumber: editLotoTag,
        isolationPoint: editLotoIso,
        hazardType: editLotoHazard,
        reason: editLotoReason,
        photoDataUrl: editLotoPhoto,
      });
      setEditingLoto(null);
    } finally {
      setSavingLotoEdit(false);
    }
  };

  const openReleaseModal = (record: LotoRecord) => {
    setReleasingLoto(record);
    setReleaseNotes('Area kerja bersih, pelindung terpasang, dan aman dioperasikan kembali.');
    setRestoreOperational(true);
  };

  const handleConfirmRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!releasingLoto) return;
    setSavingRelease(true);
    try {
      await onReleaseLoto(releasingLoto, releaseNotes, restoreOperational);
      setReleasingLoto(null);
    } finally {
      setSavingRelease(false);
    }
  };

  const handleCreateHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingHandover(true);
    try {
      await onCreateHandover({
        shiftDate,
        shiftName,
        division: shiftDivision,
        summary: shiftSummary,
        openIssues: shiftOpenIssues,
        nextShiftAction: shiftNextAction,
      });
      setShiftSummary('');
      setShiftOpenIssues('');
      setShiftNextAction('');
      setShowHandoverModal(false);
    } finally {
      setSubmittingHandover(false);
    }
  };

  const openEditHandover = (handover: ShiftHandover) => {
    setEditingHandover(handover);
    setEditShiftDate(handover.shiftDate);
    setEditShiftName(handover.shiftName);
    setEditShiftDiv(handover.division);
    setEditShiftSummary(handover.summary);
    setEditShiftIssues(handover.openIssues);
    setEditShiftNext(handover.nextShiftAction);
  };

  const handleSaveHandoverEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHandover) return;
    setSavingHandoverEdit(true);
    try {
      await onUpdateHandover(editingHandover, {
        shiftDate: editShiftDate,
        shiftName: editShiftName,
        division: editShiftDiv,
        summary: editShiftSummary,
        openIssues: editShiftIssues,
        nextShiftAction: editShiftNext,
      });
      setEditingHandover(null);
    } finally {
      setSavingHandoverEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight grad-text">
            Keselamatan LOTO & Buku Serah Terima Shift
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
            Kontrol isolasi energi berbahaya (Lockout/Tagout) dan koordinasi operasional antar shift produksi
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-xl surface-glass border border-slate-200/80 dark:border-slate-800/80">
            <button
              type="button"
              onClick={() => setSubTab('loto')}
              className={`min-h-[36px] inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                subTab === 'loto'
                  ? 'bg-gradient-to-r from-amber-500 to-rose-500 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Prosedur LOTO ({activeLotoCount} Aktif)</span>
            </button>
            <button
              type="button"
              onClick={() => setSubTab('shift')}
              className={`min-h-[36px] inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap shrink-0 ${
                subTab === 'shift'
                  ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Serah Terima Shift ({openHandoverCount} Terbuka)</span>
            </button>
          </div>

          {subTab === 'loto' && canOperateLoto && (
            <button
              type="button"
              disabled={machines.length === 0}
              onClick={openCreateLoto}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl grad-btn-rose disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Pasang LOTO Baru
            </button>
          )}

          {subTab === 'shift' && (
            <button
              type="button"
              onClick={() => setShowHandoverModal(true)}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl grad-btn-primary text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Buat Serah Terima Shift
            </button>
          )}
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={
              subTab === 'loto'
                ? 'Cari tag LOTO, kode mesin, titik isolasi, atau petugas...'
                : 'Cari divisi, nama petugas shift, atau catatan...'
            }
            className="w-full min-h-[40px] pl-10 pr-4 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800/80 surface-glass text-sm"
          />
        </div>

        {subTab === 'loto' ? (
          <div className="flex items-center gap-1 p-1 rounded-xl surface-glass border border-slate-200/80 dark:border-slate-800/80">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'active', label: `Terkunci (${activeLotoCount})` },
                { id: 'released', label: 'Dilepas' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLotoStatusFilter(opt.id)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap ${
                  lotoStatusFilter === opt.id
                    ? 'bg-gradient-to-r from-amber-500 to-rose-500 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-1 p-1 rounded-xl surface-glass border border-slate-200/80 dark:border-slate-800/80">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'open', label: `Menunggu Konfirmasi (${openHandoverCount})` },
                { id: 'acknowledged', label: 'Sudah Diterima' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setShiftStatusFilter(opt.id)}
                className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap ${
                  shiftStatusFilter === opt.id
                    ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Sub-tab 1: LOTO Safety */}
      {subTab === 'loto' && (
        <div className="space-y-4">
          {filteredLotos.length === 0 ? (
            <div className="p-12 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass text-center">
              <ShieldAlert className="w-10 h-10 text-amber-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Belum ada catatan Lockout / Tagout (LOTO) yang sesuai filter.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Pasang tag LOTO sebelum melakukan perbaikan listrik, hidrolik, atau mekanis berisiko tinggi.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredLotos.map((rec) => {
                const hazard = HAZARD_META[rec.hazardType] || HAZARD_META.mechanical;
                const isActive = rec.status === 'active';
                const canEditThis =
                  isManagerOrAdmin || (canOperateLoto && isActive);
                return (
                  <div
                    key={rec.id}
                    className={`rounded-2xl border p-5 surface-glass shadow-sm flex flex-col justify-between gap-4 ${
                      isActive
                        ? 'border-amber-300/80 dark:border-amber-800/70 bg-gradient-to-br from-amber-50/60 via-white/80 to-rose-50/40 dark:from-amber-950/25 dark:via-slate-900/80 dark:to-rose-950/20'
                        : 'border-slate-200/80 dark:border-slate-800/80'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-semibold ${
                                isActive
                                  ? 'bg-rose-600 text-white border-rose-600'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                              }`}
                            >
                              {isActive ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                              {isActive ? 'TERKUNCI (LOTO AKTIF)' : 'DILEPAS & AMAN'}
                            </span>
                            <span className="font-mono font-bold text-slate-800 dark:text-slate-100">
                              Tag: {rec.tagNumber}
                            </span>
                            <span className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${hazard.badgeClass}`}>
                              {hazard.label}
                            </span>
                          </div>
                          <h3 className="text-base font-bold text-slate-900 dark:text-white mt-2">
                            {rec.machineCode} · {rec.machineName}
                          </h3>
                          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                            Titik Isolasi: <strong className="text-slate-900 dark:text-white">{rec.isolationPoint}</strong>
                          </p>
                        </div>
                        {rec.photoDataUrl && (
                          <img
                            src={rec.photoDataUrl}
                            alt={`Foto LOTO ${rec.tagNumber}`}
                            className="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                        )}
                      </div>

                      <div className="p-3 rounded-xl bg-white/70 dark:bg-slate-900/60 border border-slate-200/70 dark:border-slate-800/70 text-xs text-slate-700 dark:text-slate-200 space-y-1">
                        <p className="font-medium text-slate-900 dark:text-white">Alasan & Lingkup Pekerjaan:</p>
                        <p>{rec.reason}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span>Dipasang oleh: <strong className="text-slate-800 dark:text-slate-200">{rec.lockedByName}</strong></span>
                        {!isActive && rec.releasedByName && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Dilepas oleh: <strong className="text-emerald-700 dark:text-emerald-300">{rec.releasedByName}</strong></span>
                          </>
                        )}
                      </div>
                      {!isActive && rec.releaseNotes && (
                        <p className="text-xs text-emerald-700 dark:text-emerald-300 italic">
                          Verifikasi Pelepasan: {rec.releaseNotes}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-slate-200/70 dark:border-slate-800/70">
                      {canEditThis && (
                        <button
                          type="button"
                          onClick={() => openEditLoto(rec)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Pencil className="w-3.5 h-3.5 text-indigo-500" />
                          Edit
                        </button>
                      )}
                      {isActive && canOperateLoto && (
                        <button
                          type="button"
                          onClick={() => openReleaseModal(rec)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl grad-btn-emerald text-white text-xs font-semibold"
                        >
                          <Unlock className="w-3.5 h-3.5" />
                          Lepas LOTO & Verifikasi Aman
                        </button>
                      )}
                      {isManagerOrAdmin && (
                        <button
                          type="button"
                          onClick={() => onDeleteLoto(rec.id)}
                          aria-label={`Hapus LOTO ${rec.tagNumber}`}
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Sub-tab 2: Shift Handover */}
      {subTab === 'shift' && (
        <div className="space-y-4">
          {filteredHandovers.length === 0 ? (
            <div className="p-12 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass text-center">
              <ClipboardCheck className="w-10 h-10 text-indigo-400 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
                Belum ada catatan Serah Terima Shift.
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Catat kondisi mesin, isu terbuka, dan prioritas kerja untuk tim shift berikutnya.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredHandovers.map((h) => {
                const isOpen = h.status === 'open';
                const canEdit =
                  isSupervisorOrAbove || (isOpen && h.outgoingUid === currentUserUid);
                return (
                  <div
                    key={h.id}
                    className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass p-5 shadow-sm space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span
                            className={`px-2 py-0.5 rounded-md border font-semibold ${
                              isOpen
                                ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800'
                                : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800'
                            }`}
                          >
                            {isOpen ? 'Menunggu Penerimaan Shift' : 'Sudah Diterima'}
                          </span>
                          <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                            {h.shiftDate}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {h.shiftName}
                          </span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-600 dark:text-slate-300">{h.division}</span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                          Diserahkan oleh <strong className="text-slate-800 dark:text-slate-200">{h.outgoingName}</strong>
                          {h.acknowledgedByName && (
                            <> · Diterima oleh <strong className="text-emerald-700 dark:text-emerald-300">{h.acknowledgedByName}</strong></>
                          )}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditHandover(h)}
                            className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Pencil className="w-3.5 h-3.5 text-indigo-500" />
                            Edit
                          </button>
                        )}
                        {isOpen && (
                          <button
                            type="button"
                            onClick={() => onAcknowledgeHandover(h)}
                            className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl grad-btn-emerald text-white text-xs font-semibold"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Terima & Konfirmasi Shift
                          </button>
                        )}
                        {isManagerOrAdmin && (
                          <button
                            type="button"
                            onClick={() => onDeleteHandover(h.id)}
                            aria-label="Hapus catatan serah terima shift"
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                      <div className="p-3 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/70">
                        <p className="font-semibold text-slate-800 dark:text-slate-100 mb-1">
                          Ringkasan Kondisi & Pekerjaan
                        </p>
                        <p className="text-slate-600 dark:text-slate-300 whitespace-pre-line">{h.summary}</p>
                      </div>
                      <div className="p-3 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-800/50">
                        <p className="font-semibold text-amber-800 dark:text-amber-200 mb-1">
                          Isu Terbuka / Kendala Mesin
                        </p>
                        <p className="text-slate-700 dark:text-slate-300 whitespace-pre-line">
                          {h.openIssues || 'Tidak ada isu terbuka.'}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-indigo-50/50 dark:bg-indigo-950/20 border border-indigo-200/60 dark:border-indigo-800/50">
                        <p className="font-semibold text-indigo-800 dark:text-indigo-200 mb-1">
                          Tindak Lanjut Shift Berikutnya
                        </p>
                        <p className="text-slate-700 dark:text-slate-300 whitespace-pre-line">
                          {h.nextShiftAction || 'Lanjutkan pemantauan rutin.'}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Create LOTO Modal */}
      {showLotoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 my-8 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Lock className="w-5 h-5 text-rose-600" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Pasang Lockout / Tagout (LOTO)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowLotoModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateLoto} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Unit Mesin
                </label>
                <select
                  required
                  value={lotoMachineId}
                  onChange={(e) => setLotoMachineId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {machines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} — {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nomor Tag / Gembok LOTO
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={40}
                    value={lotoTagNumber}
                    onChange={(e) => setLotoTagNumber(e.target.value)}
                    placeholder="LOTO-001"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jenis Sumber Bahaya
                  </label>
                  <select
                    value={lotoHazard}
                    onChange={(e) => setLotoHazard(e.target.value as LotoHazardType)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {(Object.keys(HAZARD_META) as LotoHazardType[]).map((k) => (
                      <option key={k} value={k}>
                        {HAZARD_META[k].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Titik Isolasi Energi (Breaker / Valve / Saklar Utama)
                </label>
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={lotoIsolationPoint}
                  onChange={(e) => setLotoIsolationPoint(e.target.value)}
                  placeholder="Mis. Panel MCC-02 Breaker B4 & Valve Hidrolik Utama"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Alasan & Pekerjaan yang Dilakukan
                </label>
                <textarea
                  required
                  minLength={3}
                  maxLength={400}
                  rows={3}
                  value={lotoReason}
                  onChange={(e) => setLotoReason(e.target.value)}
                  placeholder="Mis. Penggantian seal silinder utama dan inspeksi motor servo"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50">
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {lotoPhoto ? 'Foto bukti gembok LOTO siap dilampirkan.' : 'Foto bukti pemasangan LOTO (opsional).'}
                </div>
                <button
                  type="button"
                  onClick={() => setShowLotoPhotoEditor(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium shrink-0"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {lotoPhoto ? 'Ubah Foto' : 'Ambil / Unggah Foto'}
                </button>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={lotoSetMaint}
                  onChange={(e) => setLotoSetMaint(e.target.checked)}
                  className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
                <span>Otomatis ubah status mesin menjadi Perawatan (Maintenance)</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowLotoModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingLoto}
                  className="px-4 py-2 rounded-xl grad-btn-rose disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {submittingLoto ? 'Mengunci...' : 'Kunci & Aktifkan LOTO'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit LOTO Modal */}
      {editingLoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 my-8 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Edit Data LOTO — {editingLoto.machineCode}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">{editingLoto.machineName}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingLoto(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveLotoEdit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nomor Tag LOTO
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={40}
                    value={editLotoTag}
                    onChange={(e) => setEditLotoTag(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jenis Sumber Bahaya
                  </label>
                  <select
                    value={editLotoHazard}
                    onChange={(e) => setEditLotoHazard(e.target.value as LotoHazardType)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {(Object.keys(HAZARD_META) as LotoHazardType[]).map((k) => (
                      <option key={k} value={k}>
                        {HAZARD_META[k].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Titik Isolasi Energi
                </label>
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={editLotoIso}
                  onChange={(e) => setEditLotoIso(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Alasan & Lingkup Pekerjaan
                </label>
                <textarea
                  required
                  minLength={3}
                  maxLength={400}
                  rows={3}
                  value={editLotoReason}
                  onChange={(e) => setEditLotoReason(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="flex items-center justify-between gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50">
                <div className="text-xs text-slate-600 dark:text-slate-300">
                  {editLotoPhoto ? 'Foto LOTO terpasang.' : 'Belum ada foto terlampir.'}
                </div>
                <button
                  type="button"
                  onClick={() => setShowEditLotoPhotoEditor(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium shrink-0"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {editLotoPhoto ? 'Edit Foto' : 'Tambah Foto'}
                </button>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingLoto(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingLotoEdit}
                  className="px-4 py-2 rounded-xl grad-btn-primary disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {savingLotoEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Release LOTO Modal */}
      {releasingLoto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Unlock className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Lepas LOTO & Verifikasi Aman
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setReleasingLoto(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmRelease} className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Melepas Tag <strong className="font-mono">{releasingLoto.tagNumber}</strong> pada{' '}
                <strong>{releasingLoto.machineCode} — {releasingLoto.machineName}</strong>.
              </p>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Verifikasi Keamanan (Pre-Startup Check)
                </label>
                <textarea
                  required
                  minLength={3}
                  maxLength={400}
                  rows={3}
                  value={releaseNotes}
                  onChange={(e) => setReleaseNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={restoreOperational}
                  onChange={(e) => setRestoreOperational(e.target.checked)}
                  className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Kembalikan status mesin menjadi Operasional</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReleasingLoto(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingRelease}
                  className="px-4 py-2 rounded-xl grad-btn-emerald disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {savingRelease ? 'Memproses...' : 'Konfirmasi & Lepas LOTO'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Shift Handover Modal */}
      {showHandoverModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 my-8 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <ClipboardCheck className="w-5 h-5 text-indigo-600" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Buat Catatan Serah Terima Shift
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowHandoverModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateHandover} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal Shift
                  </label>
                  <input
                    type="date"
                    required
                    value={shiftDate}
                    onChange={(e) => setShiftDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Shift Kerja
                  </label>
                  <select
                    value={shiftName}
                    onChange={(e) => setShiftName(e.target.value as ShiftName)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {SHIFT_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Divisi
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    list="shift-division-list"
                    value={shiftDivision}
                    onChange={(e) => setShiftDivision(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                  <datalist id="shift-division-list">
                    {divisions.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Ringkasan Pekerjaan & Kondisi Mesin
                </label>
                <textarea
                  required
                  minLength={3}
                  maxLength={2000}
                  rows={3}
                  value={shiftSummary}
                  onChange={(e) => setShiftSummary(e.target.value)}
                  placeholder="Mis. Lini CNC berjalan normal, sudah pelumasan spindle CNC-5X-01..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Isu Terbuka / Kendala Mesin (Opsional)
                </label>
                <textarea
                  maxLength={1000}
                  rows={2}
                  value={shiftOpenIssues}
                  onChange={(e) => setShiftOpenIssues(e.target.value)}
                  placeholder="Mis. Tekanan hidrolik HYD-500-02 sempat turun 15 Bar saat beban puncak"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Prioritas Tindak Lanjut Shift Berikutnya (Opsional)
                </label>
                <textarea
                  maxLength={1000}
                  rows={2}
                  value={shiftNextAction}
                  onChange={(e) => setShiftNextAction(e.target.value)}
                  placeholder="Mis. Lanjutkan cek vibrasi RBT-35-04 jam 14:30"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowHandoverModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingHandover}
                  className="px-4 py-2 rounded-xl grad-btn-primary disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {submittingHandover ? 'Menyimpan...' : 'Kirim Serah Terima'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Shift Handover Modal */}
      {editingHandover && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 my-8 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Edit Catatan Serah Terima Shift
              </h3>
              <button
                type="button"
                onClick={() => setEditingHandover(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveHandoverEdit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tanggal
                  </label>
                  <input
                    type="date"
                    required
                    value={editShiftDate}
                    onChange={(e) => setEditShiftDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Shift
                  </label>
                  <select
                    value={editShiftName}
                    onChange={(e) => setEditShiftName(e.target.value as ShiftName)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {SHIFT_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Divisi
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    value={editShiftDiv}
                    onChange={(e) => setEditShiftDiv(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Ringkasan Pekerjaan & Kondisi Mesin
                </label>
                <textarea
                  required
                  minLength={3}
                  maxLength={2000}
                  rows={3}
                  value={editShiftSummary}
                  onChange={(e) => setEditShiftSummary(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Isu Terbuka
                </label>
                <textarea
                  maxLength={1000}
                  rows={2}
                  value={editShiftIssues}
                  onChange={(e) => setEditShiftIssues(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Tindak Lanjut Shift Berikutnya
                </label>
                <textarea
                  maxLength={1000}
                  rows={2}
                  value={editShiftNext}
                  onChange={(e) => setEditShiftNext(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingHandover(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingHandoverEdit}
                  className="px-4 py-2 rounded-xl grad-btn-primary disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {savingHandoverEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PhotoEditorModal
        isOpen={showLotoPhotoEditor}
        title="Foto Bukti Pemasangan LOTO"
        subtitle="Ambil foto titik isolasi & gembok LOTO"
        initialUrl={lotoPhoto}
        allowRemove
        onClose={() => setShowLotoPhotoEditor(false)}
        onSave={(nextUrl) => setLotoPhoto(nextUrl)}
      />

      <PhotoEditorModal
        isOpen={showEditLotoPhotoEditor}
        title="Edit Foto Bukti LOTO"
        initialUrl={editLotoPhoto}
        allowRemove
        onClose={() => setShowEditLotoPhotoEditor(false)}
        onSave={(nextUrl) => setEditLotoPhoto(nextUrl)}
      />
    </div>
  );
}
