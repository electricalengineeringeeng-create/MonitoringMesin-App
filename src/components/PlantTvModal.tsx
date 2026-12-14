import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Gauge,
  Lock,
  Maximize2,
  Minimize2,
  Thermometer,
  X,
} from 'lucide-react';
import {
  type EmergencyAlert,
  type LotoRecord,
  MACHINE_STATUS_META,
  type Machine,
} from '../types/cmms';

interface PlantTvModalProps {
  isOpen: boolean;
  machines: Machine[];
  alerts: EmergencyAlert[];
  lotoRecords: LotoRecord[];
  onClose: () => void;
}

export function PlantTvModal({
  isOpen,
  machines,
  alerts,
  lotoRecords,
  onClose,
}: PlantTvModalProps) {
  const [now, setNow] = useState(() => new Date());
  const [divisionFilter, setDivisionFilter] = useState('all');
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, [isOpen]);

  const divisions = useMemo(() => {
    const set = new Set<string>();
    machines.forEach((m) => set.add(m.division?.trim() || 'Divisi Umum'));
    return Array.from(set).sort();
  }, [machines]);

  const visibleMachines = useMemo(() => {
    if (divisionFilter === 'all') return machines;
    return machines.filter((m) => (m.division?.trim() || 'Divisi Umum') === divisionFilter);
  }, [machines, divisionFilter]);

  const activeAlerts = useMemo(() => alerts.filter((a) => !a.acknowledged), [alerts]);
  const activeLotoMap = useMemo(() => {
    const map = new Map<string, LotoRecord>();
    lotoRecords
      .filter((l) => l.status === 'active')
      .forEach((l) => map.set(l.machineId, l));
    return map;
  }, [lotoRecords]);

  if (!isOpen) return null;

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be restricted in embedded iframe
    }
  };

  const operationalCount = visibleMachines.filter((m) => m.status === 'operational').length;
  const issueCount = visibleMachines.filter(
    (m) => m.status === 'warning' || m.status === 'critical'
  ).length;
  const activeLotoCount = activeLotoMap.size;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950 text-slate-100 flex flex-col overflow-hidden">
      {/* TV Top Header */}
      <header className="px-4 sm:px-8 py-4 border-b border-slate-800 bg-slate-900/90 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div>
            <span className="font-display text-xl sm:text-2xl font-extrabold tracking-tight bg-gradient-to-r from-cyan-400 via-indigo-400 to-emerald-400 bg-clip-text text-transparent">
              MONITORING LANTAI PABRIK (PLANT TV)
            </span>
            <p className="text-xs sm:text-sm text-slate-400 font-mono">
              {operationalCount}/{visibleMachines.length} Operasional · {issueCount} Peringatan/Kritis · {activeLotoCount} LOTO Terkunci
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={divisionFilter}
            onChange={(e) => setDivisionFilter(e.target.value)}
            aria-label="Filter divisi layar TV"
            className="px-3 py-2 rounded-xl border border-slate-700 bg-slate-800 text-xs font-medium text-slate-100"
          >
            <option value="all">Semua Divisi</option>
            {divisions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <div className="px-3.5 py-2 rounded-xl bg-slate-800 border border-slate-700 font-mono text-sm sm:text-base font-bold text-cyan-300 tabular-nums">
            {now.toLocaleTimeString('id-ID', { hour12: false })} WIB
          </div>

          <button
            type="button"
            onClick={toggleFullscreen}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-xs font-medium"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            <span>{isFullscreen ? 'Keluar Penuh' : 'Layar Penuh'}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
          >
            <X className="w-4 h-4" />
            Tutup Monitor
          </button>
        </div>
      </header>

      {/* Emergency Alert & LOTO Ticker */}
      {(activeAlerts.length > 0 || activeLotoCount > 0) && (
        <div className="px-4 sm:px-8 py-2.5 bg-gradient-to-r from-rose-950 via-red-950/90 to-amber-950 border-b border-rose-800/70 flex flex-wrap items-center gap-x-6 gap-y-1.5 text-xs sm:text-sm">
          {activeAlerts.length > 0 && (
            <div className="flex items-center gap-2 text-rose-200 font-semibold">
              <AlertOctagon className="w-4 h-4 text-rose-400 shrink-0" />
              <span>
                DARURAT ({activeAlerts.length}): {activeAlerts[0].machineName} — {activeAlerts[0].message}
              </span>
            </div>
          )}
          {activeLotoCount > 0 && (
            <div className="flex items-center gap-2 text-amber-200 font-semibold">
              <Lock className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                LOTO AKTIF ({activeLotoCount}):{' '}
                {Array.from(activeLotoMap.values())
                  .map((l) => `${l.machineCode} (${l.tagNumber})`)
                  .join(' · ')}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Machine Status Wall Grid */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-8">
        {visibleMachines.length === 0 ? (
          <div className="h-full flex items-center justify-center text-slate-400 text-base">
            Belum ada data mesin untuk ditampilkan di Layar Monitor TV.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
            {visibleMachines.map((m) => {
              const st = MACHINE_STATUS_META[m.status];
              const activeLoto = activeLotoMap.get(m.id);
              const borderClass = activeLoto
                ? 'border-amber-500/80 bg-amber-950/20'
                : m.status === 'critical'
                  ? 'border-rose-500/80 bg-rose-950/25'
                  : m.status === 'warning'
                    ? 'border-amber-500/60 bg-slate-900/90'
                    : m.status === 'maintenance'
                      ? 'border-indigo-500/70 bg-indigo-950/25'
                      : 'border-emerald-500/40 bg-slate-900/85';

              return (
                <div
                  key={m.id}
                  className={`rounded-2xl border-2 p-5 flex flex-col justify-between gap-4 ${borderClass}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-mono text-xs text-cyan-300 font-bold">
                        {m.code} · {m.division || 'Divisi Umum'}
                      </p>
                      <h3 className="text-lg font-bold text-white truncate mt-0.5">{m.name}</h3>
                      <p className="text-xs text-slate-400 truncate">{m.location}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-mono text-2xl font-extrabold text-emerald-300 tabular-nums">
                        {m.healthScore}%
                      </div>
                      <span
                        className={`inline-block mt-1 px-2 py-0.5 rounded border text-[10px] font-bold ${st.badgeClass}`}
                      >
                        {st.label}
                      </span>
                    </div>
                  </div>

                  {activeLoto && (
                    <div className="px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-200 text-xs font-semibold flex items-center gap-2">
                      <Lock className="w-3.5 h-3.5 shrink-0" />
                      <span>LOTO TERKUNCI: {activeLoto.tagNumber} ({activeLoto.isolationPoint})</span>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-800 font-mono tabular-nums">
                    <div>
                      <span className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Thermometer className="w-3.5 h-3.5 text-orange-400" />
                        Suhu
                      </span>
                      <p className="text-base font-bold text-white mt-0.5">
                        {m.temperature.toFixed(1)} °C
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Activity className="w-3.5 h-3.5 text-emerald-400" />
                        Vibrasi
                      </span>
                      <p className="text-base font-bold text-white mt-0.5">
                        {m.vibration.toFixed(2)} mm/s
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400 flex items-center gap-1">
                        <Gauge className="w-3.5 h-3.5 text-sky-400" />
                        Tekanan
                      </span>
                      <p className="text-base font-bold text-white mt-0.5">
                        {m.pressure.toFixed(1)} Bar
                      </p>
                    </div>
                    <div>
                      <span className="text-[11px] text-slate-400">RPM · Daya</span>
                      <p className="text-base font-bold text-white mt-0.5">
                        {m.rpm} · {m.powerKw}kW
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
