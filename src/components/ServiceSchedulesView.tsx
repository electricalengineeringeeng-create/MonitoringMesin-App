import { useState } from 'react';
import {
  CalendarClock,
  Camera,
  CheckCircle2,
  ClipboardCheck,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_MAINTENANCE_CHECKLISTS,
  MACHINE_PHOTO_PRESETS,
  MACHINE_STATUS_META,
  type ChecklistStatus,
  type Machine,
  type MaintenanceType,
  type ScheduleStatus,
  type ServiceSchedule,
  type SparePart,
  type UserProfile,
  type UserRole,
  type WorkOrderChecklistItem,
} from '../types/cmms';
import { PhotoEditorModal } from './PhotoEditorModal';

const TASK_BLOCK_HEADER = '[Daftar Tugas Servis]';

function extractScheduleTasks(schedule: ServiceSchedule): string[] {
  const notesText = schedule.notes || '';
  if (notesText.includes(TASK_BLOCK_HEADER)) {
    const afterHeader = notesText.split(TASK_BLOCK_HEADER)[1] || '';
    const block = afterHeader.split(/\n\n|Checklist Inspeksi:/)[0] || '';
    const lines = block
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length > 0) return lines.slice(0, 5);
  }
  if (schedule.title.includes(' | ')) {
    const parts = schedule.title
      .split(/\s+\|\s+/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts.slice(0, 5);
  }
  return [schedule.title];
}

function stripTaskBlockFromNotes(notes?: string): string {
  if (!notes) return '';
  if (!notes.includes(TASK_BLOCK_HEADER)) return notes;
  const idx = notes.indexOf(TASK_BLOCK_HEADER);
  const afterHeader = notes.slice(idx + TASK_BLOCK_HEADER.length);
  const splitIdx = afterHeader.search(/\n\n|Checklist Inspeksi:/);
  if (splitIdx === -1) return notes.slice(0, idx).trim();
  const rest = afterHeader.slice(splitIdx).trim();
  return [notes.slice(0, idx).trim(), rest].filter(Boolean).join('\n\n');
}

interface ServiceSchedulesViewProps {
  role: UserRole;
  userProfile?: UserProfile;
  machines: Machine[];
  schedules: ServiceSchedule[];
  spareParts?: SparePart[];
  onAddSchedule: (input: {
    machine: Machine;
    title: string;
    maintenanceType: MaintenanceType;
    dueDate: string;
    priority: 'normal' | 'urgent';
    assignedTo?: string;
    notes?: string;
  }) => Promise<void>;
  onUpdateStatus: (
    schedule: ServiceSchedule,
    status: ScheduleStatus,
    notes?: string,
    workOrderExtra?: {
      downtimeMinutes?: number;
      technicianName?: string;
      consumedPart?: { part: SparePart; quantity: number };
      checklistResults?: WorkOrderChecklistItem[];
      photoDataUrl?: string;
    }
  ) => Promise<void>;
  onUpdateSchedule: (
    schedule: ServiceSchedule,
    updates: {
      title?: string;
      maintenanceType?: MaintenanceType;
      dueDate?: string;
      priority?: 'normal' | 'urgent';
      status?: ScheduleStatus;
      assignedTo?: string;
      notes?: string;
    }
  ) => Promise<void>;
  onDeleteSchedule: (scheduleId: string) => Promise<void>;
}

