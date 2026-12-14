import { useEffect, useRef, useState } from 'react';
import {
  Cable,
  CheckCircle2,
  FileSpreadsheet,
  Globe,
  Play,
  Square,
  Terminal,
  Upload,
  X,
} from 'lucide-react';
import type { Machine } from '../types/cmms';

interface IoTGatewayModalProps {
  isOpen: boolean;
  machines: Machine[];
  onIngestReading: (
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
  onClose: () => void;
}

interface ParsedReadingPayload {
  machineId?: string;
  machineCode?: string;
  code?: string;
  temperature?: number;
  vibration?: number;
  pressure?: number;
  rpm?: number;
  powerKw?: number;
}

interface SerialPortLike {
  open: (opts: { baudRate: number }) => Promise<void>;
  close: () => Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
}

export function IoTGatewayModal({
  isOpen,
  machines,
  onIngestReading,
  onClose,
}: IoTGatewayModalProps) {
  const [mode, setMode] = useState<'serial' | 'http' | 'batch' | 'docs'>('serial');
  const [selectedMachineId, setSelectedMachineId] = useState('');
  const [baudRate, setBaudRate] = useState(115200);
  const [serialConnected, setSerialConnected] = useState(false);
  const [httpUrl, setHttpUrl] = useState('http://192.168.1.50/api/sensors');
  const [httpIntervalSec, setHttpIntervalSec] = useState(10);
  const [httpPolling, setHttpPolling] = useState(false);
  const [batchText, setBatchText] = useState('');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activityLog, setActivityLog] = useState<string[]>([]);

  const portRef = useRef<SerialPortLike | null>(null);
  const readerRef = useRef<ReadableStreamDefaultReader<string> | null>(null);
  const serialAbortRef = useRef(false);

  const serialSupported = typeof navigator !== 'undefined' && 'serial' in navigator;

  useEffect(() => {
    if (isOpen && !selectedMachineId && machines.length > 0) {
      setSelectedMachineId(machines[0].id);
    }
  }, [isOpen, machines, selectedMachineId]);

