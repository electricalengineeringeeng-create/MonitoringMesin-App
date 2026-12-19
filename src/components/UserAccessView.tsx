import { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Check,
  History,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Search,
  Send,
  Shield,
  User,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_DEPARTMENTS,
  ROLE_LABELS,
  type AuditLog,
  type EscalationSettings,
  type UserProfile,
  type UserRole,
} from '../types/cmms';
import {
  getEscalationSettings,
  getTelegramStatus,
  isValidTelegramChatId,
  saveEscalationSettings,
  sendTelegramNotification,
  triggerEmergencyPush,
} from '../utils/notifications';

interface UserAccessViewProps {
  currentUser: UserProfile;
  teamUsers: UserProfile[];
  auditLogs: AuditLog[];
  pushPermission: NotificationPermission | 'unsupported';
  onRequestPush: () => Promise<void>;
  onUpdateUserAccess: (
    uid: string,
    updates: { displayName?: string; role?: UserRole; department?: string; isActive?: boolean }
  ) => Promise<void>;
  onUpdateOwnProfile: (updates: {
    displayName: string;
    department: string;
    phone?: string;
  }) => Promise<void>;
}

const ORDERED_ROLES: UserRole[] = [
  'admin',
  'manager',
  'supervisor',
  'technician',
  'staff',
  'operator',
];

const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  admin: 'Kontrol penuh sistem, hapus data permanen, manajemen seluruh role & aturan keamanan.',
  manager:
    'Kontrol penuh operasional & tim: atur role Supervisor/Teknisi/Staff/Operator, divisi, aset mesin & ekspor.',
  supervisor:
    'Awasi divisi & lantai produksi: buat/buka ulang jadwal servis, verifikasi kerusakan, sync IoT & stok part.',
  technician:
    'Sync sensor IoT & eScanner, tangani perbaikan kerusakan, selesaikan servis & mutasi suku cadang.',
  staff:
    'Administrasi gudang & suku cadang (mutasi stok), pantau analitik/jadwal servis & kirim laporan kerusakan.',
  operator:
    'Pantau sensor real-time, pindai barcode eScanner, dan kirim laporan kerusakan + foto terenkripsi.',
};

const ROLE_CAPABILITIES: Array<{
  label: string;
  roles: Record<UserRole, boolean>;
}> = [
  {
    label: 'Kontrol Role, Divisi & Status Akun Tim',
    roles: { admin: true, manager: true, supervisor: false, technician: false, staff: false, operator: false },
  },
  {
    label: 'Tambah Mesin, Atur Divisi & SKU Suku Cadang',
    roles: { admin: true, manager: true, supervisor: false, technician: false, staff: false, operator: false },
  },
  {
    label: 'Kelola Jadwal Servis, Audit Log & Verifikasi Kerusakan',
    roles: { admin: true, manager: true, supervisor: true, technician: false, staff: false, operator: false },
  },
  {
    label: 'Update Sensor IoT, eScanner & Perbaikan Kerusakan',
    roles: { admin: true, manager: true, supervisor: true, technician: true, staff: false, operator: false },
  },
  {
    label: 'Mutasi Stok Suku Cadang (Masuk/Keluar)',
    roles: { admin: true, manager: true, supervisor: true, technician: true, staff: true, operator: false },
  },
  {
    label: 'Pantau Mesin, Pindai Barcode & Lapor Kerusakan',
    roles: { admin: true, manager: true, supervisor: true, technician: true, staff: true, operator: true },
  },
];

function formatAuditTime(ts: unknown): string {
  if (!ts) return '-';
  try {
    const d =
      typeof ts === 'object' && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function'
        ? (ts as { toDate: () => Date }).toDate()
        : typeof ts === 'object' && 'seconds' in ts
          ? new Date((ts as { seconds: number }).seconds * 1000)
          : new Date(String(ts));
    return Number.isNaN(d.getTime()) ? '-' : d.toLocaleString('id-ID');
  } catch {
    return '-';
  }
}

