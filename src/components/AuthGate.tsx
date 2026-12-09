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
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <header className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-3.5 sm:py-4 flex items-center justify-between gap-4 sm:gap-8 border-b border-slate-200 dark:border-slate-800">
        <span className="font-display text-lg sm:text-xl font-bold tracking-tight whitespace-nowrap shrink-0">
          MonitoringMesin
        </span>
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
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
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            {darkMode ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-700" />}
          </button>
          <button
            type="button"
            onClick={onLogin}
            className="inline-flex items-center gap-2 min-h-[40px] px-3.5 sm:px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <LogIn className="w-4 h-4" />
            <span className="hidden sm:inline">Masuk dengan Google</span>
            <span className="sm:hidden">Masuk</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-center">
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400 mb-2.5 sm:mb-3">
            Sistem Maintenance & Telemetry Industri Terpadu
          </p>
          <h1 className="font-display text-2xl sm:text-4xl lg:text-5xl font-bold tracking-tight leading-tight text-slate-900 dark:text-white mb-4 sm:mb-5 max-w-2xl">
            Pantau Kesehatan Mesin Secara Real-Time dari Satu Pusat Kendali
          </h1>
          <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed mb-6 sm:mb-8 max-w-xl">
            Terintegrasi dengan sensor IoT, pemindaian barcode cepat eScanner, pengingat servis berkala, manajemen suku cadang, serta laporan kerusakan terenkripsi end-to-end berbasis Google Firebase.
          </p>

          {authError && (
            <div className="mb-6 p-4 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-sm text-red-700 dark:text-red-300">
              {authError}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3 mb-8 sm:mb-10">
            <button
              type="button"
              onClick={onLogin}
              className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2.5 px-6 py-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-sm transition-colors"
            >
              <LogIn className="w-4 h-4" />
              Masuk dengan Akun Google
            </button>
            <PWAInstallButton variant="cta" />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-6 border-t border-slate-200 dark:border-slate-800">
            <div>
              <div className="flex items-center gap-2 text-slate-900 dark:text-white font-medium text-sm mb-1">
                <Activity className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <span>Telemetry IoT Langsung</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Suhu, vibrasi, tekanan, dan RPM dipantau sinkron lewat Firestore.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-slate-900 dark:text-white font-medium text-sm mb-1">
                <QrCode className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <span>eScanner Kamera</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Scan QR dan barcode mesin langsung dari ponsel untuk inspeksi cepat.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-slate-900 dark:text-white font-medium text-sm mb-1">
                <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                <span>Enkripsi AES-256 E2EE</span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                Catatan kerusakan sensitif dienkripsi di perangkat dengan kontrol RBAC.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-6">
          <div className="h-full min-h-[340px] rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 relative">
            <img
              src="/src/assets/images/cnc_milling_machine_1796777229701.jpg"
              alt="Unit CNC 5-Axis Industri dengan pemantauan sensor IoT"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/30 to-transparent flex flex-col justify-end p-6">
              <div className="flex items-center gap-2 text-xs text-emerald-400 mb-1.5 font-mono">
                <ShieldCheck className="w-4 h-4" />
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
