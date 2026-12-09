import { useEffect, useState } from 'react';
import { Check, Copy, Download, Monitor, RefreshCw, Smartphone, WifiOff, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type PlatformTab = 'android' | 'ios' | 'pc';

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isInIframe, setIsInIframe] = useState(false);

  useEffect(() => {
    const checkStandalone = () =>
      window.matchMedia('(display-mode: standalone)').matches ||
      window.matchMedia('(display-mode: window-controls-overlay)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;

    setIsInstalled(checkStandalone());

    const userAgent = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(userAgent));
    setIsAndroid(/android/.test(userAgent));

    try {
      setIsInIframe(window.self !== window.top);
    } catch {
      setIsInIframe(true);
    }

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = () => setIsInstalled(checkStandalone());

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mediaQuery.addEventListener?.('change', handleDisplayChange);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery.removeEventListener?.('change', handleDisplayChange);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    try {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };

  return {
    isInstallable: !!deferredPrompt,
    isInstalled,
    isIOS,
    isAndroid,
    isInIframe,
    install,
  };
}

interface PWAInstallButtonProps {
  variant?: 'header' | 'cta' | 'sidebar';
}

export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [activeTab, setActiveTab] = useState<PlatformTab>('android');
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (isIOS) setActiveTab('ios');
    else if (isAndroid) setActiveTab('android');
    else setActiveTab('pc');
  }, [isIOS, isAndroid]);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  };

  const handleCopyUrl = async () => {
    try {
      const currentUrl = window.location.origin;
      await navigator.clipboard.writeText(currentUrl);
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Ignore clipboard failure in restricted contexts
    }
  };

  const buttonClassName =
    variant === 'cta'
      ? 'w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-indigo-200/80 dark:border-indigo-700/70 bg-gradient-to-r from-white via-indigo-50/80 to-cyan-50/80 dark:from-slate-900 dark:via-indigo-950/60 dark:to-cyan-950/50 hover:brightness-105 text-slate-800 dark:text-slate-100 font-semibold text-sm transition-all whitespace-nowrap shrink-0'
      : variant === 'sidebar'
        ? 'w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-indigo-200/80 dark:border-indigo-800/70 bg-gradient-to-r from-indigo-50 via-sky-50 to-cyan-50 dark:from-indigo-950/60 dark:via-sky-950/50 dark:to-cyan-950/50 hover:brightness-105 text-xs font-semibold text-indigo-700 dark:text-cyan-300 transition-all'
        : 'min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-200/80 dark:border-indigo-800/70 bg-gradient-to-r from-indigo-50 to-cyan-50 dark:from-indigo-950/60 dark:to-cyan-950/50 hover:brightness-105 text-xs font-semibold text-indigo-700 dark:text-cyan-300 transition-all whitespace-nowrap shrink-0';

  const labelText = isInstallable
    ? variant === 'cta'
      ? 'Instal Aplikasi (HP / PC)'
      : 'Instal App'
    : variant === 'cta'
      ? 'Instal di HP / PC'
      : 'Instal App';

  return (
    <>
      <button type="button" onClick={handleClick} className={buttonClassName}>
        <Download className="w-4 h-4 shrink-0" />
        <span className={variant === 'header' ? 'hidden sm:inline' : ''}>{labelText}</span>
        {variant === 'header' && <span className="sm:hidden">Instal</span>}
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-md rounded-2xl surface-glass border border-indigo-200/70 dark:border-indigo-800/60 shadow-2xl p-5 sm:p-6 space-y-4 my-auto">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Instal MonitoringMesin di HP & PC
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Jalankan seperti aplikasi native dengan ikon di layar utama & mode offline
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Tutup panduan instalasi"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInIframe && (
              <div className="p-3 rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-200 space-y-2">
                <p>
                  Anda sedang membuka pratinjau di dalam frame. Untuk memunculkan tombol instalasi langsung, buka alamat aplikasi langsung di tab browser utama (HP / PC).
                </p>
                <button
                  type="button"
                  onClick={handleCopyUrl}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-amber-600 hover:bg-amber-700 text-white font-medium"
                >
                  {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedUrl ? 'Link Tersalin!' : 'Salin Link Aplikasi'}</span>
                </button>
              </div>
            )}

            <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setActiveTab('android')}
                className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  activeTab === 'android'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>Android</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('ios')}
                className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  activeTab === 'ios'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>iPhone</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('pc')}
                className={`min-h-[36px] inline-flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  activeTab === 'pc'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>PC / Mac</span>
              </button>
            </div>

            {activeTab === 'android' && (
              <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-decimal list-inside">
                <li>
                  Buka aplikasi ini menggunakan <strong>Google Chrome</strong> atau <strong>Edge</strong> di HP Android.
                </li>
                <li>
                  Ketuk menu titik tiga (<strong>⋮</strong>) di pojok kanan atas browser.
                </li>
                <li>
                  Pilih <strong>Instal aplikasi (Install app)</strong> atau <strong>Tambahkan ke layar utama</strong>, lalu ketuk <strong>Instal</strong>.
                </li>
              </ol>
            )}

            {activeTab === 'ios' && (
              <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-decimal list-inside">
                <li>
                  Buka alamat aplikasi ini di browser <strong>Safari</strong> pada iPhone / iPad.
                </li>
                <li>
                  Ketuk ikon <strong>Bagikan (Share / kotak panah ke atas)</strong> pada bilah Safari.
                </li>
                <li>
                  Gulir ke bawah, pilih <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>, lalu ketuk <strong>Tambah</strong>.
                </li>
              </ol>
            )}

            {activeTab === 'pc' && (
              <ol className="space-y-2 text-xs text-slate-600 dark:text-slate-300 leading-relaxed list-decimal list-inside">
                <li>
                  Buka aplikasi menggunakan <strong>Google Chrome</strong> atau <strong>Microsoft Edge</strong> di Windows/Mac/Linux.
                </li>
                <li>
                  Klik ikon <strong>Instal (monitor dengan panah)</strong> di sisi kanan *address bar*, atau buka menu <strong>⋮ → Cast, save, and share → Install MonitoringMesin</strong>.
                </li>
                <li>
                  Aplikasi akan terpasang di Start Menu / Desktop / Dock dan dapat dibuka tanpa bilah browser.
                </li>
              </ol>
            )}

            <div className="flex items-center justify-end gap-2 pt-2">
              {isInstallable && (
                <button
                  type="button"
                  onClick={install}
                  className="min-h-[38px] inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Instal Sekarang</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[38px] px-4 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator({ hasPendingSync = false }: { hasPendingSync?: boolean }) {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (isOnline && !hasPendingSync) return null;

  if (!isOnline) {
    return (
      <div className="fixed bottom-20 lg:bottom-4 left-4 right-4 sm:right-auto z-40 inline-flex items-center justify-center sm:justify-start gap-2 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/95 px-3.5 py-2 text-xs font-medium text-amber-900 dark:text-amber-100 shadow-lg">
        <WifiOff className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
        <span>
          Mode Offline Lapangan — Data & foto disimpan di antrean perangkat dan otomatis terkirim saat online.
        </span>
      </div>
    );
  }

  return (
    <div className="fixed bottom-20 lg:bottom-4 left-4 right-4 sm:right-auto z-40 inline-flex items-center justify-center sm:justify-start gap-2 rounded-lg border border-indigo-300 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/95 px-3.5 py-2 text-xs font-medium text-indigo-900 dark:text-indigo-100 shadow-lg">
      <RefreshCw className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 animate-spin shrink-0" />
      <span>Menyinkronkan antrean data offline ke Firebase...</span>
    </div>
  );
}
