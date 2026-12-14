import { useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Download,
  History,
  Lock,
  Pencil,
  QrCode,
  RefreshCw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  HISTORY_TYPE_META,
  type LotoRecord,
  MACHINE_STATUS_META,
  type Machine,
  type MachineHistoryEntry,
  type MachineStatus,
  type UserRole,
} from '../types/cmms';
import {
  buildMachineQrPayload,
  downloadMachineBarcodePng,
  MachineQrBarcode,
  parseMachineQrLookup,
} from './MachineQrBarcode';

interface EScannerViewProps {
  role: UserRole;
  machines: Machine[];
  histories?: MachineHistoryEntry[];
  lotoRecords?: LotoRecord[];
  onRecordTelemetry: (machine: Machine) => Promise<void>;
  onUpdateMachineDetails?: (
    machine: Machine,
    updates: {
      status?: MachineStatus;
      nextServiceDate?: string;
      temperature?: number;
      vibration?: number;
      pressure?: number;
      rpm?: number;
      powerKw?: number;
      autoCalcHealth?: boolean;
      logTelemetry?: boolean;
    }
  ) => Promise<void>;
  onOpenReportModal: (machine: Machine) => void;
  onOpenHistory: (machine: Machine) => void;
}

export function EScannerView({
  role,
  machines,
  histories = [],
  lotoRecords = [],
  onRecordTelemetry,
  onUpdateMachineDetails,
  onOpenReportModal,
  onOpenHistory,
}: EScannerViewProps) {
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState('');
  const [matchedMachineState, setMatchedMachineState] = useState<Machine | null>(null);
  const [lastScannedCode, setLastScannedCode] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const qrContainerRef = useRef<HTMLDivElement | null>(null);
  const [downloadingQr, setDownloadingQr] = useState(false);

  const [showEditModal, setShowEditModal] = useState(false);
  const [editStatus, setEditStatus] = useState<MachineStatus>('operational');
  const [editNextServiceDate, setEditNextServiceDate] = useState('');
  const [editTemp, setEditTemp] = useState(44);
  const [editVib, setEditVib] = useState(1.2);
  const [editPres, setEditPres] = useState(6.5);
  const [editRpm, setEditRpm] = useState(2400);
  const [editPower, setEditPower] = useState(15);
  const [editLogTelemetry, setEditLogTelemetry] = useState(true);
  const [savingEdit, setSavingEdit] = useState(false);

  const matchedMachine = useMemo(() => {
    if (!matchedMachineState) return null;
    return machines.find((m) => m.id === matchedMachineState.id) || matchedMachineState;
  }, [matchedMachineState, machines]);

  const activeLoto = useMemo(() => {
    if (!matchedMachine) return null;
    return lotoRecords.find((r) => r.machineId === matchedMachine.id && r.status === 'active') || null;
  }, [lotoRecords, matchedMachine]);

  const canOperateSensors =
    role === 'admin' || role === 'manager' || role === 'supervisor' || role === 'technician';

  const lookupBarcode = (rawCode: string) => {
    const { displayCode, candidates } = parseMachineQrLookup(rawCode);
    setLastScannedCode(displayCode);
    const found =
      machines.find(
        (m) =>
          candidates.includes(m.barcode.toLowerCase()) ||
          candidates.includes(m.code.toLowerCase()) ||
          candidates.includes(m.id.toLowerCase())
      ) || null;
    setMatchedMachineState(found);
    if (!found) {
      setScanError(`Kode "${displayCode}" tidak cocok dengan aset mesin terdaftar.`);
    } else {
      setScanError(null);
    }
  };

  const stopCamera = async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        scannerRef.current.clear();
      } catch {
        // Ignore cleanup failure
      }
      scannerRef.current = null;
    }
    setScanning(false);
  };

  const startCamera = async () => {
    setScanError(null);
    try {
      await stopCamera();
      const html5Qr = new Html5Qrcode('escanner-reader');
      scannerRef.current = html5Qr;
      setScanning(true);
      await html5Qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          lookupBarcode(decodedText);
          void stopCamera();
        },
        () => {
          // Frame decode misses are expected during scanning
        }
      );
    } catch (err) {
      setScanning(false);
      setScanError(
        err instanceof Error
          ? `Kamera tidak tersedia atau izin ditolak (${err.message}). Gunakan unggah foto barcode atau input kode di samping.`
          : 'Kamera tidak tersedia. Gunakan unggah foto barcode atau input kode manual.'
      );
    }
  };

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, []);

  const handleFileScan = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setScanError(null);
    let html5Qr: Html5Qrcode | null = null;
    try {
      html5Qr = new Html5Qrcode('escanner-file-temp');
      const result = await html5Qr.scanFile(file, false);
      lookupBarcode(result);
    } catch {
      setScanError('Barcode atau QR tidak terbaca dari gambar tersebut. Pastikan kode terlihat jelas.');
    } finally {
      try {
        html5Qr?.clear();
      } catch {
        // Ignore clear errors if element was not rendered
      }
    }
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    lookupBarcode(manualCode);
  };

  const handleSync = async () => {
    if (!matchedMachine) return;
    setSyncing(true);
    try {
      await onRecordTelemetry(matchedMachine);
    } finally {
      setSyncing(false);
    }
  };

  const openQuickEdit = () => {
    if (!matchedMachine) return;
    setEditStatus(matchedMachine.status);
    setEditNextServiceDate(matchedMachine.nextServiceDate || new Date().toISOString().slice(0, 10));
    setEditTemp(matchedMachine.temperature);
    setEditVib(matchedMachine.vibration);
    setEditPres(matchedMachine.pressure);
    setEditRpm(matchedMachine.rpm);
    setEditPower(matchedMachine.powerKw);
    setEditLogTelemetry(true);
    setShowEditModal(true);
  };

  const handleSaveQuickEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchedMachine || !onUpdateMachineDetails) return;
    setSavingEdit(true);
    try {
      await onUpdateMachineDetails(matchedMachine, {
        status: editStatus,
        nextServiceDate: editNextServiceDate,
        temperature: editTemp,
        vibration: editVib,
        pressure: editPres,
        rpm: editRpm,
        powerKw: editPower,
        autoCalcHealth: true,
        logTelemetry: editLogTelemetry,
      });
      setShowEditModal(false);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight grad-text">
          eScanner Barcode & QR Mesin
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
          Pemindaian cepat menggunakan kamera ponsel, gambar barcode, atau input kode unit
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
        {/* Scanner Controls */}
        <div className="lg:col-span-6 min-w-0 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass shadow-sm space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Pemindai Optik eScanner
            </h2>
            <div className="grid grid-cols-2 sm:flex items-center gap-2">
              {!scanning ? (
                <button
                  type="button"
                  onClick={startCamera}
                  className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl grad-btn-primary text-white text-xs font-semibold"
                >
                  <Camera className="w-4 h-4" />
                  Aktifkan Kamera
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl grad-btn-rose text-white text-xs font-semibold"
                >
                  <CameraOff className="w-4 h-4" />
                  Hentikan Kamera
                </button>
              )}

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[42px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 surface-glass hover:border-indigo-300 dark:hover:border-indigo-700 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
              >
                <Upload className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                Scan Gambar
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileScan}
                className="hidden"
              />
            </div>
          </div>

          <div className="rounded-2xl overflow-hidden border border-indigo-300/40 dark:border-indigo-700/50 bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-950 min-h-[240px] flex items-center justify-center relative">
            <div id="escanner-reader" className="w-full" />
            <div id="escanner-file-temp" className="hidden" />
            {!scanning && (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-300 p-6 text-center">
                <span className="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500/30 to-cyan-500/30 border border-white/15 flex items-center justify-center mb-3">
                  <QrCode className="w-9 h-9 text-cyan-300" />
                </span>
                <p className="text-sm text-white font-medium">
                  Arahkan kamera ke stiker QR / Barcode mesin
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Mendukung QR Code, Code-128, EAN-13, dan Code-39
                </p>
              </div>
            )}
          </div>

          <form onSubmit={handleManualSubmit} className="flex gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="Atau ketik kode barcode (mis. VP-CNC-001)..."
                className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-800/80 text-sm"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl grad-btn-primary text-white text-sm font-semibold whitespace-nowrap shrink-0"
            >
              Cari Unit
            </button>
          </form>

          {machines.length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">
                Simulasi Scan Cepat Unit Terdaftar:
              </p>
              <div className="flex flex-wrap gap-2">
                {machines.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => lookupBarcode(m.barcode)}
                    className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-indigo-400 text-xs font-mono text-slate-700 dark:text-slate-200 transition-colors"
                  >
                    {m.barcode}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Scan Result Panel */}
        <div className="lg:col-span-6 min-w-0 p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass shadow-sm flex flex-col justify-between">
          {scanError && (
            <div className="mb-4 p-3.5 rounded-xl border border-amber-300/80 dark:border-amber-800/70 bg-gradient-to-r from-amber-50 to-orange-50 dark:from-amber-950/40 dark:to-orange-950/30 text-xs text-amber-800 dark:text-amber-200">
              {scanError}
            </div>
          )}

          {matchedMachine ? (
            <div className="space-y-5">
              <div className="flex items-start justify-between gap-4 p-3.5 rounded-2xl border border-emerald-200/70 dark:border-emerald-900/50 bg-gradient-to-r from-emerald-50/75 via-cyan-50/60 to-indigo-50/75 dark:from-emerald-950/35 dark:via-cyan-950/25 dark:to-indigo-950/35">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-emerald-600 dark:text-emerald-400 text-xs font-medium mb-1">
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      Unit Teridentifikasi ({lastScannedCode})
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                        MACHINE_STATUS_META[matchedMachine.status].badgeClass
                      }`}
                    >
                      {MACHINE_STATUS_META[matchedMachine.status].label}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                    {matchedMachine.name}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {matchedMachine.code} · {matchedMachine.location} · {matchedMachine.category}
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="p-1.5 bg-white rounded-lg border border-slate-200">
                    <MachineQrBarcode
                      ref={qrContainerRef}
                      value={buildMachineQrPayload(matchedMachine)}
                      size={72}
                      logoSize={16}
                      alt={`Barcode ${matchedMachine.name}`}
                    />
                  </div>
                  <span className="font-mono text-xl font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                    {matchedMachine.healthScore}%
                  </span>
                </div>
              </div>

              {activeLoto && (
                <div className="p-3.5 rounded-xl border border-rose-300 dark:border-rose-800 bg-gradient-to-r from-rose-50 via-amber-50 to-orange-50 dark:from-rose-950/50 dark:via-amber-950/40 dark:to-orange-950/40 flex items-start gap-3">
                  <Lock className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <div className="text-xs text-rose-900 dark:text-rose-100">
                    <p className="font-bold">
                      PERINGATAN LOTO AKTIF: Tag {activeLoto.tagNumber} — JANGAN NYALAKAN MESIN
                    </p>
                    <p className="mt-0.5 text-rose-800 dark:text-rose-200">
                      Titik isolasi: {activeLoto.isolationPoint} · Dikunci oleh {activeLoto.lockedByName} ({activeLoto.reason})
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Suhu Sensor</span>
                  <p className="font-mono text-base font-semibold text-slate-900 dark:text-white tabular-nums">
                    {matchedMachine.temperature.toFixed(1)} °C
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Vibrasi</span>
                  <p className="font-mono text-base font-semibold text-slate-900 dark:text-white tabular-nums">
                    {matchedMachine.vibration.toFixed(2)} mm/s
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Tekanan</span>
                  <p className="font-mono text-base font-semibold text-slate-900 dark:text-white tabular-nums">
                    {matchedMachine.pressure.toFixed(1)} Bar
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Putaran</span>
                  <p className="font-mono text-base font-semibold text-slate-900 dark:text-white tabular-nums">
                    {matchedMachine.rpm} RPM
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Beban Daya</span>
                  <p className="font-mono text-base font-semibold text-slate-900 dark:text-white tabular-nums">
                    {matchedMachine.powerKw} kW
                  </p>
                </div>
                <div>
                  <span className="text-xs text-slate-500 dark:text-slate-400">Jadwal Servis</span>
                  <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white tabular-nums">
                    {matchedMachine.nextServiceDate}
                  </p>
                </div>
              </div>

              {/* Embedded Machine History inside Scan Result */}
              {(() => {
                const unitHistories = histories.filter((h) => h.machineId === matchedMachine.id);
                return (
                  <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100">
                        <History className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        Histori Mesin ({unitHistories.length} Catatan)
                      </span>
                      <button
                        type="button"
                        onClick={() => onOpenHistory(matchedMachine)}
                        className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        Lihat & Edit Semua
                      </button>
                    </div>
                    {unitHistories.length === 0 ? (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Belum ada catatan histori perawatan untuk mesin ini.
                      </p>
                    ) : (
                      <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                        {unitHistories.slice(0, 4).map((h) => {
                          const meta = HISTORY_TYPE_META[h.category];
                          return (
                            <div
                              key={h.id}
                              className="p-2.5 rounded-md bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span
                                  className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${
                                    meta?.badgeClass || ''
                                  }`}
                                >
                                  {meta?.label || h.category}
                                </span>
                                <span className="font-mono text-[11px] text-slate-400">
                                  {h.eventDate}
                                </span>
                              </div>
                              <p className="font-semibold text-slate-900 dark:text-white">
                                {h.title}
                              </p>
                              <p className="text-slate-600 dark:text-slate-300 line-clamp-2">
                                {h.notes}
                              </p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Teknisi: {h.technicianName} · Downtime {h.downtimeMinutes || 0} mnt
                                {h.partsUsed ? ` · Part: ${h.partsUsed}` : ''}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 sm:flex sm:flex-wrap gap-2.5 sm:gap-3 pt-4 border-t border-slate-200/70 dark:border-slate-800/70">
                <button
                  type="button"
                  onClick={() => onOpenReportModal(matchedMachine)}
                  className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl grad-btn-rose text-white text-xs font-semibold"
                >
                  <AlertTriangle className="w-4 h-4" />
                  Lapor Kerusakan + Foto
                </button>
                {canOperateSensors && (
                  <>
                    <button
                      type="button"
                      disabled={syncing}
                      onClick={handleSync}
                      className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl grad-btn-primary text-white text-xs font-semibold"
                    >
                      <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                      Catat Telemetry Saat Ini
                    </button>
                    {onUpdateMachineDetails && (
                      <button
                        type="button"
                        onClick={openQuickEdit}
                        className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 surface-glass hover:border-indigo-300 text-xs font-medium text-slate-800 dark:text-slate-100 transition-colors"
                      >
                        <Pencil className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                        Edit Data & Sensor
                      </button>
                    )}
                  </>
                )}
                <button
                  type="button"
                  disabled={downloadingQr}
                  onClick={async () => {
                    setDownloadingQr(true);
                    try {
                      const unitHistCount = histories.filter(
                        (h) => h.machineId === matchedMachine.id
                      ).length;
                      await downloadMachineBarcodePng({
                        containerEl: qrContainerRef.current,
                        barcode: matchedMachine.barcode,
                        code: matchedMachine.code,
                        name: matchedMachine.name,
                        division: matchedMachine.division,
                        historySummary: `${unitHistCount} Catatan Histori · Servis ${matchedMachine.lastServiceDate}`,
                      });
                    } catch (err) {
                      setScanError('Gagal mengunduh gambar barcode.');
                      console.warn('Gagal unduh barcode PNG:', err);
                    } finally {
                      setDownloadingQr(false);
                    }
                  }}
                  className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 surface-glass hover:border-indigo-300 text-xs font-medium text-slate-800 dark:text-slate-100 transition-colors"
                >
                  <Download className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
                  {downloadingQr ? 'Mengunduh...' : 'Download Barcode'}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenHistory(matchedMachine)}
                  className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-indigo-200/80 dark:border-indigo-800/70 bg-gradient-to-r from-indigo-50/90 to-cyan-50/90 dark:from-indigo-950/40 dark:to-cyan-950/30 hover:brightness-95 text-xs font-semibold text-indigo-700 dark:text-indigo-200 transition-all"
                >
                  <History className="w-4 h-4" />
                  Buka Histori Mesin
                </button>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center">
              <QrCode className="w-12 h-12 text-slate-300 dark:text-slate-700 mb-3" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Menunggu Pemindaian Barcode / QR
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                Setelah barcode mesin terbaca, detail sensor IoT dan formulir pelaporan kerusakan akan terbuka secara otomatis di sini.
              </p>
            </div>
          )}
        </div>
      </div>

      {showEditModal && matchedMachine && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 my-8 shadow-2xl">
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Edit Status & Sensor — {matchedMachine.code}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {matchedMachine.name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveQuickEdit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Status Mesin
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as MachineStatus)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    {(Object.keys(MACHINE_STATUS_META) as MachineStatus[]).map((k) => (
                      <option key={k} value={k}>
                        {MACHINE_STATUS_META[k].label}
                      </option>
                    ))}
                  </select>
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

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Suhu (°C)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={-50}
                    max={500}
                    value={editTemp}
                    onChange={(e) => setEditTemp(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Vibrasi (mm/s)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    max={200}
                    value={editVib}
                    onChange={(e) => setEditVib(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Tekanan (Bar)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10000}
                    value={editPres}
                    onChange={(e) => setEditPres(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Putaran (RPM)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min={0}
                    max={100000}
                    value={editRpm}
                    onChange={(e) => setEditRpm(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div className="col-span-2 sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Beban Daya (kW)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={10000}
                    value={editPower}
                    onChange={(e) => setEditPower(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editLogTelemetry}
                  onChange={(e) => setEditLogTelemetry(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span>Catat pembacaan ke Log Telemetry grafik & hitung Health Score otomatis</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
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
    </div>
  );
}