  useEffect(() => {
    if (!httpPolling || !isOpen) return;
    const pollOnce = async () => {
      try {
        const res = await fetch(httpUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = (await res.json()) as ParsedReadingPayload | ParsedReadingPayload[];
        const items = Array.isArray(json) ? json : [json];
        let count = 0;
        for (const item of items) {
          const matched = findTargetMachine(item);
          if (matched) {
            await onIngestReading(matched, item, 'HTTP Gateway');
            count += 1;
          }
        }
        appendLog(`HTTP Poll OK: ${count} pembacaan mesin diperbarui.`);
        setErrorMessage(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Gagal mengambil JSON dari endpoint.';
        setErrorMessage(`HTTP Gateway error: ${msg}`);
      }
    };
    void pollOnce();
    const timer = window.setInterval(pollOnce, Math.max(3, httpIntervalSec) * 1000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [httpPolling, httpUrl, httpIntervalSec, isOpen]);

  const appendLog = (line: string) => {
    const time = new Date().toLocaleTimeString('id-ID', { hour12: false });
    setActivityLog((prev) => [`[${time}] ${line}`, ...prev].slice(0, 12));
  };

  const findTargetMachine = (item: ParsedReadingPayload): Machine | undefined => {
    const key = (item.machineId || item.machineCode || item.code || '').trim().toLowerCase();
    if (key) {
      const exact = machines.find(
        (m) => m.id.toLowerCase() === key || m.code.toLowerCase() === key
      );
      if (exact) return exact;
    }
    return machines.find((m) => m.id === selectedMachineId) || machines[0];
  };

  const disconnectSerial = async () => {
    serialAbortRef.current = true;
    try {
      await readerRef.current?.cancel();
    } catch {
      // ignore
    }
    try {
      await portRef.current?.close();
    } catch {
      // ignore
    }
    readerRef.current = null;
    portRef.current = null;
    setSerialConnected(false);
  };

  useEffect(() => {
    return () => {
      void disconnectSerial();
    };
  }, []);

  const connectSerial = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    if (!serialSupported) {
      setErrorMessage(
        'Browser ini belum mendukung Web Serial API. Gunakan Chrome/Edge Desktop melalui HTTPS atau localhost, atau gunakan Impor Batch CSV/JSON.'
      );
      return;
    }
    try {
      const navSerial = (
        navigator as unknown as { serial: { requestPort: () => Promise<SerialPortLike> } }
      ).serial;
      const port = await navSerial.requestPort();
      await port.open({ baudRate });
      portRef.current = port;
      serialAbortRef.current = false;
      setSerialConnected(true);
      appendLog(`Terhubung ke Serial Port (${baudRate} baud). Menunggu data JSON...`);

      if (port.readable) {
        const decoder = new TextDecoderStream();
        void port.readable.pipeTo(decoder.writable as unknown as WritableStream<Uint8Array>);
        const reader = decoder.readable.getReader();
        readerRef.current = reader;
        let buffer = '';
        while (!serialAbortRef.current) {
          const { value, done } = await reader.read();
          if (done) break;
          if (!value) continue;
          buffer += value;
          const lines = buffer.split(/\r?\n/);
          buffer = lines.pop() || '';
          for (const rawLine of lines) {
            const trimmed = rawLine.trim();
            if (!trimmed.startsWith('{')) continue;
            try {
              const parsed = JSON.parse(trimmed) as ParsedReadingPayload;
              const target = findTargetMachine(parsed);
              if (target) {
                await onIngestReading(target, parsed, 'USB Serial IoT');
                appendLog(
                  `Serial -> ${target.code}: Suhu ${parsed.temperature ?? '-'}°C, Vib ${parsed.vibration ?? '-'} mm/s`
                );
              }
            } catch {
              // ignore non-JSON serial lines
            }
          }
        }
      }
    } catch (err) {
      setSerialConnected(false);
      setErrorMessage(
        err instanceof Error ? `Koneksi Serial dibatalkan/gagal: ${err.message}` : 'Gagal membuka port serial.'
      );
    }
  };

  const handleImportBatch = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    const raw = batchText.trim();
    if (!raw) {
      setErrorMessage('Masukkan data JSON atau CSV terlebih dahulu.');
      return;
    }

    const items: ParsedReadingPayload[] = [];
    try {
      if (raw.startsWith('[') || raw.startsWith('{')) {
        const parsed = JSON.parse(raw) as ParsedReadingPayload | ParsedReadingPayload[];
        if (Array.isArray(parsed)) items.push(...parsed);
        else items.push(parsed);
      } else {
        const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
        lines.forEach((line, idx) => {
          const cols = line.split(',').map((c) => c.trim());
          if (idx === 0 && cols[0].toLowerCase().includes('code')) return;
          if (cols.length >= 2) {
            items.push({
              machineCode: cols[0],
              temperature: Number(cols[1]),
              vibration: cols[2] !== undefined ? Number(cols[2]) : undefined,
              pressure: cols[3] !== undefined ? Number(cols[3]) : undefined,
              rpm: cols[4] !== undefined ? Number(cols[4]) : undefined,
              powerKw: cols[5] !== undefined ? Number(cols[5]) : undefined,
            });
          }
        });
      }
    } catch {
      setErrorMessage('Format JSON atau CSV tidak valid.');
      return;
    }

    let successCount = 0;
    for (const item of items) {
      const target = findTargetMachine(item);
      if (target) {
        await onIngestReading(target, item, 'Batch CSV/JSON');
        successCount += 1;
      }
    }
    setStatusMessage(`Berhasil mengimpor ${successCount} pembacaan sensor ke Firestore.`);
    appendLog(`Batch Import: ${successCount} rekaman sensor berhasil disimpan.`);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const content = await file.text();
    setBatchText(content);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 my-8 shadow-2xl space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Cable className="w-5 h-5 text-cyan-600 dark:text-cyan-400" />
              Integrasi Sensor IoT Asli (Gateway Bridge)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Hubungkan ESP32 / PLC / Node-RED melalui USB Web Serial, HTTP JSON Endpoint, atau Impor Batch CSV/JSON
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Target Default Machine */}
        <div>
          <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Mesin Default (jika payload tidak menyertakan machineCode)
          </label>
          <select
            value={selectedMachineId}
            onChange={(e) => setSelectedMachineId(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
          >
            {machines.map((m) => (
              <option key={m.id} value={m.id}>
                {m.code} — {m.name}
              </option>
            ))}
          </select>
        </div>

        {/* Mode Tabs */}
        <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80">
          {(
            [
              { id: 'serial', label: 'USB Web Serial', icon: Cable },
              { id: 'http', label: 'HTTP JSON Polling', icon: Globe },
              { id: 'batch', label: 'Impor CSV / JSON', icon: FileSpreadsheet },
              { id: 'docs', label: 'Format Payload ESP32', icon: Terminal },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setMode(t.id)}
                className={`flex-1 min-w-[120px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
                  mode === t.id
                    ? 'bg-gradient-to-r from-indigo-600 to-cyan-500 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {errorMessage && (
          <div className="p-3 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 text-xs text-rose-700 dark:text-rose-200">
            {errorMessage}
          </div>
        )}
        {statusMessage && (
          <div className="p-3 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-xs text-emerald-700 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}

        {mode === 'serial' && (
          <div className="space-y-3 p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50">
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Baud Rate
                </label>
                <select
                  value={baudRate}
                  onChange={(e) => setBaudRate(Number(e.target.value))}
                  disabled={serialConnected}
                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
                >
                  <option value={9600}>9600</option>
                  <option value={57600}>57600</option>
                  <option value={115200}>115200</option>
                </select>
              </div>
              {!serialConnected ? (
                <button
                  type="button"
                  onClick={connectSerial}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl grad-btn-primary text-white text-xs font-semibold"
                >
                  <Play className="w-3.5 h-3.5" />
                  Pilih & Hubungkan Port USB
                </button>
              ) : (
                <button
                  type="button"
                  onClick={disconnectSerial}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl grad-btn-rose text-white text-xs font-semibold"
                >
                  <Square className="w-3.5 h-3.5" />
                  Putuskan Koneksi Serial
                </button>
              )}
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {serialSupported
                ? 'Setiap baris JSON yang dikirim mikrokontroler melalui USB Serial akan otomatis memperbarui sensor mesin & telemetryLogs.'
                : 'Web Serial API hanya tersedia di Chrome/Edge Desktop. Anda tetap dapat menggunakan tab HTTP Polling atau Impor CSV/JSON.'}
            </p>
          </div>
        )}

        {mode === 'http' && (
          <div className="space-y-3 p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Endpoint JSON Gateway Lokal / Node-RED (CORS Enabled)
                </label>
                <input
                  value={httpUrl}
                  onChange={(e) => setHttpUrl(e.target.value)}
                  disabled={httpPolling}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Interval Poll (Detik)
                </label>
                <input
                  type="number"
                  min={3}
                  max={300}
                  disabled={httpPolling}
                  value={httpIntervalSec}
                  onChange={(e) => setHttpIntervalSec(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-mono"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => setHttpPolling((p) => !p)}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-white text-xs font-semibold ${
                httpPolling ? 'grad-btn-rose' : 'grad-btn-emerald'
              }`}
            >
              {httpPolling ? <Square className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {httpPolling ? 'Hentikan Polling HTTP' : 'Mulai Polling HTTP'}
            </button>
          </div>
        )}

        {mode === 'batch' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                Tempel CSV (machineCode,temp,vib,pressure,rpm,powerKw) atau Array JSON
              </label>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800">
                <Upload className="w-3.5 h-3.5" />
                <span>Pilih File CSV/JSON</span>
                <input
                  type="file"
                  accept=".csv,.json,.txt"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              rows={5}
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              placeholder={`CNC-5X-01,48.5,1.6,6.8,11900,18.2\nHYD-500-02,71.2,4.9,242.0,1450,35.0`}
              className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-xs font-mono"
            />
            <button
              type="button"
              onClick={handleImportBatch}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl grad-btn-primary text-white text-xs font-semibold"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Impor Pembacaan ke Firestore
            </button>
          </div>
        )}

        {mode === 'docs' && (
          <div className="p-4 rounded-xl bg-slate-950 text-slate-200 text-xs font-mono space-y-2 overflow-x-auto">
            <p className="text-cyan-300 font-semibold">Contoh Output JSON Serial / HTTP ESP32 & Node-RED:</p>
            <pre className="whitespace-pre-wrap leading-relaxed">{`{
  "machineCode": "CNC-5X-01",
  "temperature": 49.4,
  "vibration": 1.72,
  "pressure": 6.8,
  "rpm": 11950,
  "powerKw": 18.6
}`}</pre>
          </div>
        )}

        {activityLog.length > 0 && (
          <div className="p-3 rounded-xl bg-slate-950 text-emerald-300 font-mono text-[11px] space-y-1 max-h-28 overflow-y-auto">
            {activityLog.map((line, i) => (
              <div key={i}>{line}</div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