export function UserAccessView({
  currentUser,
  teamUsers,
  auditLogs,
  pushPermission,
  onRequestPush,
  onUpdateUserAccess,
  onUpdateOwnProfile,
}: UserAccessViewProps) {
  const canManageTeam = currentUser.role === 'admin' || currentUser.role === 'manager';
  const canViewAudit =
    currentUser.role === 'admin' || currentUser.role === 'manager' || currentUser.role === 'supervisor';

  const [subTab, setSubTab] = useState<'rbac' | 'audit'>('rbac');
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [busyUid, setBusyUid] = useState<string | null>(null);
  const [escalation, setEscalation] = useState<EscalationSettings>(() => getEscalationSettings());
  const [escalationSaved, setEscalationSaved] = useState(false);
  const [escalationError, setEscalationError] = useState<string | null>(null);
  const [pushTestStatus, setPushTestStatus] = useState<string | null>(null);
  const [telegramStatus, setTelegramStatus] = useState<{
    loaded: boolean;
    configured: boolean;
    defaultChatIdConfigured: boolean;
  }>({ loaded: false, configured: false, defaultChatIdConfigured: false });
  const [testingTelegram, setTestingTelegram] = useState(false);
  const [telegramFeedback, setTelegramFeedback] = useState<{
    type: 'ok' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    void getTelegramStatus().then((res) => {
      if (active) {
        setTelegramStatus({
          loaded: true,
          configured: res.configured,
          defaultChatIdConfigured: res.defaultChatIdConfigured,
        });
      }
    });
    return () => {
      active = false;
    };
  }, [currentUser.uid]);

  // Own Profile Edit Modal State
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileName, setProfileName] = useState(currentUser.displayName);
  const [profileDept, setProfileDept] = useState(currentUser.department);
  const [profilePhone, setProfilePhone] = useState(currentUser.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);

  // Admin Member Full Edit Modal State
  const [editingMember, setEditingMember] = useState<UserProfile | null>(null);
  const [memberName, setMemberName] = useState('');
  const [memberDept, setMemberDept] = useState('');
  const [memberRole, setMemberRole] = useState<UserRole>('operator');
  const [memberActive, setMemberActive] = useState(true);
  const [savingMember, setSavingMember] = useState(false);

  const handleSaveEscalation = (e: React.FormEvent) => {
    e.preventDefault();
    const chatId = (escalation.telegramChatId || '').trim();
    if (chatId && !isValidTelegramChatId(chatId)) {
      setEscalationError(
        'Format Chat ID Telegram tidak valid. Gunakan angka (mis. -1001234567890) atau @username.'
      );
      return;
    }
    setEscalationError(null);
    saveEscalationSettings({
      ...escalation,
      telegramChatId: chatId,
      autoNotifyTelegram: escalation.autoNotifyTelegram !== false,
    });
    setEscalationSaved(true);
    window.setTimeout(() => setEscalationSaved(false), 2500);
  };

  const handleTestPush = async () => {
    if (pushPermission !== 'granted') {
      await onRequestPush();
    }
    triggerEmergencyPush(
      'Uji Notifikasi MonitoringMesin',
      'Push notifikasi background PWA & alarm audio darurat berfungsi normal.'
    );
    setPushTestStatus('Uji notifikasi & alarm audio telah dikirim ke perangkat ini.');
    window.setTimeout(() => setPushTestStatus(null), 4000);
  };

  const handleTestTelegram = async () => {
    setTestingTelegram(true);
    setTelegramFeedback(null);
    try {
      const result = await sendTelegramNotification({
        title: 'Uji Notifikasi Telegram',
        severity: 'test',
        chatId: (escalation.telegramChatId || '').trim() || undefined,
        message:
          'Integrasi notifikasi darurat MonitoringMesin ke Telegram berfungsi normal.',
        meta: {
          eventType: 'Pengujian Sistem',
          actorName: currentUser.displayName,
        },
      });
      if (result.ok) {
        setTelegramFeedback({
          type: 'ok',
          text: 'Pesan uji berhasil dikirim ke Telegram.',
        });
      } else {
        setTelegramFeedback({
          type: 'error',
          text: result.error || 'Gagal mengirim pesan uji ke Telegram.',
        });
      }
    } finally {
      setTestingTelegram(false);
    }
  };

  const roleCounts = useMemo(() => {
    const counts: Record<UserRole, number> = {
      admin: 0,
      manager: 0,
      supervisor: 0,
      technician: 0,
      staff: 0,
      operator: 0,
    };
    teamUsers.forEach((u) => {
      if (counts[u.role] !== undefined) counts[u.role] += 1;
    });
    return counts;
  }, [teamUsers]);

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return teamUsers.filter((m) => {
      const matchSearch =
        !q ||
        m.displayName.toLowerCase().includes(q) ||
        m.department.toLowerCase().includes(q) ||
        m.uid.toLowerCase().includes(q);
      const matchRole = roleFilter === 'all' || m.role === roleFilter;
      const matchStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' ? m.isActive : !m.isActive);
      return matchSearch && matchRole && matchStatus;
    });
  }, [teamUsers, searchTerm, roleFilter, statusFilter]);

  const handleUpdate = async (
    uid: string,
    updates: { displayName?: string; role?: UserRole; department?: string; isActive?: boolean }
  ) => {
    setBusyUid(uid);
    try {
      await onUpdateUserAccess(uid, updates);
    } finally {
      setBusyUid(null);
    }
  };

  const openProfileModal = () => {
    setProfileName(currentUser.displayName);
    setProfileDept(currentUser.department);
    setProfilePhone(currentUser.phone || '');
    setShowProfileModal(true);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileName.trim()) return;
    setSavingProfile(true);
    try {
      await onUpdateOwnProfile({
        displayName: profileName,
        department: profileDept,
        phone: profilePhone,
      });
      setShowProfileModal(false);
    } finally {
      setSavingProfile(false);
    }
  };

  const openEditMemberModal = (member: UserProfile) => {
    setEditingMember(member);
    setMemberName(member.displayName);
    setMemberDept(member.department);
    setMemberRole(member.role);
    setMemberActive(member.isActive);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember || !memberName.trim()) return;
    setSavingMember(true);
    try {
      await handleUpdate(editingMember.uid, {
        displayName: currentUser.role === 'admin' ? memberName : undefined,
        department: memberDept,
        role: memberRole,
        isActive: memberActive,
      });
      setEditingMember(null);
    } finally {
      setSavingMember(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight grad-text">
            Manajemen Pengguna, RBAC & Audit Log
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
            Kontrol peran Manager, Supervisor, Teknisi, Staff & Operator serta jejak audit aktivitas
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canViewAudit && (
            <div className="inline-flex items-center p-1 rounded-xl surface-glass border border-slate-200/80 dark:border-slate-700/80">
              <button
                type="button"
                onClick={() => setSubTab('rbac')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  subTab === 'rbac'
                    ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Users className="w-3.5 h-3.5" />
                Tim & Role
              </button>
              <button
                type="button"
                onClick={() => setSubTab('audit')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  subTab === 'audit'
                    ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                Audit Log ({auditLogs.length})
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onRequestPush}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 surface-glass hover:border-indigo-300 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors"
          >
            <BellRing className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            {pushPermission === 'granted'
              ? 'Push Darurat Aktif'
              : pushPermission === 'denied'
                ? 'Izin Push Diblokir'
                : 'Aktifkan Push Darurat'}
          </button>
        </div>
      </div>

      {subTab === 'audit' && canViewAudit ? (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass overflow-hidden shadow-sm">
          <div className="px-5 py-4 border-b border-slate-200/70 dark:border-slate-800/70 bg-gradient-to-r from-indigo-50/50 via-transparent to-cyan-50/50 dark:from-indigo-950/30 dark:via-transparent dark:to-cyan-950/20 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Jejak Audit Aktivitas Sistem (Immutable)
              </h2>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Menampilkan {auditLogs.length} aktivitas terbaru
            </span>
          </div>
          {/* Mobile Cards for Audit Logs */}
          <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800 text-xs">
            {auditLogs.map((log) => (
              <div key={log.id} className="p-4 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                    {log.action}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
                    {formatAuditTime(log.createdAt)}
                  </span>
                </div>
                <p className="text-slate-700 dark:text-slate-200">{log.summary}</p>
                <p className="text-slate-500 dark:text-slate-400">
                  {log.actorName} ({ROLE_LABELS[log.actorRole] || log.actorRole}) ·{' '}
                  <span className="font-mono">{log.targetCollection}/{log.targetId}</span>
                </p>
              </div>
            ))}
            {auditLogs.length === 0 && (
              <p className="p-8 text-center text-slate-500 dark:text-slate-400">
                Belum ada catatan aktivitas audit yang tercatat.
              </p>
            )}
          </div>

          {/* Desktop Table for Audit Logs */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">Waktu</th>
                  <th className="py-3 px-4">Pelaksana & Role</th>
                  <th className="py-3 px-4">Aksi</th>
                  <th className="py-3 px-4">Target</th>
                  <th className="py-3 px-4">Ringkasan Perubahan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatAuditTime(log.createdAt)}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-medium text-slate-900 dark:text-white">
                        {log.actorName}
                      </span>
                      <span className="text-slate-400 mx-1">·</span>
                      <span className="text-indigo-600 dark:text-indigo-400 font-medium">
                        {ROLE_LABELS[log.actorRole] || log.actorRole}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono font-semibold text-slate-700 dark:text-slate-200">
                      {log.action}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-500 dark:text-slate-400">
                      {log.targetCollection}/{log.targetId}
                    </td>
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300">
                      {log.summary}
                    </td>
                  </tr>
                ))}
                {auditLogs.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">
                      Belum ada catatan aktivitas audit yang tercatat.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <>
          {/* Own Profile Card */}
          <div className="p-5 rounded-2xl border border-cyan-200/70 dark:border-cyan-900/50 surface-glass bg-gradient-to-br from-cyan-50/60 via-white/80 to-indigo-50/60 dark:from-cyan-950/30 dark:via-slate-900/80 dark:to-indigo-950/25 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start sm:items-center gap-3.5 min-w-0">
              <span className="w-11 h-11 rounded-2xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white flex items-center justify-center shrink-0 shadow-sm">
                <User className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-white truncate">
                    {currentUser.displayName}
                  </h2>
                  <span className="px-2 py-0.5 rounded-md bg-indigo-100 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold">
                    {ROLE_LABELS[currentUser.role]}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Departemen: <strong>{currentUser.department}</strong>
                  {currentUser.email ? ` · ${currentUser.email}` : ''}
                  {currentUser.phone ? ` · ${currentUser.phone}` : ''}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={openProfileModal}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl grad-btn-primary text-white text-xs font-semibold shrink-0"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit Profil Saya
            </button>
          </div>

          {/* Notification Escalation Settings (PWA Push, WhatsApp, Email & Telegram) */}
          <div className="p-5 rounded-2xl border border-indigo-200/70 dark:border-indigo-900/50 surface-glass bg-gradient-to-br from-indigo-50/60 via-white/80 to-cyan-50/60 dark:from-indigo-950/35 dark:via-slate-900/80 dark:to-cyan-950/25 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 text-white flex items-center justify-center shrink-0">
                    <BellRing className="w-4 h-4" />
                  </span>
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Eskalasi Notifikasi Darurat (Push PWA, WhatsApp, Email & Telegram)
                  </h2>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                  Atur nomor WhatsApp PIC, email eskalasi, serta Chat ID Telegram untuk peringatan mesin kritis, kerusakan prioritas tinggi, dan status LOTO.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={testingTelegram}
                  onClick={handleTestTelegram}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-sky-200/80 dark:border-sky-800/70 bg-gradient-to-r from-sky-50/90 to-cyan-50/90 dark:from-sky-950/50 dark:to-cyan-950/40 hover:brightness-95 disabled:opacity-60 text-xs font-semibold text-sky-700 dark:text-sky-300 transition-all shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  {testingTelegram ? 'Mengirim...' : 'Uji Kirim Telegram'}
                </button>
                <button
                  type="button"
                  onClick={handleTestPush}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-indigo-200/80 dark:border-indigo-800/70 bg-gradient-to-r from-indigo-50/90 to-sky-50/90 dark:from-indigo-950/50 dark:to-sky-950/40 hover:brightness-95 text-xs font-semibold text-indigo-700 dark:text-indigo-300 transition-all shrink-0"
                >
                  <BellRing className="w-3.5 h-3.5" />
                  Uji Push & Alarm
                </button>
              </div>
            </div>

            {pushTestStatus && (
              <p className="text-xs text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/60 px-3 py-2 rounded-xl">
                {pushTestStatus}
              </p>
            )}

            {telegramFeedback && (
              <p
                className={`text-xs px-3 py-2 rounded-xl border ${
                  telegramFeedback.type === 'ok'
                    ? 'text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900/60'
                    : 'text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/60'
                }`}
              >
                {telegramFeedback.text}
              </p>
            )}

            {escalationError && (
              <p className="text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 px-3 py-2 rounded-xl">
                {escalationError}
              </p>
            )}

            <form onSubmit={handleSaveEscalation} className="space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                    Nomor WhatsApp PIC Eskalasi
                  </label>
                  <input
                    type="tel"
                    value={escalation.whatsappNumber}
                    onChange={(e) =>
                      setEscalation((prev) => ({ ...prev, whatsappNumber: e.target.value }))
                    }
                    placeholder="Contoh: 081234567890 atau 62812..."
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-xs sm:text-sm"
                  />
                </div>

                <div>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    <Mail className="w-3.5 h-3.5 text-indigo-600" />
                    Email Eskalasi Tim Maintenance
                  </label>
                  <input
                    type="email"
                    value={escalation.escalationEmail}
                    onChange={(e) =>
                      setEscalation((prev) => ({ ...prev, escalationEmail: e.target.value }))
                    }
                    placeholder="Contoh: maintenance@pabrik.co.id"
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-xs sm:text-sm"
                  />
                </div>

                <div>
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    <Send className="w-3.5 h-3.5 text-sky-600" />
                    Telegram Chat ID (Opsional)
                  </label>
                  <input
                    type="text"
                    value={escalation.telegramChatId || ''}
                    onChange={(e) =>
                      setEscalation((prev) => ({ ...prev, telegramChatId: e.target.value }))
                    }
                    placeholder="Mis. -1001234567890 atau @grup_pabrik"
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-xs sm:text-sm font-mono"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-600 dark:text-slate-300">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={escalation.autoNotifyCritical}
                      onChange={(e) =>
                        setEscalation((prev) => ({
                          ...prev,
                          autoNotifyCritical: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    Auto Push Kritis
                  </label>

                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={escalation.autoNotifyTelegram !== false}
                      onChange={(e) =>
                        setEscalation((prev) => ({
                          ...prev,
                          autoNotifyTelegram: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                    />
                    Auto Kirim Telegram
                  </label>

                  {telegramStatus.loaded && (
                    <span
                      className={`text-[11px] font-medium ${
                        telegramStatus.configured
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {telegramStatus.configured
                        ? telegramStatus.defaultChatIdConfigured
                          ? 'Bot Telegram server aktif (default Chat ID siap)'
                          : 'Bot Telegram server aktif (isi Chat ID tujuan di atas)'
                        : 'Token bot Telegram belum diisi di environment server'}
                    </span>
                  )}
                </div>

                <button
                  type="submit"
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-xl grad-btn-primary text-white text-xs font-semibold shrink-0"
                >
                  {escalationSaved ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Tersimpan
                    </>
                  ) : (
                    'Simpan Kontak'
                  )}
                </button>
              </div>
            </form>
          </div>

          {/* Role Hierarchy Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {ORDERED_ROLES.map((r) => {
              const isMe = currentUser.role === r;
              return (
                <div
                  key={r}
                  className={`p-4 rounded-2xl border surface-glass ${
                    isMe
                      ? 'border-indigo-400/80 dark:border-indigo-500/80 bg-gradient-to-br from-indigo-50/80 via-white/85 to-cyan-50/70 dark:from-indigo-950/45 dark:via-slate-900/80 dark:to-cyan-950/35 shadow-sm'
                      : 'border-slate-200/80 dark:border-slate-800/80'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2 gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-bold text-slate-900 dark:text-white">
                        {ROLE_LABELS[r]}
                      </span>
                      {canManageTeam && (
                        <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          ({roleCounts[r]})
                        </span>
                      )}
                    </div>
                    {isMe && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                        <Check className="w-3.5 h-3.5" />
                        Peran Anda
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {ROLE_DESCRIPTIONS[r]}
                  </p>
                </div>
              );
            })}
          </div>

          {/* Team Access Control Table */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass overflow-hidden shadow-sm">
            <div className="px-5 py-4 border-b border-slate-200/70 dark:border-slate-800/70 bg-gradient-to-r from-indigo-50/50 via-transparent to-cyan-50/50 dark:from-indigo-950/30 dark:via-transparent dark:to-cyan-950/20 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                    {canManageTeam
                      ? `Panel Kontrol Manager — Anggota Tim (${filteredUsers.length}/${teamUsers.length})`
                      : 'Profil Akses Anda'}
                  </h2>
                </div>
                {canManageTeam && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Akun baru otomatis terdaftar sebagai Operator setelah login Google dan langsung dapat dipromosikan ke Supervisor, Teknisi, Staff, atau Manager di sini.
                  </p>
                )}
              </div>

              <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 shrink-0">
                <Shield className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Tervalidasi Firestore Security Rules</span>
              </div>
            </div>

            {canManageTeam && (
              <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Cari nama pengguna, departemen, atau UID..."
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  <option value="all">Semua Level Akses</option>
                  {ORDERED_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABELS[r]}
                    </option>
                  ))}
                </select>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-800 dark:text-slate-200"
                >
                  <option value="all">Semua Status</option>
                  <option value="active">Aktif</option>
                  <option value="inactive">Nonaktif</option>
                </select>
              </div>
            )}

            {/* Mobile Cards for Team Users */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredUsers.map((member) => {
                const isSelf = member.uid === currentUser.uid;
                const managerBlocked = currentUser.role === 'manager' && member.role === 'admin';
                const canEditThisRow = canManageTeam && !isSelf && !managerBlocked;
                const isBusy = busyUid === member.uid;

                const departmentOptions = DEFAULT_DEPARTMENTS.includes(
                  member.department as (typeof DEFAULT_DEPARTMENTS)[number]
                )
                  ? DEFAULT_DEPARTMENTS
                  : [member.department, ...DEFAULT_DEPARTMENTS];

                return (
                  <div key={member.uid} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-medium text-sm text-slate-900 dark:text-white truncate">
                          {member.displayName} {isSelf ? '(Anda)' : ''}
                        </p>
                        <p className="font-mono text-[11px] text-slate-400 truncate max-w-[220px]">
                          {member.uid}
                        </p>
                      </div>
                      <span
                        className={`text-xs font-semibold shrink-0 ${
                          member.isActive
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}
                      >
                        {isBusy ? 'Menyimpan...' : member.isActive ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>

                    {canEditThisRow ? (
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          aria-label={`Divisi untuk ${member.displayName}`}
                          disabled={isBusy}
                          value={member.department}
                          onChange={(e) =>
                            handleUpdate(member.uid, { department: e.target.value })
                          }
                          className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200"
                        >
                          {departmentOptions.map((dept) => (
                            <option key={dept} value={dept}>
                              {dept}
                            </option>
                          ))}
                        </select>
                        <select
                          aria-label={`Role untuk ${member.displayName}`}
                          disabled={isBusy}
                          value={member.role}
                          onChange={(e) =>
                            handleUpdate(member.uid, { role: e.target.value as UserRole })
                          }
                          className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200"
                        >
                          <option value="operator">Operator</option>
                          <option value="staff">Staff</option>
                          <option value="technician">Teknisi</option>
                          <option value="supervisor">Supervisor</option>
                          <option value="manager">Manager</option>
                          {currentUser.role === 'admin' && <option value="admin">Admin</option>}
                        </select>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            handleUpdate(member.uid, { isActive: !member.isActive })
                          }
                          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          {member.isActive ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openEditMemberModal(member)}
                          className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                        >
                          <Pencil className="w-3.5 h-3.5 text-indigo-500" />
                          Edit Detail
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {member.department} ·{' '}
                        <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                          {ROLE_LABELS[member.role]}
                        </span>
                      </p>
                    )}
                  </div>
                );
              })}
              {filteredUsers.length === 0 && (
                <p className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Tidak ada akun yang cocok dengan filter pencarian.
                </p>
              )}
            </div>

            {/* Desktop Table for Team Users */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 px-4">Nama Pengguna</th>
                    <th className="py-3.5 px-4">Divisi / Departemen</th>
                    <th className="py-3.5 px-4">Level Akses (Role)</th>
                    <th className="py-3.5 px-4">Status Akun</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-sm">
                  {filteredUsers.map((member) => {
                    const isSelf = member.uid === currentUser.uid;
                    const managerBlocked = currentUser.role === 'manager' && member.role === 'admin';
                    const canEditThisRow = canManageTeam && !isSelf && !managerBlocked;
                    const isBusy = busyUid === member.uid;

                    const departmentOptions = DEFAULT_DEPARTMENTS.includes(
                      member.department as (typeof DEFAULT_DEPARTMENTS)[number]
                    )
                      ? DEFAULT_DEPARTMENTS
                      : [member.department, ...DEFAULT_DEPARTMENTS];

                    return (
                      <tr key={member.uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <p className="font-medium text-slate-900 dark:text-white">
                              {member.displayName} {isSelf ? '(Anda)' : ''}
                            </p>
                            {isBusy && (
                              <span className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                                Menyimpan...
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-xs text-slate-400 truncate max-w-[200px]">
                            {member.uid}
                          </p>
                        </td>

                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                          {canEditThisRow ? (
                            <select
                              aria-label={`Divisi untuk ${member.displayName}`}
                              disabled={isBusy}
                              value={member.department}
                              onChange={(e) =>
                                handleUpdate(member.uid, { department: e.target.value })
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200"
                            >
                              {departmentOptions.map((dept) => (
                                <option key={dept} value={dept}>
                                  {dept}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span>{member.department}</span>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          {canEditThisRow ? (
                            <select
                              aria-label={`Role untuk ${member.displayName}`}
                              disabled={isBusy}
                              value={member.role}
                              onChange={(e) =>
                                handleUpdate(member.uid, { role: e.target.value as UserRole })
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200"
                            >
                              <option value="operator">Operator</option>
                              <option value="staff">Staff</option>
                              <option value="technician">Teknisi (Technician)</option>
                              <option value="supervisor">Supervisor</option>
                              <option value="manager">Manager</option>
                              {currentUser.role === 'admin' && <option value="admin">Admin</option>}
                            </select>
                          ) : (
                            <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                              {ROLE_LABELS[member.role]}
                            </span>
                          )}
                        </td>

                        <td className="py-3.5 px-4">
                          {canEditThisRow ? (
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  handleUpdate(member.uid, { isActive: !member.isActive })
                                }
                                className={`inline-flex items-center gap-1.5 text-xs font-semibold transition-colors ${
                                  member.isActive
                                    ? 'text-emerald-600 dark:text-emerald-400 hover:text-emerald-700'
                                    : 'text-red-600 dark:text-red-400 hover:text-red-700'
                                }`}
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                {member.isActive ? 'Aktif' : 'Nonaktif'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openEditMemberModal(member)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
                              >
                                <Pencil className="w-3 h-3 text-indigo-500" />
                                Edit
                              </button>
                            </div>
                          ) : (
                            <span
                              className={`text-xs font-semibold ${
                                member.isActive
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-red-600 dark:text-red-400'
                              }`}
                            >
                              {member.isActive ? 'Aktif' : 'Nonaktif'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredUsers.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                        Tidak ada akun yang cocok dengan filter pencarian.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Granular RBAC Matrix */}
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass overflow-hidden shadow-sm">
            <div className="px-5 py-3.5 border-b border-slate-200/70 dark:border-slate-800/70 bg-gradient-to-r from-indigo-50/50 via-transparent to-cyan-50/50 dark:from-indigo-950/30 dark:via-transparent dark:to-cyan-950/20">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                Matriks Kewenangan per Role
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 font-medium">
                    <th className="py-3 px-4">Hak Akses Fitur</th>
                    {ORDERED_ROLES.map((r) => (
                      <th key={r} className="py-3 px-3 text-center">
                        {ROLE_LABELS[r]}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {ROLE_CAPABILITIES.map((cap) => (
                    <tr key={cap.label} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 px-4 font-medium text-slate-700 dark:text-slate-200">
                        {cap.label}
                      </td>
                      {ORDERED_ROLES.map((r) => (
                        <td key={r} className="py-2.5 px-3 text-center">
                          {cap.roles[r] ? (
                            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400 inline" />
                          ) : (
                            <X className="w-4 h-4 text-slate-300 dark:text-slate-700 inline" />
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Own Profile Edit Modal */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <User className="w-5 h-5 text-indigo-600" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Edit Profil Saya
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Tampilan
                </label>
                <input
                  required
                  minLength={1}
                  maxLength={100}
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Departemen / Divisi
                </label>
                <input
                  required
                  minLength={1}
                  maxLength={80}
                  list="profile-dept-list"
                  value={profileDept}
                  onChange={(e) => setProfileDept(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
                <datalist id="profile-dept-list">
                  {DEFAULT_DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  <Phone className="w-3.5 h-3.5 text-emerald-600" />
                  Nomor Telepon / WhatsApp (Opsional)
                </label>
                <input
                  type="tel"
                  maxLength={32}
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  placeholder="Contoh: 081234567890"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowProfileModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-4 py-2 rounded-xl grad-btn-primary disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {savingProfile ? 'Menyimpan...' : 'Simpan Profil'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin / Manager Edit Team Member Modal */}
      {editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Edit Data Anggota Tim
                </h3>
                <p className="text-[11px] font-mono text-slate-400 mt-0.5 truncate max-w-[260px]">
                  UID: {editingMember.uid}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMember} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Pengguna {currentUser.role !== 'admin' ? '(Khusus Admin)' : ''}
                </label>
                <input
                  required
                  minLength={1}
                  maxLength={100}
                  disabled={currentUser.role !== 'admin'}
                  value={memberName}
                  onChange={(e) => setMemberName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Departemen / Divisi
                </label>
                <input
                  required
                  minLength={1}
                  maxLength={80}
                  list="profile-dept-list"
                  value={memberDept}
                  onChange={(e) => setMemberDept(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Role Akses
                  </label>
                  <select
                    value={memberRole}
                    onChange={(e) => setMemberRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="operator">Operator</option>
                    <option value="staff">Staff</option>
                    <option value="technician">Teknisi</option>
                    <option value="supervisor">Supervisor</option>
                    <option value="manager">Manager</option>
                    {currentUser.role === 'admin' && <option value="admin">Admin</option>}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Status Akun
                  </label>
                  <select
                    value={memberActive ? 'active' : 'inactive'}
                    onChange={(e) => setMemberActive(e.target.value === 'active')}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="active">Aktif</option>
                    <option value="inactive">Nonaktif</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingMember}
                  className="px-4 py-2 rounded-xl grad-btn-primary disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {savingMember ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
