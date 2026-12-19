export type UserRole = 'admin' | 'manager' | 'supervisor' | 'technician' | 'staff' | 'operator';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  manager: 'Manager',
  supervisor: 'Supervisor',
  technician: 'Teknisi',
  staff: 'Staff',
  operator: 'Operator',
};
export type MachineStatus = 'operational' | 'warning' | 'critical' | 'maintenance';

export const MACHINE_STATUS_META: Record<
  MachineStatus,
  { label: string; colorClass: string; badgeClass: string }
> = {
  operational: {
    label: 'Operasional',
    colorClass: 'text-emerald-600 dark:text-emerald-400',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
  },
  warning: {
    label: 'Peringatan',
    colorClass: 'text-amber-600 dark:text-amber-400',
    badgeClass:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  },
  critical: {
    label: 'Kritis',
    colorClass: 'text-red-600 dark:text-red-400',
    badgeClass:
      'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800',
  },
  maintenance: {
    label: 'Perawatan',
    colorClass: 'text-indigo-600 dark:text-indigo-400',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800',
  },
};

export type ReportSeverity = 'low' | 'medium' | 'high' | 'critical';
export type ReportStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
export type MaintenanceType = 'preventive' | 'calibration' | 'inspection' | 'overhaul';
export type ScheduleStatus = 'scheduled' | 'overdue' | 'completed';