export function ServiceSchedulesView({
  role,
  userProfile,
  machines,
  schedules,
  spareParts = [],
  onAddSchedule,
  onUpdateStatus,
  onUpdateSchedule,
  onDeleteSchedule,
}: ServiceSchedulesViewProps) {
  const [showModal, setShowModal] = useState(false);
  const [machineId, setMachineId] = useState(machines[0]?.id || '');
  const [taskTitles, setTaskTitles] = useState<string[]>(['']);
  const [taskError, setTaskError] = useState<string | null>(null);
  const [maintenanceType, setMaintenanceType] = useState<MaintenanceType>('preventive');
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [priority, setPriority] = useState<'normal' | 'urgent'>('normal');
  const [assignedTo, setAssignedTo] = useState('');
  const [notes, setNotes] = useState('');

  // Work Order Completion Checklist Modal
  const [woSchedule, setWoSchedule] = useState<ServiceSchedule | null>(null);
  const [woChecklist, setWoChecklist] = useState<WorkOrderChecklistItem[]>([]);
  const [customCheckInput, setCustomCheckInput] = useState('');
  const [woTech, setWoTech] = useState('');
  const [woDowntime, setWoDowntime] = useState('45');
  const [woPartId, setWoPartId] = useState('');
  const [woPartQty, setWoPartQty] = useState(1);
  const [woNotes, setWoNotes] = useState('');
  const [woPhotoUrl, setWoPhotoUrl] = useState('');
  const [editingWoPhoto, setEditingWoPhoto] = useState(false);
  const [completingWo, setCompletingWo] = useState(false);

  // Edit Schedule Modal State
  const [editingSchedule, setEditingSchedule] = useState<ServiceSchedule | null>(null);
  const [editTasks, setEditTasks] = useState<string[]>(['']);
  const [editTaskError, setEditTaskError] = useState<string | null>(null);
  const [editMaintenanceType, setEditMaintenanceType] = useState<MaintenanceType>('preventive');
  const [editDueDate, setEditDueDate] = useState('');
  const [editPriority, setEditPriority] = useState<'normal' | 'urgent'>('normal');
  const [editStatus, setEditStatus] = useState<ScheduleStatus>('scheduled');
  const [editAssignedTo, setEditAssignedTo] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingScheduleEdit, setSavingScheduleEdit] = useState(false);

  const canCreateOrUpdate =
    role === 'admin' || role === 'manager' || role === 'supervisor' || role === 'technician';
  const isSupervisorOrAbove =
    role === 'admin' || role === 'manager' || role === 'supervisor';
  const canDelete = role === 'admin' || role === 'manager';

  const openWorkOrderChecklist = (schedule: ServiceSchedule) => {
    const tasks = extractScheduleTasks(schedule);
    const defaults = DEFAULT_MAINTENANCE_CHECKLISTS[schedule.maintenanceType] || DEFAULT_MAINTENANCE_CHECKLISTS.preventive;
    const taskCheckItems: WorkOrderChecklistItem[] = tasks.map((taskLabel, idx) => ({
      id: `task-${idx}`,
      label: `Tugas ${taskLabel.replace(/^\d+\.\s*/, `${idx + 1}. `)}`,
      status: 'pass',
    }));
    const defaultCheckItems: WorkOrderChecklistItem[] = defaults.map((label, idx) => ({
      id: `chk-${idx}`,
      label,
      status: 'pass',
    }));
    setWoSchedule(schedule);
    setWoChecklist([...taskCheckItems, ...defaultCheckItems]);
    setCustomCheckInput('');
    setWoTech(schedule.assignedTo || userProfile?.displayName || 'Teknisi');
    setWoDowntime('45');
    setWoPartId('');
    setWoPartQty(1);
    setWoNotes(stripTaskBlockFromNotes(schedule.notes));
    setWoPhotoUrl('');
  };

  const handleCompleteWorkOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!woSchedule) return;
    setCompletingWo(true);
    try {
      const chosenPart = spareParts.find((p) => p.id === woPartId);
      const tasks = extractScheduleTasks(woSchedule);
      const taskBlock =
        tasks.length > 1
          ? `${TASK_BLOCK_HEADER}\n${tasks
              .map((t, idx) => (/^\d+\./.test(t) ? t : `${idx + 1}. ${t}`))
              .join('\n')}`
          : '';
      const combinedNotes = [taskBlock, woNotes.trim() || stripTaskBlockFromNotes(woSchedule.notes)]
        .filter(Boolean)
        .join('\n\n');

      await onUpdateStatus(woSchedule, 'completed', combinedNotes, {
        downtimeMinutes: Math.max(0, Number(woDowntime) || 0),
        technicianName: woTech.trim() || userProfile?.displayName || 'Teknisi',
        checklistResults: woChecklist,
        consumedPart:
          chosenPart && woPartQty > 0
            ? { part: chosenPart, quantity: Math.min(chosenPart.stock, woPartQty) }
            : undefined,
        photoDataUrl: woPhotoUrl,
      });
      setWoSchedule(null);
    } finally {
      setCompletingWo(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const machine = machines.find((m) => m.id === machineId) || machines[0];
    const cleanedTasks = taskTitles
      .map((t) => t.trim().replace(/^\d+\.\s*/, ''))
      .filter((t) => t.length > 0)
      .slice(0, 5);
    if (!machine || cleanedTasks.length === 0) {
      setTaskError('Isi minimal 1 nama tugas servis.');
      return;
    }
    if (cleanedTasks.some((t) => t.length < 3)) {
      setTaskError('Setiap nama tugas servis minimal 3 karakter.');
      return;
    }
    setTaskError(null);
    const numberedTasks = cleanedTasks.map((t, idx) => `${idx + 1}. ${t}`);
    const joinedTitle = numberedTasks.join(' | ');
    const safeTitle = joinedTitle.length <= 160 ? joinedTitle : `${joinedTitle.slice(0, 157)}...`;
    const taskBlock =
      numberedTasks.length > 1 || joinedTitle.length > 160
        ? `${TASK_BLOCK_HEADER}\n${numberedTasks.join('\n')}`
        : '';
    const combinedNotes = [taskBlock, notes.trim()].filter(Boolean).join('\n\n');

    await onAddSchedule({
      machine,
      title: safeTitle,
      maintenanceType,
      dueDate,
      priority,
      assignedTo,
      notes: combinedNotes,
    });
    setTaskTitles(['']);
    setNotes('');
    setShowModal(false);
  };

  const openEditScheduleModal = (s: ServiceSchedule) => {
    const rawTasks = extractScheduleTasks(s).map((t) => t.replace(/^\d+\.\s*/, '').trim());
    setEditingSchedule(s);
    setEditTasks(rawTasks.length > 0 ? rawTasks.slice(0, 5) : [s.title]);
    setEditTaskError(null);
    setEditMaintenanceType(s.maintenanceType);
    setEditDueDate(s.dueDate);
    setEditPriority(s.priority);
    setEditStatus(s.status);
    setEditAssignedTo(s.assignedTo || '');
    setEditNotes(stripTaskBlockFromNotes(s.notes));
  };

  const handleSaveScheduleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSchedule) return;

    const cleanedTasks = editTasks
      .map((t) => t.trim().replace(/^\d+\.\s*/, ''))
      .filter((t) => t.length > 0)
      .slice(0, 5);

    if (isSupervisorOrAbove) {
      if (cleanedTasks.length === 0) {
        setEditTaskError('Isi minimal 1 nama tugas servis.');
        return;
      }
      if (cleanedTasks.some((t) => t.length < 3)) {
        setEditTaskError('Setiap nama tugas servis minimal 3 karakter.');
        return;
      }
    }
    setEditTaskError(null);
    setSavingScheduleEdit(true);
    try {
      const numberedTasks = cleanedTasks.map((t, idx) => `${idx + 1}. ${t}`);
      const joinedTitle = numberedTasks.join(' | ');
      const safeTitle = joinedTitle.length <= 160 ? joinedTitle : `${joinedTitle.slice(0, 157)}...`;
      const taskBlock =
        numberedTasks.length > 1 || joinedTitle.length > 160
          ? `${TASK_BLOCK_HEADER}\n${numberedTasks.join('\n')}`
          : '';
      const combinedNotes = [taskBlock, editNotes.trim()].filter(Boolean).join('\n\n');

      if (isSupervisorOrAbove) {
        await onUpdateSchedule(editingSchedule, {
          title: safeTitle,
          maintenanceType: editMaintenanceType,
          dueDate: editDueDate,
          priority: editPriority,
          status: editStatus,
          assignedTo: editAssignedTo,
          notes: combinedNotes,
        });
      } else {
        await onUpdateSchedule(editingSchedule, {
          status: editStatus,
          notes: combinedNotes,
        });
      }
      setEditingSchedule(null);
    } finally {
      setSavingScheduleEdit(false);
    }
  };

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight grad-text">
            Jadwal Servis & Perawatan Berkala
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
            Notifikasi otomatis sebelum jatuh tempo dan pencatatan penyelesaian servis
          </p>
        </div>

        {canCreateOrUpdate && (
          <button
            type="button"
            disabled={machines.length === 0}
            onClick={() => {
              if (!machineId && machines[0]) setMachineId(machines[0].id);
              setShowModal(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl grad-btn-primary disabled:opacity-50 text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            Jadwalkan Servis
          </button>
        )}
      </div>

      {schedules.length === 0 ? (
        <div className="p-12 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass text-center">
          <CalendarClock className="w-10 h-10 text-indigo-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            Belum ada jadwal perawatan berkala terdaftar.
          </p>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass overflow-hidden shadow-sm">
          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-slate-100/80 dark:divide-slate-800/80">
            {schedules.map((s) => {
              const isOverdue = s.status !== 'completed' && (s.dueDate < today || s.status === 'overdue');
              const linkedMachine = machines.find((m) => m.id === s.machineId);
              const machineStatusMeta = linkedMachine ? MACHINE_STATUS_META[linkedMachine.status] : null;
              const tasks = extractScheduleTasks(s);
              const cleanNotes = stripTaskBlockFromNotes(s.notes);
              return (
                <div key={s.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                          {s.machineCode} · {s.machineName}
                        </p>
                        {machineStatusMeta && (
                          <span
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${machineStatusMeta.badgeClass}`}
                          >
                            {machineStatusMeta.label}
                          </span>
                        )}
                      </div>
                      {tasks.length > 1 ? (
                        <ul className="mt-1 space-y-0.5 text-sm font-medium text-slate-900 dark:text-white">
                          {tasks.map((taskLine, idx) => (
                            <li key={idx}>
                              {/^\d+\./.test(taskLine) ? taskLine : `${idx + 1}. ${taskLine}`}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <h3 className="font-medium text-sm text-slate-900 dark:text-white mt-0.5">
                          {s.title}
                        </h3>
                      )}
                    </div>
                    <span
                      className={`text-xs font-semibold shrink-0 ${
                        s.status === 'completed'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : isOverdue
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {s.status === 'completed' ? 'Selesai' : isOverdue ? 'Terlambat' : 'Terjadwal'}
                    </span>
                  </div>

                  {cleanNotes && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed whitespace-pre-line">
                      {cleanNotes}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="capitalize">
                      {s.maintenanceType} · {s.priority === 'urgent' ? 'Mendesak' : 'Normal'}
                    </span>
                    <span className="font-mono tabular-nums">Jatuh tempo {s.dueDate}</span>
                  </div>

                  {(canCreateOrUpdate || canDelete) && (() => {
                    const canEditThis = isSupervisorOrAbove || (canCreateOrUpdate && s.status !== 'completed');
                    return (
                      <div className="flex items-center gap-2 pt-1">
                        {canCreateOrUpdate && s.status !== 'completed' && (
                          <button
                            type="button"
                            onClick={() => openWorkOrderChecklist(s)}
                            className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl grad-btn-emerald text-white text-xs font-semibold"
                          >
                            <ClipboardCheck className="w-4 h-4" />
                            Checklist & Selesaikan
                          </button>
                        )}
                        {canEditThis && (
                          <button
                            type="button"
                            onClick={() => openEditScheduleModal(s)}
                            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                          >
                            <Pencil className="w-3.5 h-3.5 text-indigo-500" />
                            Edit
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => onDeleteSchedule(s.id)}
                            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-600"
                            aria-label="Hapus jadwal"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200/70 dark:border-slate-800/70 bg-gradient-to-r from-indigo-50/50 via-transparent to-cyan-50/50 dark:from-indigo-950/30 dark:via-transparent dark:to-cyan-950/20 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3.5 px-4">Mesin</th>
                  <th className="py-3.5 px-4">Tugas Perawatan</th>
                  <th className="py-3.5 px-4">Tipe</th>
                  <th className="py-3.5 px-4">Jatuh Tempo</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/80 dark:divide-slate-800/80 text-sm">
                {schedules.map((s) => {
                  const isOverdue = s.status !== 'completed' && (s.dueDate < today || s.status === 'overdue');
                  const linkedMachine = machines.find((m) => m.id === s.machineId);
                  const machineStatusMeta = linkedMachine ? MACHINE_STATUS_META[linkedMachine.status] : null;
                  const tasks = extractScheduleTasks(s);
                  const cleanNotes = stripTaskBlockFromNotes(s.notes);
                  return (
                    <tr key={s.id} className="hover:bg-indigo-50/40 dark:hover:bg-slate-800/40">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <p className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                            {s.machineCode}
                          </p>
                          {machineStatusMeta && (
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${machineStatusMeta.badgeClass}`}
                            >
                              {machineStatusMeta.label}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{s.machineName}</p>
                      </td>
                      <td className="py-3.5 px-4">
                        {tasks.length > 1 ? (
                          <ul className="space-y-0.5 text-sm font-medium text-slate-900 dark:text-white">
                            {tasks.map((taskLine, idx) => (
                              <li key={idx}>
                                {/^\d+\./.test(taskLine) ? taskLine : `${idx + 1}. ${taskLine}`}
                              </li>
                            ))}
                          </ul>
                        ) : (
                          <p className="font-medium text-slate-900 dark:text-white">{s.title}</p>
                        )}
                        {cleanNotes && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2 mt-0.5">
                            {cleanNotes}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-xs capitalize text-slate-600 dark:text-slate-300">
                        {s.maintenanceType} · {s.priority === 'urgent' ? 'Mendesak' : 'Normal'}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {s.dueDate}
                      </td>
                      <td className="py-3.5 px-4 text-xs font-semibold">
                        {s.status === 'completed' ? (
                          <span className="text-emerald-600 dark:text-emerald-400">Selesai</span>
                        ) : isOverdue ? (
                          <span className="text-red-600 dark:text-red-400">Terlambat</span>
                        ) : (
                          <span className="text-amber-600 dark:text-amber-400">Terjadwal</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center gap-2">
                          {canCreateOrUpdate && s.status !== 'completed' && (
                            <button
                              type="button"
                              onClick={() => openWorkOrderChecklist(s)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg grad-btn-emerald text-white text-xs font-semibold"
                            >
                              <ClipboardCheck className="w-3.5 h-3.5" />
                              Work Order
                            </button>
                          )}
                          {(isSupervisorOrAbove || (canCreateOrUpdate && s.status !== 'completed')) && (
                            <button
                              type="button"
                              onClick={() => openEditScheduleModal(s)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
                            >
                              <Pencil className="w-3.5 h-3.5 text-indigo-500" />
                              Edit
                            </button>
                          )}
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => onDeleteSchedule(s.id)}
                              className="p-1.5 rounded-md text-slate-400 hover:text-red-600"
                              aria-label="Hapus jadwal"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                Tambah Jadwal Perawatan Berkala
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Unit Mesin
                </label>
                <select
                  required
                  value={machineId}
                  onChange={(e) => setMachineId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {machines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.code} — {m.name} [{MACHINE_STATUS_META[m.status].label}]
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Nama Tugas Servis (1 – 5 Tugas Bernomor)
                  </label>
                  {taskTitles.length < 5 && (
                    <button
                      type="button"
                      onClick={() => setTaskTitles((prev) => (prev.length < 5 ? [...prev, ''] : prev))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/60"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambah Tugas ({taskTitles.length}/5)
                    </button>
                  )}
                </div>

                <div className="space-y-2 max-h-52 overflow-y-auto pr-0.5">
                  {taskTitles.map((taskVal, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="w-7 h-9 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 text-white flex items-center justify-center font-mono text-xs font-bold shrink-0 shadow-xs">
                        {idx + 1}.
                      </span>
                      <input
                        required={idx === 0}
                        minLength={idx === 0 ? 3 : undefined}
                        maxLength={120}
                        value={taskVal}
                        onChange={(e) => {
                          const next = e.target.value;
                          setTaskError(null);
                          setTaskTitles((prev) => prev.map((item, i) => (i === idx ? next : item)));
                        }}
                        placeholder={`Tugas servis ke-${idx + 1} (mis. Penggantian oli gearbox)`}
                        className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                      />
                      {taskTitles.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setTaskTitles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Hapus tugas ${idx + 1}`}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-600 shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {taskError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{taskError}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tipe
                  </label>
                  <select
                    value={maintenanceType}
                    onChange={(e) => setMaintenanceType(e.target.value as MaintenanceType)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="preventive">Preventive</option>
                    <option value="calibration">Calibration</option>
                    <option value="inspection">Inspection</option>
                    <option value="overhaul">Overhaul</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jatuh Tempo
                  </label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Prioritas
                  </label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as 'normal' | 'urgent')}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="normal">Normal</option>
                    <option value="urgent">Mendesak</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Teknisi PIC
                </label>
                <input
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  placeholder="Nama teknisi penanggung jawab"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Prosedur
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl grad-btn-primary text-white text-sm font-semibold"
                >
                  Simpan Jadwal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Work Order & Inspection Checklist Completion Modal */}
      {woSchedule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 my-8 shadow-2xl">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <div className="flex items-center gap-2">
                  <ClipboardCheck className="w-5 h-5 text-emerald-600" />
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                    Work Order & Checklist Inspeksi Servis
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {woSchedule.machineCode} · {woSchedule.machineName} — {woSchedule.title}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWoSchedule(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mb-4 p-3 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                Menyelesaikan Work Order ini akan <strong>otomatis mengisi Histori Mesin</strong>, memotong stok suku cadang, dan memperbarui jadwal servis berikutnya.
              </span>
            </div>

            <form onSubmit={handleCompleteWorkOrder} className="space-y-4">
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Daftar Poin Pemeriksaan ({woChecklist.filter((c) => c.status === 'pass').length}/
                  {woChecklist.length} OK)
                </label>
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {woChecklist.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                        {item.label}
                      </span>
                      <div className="grid grid-cols-3 gap-1 shrink-0">
                        {(
                          [
                            { key: 'pass', label: 'OK', cls: 'bg-emerald-600 text-white' },
                            { key: 'fail', label: 'Temuan', cls: 'bg-rose-600 text-white' },
                            { key: 'na', label: 'N/A', cls: 'bg-slate-600 text-white' },
                          ] as Array<{ key: ChecklistStatus; label: string; cls: string }>
                        ).map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() =>
                              setWoChecklist((prev) =>
                                prev.map((x) => (x.id === item.id ? { ...x, status: opt.key } : x))
                              )
                            }
                            className={`px-2.5 py-1 rounded text-[11px] font-semibold transition-colors ${
                              item.status === opt.key
                                ? opt.cls
                                : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customCheckInput}
                    onChange={(e) => setCustomCheckInput(e.target.value)}
                    placeholder="Tambah poin pemeriksaan tambahan..."
                    className="flex-1 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const clean = customCheckInput.trim();
                      if (!clean) return;
                      setWoChecklist((prev) => [
                        ...prev,
                        { id: `chk-${Date.now()}`, label: clean, status: 'pass' },
                      ]);
                      setCustomCheckInput('');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                  >
                    + Tambah Poin
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Teknisi Pelaksana
                  </label>
                  <input
                    required
                    value={woTech}
                    onChange={(e) => setWoTech(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Durasi / Downtime Servis (Menit)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    value={woDowntime}
                    onChange={(e) => setWoDowntime(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Suku Cadang Terpakai (Opsional)
                  </label>
                  <select
                    value={woPartId}
                    onChange={(e) => setWoPartId(e.target.value)}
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
                    disabled={!woPartId}
                    value={woPartQty}
                    onChange={(e) => setWoPartQty(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm font-mono disabled:opacity-50"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Hasil Pekerjaan
                </label>
                <textarea
                  rows={2}
                  value={woNotes}
                  onChange={(e) => setWoNotes(e.target.value)}
                  placeholder="Ringkasan hasil servis, temuan komponen, atau rekomendasi lanjutan..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs sm:text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingWoPhoto(true)}
                    className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium"
                  >
                    <Camera className="w-3.5 h-3.5 text-indigo-600" />
                    {woPhotoUrl ? 'Edit Foto Dokumentasi' : 'Tambah Foto Dokumentasi'}
                  </button>
                  {woPhotoUrl && (
                    <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                      Foto siap dilampirkan
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setWoSchedule(null)}
                    className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={completingWo}
                    className="px-4 py-2 rounded-xl grad-btn-emerald disabled:opacity-60 text-white text-xs sm:text-sm font-semibold"
                  >
                    {completingWo ? 'Menyimpan...' : 'Selesaikan & Catat Histori'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <PhotoEditorModal
        isOpen={editingWoPhoto}
        title="Foto Dokumentasi Work Order"
        subtitle={woSchedule ? `${woSchedule.machineCode} — ${woSchedule.title}` : undefined}
        initialUrl={woPhotoUrl}
        presets={MACHINE_PHOTO_PRESETS}
        allowUrlInput
        allowRemove
        onClose={() => setEditingWoPhoto(false)}
        onSave={(nextUrl) => setWoPhotoUrl(nextUrl)}
      />

      {/* Edit Schedule Modal */}
      {editingSchedule && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 my-8 shadow-2xl">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <div className="flex items-center gap-2">
                  <Pencil className="w-5 h-5 text-indigo-600" />
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                    Edit Jadwal Perawatan
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                  {editingSchedule.machineCode} · {editingSchedule.machineName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingSchedule(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveScheduleEdit} className="space-y-4">
              {!isSupervisorOrAbove && (
                <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200">
                  Sebagai Teknisi, Anda dapat memperbarui <strong>Status</strong> dan <strong>Catatan Prosedur</strong>. Daftar tugas, tipe, prioritas, dan tanggal jatuh tempo dikelola oleh Supervisor / Manager / Admin.
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Nama Tugas Servis (1 – 5 Tugas Bernomor)
                  </label>
                  {isSupervisorOrAbove && editTasks.length < 5 && (
                    <button
                      type="button"
                      onClick={() => setEditTasks((prev) => (prev.length < 5 ? [...prev, ''] : prev))}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 text-xs font-medium text-indigo-700 dark:text-indigo-300"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Tambah Tugas ({editTasks.length}/5)
                    </button>
                  )}
                </div>

                <div className="space-y-2 max-h-48 overflow-y-auto pr-0.5">
                  {editTasks.map((taskVal, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="w-7 h-9 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 text-white flex items-center justify-center font-mono text-xs font-bold shrink-0 shadow-xs">
                        {idx + 1}.
                      </span>
                      <input
                        required={isSupervisorOrAbove && idx === 0}
                        minLength={isSupervisorOrAbove && idx === 0 ? 3 : undefined}
                        maxLength={120}
                        disabled={!isSupervisorOrAbove}
                        value={taskVal}
                        onChange={(e) => {
                          const next = e.target.value;
                          setEditTaskError(null);
                          setEditTasks((prev) => prev.map((item, i) => (i === idx ? next : item)));
                        }}
                        className="flex-1 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
                      />
                      {isSupervisorOrAbove && editTasks.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditTasks((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Hapus tugas ${idx + 1}`}
                          className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-600 shrink-0"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                {editTaskError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{editTaskError}</p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tipe Perawatan
                  </label>
                  <select
                    disabled={!isSupervisorOrAbove}
                    value={editMaintenanceType}
                    onChange={(e) => setEditMaintenanceType(e.target.value as MaintenanceType)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
                  >
                    <option value="preventive">Preventive</option>
                    <option value="calibration">Calibration</option>
                    <option value="inspection">Inspection</option>
                    <option value="overhaul">Overhaul</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jatuh Tempo
                  </label>
                  <input
                    type="date"
                    required
                    disabled={!isSupervisorOrAbove}
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Prioritas
                  </label>
                  <select
                    disabled={!isSupervisorOrAbove}
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value as 'normal' | 'urgent')}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
                  >
                    <option value="normal">Normal</option>
                    <option value="urgent">Mendesak</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Status Jadwal
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as ScheduleStatus)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="scheduled">Terjadwal</option>
                    <option value="overdue">Terlambat</option>
                    <option value="completed">Selesai</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Teknisi PIC
                </label>
                <input
                  disabled={!isSupervisorOrAbove}
                  maxLength={120}
                  value={editAssignedTo}
                  onChange={(e) => setEditAssignedTo(e.target.value)}
                  placeholder="Nama teknisi penanggung jawab"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Catatan Prosedur & Inspeksi
                </label>
                <textarea
                  rows={3}
                  maxLength={1600}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingSchedule(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingScheduleEdit}
                  className="px-4 py-2 rounded-xl grad-btn-primary disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {savingScheduleEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
