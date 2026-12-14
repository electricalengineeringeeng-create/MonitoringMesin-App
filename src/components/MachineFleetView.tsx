import { useMemo, useRef, useState } from 'react';
import {
  buildMachineQrPayload,
  downloadMachineBarcodePng,
  MachineQrBarcode,
} from './MachineQrBarcode';
import { PhotoEditorModal } from './PhotoEditorModal';
import { exportBatchBarcodesToPDF } from '../utils/exportReports';
import {
  Activity,
  AlertTriangle,
  Building2,
  Cable,
  Camera,
  Cpu,
  Download,
  Gauge,
  History,
  LayoutGrid,
  Layers,
  Lock,
  Pencil,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Search,
  Thermometer,
  Trash2,
  Wrench,
  X,
} from 'lucide-react';
import {
  DEFAULT_DIVISIONS,
  HISTORY_TYPE_META,
  type LotoRecord,
  type Machine,
  type MachineHistoryEntry,
  MACHINE_PHOTO_PRESETS,
  MACHINE_STATUS_META,
  type MachineStatus,
  type UserRole,
} from '../types/cmms';
import { IoTGatewayModal } from './IoTGatewayModal';

interface MachineFleetViewProps {
  role: UserRole;
  machines: Machine[];
  histories?: MachineHistoryEntry[];
  lotoRecords?: LotoRecord[];
  onAddMachine: (payload: {
    code: string;
    barcode: string;
    name: string;
    division: string;
    category: string;
    location: string;
    status?: MachineStatus;
    serviceIntervalDays: number;
    nextServiceDate: string;
    imageUrl?: string;
  }) => Promise<void>;
  onUpdateMachinePhoto: (machineId: string, imageUrl: string) => Promise<void>;
  onUpdateDivision: (machineId: string, division: string) => Promise<void>;
  onUpdateStatus: (machineId: string, status: MachineStatus) => Promise<void>;
  onUpdateMachineDetails: (
    machine: Machine,
    updates: {
      barcode?: string;
      name?: string;
      division?: string;
      category?: string;
      location?: string;
      status?: MachineStatus;
      lastServiceDate?: string;
      nextServiceDate?: string;
      serviceIntervalDays?: number;
      imageUrl?: string;
      temperature?: number;
      vibration?: number;
      pressure?: number;
      rpm?: number;
      powerKw?: number;
      healthScore?: number;
      autoCalcHealth?: boolean;
      logTelemetry?: boolean;
    }
  ) => Promise<void>;
  onRecordTelemetry: (machine: Machine) => Promise<void>;
  onIngestTelemetry?: (
    machine: Machine,
    reading: {
      temperature?: number;
      vibration?: number;
      pressure?: number;
      rpm?: number;
      powerKw?: number;
    },
    sourceLabel?: string
  ) => Promise<void>;
  onOpenReportModal: (machine: Machine) => void;
  onOpenHistory: (machine: Machine) => void;
  onDeleteMachine: (machineId: string) => Promise<void>;
}

