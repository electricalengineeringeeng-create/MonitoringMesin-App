import { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  KeyRound,
  Lock,
  Package,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import { PhotoEditorModal } from './PhotoEditorModal';
import {
  DEFAULT_DIVISIONS,
  type DamageReport,
  type Machine,
  type ReportSeverity,
  type ReportStatus,
  type SparePart,
  type UserProfile,
  type UserRole,
} from '../types/cmms';
import {
  compressImageToDataUrl,
  getAllDivisionPassphrases,
  setDivisionPassphrase,
} from '../utils/crypto';

interface DamageReportsViewProps {
  role: UserRole;
  userProfile: UserProfile;
  machines: Machine[];
  spareParts: SparePart[];
  reports: DamageReport[];
  decryptedNotes: Record<string, string>;
  preselectedMachine: Machine | null;
  onClearPreselected: () => void;
  e2eePassphrase: string;
  onUpdatePassphrase: (next: string) => void;
  onBumpE2eeRevision: () => void;
  onSubmitReport: (input: {
    machine: Machine;
    title: string;
    description: string;
    severity: ReportSeverity;
    photoDataUrl?: string;
  }) => Promise<void>;
  onUpdateStatus: (
    reportId: string,
    status: ReportStatus,
    assignedTo?: string,
    resolutionNote?: string,
    extra?: {
      repairMinutes?: number;
      consumedPart?: { part: SparePart; quantity: number };
    }
  ) => Promise<void>;
  onUpdateReportPhoto: (reportId: string, machineId: string, photoDataUrl: string) => Promise<void>;
  onUpdateReport: (
    report: DamageReport,
    updates: {
      title?: string;
      severity?: ReportSeverity;
      description?: string;
      status?: ReportStatus;
      assignedTo?: string;
      resolutionNote?: string;
      partsUsedSummary?: string;
      repairMinutes?: number;
      photoDataUrl?: string;
    }
  ) => Promise<void>;
  onDeleteReport: (reportId: string) => Promise<void>;
}

const SEVERITY_LABEL: Record<ReportSeverity, { label: string; cls: string }> = {
  low: { label: 'Rendah', cls: 'text-slate-600 dark:text-slate-400' },
  medium: { label: 'Sedang', cls: 'text-amber-600 dark:text-amber-400' },
  high: { label: 'Tinggi', cls: 'text-orange-600 dark:text-orange-400' },
  critical: { label: 'Kritis / Darurat', cls: 'text-red-600 dark:text-red-400' },
};

const STATUS_LABEL: Record<ReportStatus, string> = {
  open: 'Terbuka',
  in_progress: 'Dalam Penanganan',
  resolved: 'Selesai Diperbaiki',
  closed: 'Ditutup (Terkunci)',
};

export function DamageReportsView({
  role,
  userProfile,
  machines,
  spareParts,
  reports,
  decryptedNotes,
  preselectedMachine,
  onClearPreselected,
  e2eePassphrase,
  onUpdatePassphrase,
  onBumpE2eeRevision,
  onSubmitReport,
  onUpdateStatus,
  onUpdateReportPhoto,
  onUpdateReport,
  onDeleteReport,
}: DamageReportsViewProps) {
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showCreatePhotoEditor, setShowCreatePhotoEditor] = useState(false);
  const [editingReportPhoto, setEditingReportPhoto] = useState<DamageReport | null>(null);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [passInput, setPassInput] = useState(e2eePassphrase);
  const [selectedDivKey, setSelectedDivKey] = useState<string>('__global__');
  const [divisionPassMap, setDivisionPassMap] = useState<Record<string, string>>(() =>
    getAllDivisionPassphrases()
  );

  const [machineId, setMachineId] = useState(machines[0]?.id || '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<ReportSeverity>('medium');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [compressing, setCompressing] = useState(false);

  // Resolution modal with spare part deduction + MTTR minutes
  const [resolveTarget, setResolveTarget] = useState<DamageReport | null>(null);
  const [repairMinutes, setRepairMinutes] = useState(45);
  const [selectedPartId, setSelectedPartId] = useState('');
  const [partQty, setPartQty] = useState(1);
  const [resolutionNote, setResolutionNote] = useState('');
  const [resolving, setResolving] = useState(false);

  // Full Edit Damage Report Modal
  const [editingReport, setEditingReport] = useState<DamageReport | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSeverity, setEditSeverity] = useState<ReportSeverity>('medium');
  const [editDescription, setEditDescription] = useState('');
  const [editStatus, setEditStatus] = useState<ReportStatus>('open');
  const [editAssignedTo, setEditAssignedTo] = useState('');
  const [editRepairMinutes, setEditRepairMinutes] = useState(0);
  const [editPartsUsedSummary, setEditPartsUsedSummary] = useState('');
  const [editResolutionNote, setEditResolutionNote] = useState('');
  const [editPhotoUrl, setEditPhotoUrl] = useState('');
  const [editingEditReportPhoto, setEditingEditReportPhoto] = useState(false);
  const [savingReportEdit, setSavingReportEdit] = useState(false);

  const canHandleReports =
    role === 'admin' || role === 'manager' || role === 'supervisor' || role === 'technician';

  const divisionList = Array.from(
    new Set([
      ...DEFAULT_DIVISIONS,
      ...machines.map((m) => m.division?.trim() || 'Divisi Umum'),
    ])
  );

  useEffect(() => {
    if (preselectedMachine) {
      setMachineId(preselectedMachine.id);
      setShowCreateModal(true);
    }
  }, [preselectedMachine]);

  useEffect(() => {
    if (!machineId && machines.length > 0) {
      setMachineId(machines[0].id);
    }
  }, [machines, machineId]);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await compressImageToDataUrl(file);
      setPhotoDataUrl(compressed);
    } finally {
      setCompressing(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const machine = machines.find((m) => m.id === machineId);
    if (!machine || !title.trim() || !description.trim()) return;
    setSubmitting(true);
    try {
      await onSubmitReport({
        machine,
        title,
        description,
        severity,
        photoDataUrl,
      });
      setTitle('');
      setDescription('');
      setPhotoDataUrl(undefined);
      setShowCreateModal(false);
      onClearPreselected();
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolveTarget) return;
    setResolving(true);
    try {
      const chosenPart = spareParts.find((p) => p.id === selectedPartId);
      await onUpdateStatus(
        resolveTarget.id,
        'resolved',
        userProfile.displayName,
        resolutionNote.trim() || 'Perbaikan selesai diverifikasi.',
        {
          repairMinutes: Math.max(1, Number(repairMinutes) || 30),
          consumedPart:
            chosenPart && partQty > 0
              ? { part: chosenPart, quantity: Math.min(chosenPart.stock, partQty) }
              : undefined,
        }
      );
      setResolveTarget(null);
      setResolutionNote('');
      setSelectedPartId('');
      setPartQty(1);
    } finally {
      setResolving(false);
    }
  };

  const handleCloseModal = () => {
    setShowCreateModal(false);
    onClearPreselected();
  };

  const openEditReportModal = (report: DamageReport) => {
    const rawNote = decryptedNotes[report.id] || '';
    const isReadableNote =
      rawNote.trim().length > 0 &&
      !rawNote.startsWith('[Gagal mendekripsi') &&
      !rawNote.startsWith('Mendekripsi payload');

    setEditingReport(report);
    setEditTitle(report.title);
    setEditSeverity(report.severity);
    setEditDescription(isReadableNote ? rawNote : '');
    setEditStatus(report.status);
    setEditAssignedTo(report.assignedTo || '');
    setEditRepairMinutes(report.repairMinutes ?? 0);
    setEditPartsUsedSummary(report.partsUsedSummary || '');
    setEditResolutionNote(report.resolutionNote || '');
    setEditPhotoUrl(report.photoDataUrl || '');
  };

  const handleSaveReportEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReport) return;
    const canEditContent =
      role === 'admin' ||
      role === 'manager' ||
      (editingReport.reporterId === userProfile.uid && editingReport.status === 'open');
    setSavingReportEdit(true);
    try {
      await onUpdateReport(editingReport, {
        ...(canEditContent
          ? {
              title: editTitle,
              severity: editSeverity,
              description: editDescription.trim() ? editDescription : undefined,
            }
          : {}),
        ...(canHandleReports
          ? {
              status: editStatus,
              assignedTo: editAssignedTo,
              resolutionNote: editResolutionNote,
              partsUsedSummary: editPartsUsedSummary,
              repairMinutes: editRepairMinutes,
            }
          : {}),
        photoDataUrl: editPhotoUrl,
      });
      setEditingReport(null);
    } finally {
      setSavingReportEdit(false);
    }
  };

  const openKeyDialog = () => {
    const freshMap = getAllDivisionPassphrases();
    setDivisionPassMap(freshMap);
    setSelectedDivKey('__global__');
    setPassInput(e2eePassphrase);
    setShowKeyModal(true);
  };

  const handleSelectKeyScope = (scope: string) => {
    setSelectedDivKey(scope);
    if (scope === '__global__') {
      setPassInput(e2eePassphrase);
    } else {
      setPassInput(divisionPassMap[scope] || '');
    }
  };

  const handleSaveKey = () => {
    const clean = passInput.trim();
    if (selectedDivKey === '__global__') {
      if (clean.length >= 8) {
        onUpdatePassphrase(clean);
        onBumpE2eeRevision();
        setShowKeyModal(false);
      }
    } else {
      setDivisionPassphrase(selectedDivKey, clean);
      setDivisionPassMap(getAllDivisionPassphrases());
      onBumpE2eeRevision();
      setShowKeyModal(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight grad-text">
            Laporan Kerusakan Real-Time (E2EE)
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
            Lampiran foto lapangan, enkripsi AES-256 per divisi, durasi MTTR, & pemakaian suku cadang otomatis
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={openKeyDialog}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3 sm:px-3.5 py-2 rounded-xl border border-amber-200/80 dark:border-amber-800/60 bg-gradient-to-r from-amber-50/80 to-orange-50/70 dark:from-amber-950/35 dark:to-orange-950/30 hover:brightness-95 text-xs font-medium text-amber-800 dark:text-amber-200 transition-all"
          >
            <KeyRound className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span className="hidden sm:inline">Kunci Enkripsi E2EE</span>
            <span className="sm:hidden">Kunci E2EE</span>
          </button>

          <button
            type="button"
            disabled={machines.length === 0}
            onClick={() => setShowCreateModal(true)}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-2 rounded-xl grad-btn-rose disabled:opacity-50 text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            <span>Buat Laporan</span>
          </button>
        </div>
      </div>

      {reports.length === 0 ? (
        <div className="p-12 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass text-center">
          <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            Belum ada laporan kerusakan yang tercatat.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((report) => {
            const sev = SEVERITY_LABEL[report.severity];
            const isLocked = report.status === 'closed' && role !== 'admin';
            const canEditReportPhoto =
              !isLocked &&
              (canHandleReports || (report.reporterId === userProfile.uid && report.status === 'open'));
            return (
              <div
                key={report.id}
                className="p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass shadow-sm flex flex-col lg:flex-row gap-5"
              >
                {report.photoDataUrl ? (
                  <div className="w-full lg:w-52 h-40 rounded-xl overflow-hidden border border-slate-200/80 dark:border-slate-800/80 bg-slate-100 dark:bg-slate-800 shrink-0 relative">
                    <img
                      src={report.photoDataUrl}
                      alt={`Foto kerusakan ${report.machineName}`}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    {canEditReportPhoto && (
                      <button
                        type="button"
                        onClick={() => setEditingReportPhoto(report)}
                        className="absolute top-2 right-2 min-h-[32px] inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-950/75 hover:bg-slate-950/90 text-white text-xs font-medium backdrop-blur-xs border border-white/15 transition-colors"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit Foto</span>
                      </button>
                    )}
                  </div>
                ) : (
                  canEditReportPhoto && (
                    <button
                      type="button"
                      onClick={() => setEditingReportPhoto(report)}
                      className="w-full lg:w-44 h-32 lg:h-auto min-h-[120px] rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-500 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col items-center justify-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 shrink-0 transition-colors"
                    >
                      <Camera className="w-5 h-5" />
                      <span>Tambah Foto</span>
                    </button>
                  )
                )}

                <div className="flex-1 min-w-0 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {report.machineCode}
                        </span>
                        <span className="mx-1.5">·</span>
                        <span>{report.machineName}</span>
                        <span className="mx-1.5">·</span>
                        <span>Pelapor: {report.reporterName}</span>
                      </div>
                      <div className="flex items-center gap-3 text-xs font-semibold">
                        <span className={sev.cls}>{sev.label}</span>
                        <span className="text-slate-300 dark:text-slate-700">|</span>
                        <span className="text-indigo-600 dark:text-indigo-400">
                          {STATUS_LABEL[report.status]}
                        </span>
                      </div>
                    </div>

                    <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                      {report.title}
                    </h3>

                    <div className="mt-2 p-3 rounded-xl border border-emerald-200/70 dark:border-emerald-900/50 bg-gradient-to-r from-emerald-50/75 via-teal-50/50 to-cyan-50/60 dark:from-emerald-950/35 dark:via-slate-900/70 dark:to-cyan-950/25 text-sm text-slate-700 dark:text-slate-200">
                      <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400 mb-1">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Catatan Teknis Terenkripsi End-to-End (AES-256-GCM)</span>
                      </div>
                      <p className="leading-relaxed">
                        {decryptedNotes[report.id] || 'Mendekripsi payload...'}
                      </p>
                    </div>

                    {(report.partsUsedSummary || report.repairMinutes || report.resolutionNote) && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
                        {typeof report.repairMinutes === 'number' && (
                          <span className="font-mono">
                            Durasi Perbaikan: <strong>{report.repairMinutes} mnt</strong>
                          </span>
                        )}
                        {report.partsUsedSummary && (
                          <span className="inline-flex items-center gap-1">
                            <Package className="w-3.5 h-3.5 text-indigo-500" />
                            Part: <strong>{report.partsUsedSummary}</strong>
                          </span>
                        )}
                        {report.resolutionNote && (
                          <span>Catatan: {report.resolutionNote}</span>
                        )}
                      </div>
                    )}
                  </div>

                  {(canHandleReports || canEditReportPhoto) && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-200/70 dark:border-slate-800/70">
                      {canHandleReports ? (
                        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
                          {(['open', 'in_progress', 'resolved', 'closed'] as const).map((nextSt) => (
                            <button
                              key={nextSt}
                              type="button"
                              disabled={isLocked || report.status === nextSt}
                              onClick={() => {
                                if (nextSt === 'resolved') {
                                  setResolveTarget(report);
                                  setResolutionNote(report.resolutionNote || '');
                                  setRepairMinutes(report.repairMinutes || 45);
                                  setSelectedPartId('');
                                  setPartQty(1);
                                } else {
                                  onUpdateStatus(report.id, nextSt, userProfile.displayName);
                                }
                              }}
                              className={`min-h-[40px] sm:min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                                report.status === nextSt
                                  ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white shadow-xs'
                                  : 'border border-slate-200/80 dark:border-slate-700/80 text-slate-700 dark:text-slate-300 hover:bg-indigo-50/70 dark:hover:bg-slate-800 disabled:opacity-40'
                              }`}
                            >
                              {STATUS_LABEL[nextSt]}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div />
                      )}

                      <div className="flex items-center gap-3 self-end sm:self-auto">
                        {canEditReportPhoto && (
                          <button
                            type="button"
                            onClick={() => openEditReportModal(report)}
                            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5 text-indigo-500" />
                            Edit Laporan
                          </button>
                        )}
                        {role === 'admin' && (
                          <button
                            type="button"
                            onClick={() => onDeleteReport(report.id)}
                            className="min-h-[36px] inline-flex items-center justify-center sm:justify-start gap-1 text-xs text-red-600 dark:text-red-400 hover:underline"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create Report Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 my-8 shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-5 h-5 text-rose-600" />
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Laporkan Kerusakan Mesin
                </h3>
              </div>
              <button
                type="button"
                onClick={handleCloseModal}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Pilih Mesin
                  </label>
                  <select
                    required
                    value={machineId}
                    onChange={(e) => setMachineId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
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
                    Tingkat Keparahan
                  </label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as ReportSeverity)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="low">Rendah (Observasi)</option>
                    <option value="medium">Sedang (Perlu Jadwal)</option>
                    <option value="high">Tinggi (Prioritas)</option>
                    <option value="critical">Kritis / Darurat (Kirim Push)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Judul Kerusakan
                </label>
                <input
                  required
                  minLength={3}
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Mis. Kebocoran seal hidrolik atau getaran spindle tinggi"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Deskripsi Teknis (Dienkripsi End-to-End AES-256 sebelum dikirim)
                </label>
                <textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Jelaskan gejala, bunyi abnormal, kode error PLC, atau komponen terdampak..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Foto Kerusakan (Kamera / Galeri — Unggah ke Storage / Kompresi Otomatis)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex-1 min-w-[200px] flex items-center justify-center gap-2 px-4 py-3 rounded-lg border border-dashed border-slate-300 dark:border-slate-700 hover:border-indigo-500 cursor-pointer text-xs text-slate-600 dark:text-slate-300">
                    <Camera className="w-4 h-4" />
                    <span>
                      {compressing
                        ? 'Mengompresi gambar...'
                        : photoDataUrl
                          ? 'Foto siap (klik untuk ganti)'
                          : 'Ambil atau pilih foto kerusakan'}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handlePhotoChange}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowCreatePhotoEditor(true)}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>{photoDataUrl ? 'Edit / Crop' : 'Buka Editor'}</span>
                  </button>
                </div>
                {photoDataUrl && (
                  <div className="relative mt-2">
                    <img
                      src={photoDataUrl}
                      alt="Pratinjau foto kerusakan"
                      className="h-36 w-full object-cover rounded-lg border border-slate-200 dark:border-slate-800"
                    />
                    <div className="absolute top-2 right-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setShowCreatePhotoEditor(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-950/75 hover:bg-slate-950/90 text-white text-xs font-medium"
                      >
                        <Pencil className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setPhotoDataUrl(undefined)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-red-600/85 hover:bg-red-700 text-white text-xs font-medium"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submitting || compressing}
                  className="px-4 py-2 rounded-xl grad-btn-rose disabled:opacity-50 text-white text-sm font-semibold"
                >
                  {submitting ? 'Mengenkripsi & Mengirim...' : 'Kirim Laporan Real-Time'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Resolve & Spare Part Consumption Modal */}
      {resolveTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Wrench className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Selesaikan Perbaikan & Potong Stok
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setResolveTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
              {resolveTarget.machineCode} — {resolveTarget.title}
            </p>
            <div className="mb-4 p-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-[11px] text-emerald-800 dark:text-emerald-200">
              Menyelesaikan perbaikan akan otomatis mencatat entri baru ke <strong>Histori Mesin</strong> beserta durasi &amp; suku cadang.
            </div>
            <form onSubmit={handleConfirmResolve} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Durasi Perbaikan / MTTR (Menit)
                </label>
                <input
                  type="number"
                  min={1}
                  max={100000}
                  required
                  value={repairMinutes}
                  onChange={(e) => setRepairMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Suku Cadang Terpakai (Opsional)
                  </label>
                  <select
                    value={selectedPartId}
                    onChange={(e) => setSelectedPartId(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  >
                    <option value="">Tidak ada pemakaian suku cadang</option>
                    {spareParts.map((p) => (
                      <option key={p.id} value={p.id} disabled={p.stock <= 0}>
                        {p.partNumber} — {p.name} (Stok: {p.stock} {p.unit})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jumlah
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={999}
                    disabled={!selectedPartId}
                    value={partQty}
                    onChange={(e) => setPartQty(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono disabled:opacity-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Tindakan Perbaikan
                </label>
                <textarea
                  rows={2}
                  value={resolutionNote}
                  onChange={(e) => setResolutionNote(e.target.value)}
                  placeholder="Mis. Penggantian bearing spindle dan kalibrasi ulang."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setResolveTarget(null)}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={resolving}
                  className="px-4 py-2 rounded-xl grad-btn-emerald disabled:opacity-50 text-white text-xs font-semibold"
                >
                  {resolving ? 'Menyimpan...' : 'Simpan & Selesaikan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* E2EE Passphrase Modal (Global + Per-Division) */}
      {showKeyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Konfigurasi Kunci E2EE (Fasilitas & Per Divisi)
              </h3>
              <button
                type="button"
                onClick={() => setShowKeyModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Setiap laporan dienkripsi AES-256-GCM di browser. Anda dapat mengatur kunci utama fasilitas atau kunci khusus untuk masing-masing divisi agar laporan sensitif hanya terbaca oleh tim divisi tersebut.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Cakupan Kunci Enkripsi
              </label>
              <select
                value={selectedDivKey}
                onChange={(e) => handleSelectKeyScope(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium"
              >
                <option value="__global__">Kunci Default Fasilitas (Global)</option>
                {divisionList.map((divName) => (
                  <option key={divName} value={divName}>
                    {divName} {divisionPassMap[divName] ? '(Terkonfigurasi)' : '(Gunakan Default)'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                Passphrase Enkripsi (Min. 8 karakter{selectedDivKey !== '__global__' ? ', kosongkan untuk reset ke default' : ''})
              </label>
              <input
                type="text"
                value={passInput}
                onChange={(e) => setPassInput(e.target.value)}
                placeholder={selectedDivKey === '__global__' ? 'Minimal 8 karakter' : 'Kosongkan untuk pakai kunci global'}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-xs"
              />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowKeyModal(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium"
              >
                Tutup
              </button>
              <button
                type="button"
                onClick={handleSaveKey}
                className="px-3.5 py-2 rounded-xl grad-btn-primary text-white text-xs font-semibold"
              >
                Terapkan Kunci
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo Editor for Existing Damage Report */}
      <PhotoEditorModal
        isOpen={Boolean(editingReportPhoto)}
        title={editingReportPhoto ? `Edit Foto Laporan — ${editingReportPhoto.machineCode}` : 'Edit Foto Laporan'}
        subtitle={editingReportPhoto?.title}
        initialUrl={editingReportPhoto?.photoDataUrl || ''}
        allowUrlInput
        allowRemove
        onClose={() => setEditingReportPhoto(null)}
        onSave={async (nextUrl) => {
          if (!editingReportPhoto) return;
          await onUpdateReportPhoto(editingReportPhoto.id, editingReportPhoto.machineId, nextUrl);
        }}
      />

      {/* Photo Editor for New Damage Report */}
      <PhotoEditorModal
        isOpen={showCreatePhotoEditor}
        title="Edit Foto Laporan Kerusakan"
        subtitle="Ambil foto kamera, pilih file, putar, crop, atau atur kecerahan gambar"
        initialUrl={photoDataUrl || ''}
        allowUrlInput={false}
        allowRemove
        onClose={() => setShowCreatePhotoEditor(false)}
        onSave={(nextUrl) => {
          setPhotoDataUrl(nextUrl || undefined);
        }}
      />

      {/* Full Edit Damage Report Modal */}
      {editingReport && (() => {
        const canEditContent =
          role === 'admin' ||
          role === 'manager' ||
          (editingReport.reporterId === userProfile.uid && editingReport.status === 'open');
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
            <div className="w-full max-w-xl rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 my-8 shadow-2xl">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <Pencil className="w-5 h-5 text-indigo-600" />
                    <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                      Edit Laporan Kerusakan
                    </h3>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                    {editingReport.machineCode} · {editingReport.machineName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingReport(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveReportEdit} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Judul Kerusakan
                    </label>
                    <input
                      required
                      minLength={3}
                      maxLength={160}
                      disabled={!canEditContent}
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                      Tingkat Keparahan
                    </label>
                    <select
                      disabled={!canEditContent}
                      value={editSeverity}
                      onChange={(e) => setEditSeverity(e.target.value as ReportSeverity)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
                    >
                      <option value="low">Rendah</option>
                      <option value="medium">Sedang</option>
                      <option value="high">Tinggi</option>
                      <option value="critical">Kritis / Darurat</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Deskripsi Teknis Terenkripsi (AES-256)
                  </label>
                  <textarea
                    rows={3}
                    disabled={!canEditContent}
                    value={editDescription}
                    onChange={(e) => setEditDescription(e.target.value)}
                    placeholder={
                      canEditContent
                        ? 'Perbarui deskripsi teknis (kosongkan jika tidak ingin mengubah catatan terenkripsi)...'
                        : 'Hanya Pelapor (saat Terbuka), Manager, atau Admin yang dapat mengubah deskripsi awal.'
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
                  />
                </div>

                {canHandleReports && (
                  <div className="p-3.5 rounded-xl border border-indigo-200/70 dark:border-indigo-900/50 bg-indigo-50/40 dark:bg-indigo-950/20 space-y-3">
                    <p className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                      Data Penanganan & Resolusi Teknisi
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Status
                        </label>
                        <select
                          value={editStatus}
                          onChange={(e) => setEditStatus(e.target.value as ReportStatus)}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm"
                        >
                          {(Object.keys(STATUS_LABEL) as ReportStatus[]).map((stKey) => (
                            <option key={stKey} value={stKey}>
                              {STATUS_LABEL[stKey]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Teknisi PIC
                        </label>
                        <input
                          maxLength={120}
                          value={editAssignedTo}
                          onChange={(e) => setEditAssignedTo(e.target.value)}
                          placeholder="Nama teknisi..."
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                          Durasi MTTR (Menit)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={100000}
                          value={editRepairMinutes}
                          onChange={(e) => setEditRepairMinutes(Number(e.target.value))}
                          className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-mono"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Ringkasan Suku Cadang Terpakai
                      </label>
                      <input
                        maxLength={300}
                        value={editPartsUsedSummary}
                        onChange={(e) => setEditPartsUsedSummary(e.target.value)}
                        placeholder="Mis. 1 pcs Bearing 6208"
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Catatan Tindakan Perbaikan
                      </label>
                      <textarea
                        rows={2}
                        maxLength={2000}
                        value={editResolutionNote}
                        onChange={(e) => setEditResolutionNote(e.target.value)}
                        className="w-full px-2.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Foto Bukti Laporan
                  </label>
                  <div className="flex items-center gap-3 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70">
                    {editPhotoUrl ? (
                      <img
                        src={editPhotoUrl}
                        alt="Pratinjau foto laporan"
                        className="w-20 h-14 rounded-md object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-20 h-14 rounded-md bg-slate-200 dark:bg-slate-700 flex items-center justify-center shrink-0">
                        <Camera className="w-5 h-5 text-slate-400" />
                      </div>
                    )}
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingEditReportPhoto(true)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>{editPhotoUrl ? 'Ubah / Edit Foto' : 'Tambah Foto'}</span>
                      </button>
                      {editPhotoUrl && (
                        <button
                          type="button"
                          onClick={() => setEditPhotoUrl('')}
                          className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-medium text-slate-600 dark:text-slate-300"
                        >
                          Hapus Foto
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingReport(null)}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingReportEdit}
                    className="px-4 py-2 rounded-xl grad-btn-primary disabled:opacity-60 text-white text-sm font-semibold"
                  >
                    {savingReportEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      <PhotoEditorModal
        isOpen={editingEditReportPhoto}
        title="Edit Foto Bukti Laporan"
        subtitle={editingReport ? `${editingReport.machineCode} — ${editingReport.title}` : undefined}
        initialUrl={editPhotoUrl}
        allowUrlInput
        allowRemove
        onClose={() => setEditingEditReportPhoto(false)}
        onSave={(nextUrl) => setEditPhotoUrl(nextUrl)}
      />
    </div>
  );
}
