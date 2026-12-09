import { ShieldCheck, Sun, Moon, LogIn, Lock, Activity, QrCode } from 'lucide-react';
import { PWAInstallButton } from './PWAControls';

interface AuthGateProps {
  onLogin: () => void;
  authError: string | null;
  darkMode: boolean;
  onToggleDarkMode: () => void;
}

export function AuthGate({ onLogin, authError, darkMode, onToggleDarkMode }: AuthGateProps) {
  return (
    <div className="min-h-screen app-mesh-bg text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full border-b border-slate-200/70 dark:border-slate-800/70 surface-glass sticky top-0 z-20">
        <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 sm:py-4 flex items-center justify-between gap-4 sm:gap-8">
          <span className="font-display text-lg sm:text-xl font-extrabold tracking-tight grad-text whitespace-nowrap shrink-0">
            MonitoringMesin
          </span>
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <span className="whitespace-nowrap shrink-0">IoT Monitoring</span>
            <span className="whitespace-nowrap shrink-0">eScanner Barcode</span>
            <span className="whitespace-nowrap shrink-0">Suku Cadang</span>
            <span className="whitespace-nowrap shrink-0">Analitik Harian</span>
          </nav>
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label="Ubah mode tampilan"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/75 dark:bg-slate-800/75 hover:bg-white dark:hover:bg-slate-800 transition-colors"
            >
              {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
            </button>
            <button
              type="button"
              onClick={onLogin}
              className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-xl grad-btn-primary text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <LogIn className="w-4 h-4" />
              <span className="hidden sm:inline">Masuk dengan Google</span>
              <span className="sm:hidden">Masuk</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center">
          <p className="text-xs font-semibold uppercase tracking-wider grad-text mb-2.5 sm:mb-3">
            Sistem Maintenance & Telemetry Industri Terpadu
          </p>
          <h1 className="font-display text-2xl sm:text-4xl lg:text-5xl font-extrabold tracking-tight leading-tight text-slate-900 dark:text-white mb-4 sm:mb-5 max-w-2xl">
            Pantau Kesehatan Mesin{' '}
            <span className="grad-text">Secara Real-Time</span> dari Satu Pusat Kendali
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed mb-6 sm:mb-8 max-w-xl">
            Terintegrasi dengan sensor IoT, pemindaian barcode cepat eScanner, pengingat servis berkala, manajemen suku cadang, serta laporan kerusakan terenkripsi end-to-end berbasis Google Firebase.
          </p>

          {authError && (
            <div className="mb-6 p-4 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-gradient-to-r from-rose-50 to-orange-50 dark:from-rose-950/50 dark:to-orange-950/30 text-sm text-rose-700 dark:text-rose-300">
              {authError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 mb-8 sm:mb-10">
            <button
              type="button"
              onClick={onLogin}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-xl grad-btn-primary text-white font-semibold text-sm"
            >
              <LogIn className="w-4 h-4" />
              Masuk dengan Akun Google
            </button>
            <PWAInstallButton variant="cta" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-slate-200/80 dark:border-slate-800/80">
            <div className="p-3.5 rounded-xl surface-glass border border-emerald-200/70 dark:border-emerald-800/50">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-emerald-500 to-cyan-500 text-white flex items-center justify-center mb-2 shadow-sm shadow-emerald-500/25">
                <Activity className="w-4 h-4" />
              </div>
              <p className="text-slate-900 dark:text-white font-semibold text-sm mb-1">
                Telemetry IoT Langsung
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Suhu, vibrasi, tekanan, dan RPM dipantau sinkron lewat Firestore.
              </p>
            </div>
            <div className="p-3.5 rounded-xl surface-glass border border-indigo-200/70 dark:border-indigo-800/50">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 text-white flex items-center justify-center mb-2 shadow-sm shadow-indigo-500/25">
                <QrCode className="w-4 h-4" />
              </div>
              <p className="text-slate-900 dark:text-white font-semibold text-sm mb-1">
                eScanner Kamera
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Scan QR dan barcode mesin langsung dari ponsel untuk inspeksi cepat.
              </p>
            </div>
            <div className="p-3.5 rounded-xl surface-glass border border-amber-200/70 dark:border-amber-800/50">
              <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-amber-500 to-rose-500 text-white flex items-center justify-center mb-2 shadow-sm shadow-amber-500/25">
                <Lock className="w-4 h-4" />
              </div>
              <p className="text-slate-900 dark:text-white font-semibold text-sm mb-1">
                Enkripsi AES-256 E2EE
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Catatan kerusakan sensitif dienkripsi di perangkat dengan kontrol RBAC.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="h-full min-h-[340px] rounded-2xl overflow-hidden border border-indigo-200/60 dark:border-indigo-800/60 bg-slate-900 relative shadow-xl shadow-indigo-950/15">
            <img
              src="/src/assets/images/cnc_milling_machine_1796777229701.jpg"
              alt="Unit CNC 5-Axis Industri dengan pemantauan sensor IoT"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-indigo-950/35 to-cyan-900/15 flex flex-col justify-end p-6">
              <div className="flex items-center gap-2 text-xs text-cyan-300 mb-1.5 font-mono">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                <span>Firestore Security Rules Active · End-to-End AES-GCM</span>
              </div>
              <p className="text-base font-semibold text-white">
                Kontrol Akses Terstruktur: Admin, Manager, Teknisi, dan Operator
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
