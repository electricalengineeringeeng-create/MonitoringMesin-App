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