export function MachineFleetView({
  role,
  machines,
  histories = [],
  lotoRecords = [],
  onAddMachine,
  onUpdateMachinePhoto,
  onUpdateDivision,
  onUpdateStatus,
  onUpdateMachineDetails,
  onRecordTelemetry,
  onIngestTelemetry,
  onOpenReportModal,
  onOpenHistory,
  onDeleteMachine,
}: MachineFleetViewProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | MachineStatus>('all');
  const [divisionFilter, setDivisionFilter] = useState<string>('all');
  const [groupByDivision, setGroupByDivision] = useState<boolean>(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showIotGateway, setShowIotGateway] = useState(false);
  const [qrMachine, setQrMachine] = useState<Machine | null>(null);
  const [editingPhotoMachine, setEditingPhotoMachine] = useState<Machine | null>(null);
  const [editingNewPhoto, setEditingNewPhoto] = useState(false);
  const [downloadingQr, setDownloadingQr] = useState(false);
  const [printingBatch, setPrintingBatch] = useState(false);
  const qrContainerRef = useRef<HTMLDivElement | null>(null);
  const batchRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  const [division, setDivision] = useState<string>(DEFAULT_DIVISIONS[0]);
  const [category, setCategory] = useState('CNC Machining');
  const [location, setLocation] = useState('Lini A - Bay 02');
  const [initialStatus, setInitialStatus] = useState<MachineStatus>('operational');
  const [newImageUrl, setNewImageUrl] = useState<string>(MACHINE_PHOTO_PRESETS[0].url);
  const [serviceIntervalDays, setServiceIntervalDays] = useState(30);
  const [nextServiceDate, setNextServiceDate] = useState(
    new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
  );

  // Full Edit Machine & Sensor Modal State
  const [editingMachine, setEditingMachine] = useState<Machine | null>(null);
  const [editBarcode, setEditBarcode] = useState('');
  const [editName, setEditName] = useState('');
  const [editDivision, setEditDivision] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editStatus, setEditStatus] = useState<MachineStatus>('operational');
  const [editLastServiceDate, setEditLastServiceDate] = useState('');
  const [editNextServiceDate, setEditNextServiceDate] = useState('');
  const [editServiceIntervalDays, setEditServiceIntervalDays] = useState(30);
  const [editImageUrl, setEditImageUrl] = useState('');
  const [editTemperature, setEditTemperature] = useState(44);
  const [editVibration, setEditVibration] = useState(1.2);
  const [editPressure, setEditPressure] = useState(6.5);
  const [editRpm, setEditRpm] = useState(2400);
  const [editPowerKw, setEditPowerKw] = useState(15);
  const [editHealthScore, setEditHealthScore] = useState(95);
  const [editAutoCalcHealth, setEditAutoCalcHealth] = useState(false);
  const [editLogTelemetry, setEditLogTelemetry] = useState(true);
  const [editingEditModalPhoto, setEditingEditModalPhoto] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);

  const canManage = role === 'admin' || role === 'manager';
  const canUpdateSensor =
    role === 'admin' || role === 'manager' || role === 'supervisor' || role === 'technician';

  const availableDivisions = useMemo(() => {
    const set = new Set<string>(DEFAULT_DIVISIONS);
    machines.forEach((m) => {
      set.add(m.division?.trim() || 'Divisi Umum');
    });
    return Array.from(set);
  }, [machines]);

  const machineDivisionsPresent = useMemo(() => {
    const set = new Set<string>();
    machines.forEach((m) => {
      set.add(m.division?.trim() || 'Divisi Umum');
    });
    return Array.from(set).sort();
  }, [machines]);

  const activeLotoMap = useMemo(() => {
    const map = new Map<string, LotoRecord>();
    lotoRecords
      .filter((r) => r.status === 'active')
      .forEach((r) => {
        if (!map.has(r.machineId)) {
          map.set(r.machineId, r);
        }
      });
    return map;
  }, [lotoRecords]);

  const filteredMachines = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return machines.filter((m) => {
      const mDiv = m.division?.trim() || 'Divisi Umum';
      const matchesDivision = divisionFilter === 'all' || mDiv === divisionFilter;
      const matchesStatus = statusFilter === 'all' || m.status === statusFilter;
      const matchesQuery =
        !q ||
        m.name.toLowerCase().includes(q) ||
        m.code.toLowerCase().includes(q) ||
        m.barcode.toLowerCase().includes(q) ||
        m.location.toLowerCase().includes(q) ||
        mDiv.toLowerCase().includes(q);
      return matchesDivision && matchesStatus && matchesQuery;
    });
  }, [machines, searchTerm, statusFilter, divisionFilter]);

  const groupedByDivision = useMemo(() => {
    const groups = new Map<string, Machine[]>();
    filteredMachines.forEach((m) => {
      const divName = m.division?.trim() || 'Divisi Umum';
      const existingList = groups.get(divName) || [];
      existingList.push(m);
      groups.set(divName, existingList);
    });
    return Array.from(groups.entries()).map(([divName, items]) => {
      const avgHealth = Math.round(
        items.reduce((acc, item) => acc + item.healthScore, 0) / items.length
      );
      const totalPower = items.reduce((acc, item) => acc + item.powerKw, 0).toFixed(1);
      const operational = items.filter((item) => item.status === 'operational').length;
      return {
        divName,
        items,
        avgHealth,
        totalPower,
        operational,
      };
    });
  }, [filteredMachines]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return;
    await onAddMachine({
      code,
      barcode: barcode.trim() || `VP-${code.trim().toUpperCase()}`,
      name,
      division: division.trim() || 'Divisi Umum',
      category,
      location,
      status: initialStatus,
      serviceIntervalDays,
      nextServiceDate,
      imageUrl: newImageUrl,
    });
    setCode('');
    setBarcode('');
    setName('');
    setInitialStatus('operational');
    setNewImageUrl(MACHINE_PHOTO_PRESETS[0].url);
    setShowAddModal(false);
  };

  const handleTelemetryTick = async (machine: Machine) => {
    setBusyId(machine.id);
    try {
      await onRecordTelemetry(machine);
    } finally {
      setBusyId(null);
    }
  };

  const openEditMachineModal = (machine: Machine) => {
    setEditingMachine(machine);
    setEditBarcode(machine.barcode);
    setEditName(machine.name);
    setEditDivision(machine.division?.trim() || 'Divisi Umum');
    setEditCategory(machine.category);
    setEditLocation(machine.location);
    setEditStatus(machine.status);
    setEditLastServiceDate(machine.lastServiceDate || new Date().toISOString().slice(0, 10));
    setEditNextServiceDate(machine.nextServiceDate || new Date().toISOString().slice(0, 10));
    setEditServiceIntervalDays(machine.serviceIntervalDays || 30);
    setEditImageUrl(machine.imageUrl || '');
    setEditTemperature(machine.temperature);
    setEditVibration(machine.vibration);
    setEditPressure(machine.pressure);
    setEditRpm(machine.rpm);
    setEditPowerKw(machine.powerKw);
    setEditHealthScore(machine.healthScore);
    setEditAutoCalcHealth(false);
    setEditLogTelemetry(true);
  };

  const handleSaveMachineEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMachine) return;
    setSavingEdit(true);
    try {
      await onUpdateMachineDetails(editingMachine, {
        barcode: canManage ? editBarcode : undefined,
        name: canManage ? editName : undefined,
        division: canManage ? editDivision : undefined,
        category: canManage ? editCategory : undefined,
        location: canManage ? editLocation : undefined,
        serviceIntervalDays: canManage ? editServiceIntervalDays : undefined,
        status: editStatus,
        lastServiceDate: editLastServiceDate,
        nextServiceDate: editNextServiceDate,
        imageUrl: editImageUrl,
        temperature: editTemperature,
        vibration: editVibration,
        pressure: editPressure,
        rpm: editRpm,
        powerKw: editPowerKw,
        healthScore: editHealthScore,
        autoCalcHealth: editAutoCalcHealth,
        logTelemetry: editLogTelemetry,
      });
      setEditingMachine(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const computedPreviewHealth = Math.round(
    Math.max(
      15,
      Math.min(
        100,
        100 - Math.max(0, editTemperature - 45) * 0.9 - Math.max(0, editVibration - 1.5) * 6.5
      )
    )
  );

  const renderMachineCard = (machine: Machine) => {
    const st = MACHINE_STATUS_META[machine.status];
    const mDiv = machine.division?.trim() || 'Divisi Umum';
    const activeLoto = activeLotoMap.get(machine.id);
    return (
      <div
        key={machine.id}
        className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass overflow-hidden flex flex-col shadow-sm hover:border-indigo-300/80 dark:hover:border-indigo-700/80 transition-all"
      >
        <div className="h-44 bg-gradient-to-br from-indigo-100 via-cyan-100 to-emerald-100 dark:from-indigo-950 dark:via-slate-900 dark:to-cyan-950 relative overflow-hidden">
          {machine.imageUrl ? (
            <img
              src={machine.imageUrl}
              alt={machine.name}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-indigo-400 dark:text-indigo-500">
              <Cpu className="w-12 h-12" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-indigo-950/25 to-transparent flex items-end justify-between p-4 pointer-events-none">
            <div>
              <p className="font-mono text-xs text-cyan-200">
                {machine.code} · {machine.barcode}
              </p>
              <h3 className="text-base font-semibold text-white">{machine.name}</h3>
            </div>
            <span className="font-mono text-sm font-bold text-emerald-300 tabular-nums">
              {machine.healthScore}% Health
            </span>
          </div>
          {canUpdateSensor && (
            <button
              type="button"
              onClick={() => setEditingPhotoMachine(machine)}
              aria-label={`Edit foto ${machine.name}`}
              className="absolute top-3 right-3 z-10 min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-950/75 hover:bg-indigo-600/90 text-white text-xs font-medium backdrop-blur-xs border border-white/20 transition-colors"
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{machine.imageUrl ? 'Edit Foto' : 'Tambah Foto'}</span>
            </button>
          )}
        </div>

        <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
          <div>
            {activeLoto && (
              <div className="mb-3 px-3 py-2 rounded-xl border border-amber-300 dark:border-amber-700 bg-gradient-to-r from-amber-50 to-rose-50 dark:from-amber-950/50 dark:to-rose-950/40 flex items-center gap-2 text-xs text-amber-900 dark:text-amber-200">
                <Lock className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                <div className="min-w-0">
                  <span className="font-bold">LOTO AKTIF ({activeLoto.tagNumber})</span>
                  <span className="text-amber-800 dark:text-amber-300">
                    {' '}· Dikunci {activeLoto.lockedByName} ({activeLoto.isolationPoint})
                  </span>
                </div>
              </div>
            )}
            <div className="flex items-center justify-between gap-3 text-xs mb-3">
              <span className="text-slate-500 dark:text-slate-400">
                {mDiv} · {machine.category} · {machine.location}
              </span>
              <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold shrink-0 ${st.badgeClass}`}>
                {st.label}
              </span>
            </div>

            {(canManage || canUpdateSensor) && (
              <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
                {canManage && (
                  <div className="flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">Divisi:</span>
                    <select
                      value={mDiv}
                      onChange={(e) => onUpdateDivision(machine.id, e.target.value)}
                      aria-label={`Ubah divisi untuk ${machine.name}`}
                      className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200"
                    >
                      {Array.from(new Set([...availableDivisions, mDiv])).map((divOpt) => (
                        <option key={divOpt} value={divOpt}>
                          {divOpt}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {canUpdateSensor && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-500 dark:text-slate-400 shrink-0">Status:</span>
                    <select
                      value={machine.status}
                      onChange={(e) => onUpdateStatus(machine.id, e.target.value as MachineStatus)}
                      aria-label={`Ubah status untuk ${machine.name}`}
                      className="px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200"
                    >
                      {(Object.keys(MACHINE_STATUS_META) as MachineStatus[]).map((statusKey) => (
                        <option key={statusKey} value={statusKey}>
                          {MACHINE_STATUS_META[statusKey].label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {/* IoT Sensor Matrix */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3 border-y border-slate-100 dark:border-slate-800">
              <div>
                <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <Thermometer className="w-3.5 h-3.5 text-orange-500" />
                  <span>Suhu</span>
                </div>
                <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {machine.temperature.toFixed(1)} °C
                </p>
              </div>
              <div>
                <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <Activity className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Vibrasi</span>
                </div>
                <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {machine.vibration.toFixed(2)} mm/s
                </p>
              </div>
              <div>
                <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <Gauge className="w-3.5 h-3.5 text-sky-500" />
                  <span>Tekanan</span>
                </div>
                <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {machine.pressure.toFixed(1)} Bar
                </p>
              </div>
              <div>
                <div className="flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                  <Cpu className="w-3.5 h-3.5 text-indigo-500" />
                  <span>RPM / Daya</span>
                </div>
                <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                  {machine.rpm} · {machine.powerKw}kW
                </p>
              </div>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400 mt-3">
              Servis terakhir {machine.lastServiceDate} · Jadwal berikutnya{' '}
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {machine.nextServiceDate}
              </span>
            </p>
          </div>

          {/* Card Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setQrMachine(machine)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
              >
                <QrCode className="w-3.5 h-3.5" />
                Barcode / QR
              </button>
              <button
                type="button"
                onClick={() => onOpenReportModal(machine)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/50 text-xs font-medium text-rose-700 dark:text-rose-300 transition-colors"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Lapor Kerusakan
              </button>
              <button
                type="button"
                onClick={() => onOpenHistory(machine)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50 dark:bg-indigo-950/30 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-xs font-medium text-indigo-700 dark:text-indigo-300 transition-colors"
              >
                <History className="w-3.5 h-3.5" />
                Histori
              </button>
            </div>

            <div className="flex items-center gap-2">
              {canUpdateSensor && (
                <>
                  <button
                    type="button"
                    onClick={() => openEditMachineModal(machine)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5 text-indigo-500" />
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={busyId === machine.id}
                    onClick={() => handleTelemetryTick(machine)}
                    className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl grad-btn-primary text-white text-xs font-semibold"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${busyId === machine.id ? 'animate-spin' : ''}`} />
                    Sync IoT
                  </button>
                </>
              )}
              {role === 'admin' && (
                <button
                  type="button"
                  onClick={() => onDeleteMachine(machine.id)}
                  aria-label={`Hapus ${machine.name}`}
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight grad-text">
            Monitoring Mesin per Divisi & Sensor IoT
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
            Pengelompokan unit terstruktur per divisi produksi, pelacakan kondisi real-time, dan barcode perangkat
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2.5">
          {canUpdateSensor && onIngestTelemetry && (
            <button
              type="button"
              onClick={() => setShowIotGateway(true)}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3 sm:px-3.5 py-2.5 rounded-xl border border-cyan-300/80 dark:border-cyan-800/80 bg-gradient-to-r from-cyan-50/90 to-indigo-50/90 dark:from-cyan-950/40 dark:to-indigo-950/40 hover:brightness-95 text-cyan-800 dark:text-cyan-200 text-xs sm:text-sm font-semibold transition-all whitespace-nowrap shrink-0"
            >
              <Cable className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <span>IoT Gateway</span>
            </button>
          )}

          <button
            type="button"
            disabled={printingBatch || filteredMachines.length === 0}
            onClick={async () => {
              setPrintingBatch(true);
              try {
                await exportBatchBarcodesToPDF(
                  filteredMachines,
                  batchRefs.current,
                  divisionFilter === 'all' ? 'Semua Divisi' : divisionFilter,
                  histories
                );
              } catch (err) {
                console.warn('Gagal cetak batch PDF:', err);
              } finally {
                setPrintingBatch(false);
              }
            }}
            className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3 sm:px-3.5 py-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 surface-glass hover:border-indigo-300 dark:hover:border-indigo-700 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span className="hidden sm:inline">
              {printingBatch ? 'Menyiapkan PDF QR...' : 'Cetak Semua QR (PDF)'}
            </span>
            <span className="sm:hidden">{printingBatch ? 'PDF QR...' : 'Cetak QR PDF'}</span>
          </button>

          {canManage && (
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3 sm:px-4 py-2.5 rounded-xl grad-btn-primary text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 col-span-2 sm:col-span-1"
            >
              <Plus className="w-4 h-4" />
              <span>Tambah Mesin</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter, Division & Grouping Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row gap-2.5 sm:gap-3 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Cari kode, barcode, nama, divisi..."
              className="w-full min-h-[40px] pl-10 pr-4 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800/80 surface-glass text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <select
            value={divisionFilter}
            onChange={(e) => setDivisionFilter(e.target.value)}
            aria-label="Filter menurut divisi"
            className="min-h-[40px] px-3.5 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800/80 surface-glass text-xs font-medium text-slate-800 dark:text-slate-200"
          >
            <option value="all">Semua Divisi ({machines.length})</option>
            {machineDivisionsPresent.map((divName) => (
              <option key={divName} value={divName}>
                {divName}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl surface-glass border border-slate-200/80 dark:border-slate-800/80 overflow-x-auto no-scrollbar">
            {(['all', 'operational', 'warning', 'critical', 'maintenance'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-[34px] px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
                  statusFilter === st
                    ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {st === 'all' ? 'Semua' : MACHINE_STATUS_META[st].label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 sm:flex items-center gap-1 p-1 rounded-xl surface-glass border border-slate-200/80 dark:border-slate-800/80 shrink-0">
            <button
              type="button"
              onClick={() => setGroupByDivision(true)}
              className={`min-h-[34px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
                groupByDivision
                  ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Per Divisi
            </button>
            <button
              type="button"
              onClick={() => setGroupByDivision(false)}
              className={`min-h-[34px] inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
                !groupByDivision
                  ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Grid
            </button>
          </div>
        </div>
      </div>

      {/* Machines Display */}
      {filteredMachines.length === 0 ? (
        <div className="p-12 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass text-center">
          <Cpu className="w-10 h-10 text-indigo-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            Tidak ada mesin yang sesuai filter saat ini.
          </p>
        </div>
      ) : groupByDivision ? (
        <div className="space-y-8">
          {groupedByDivision.map((group) => (
            <section key={group.divName} className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-3 rounded-2xl border border-indigo-200/70 dark:border-indigo-900/50 bg-gradient-to-r from-indigo-50/75 via-white/80 to-cyan-50/75 dark:from-indigo-950/35 dark:via-slate-900/80 dark:to-cyan-950/30 surface-glass">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-cyan-500 text-white flex items-center justify-center shrink-0">
                    <Building2 className="w-4 h-4" />
                  </span>
                  <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                    {group.divName}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                  <span>{group.items.length} Unit</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{group.operational} Operasional</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-indigo-600 dark:text-indigo-400 font-semibold">Health {group.avgHealth}%</span>
                  <span aria-hidden="true">·</span>
                  <span>Beban {group.totalPower} kW</span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4 sm:gap-6">
                {group.items.map((machine) => renderMachineCard(machine))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4 sm:gap-6">
          {filteredMachines.map((machine) => renderMachineCard(machine))}
        </div>
      )}

      {/* QR / Barcode Modal with Embedded History Preview */}
      {qrMachine && (() => {
        const machineHistories = histories.filter((h) => h.machineId === qrMachine.id);
        const latestHistoryText = machineHistories[0]
          ? `${machineHistories.length} Histori · Terakhir ${machineHistories[0].eventDate}`
          : `Servis terakhir ${qrMachine.lastServiceDate}`;
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
            <div className="w-full max-w-md rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 text-center my-auto shadow-2xl">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Label Barcode & Histori Mesin
                </h3>
                <button
                  type="button"
                  onClick={() => setQrMachine(null)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="inline-block p-4 bg-white rounded-2xl border border-indigo-200/80 shadow-sm mb-3">
                <MachineQrBarcode
                  ref={qrContainerRef}
                  value={buildMachineQrPayload(qrMachine)}
                  size={196}
                  logoSize={40}
                  alt={`Barcode ${qrMachine.name}`}
                />
              </div>
              <p className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                {qrMachine.barcode}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                {qrMachine.code} · {qrMachine.name} · {qrMachine.division || 'Divisi Umum'}
              </p>
              <p className="text-[11px] text-indigo-600 dark:text-indigo-400 mt-1.5 font-medium">
                Pindai QR dengan kamera HP atau eScanner untuk membuka langsung histori unit ini
              </p>

              {/* Compact History Preview Embedded in Barcode Dialog */}
              <div className="mt-4 text-left rounded-xl border border-slate-200/80 dark:border-slate-800/80 bg-slate-50/80 dark:bg-slate-800/50 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                    Ringkasan Histori Mesin ({machineHistories.length})
                  </span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    Servis: {qrMachine.lastServiceDate}
                  </span>
                </div>
                {machineHistories.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Belum ada catatan histori perawatan untuk unit ini.
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                    {machineHistories.slice(0, 3).map((h) => (
                      <div
                        key={h.id}
                        className="p-2 rounded-lg bg-white/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-700/80 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-slate-900 dark:text-white truncate">
                            {h.title}
                          </span>
                          <span className="font-mono text-[11px] text-slate-400 shrink-0">
                            {h.eventDate}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {HISTORY_TYPE_META[h.category]?.label || h.category} · {h.technicianName} ·{' '}
                          {h.downtimeMinutes} mnt
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mt-4">
                <button
                  type="button"
                  onClick={() => {
                    const target = qrMachine;
                    setQrMachine(null);
                    onOpenHistory(target);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 text-xs font-semibold transition-colors"
                >
                  <History className="w-4 h-4" />
                  Buka Histori Lengkap
                </button>
                <button
                  type="button"
                  disabled={downloadingQr}
                  onClick={async () => {
                    setDownloadingQr(true);
                    try {
                      await downloadMachineBarcodePng({
                        containerEl: qrContainerRef.current,
                        barcode: qrMachine.barcode,
                        code: qrMachine.code,
                        name: qrMachine.name,
                        division: qrMachine.division,
                        historySummary: latestHistoryText,
                      });
                    } catch (err) {
                      console.warn('Gagal unduh barcode PNG:', err);
                    } finally {
                      setDownloadingQr(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl grad-btn-primary disabled:opacity-60 text-white text-xs font-semibold"
                >
                  <Download className="w-4 h-4" />
                  {downloadingQr ? 'Menyiapkan...' : 'Download PNG'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Add Machine Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 my-8 shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2">
                <Wrench className="w-5 h-5 text-indigo-600" />
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Daftarkan Aset Mesin Baru
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kode Mesin
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={32}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="CNC-05"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kode Barcode / QR
                  </label>
                  <input
                    minLength={3}
                    maxLength={64}
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder="VP-CNC-005 (otomatis jika kosong)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Mesin
                </label>
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Milling 5-Axis Mazak Variaxis"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Divisi Pengelompokan
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    list="division-suggestions"
                    value={division}
                    onChange={(e) => setDivision(e.target.value)}
                    placeholder="Pilih atau ketik nama divisi..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                  <datalist id="division-suggestions">
                    {availableDivisions.map((d) => (
                      <option key={d} value={d} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Status Awal Mesin
                  </label>
                  <select
                    value={initialStatus}
                    onChange={(e) => setInitialStatus(e.target.value as MachineStatus)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {(Object.keys(MACHINE_STATUS_META) as MachineStatus[]).map((statusKey) => (
                      <option key={statusKey} value={statusKey}>
                        {MACHINE_STATUS_META[statusKey].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kategori
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={60}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Lokasi Pabrik
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={100}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Interval Servis (Hari)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    value={serviceIntervalDays}
                    onChange={(e) => setServiceIntervalDays(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jadwal Servis Berikutnya
                  </label>
                  <input
                    type="date"
                    required
                    value={nextServiceDate}
                    onChange={(e) => setNextServiceDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Foto Unit Mesin (Opsional — Dapat Diedit / Crop)
                </label>
                <div className="flex items-center gap-3 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70">
                  <div className="w-20 h-14 rounded-md overflow-hidden bg-slate-200 dark:bg-slate-700 shrink-0 flex items-center justify-center">
                    {newImageUrl ? (
                      <img
                        src={newImageUrl}
                        alt="Pratinjau foto mesin baru"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Cpu className="w-6 h-6 text-slate-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingNewPhoto(true)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium transition-colors"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>{newImageUrl ? 'Ubah / Edit Foto' : 'Pilih Foto'}</span>
                    </button>
                    {newImageUrl && (
                      <button
                        type="button"
                        onClick={() => setNewImageUrl('')}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs font-medium text-slate-600 dark:text-slate-300"
                      >
                        Kosongkan
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl grad-btn-primary text-white text-sm font-semibold"
                >
                  Simpan Mesin
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Photo Editor for Existing Machine */}
      <PhotoEditorModal
        isOpen={Boolean(editingPhotoMachine)}
        title={editingPhotoMachine ? `Edit Foto — ${editingPhotoMachine.name}` : 'Edit Foto Mesin'}
        subtitle={editingPhotoMachine ? `${editingPhotoMachine.code} · ${editingPhotoMachine.division || 'Divisi Umum'}` : undefined}
        initialUrl={editingPhotoMachine?.imageUrl || ''}
        presets={MACHINE_PHOTO_PRESETS}
        allowUrlInput
        allowRemove
        onClose={() => setEditingPhotoMachine(null)}
        onSave={async (nextUrl) => {
          if (!editingPhotoMachine) return;
          await onUpdateMachinePhoto(editingPhotoMachine.id, nextUrl);
        }}
      />

      {/* Photo Editor for Add New Machine */}
      <PhotoEditorModal
        isOpen={editingNewPhoto}
        title="Pilih & Edit Foto Mesin Baru"
        subtitle="Ambil foto dari kamera, unggah file, atau pilih galeri mesin pabrik"
        initialUrl={newImageUrl}
        presets={MACHINE_PHOTO_PRESETS}
        allowUrlInput
        allowRemove
        onClose={() => setEditingNewPhoto(false)}
        onSave={(nextUrl) => {
          setNewImageUrl(nextUrl);
        }}
      />

      {/* Full Edit Machine & Sensor Modal */}
      {editingMachine && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 my-8 shadow-2xl">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <div className="flex items-center gap-2">
                  <Pencil className="w-5 h-5 text-indigo-600" />
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                    Edit Detail & Sensor Mesin
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                  Kode Aset: {editingMachine.code} (ID tetap)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMachine(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMachineEdit} className="space-y-5">
              {!canManage && (
                <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200">
                  Anda masuk sebagai <strong>{role}</strong>: Anda dapat mengedit status, jadwal servis, foto, serta nilai sensor IoT. Pengubahan nama, barcode, divisi, atau lokasi hanya tersedia untuk Admin / Manager.
                </div>
              )}

              {/* Identity Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nama Mesin
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={120}
                    disabled={!canManage}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kode Barcode / QR
                  </label>
                  <input
                    required
                    minLength={3}
                    maxLength={64}
                    disabled={!canManage}
                    value={editBarcode}
                    onChange={(e) => setEditBarcode(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Divisi Pengelompokan
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={80}
                    disabled={!canManage}
                    list="division-suggestions"
                    value={editDivision}
                    onChange={(e) => setEditDivision(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Kategori
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={60}
                    disabled={!canManage}
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Lokasi Pabrik
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={100}
                    disabled={!canManage}
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Interval Servis (Hari)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={3650}
                    disabled={!canManage}
                    value={editServiceIntervalDays}
                    onChange={(e) => setEditServiceIntervalDays(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono disabled:opacity-60"
                  />
                </div>
              </div>

              {/* Status & Dates */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 pt-2 border-t border-slate-200/70 dark:border-slate-800/70">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Status Mesin
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as MachineStatus)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {(Object.keys(MACHINE_STATUS_META) as MachineStatus[]).map((statusKey) => (
                      <option key={statusKey} value={statusKey}>
                        {MACHINE_STATUS_META[statusKey].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Servis Terakhir
                  </label>
                  <input
                    type="date"
                    required
                    value={editLastServiceDate}
                    onChange={(e) => setEditLastServiceDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jadwal Servis Berikutnya
                  </label>
                  <input
                    type="date"
                    required
                    value={editNextServiceDate}
                    onChange={(e) => setEditNextServiceDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              {/* Manual IoT Sensor Readings */}
              <div className="p-4 rounded-xl border border-indigo-200/70 dark:border-indigo-900/50 bg-indigo-50/50 dark:bg-indigo-950/20 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                    Parameter Sensor IoT & Health Score
                  </span>
                  <span className="font-mono text-xs text-indigo-600 dark:text-indigo-400 font-semibold">
                    Health: {editAutoCalcHealth ? computedPreviewHealth : editHealthScore}%
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Suhu (°C)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={-50}
                      max={500}
                      value={editTemperature}
                      onChange={(e) => setEditTemperature(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Vibrasi (mm/s)
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      max={200}
                      value={editVibration}
                      onChange={(e) => setEditVibration(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Tekanan (Bar)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={10000}
                      value={editPressure}
                      onChange={(e) => setEditPressure(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Putaran (RPM)
                    </label>
                    <input
                      type="number"
                      step="1"
                      min={0}
                      max={100000}
                      value={editRpm}
                      onChange={(e) => setEditRpm(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Beban Daya (kW)
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      min={0}
                      max={10000}
                      value={editPowerKw}
                      onChange={(e) => setEditPowerKw(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Health Score (%)
                    </label>
                    <input
                      type="number"
                      step="1"
                      min={0}
                      max={100}
                      disabled={editAutoCalcHealth}
                      value={editAutoCalcHealth ? computedPreviewHealth : editHealthScore}
                      onChange={(e) => setEditHealthScore(Number(e.target.value))}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono disabled:opacity-60"
                    />
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1 text-xs text-slate-600 dark:text-slate-300">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editAutoCalcHealth}
                      onChange={(e) => setEditAutoCalcHealth(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Hitung Health Score otomatis dari Suhu & Vibrasi</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editLogTelemetry}
                      onChange={(e) => setEditLogTelemetry(e.target.checked)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>Catat ke Log Telemetry grafik</span>
                  </label>
                </div>
              </div>

              {/* Photo Picker inside Edit Modal */}
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Foto Unit Mesin
                </label>
                <div className="flex items-center gap-3 p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70">
                  <div className="w-20 h-14 rounded-md overflow-hidden bg-slate-200 dark:bg-slate-700 shrink-0 flex items-center justify-center">
                    {editImageUrl ? (
                      <img
                        src={editImageUrl}
                        alt={editName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Cpu className="w-6 h-6 text-slate-400" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingEditModalPhoto(true)}
                      className="min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium transition-colors"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>{editImageUrl ? 'Ubah / Edit Foto' : 'Pilih Foto'}</span>
                    </button>
                    {editImageUrl && (
                      <button
                        type="button"
                        onClick={() => setEditImageUrl('')}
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
                  onClick={() => setEditingMachine(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="px-4 py-2 rounded-xl grad-btn-primary disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <PhotoEditorModal
        isOpen={editingEditModalPhoto}
        title={editingMachine ? `Edit Foto — ${editingMachine.name}` : 'Edit Foto Mesin'}
        subtitle={editingMachine ? `${editingMachine.code} · ${editDivision}` : undefined}
        initialUrl={editImageUrl}
        presets={MACHINE_PHOTO_PRESETS}
        allowUrlInput
        allowRemove
        onClose={() => setEditingEditModalPhoto(false)}
        onSave={(nextUrl) => {
          setEditImageUrl(nextUrl);
        }}
      />

      {onIngestTelemetry && (
        <IoTGatewayModal
          isOpen={showIotGateway}
          machines={machines}
          onIngestReading={onIngestTelemetry}
          onClose={() => setShowIotGateway(false)}
        />
      )}

      {/* Offscreen QR containers used for batch A4 PDF printing */}
      <div className="fixed -left-[9999px] top-0 pointer-events-none opacity-0" aria-hidden="true">
        {filteredMachines.map((m) => (
          <div key={m.id}>
            <MachineQrBarcode
              ref={(el) => {
                batchRefs.current[m.id] = el;
              }}
              value={buildMachineQrPayload(m)}
              size={120}
              logoSize={26}
              alt={`QR ${m.code}`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