export interface UserProfile {
  uid: string;
  displayName: string;
  role: UserRole;
  department: string;
  isActive: boolean;
  email?: string;
  phone?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Machine {
  id: string;
  code: string;
  barcode: string;
  name: string;
  division?: string;
  category: string;
  location: string;
  imageUrl?: string;
  status: MachineStatus;
  healthScore: number;
  temperature: number;
  vibration: number;
  pressure: number;
  rpm: number;
  powerKw: number;
  lastServiceDate: string;
  nextServiceDate: string;
  serviceIntervalDays: number;
  ownerId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const DEFAULT_DIVISIONS = [
  'Divisi Machining',
  'Divisi Stamping & Press',
  'Divisi Utilitas',
  'Divisi Otomasi & Robotik',
  'Divisi Packaging',
] as const;

export const DEFAULT_DEPARTMENTS = [
  'Engineering & Manajemen',
  'Divisi Machining',
  'Divisi Stamping & Press',
  'Divisi Utilitas',
  'Divisi Otomasi & Robotik',
  'Divisi Packaging',
  'Gudang & Suku Cadang',
  'Operasi Lantai Produksi',
] as const;

export const MACHINE_PHOTO_PRESETS = [
  {
    label: 'CNC 5-Axis',
    url: '/src/assets/images/cnc_milling_machine_1796777229701.jpg',
  },
  {
    label: 'Hydraulic Press',
    url: '/src/assets/images/hydraulic_press_unit_1796777230637.jpg',
  },
  {
    label: 'Kompresor Turbin',
    url: '/src/assets/images/turbine_compressor_unit_1796777229670.jpg',
  },
  {
    label: 'Lengan Robotik',
    url: '/src/assets/images/industrial_robot_arm_1796777230179.jpg',
  },
] as const;

export interface TelemetryLog {
  id: string;
  machineId: string;
  machineName: string;
  temperature: number;
  vibration: number;
  pressure: number;
  rpm: number;
  powerKw: number;
  healthScore: number;
  dateKey: string;
  recordedBy: string;
  recordedAt?: unknown;
}

export interface DamageReport {
  id: string;
  machineId: string;
  machineName: string;
  machineCode: string;
  reporterId: string;
  reporterName: string;
  severity: ReportSeverity;
  title: string;
  encryptedPayload: string;
  isEncrypted: boolean;
  photoDataUrl?: string;
  status: ReportStatus;
  assignedTo?: string;
  resolutionNote?: string;
  partsUsedSummary?: string;
  repairMinutes?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ServiceSchedule {
  id: string;
  machineId: string;
  machineName: string;
  machineCode: string;
  title: string;
  maintenanceType: MaintenanceType;
  dueDate: string;
  priority: 'normal' | 'urgent';
  status: ScheduleStatus;
  assignedTo?: string;
  notes?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SparePart {
  id: string;
  partNumber: string;
  name: string;
  category: string;
  stock: number;
  minStock: number;
  unit: string;
  unitPrice: number;
  location: string;
  compatibleMachines: string[];
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EmergencyAlert {
  id: string;
  machineId: string;
  machineName: string;
  severity: 'warning' | 'emergency';
  message: string;
  acknowledged: boolean;
  acknowledgedBy?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type MachineHistoryType =
  | 'preventive'
  | 'corrective'
  | 'parts_replacement'
  | 'calibration'
  | 'inspection';

export const HISTORY_TYPE_META: Record<
  MachineHistoryType,
  { label: string; badgeClass: string }
> = {
  preventive: {
    label: 'Servis Rutin',
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800',
  },
  corrective: {
    label: 'Perbaikan',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
  },
  parts_replacement: {
    label: 'Ganti Suku Cadang',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  },
  calibration: {
    label: 'Kalibrasi',
    badgeClass: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
  },
  inspection: {
    label: 'Inspeksi',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
  },
};

export interface MachineHistoryEntry {
  id: string;
  machineId: string;
  machineCode: string;
  machineName: string;
  eventDate: string;
  category: MachineHistoryType;
  title: string;
  notes: string;
  technicianName: string;
  downtimeMinutes: number;
  partsUsed?: string;
  costIdr?: number;
  photoDataUrl?: string;
  createdBy: string;
  updatedBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ChecklistStatus = 'pass' | 'fail' | 'na';

export interface WorkOrderChecklistItem {
  id: string;
  label: string;
  status: ChecklistStatus;
}

export const DEFAULT_MAINTENANCE_CHECKLISTS: Record<MaintenanceType, string[]> = {
  preventive: [
    'Periksa level & kualitas oli pelumas / hidrolik',
    'Bersihkan filter udara, strainer & saluran pendingin',
    'Cek kekencangan baut, coupling, belt & bearing',
    'Periksa suhu kerja, suara & getaran abnormal',
    'Uji fungsi tombol Emergency Stop & pelindung keselamatan',
  ],
  calibration: [
    'Verifikasi titik nol (zeroing) & referensi awal',
    'Uji akurasi pembacaan sensor terhadap alat ukur standar',
    'Lakukan penyetelan deviasi & backlash mekanis',
    'Catat nilai toleransi akhir setelah kalibrasi',
  ],
  inspection: [
    'Pemeriksaan visual kebocoran oli, retak atau korosi',
    'Periksa panel kelistrikan, kabel & konektor sensor',
    'Catat parameter suhu, vibrasi & tekanan operasional',
    'Pastikan stiker QR/Barcode & label K3 terbaca jelas',
  ],
  overhaul: [
    'Pembongkaran & evaluasi komponen mekanis aus',
    'Penggantian bearing, seal, gasket atau suku cadang kritis',
    'Pembersihan menyeluruh, pelumasan ulang & perakitan presisi',
    'Uji jalan beban bertahap (running test) bebas anomali',
  ],
};

export interface EscalationSettings {
  whatsappNumber: string;
  escalationEmail: string;
  autoNotifyCritical: boolean;
  telegramChatId?: string;
  autoNotifyTelegram?: boolean;
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  targetCollection: string;
  targetId: string;
  summary: string;
  createdAt?: unknown;
}

export type LotoStatus = 'active' | 'released';
export type LotoHazardType = 'electrical' | 'hydraulic' | 'mechanical' | 'pneumatic' | 'thermal';

export interface LotoRecord {
  id: string;
  machineId: string;
  machineCode: string;
  machineName: string;
  tagNumber: string;
  isolationPoint: string;
  hazardType: LotoHazardType;
  reason: string;
  status: LotoStatus;
  lockedByUid: string;
  lockedByName: string;
  releasedByUid?: string;
  releasedByName?: string;
  releaseNotes?: string;
  photoDataUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ShiftName = 'Shift 1 (Pagi)' | 'Shift 2 (Siang)' | 'Shift 3 (Malam)';
export type ShiftHandoverStatus = 'open' | 'acknowledged';

export interface ShiftHandover {
  id: string;
  shiftDate: string;
  shiftName: ShiftName;
  division: string;
  outgoingUid: string;
  outgoingName: string;
  summary: string;
  openIssues: string;
  nextShiftAction: string;
  status: ShiftHandoverStatus;
  acknowledgedByUid?: string;
  acknowledgedByName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PurchaseRequestStatus = 'pending' | 'approved' | 'ordered' | 'received' | 'rejected';

export interface PurchaseRequest {
  id: string;
  partId: string;
  partNumber: string;
  partName: string;
  requestedQty: number;
  estimatedUnitPrice: number;
  urgency: 'normal' | 'urgent';
  status: PurchaseRequestStatus;
  notes?: string;
  requestedByUid: string;
  requestedByName: string;
  approvedByName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ManagerAnalyticsRates {
  downtimeCostPerHourIdr: number;
  electricityCostPerKwhIdr: number;
  operatingHoursPerDay: number;
}

export const FIELD_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  DATE_KEY_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  MACHINE_CODE_MAX: 32,
  BARCODE_MAX: 64,
  NAME_MAX: 120,
  CATEGORY_MAX: 60,
  LOCATION_MAX: 100,
  TITLE_MAX: 160,
  PAYLOAD_MAX: 8000,
  PHOTO_DATA_URL_MAX: 280000,
  NOTES_MAX: 2000,
  MESSAGE_MAX: 400,
};

export function formatIdSafe(input: string): string {
  const cleaned = input.trim().replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 64);
  return cleaned.length > 0 ? cleaned : `id-${Date.now()}`;
}

