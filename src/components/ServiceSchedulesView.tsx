import { useState } from 'react';
import { CalendarClock, CheckCircle2, Plus, Trash2, X } from 'lucide-react';
import type {
  Machine,
  MaintenanceType,
  ScheduleStatus,
  ServiceSchedule,
  UserRole,
} from '../types/cmms';

interface ServiceSchedulesViewProps {
  role: UserRole;
  machines: Machine[];
  schedules: ServiceSchedule[];
  onAddSchedule: (input: {
    machine: Machine;
    title: string;
    maintenanceType: MaintenanceType;
    dueDate: string;
    priority: 'normal' | 'urgent';
    assignedTo?: string;
    notes?: string;
  }) => Promise<void>;
  onUpdateStatus: (schedule: ServiceSchedule, status: ScheduleStatus) => Promise<void>;
  onDeleteSchedule: (scheduleId: string) => Promise<void>;
}

export function ServiceSchedulesView({
  role,
  machines,
  schedules,
  onAddSchedule,
  onUpdateStatus,
  onDeleteSchedule,
}: ServiceSchedulesViewProps) {
  const [showModal, setShowModal] = useState(false);
  const [machineId, setMachineId] = useState(machines[0]?.id || '');
  const [title, setTitle] = useState('');
  const [maintenanceType, setMaintenanceType] = useState<MaintenanceType>('preventive');
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));
  const [priority, setPriority] = useState<'normal' | 'urgent'>('normal');
  const [assignedTo, setAssignedTo] = useState('');
  const [notes, setNotes] = useState('');

  const canCreateOrUpdate =
    role === 'admin' || role === 'manager' || role === 'supervisor' || role === 'technician';
  const canDelete = role === 'admin' || role === 'manager';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const machine = machines.find((m) => m.id === machineId) || machines[0];
    if (!machine || !title.trim()) return;
    await onAddSchedule({
      machine,
      title,
      maintenanceType,
      dueDate,
      priority,
      assignedTo,
      notes,
    });
    setTitle('');
    setNotes('');
    setShowModal(false);
  };

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Jadwal Servis & Perawatan Berkala
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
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
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            Jadwalkan Servis
          </button>
        )}
      </div>

      {schedules.length === 0 ? (
        <div className="p-12 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center">
          <CalendarClock className="w-10 h-10 text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            Belum ada jadwal perawatan berkala terdaftar.
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
            {schedules.map((s) => {
              const isOverdue = s.status !== 'completed' && (s.dueDate < today || s.status === 'overdue');
              return (
                <div key={s.id} className="p-4 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold text-slate-500 dark:text-slate-400">
                        {s.machineCode} · {s.machineName}
                      </p>
                      <h3 className="font-medium text-sm text-slate-900 dark:text-white mt-0.5">
                        {s.title}
                      </h3>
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

                  {s.notes && (
                    <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {s.notes}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="capitalize">
                      {s.maintenanceType} · {s.priority === 'urgent' ? 'Mendesak' : 'Normal'}
                    </span>
                    <span className="font-mono tabular-nums">Jatuh tempo {s.dueDate}</span>
                  </div>

                  {(canCreateOrUpdate || canDelete) && (
                    <div className="flex items-center gap-2 pt-1">
                      {canCreateOrUpdate && s.status !== 'completed' && (
                        <button
                          type="button"
                          onClick={() => onUpdateStatus(s, 'completed')}
                          className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Selesaikan Servis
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
                  )}
                </div>
              );
            })}
          </div>

          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3.5 px-4">Mesin</th>
                  <th className="py-3.5 px-4">Tugas Perawatan</th>
                  <th className="py-3.5 px-4">Tipe</th>
                  <th className="py-3.5 px-4">Jatuh Tempo</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                {schedules.map((s) => {
                  const isOverdue = s.status !== 'completed' && (s.dueDate < today || s.status === 'overdue');
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-3.5 px-4">
                        <p className="font-mono text-xs font-semibold text-slate-900 dark:text-white">
                          {s.machineCode}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">{s.machineName}</p>
                      </td>
                      <td className="py-3.5 px-4">
                        <p className="font-medium text-slate-900 dark:text-white">{s.title}</p>
                        {s.notes && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                            {s.notes}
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
                              onClick={() => onUpdateStatus(s, 'completed')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Selesaikan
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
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
                      {m.code} — {m.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Tugas Servis
                </label>
                <input
                  required
                  minLength={3}
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Mis. Penggantian oli gearbox dan cek vibrasi"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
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
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium"
                >
                  Simpan Jadwal
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
