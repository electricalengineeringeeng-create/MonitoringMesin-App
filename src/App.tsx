import { lazy, Suspense, useEffect, useState } from 'react';
import {
  Activity,
  AlertOctagon,
  BarChart3,
  Bell,
  CalendarClock,
  Cpu,
  History,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Monitor,
  Moon,
  Package,
  Pencil,
  QrCode,
  Shield,
  Sun,
  X,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import { useCmmsData } from './hooks/useCmmsData';
import { ROLE_LABELS, type Machine } from './types/cmms';
import { getSavedPassphrase, setSavedPassphrase } from './utils/crypto';
import { requestPushPermission } from './utils/notifications';

const DashboardOverview = lazy(() =>
  import('./components/DashboardOverview').then((m) => ({ default: m.DashboardOverview }))
);
const MachineFleetView = lazy(() =>
  import('./components/MachineFleetView').then((m) => ({ default: m.MachineFleetView }))
);
const EScannerView = lazy(() =>
  import('./components/EScannerView').then((m) => ({ default: m.EScannerView }))
);
const DamageReportsView = lazy(() =>
  import('./components/DamageReportsView').then((m) => ({ default: m.DamageReportsView }))
);
const ServiceSchedulesView = lazy(() =>
  import('./components/ServiceSchedulesView').then((m) => ({ default: m.ServiceSchedulesView }))
);
const SparePartsView = lazy(() =>
  import('./components/SparePartsView').then((m) => ({ default: m.SparePartsView }))
);
const MachineHistoryView = lazy(() =>
  import('./components/MachineHistoryView').then((m) => ({ default: m.MachineHistoryView }))
);
const OperationsHubView = lazy(() =>
  import('./components/OperationsHubView').then((m) => ({ default: m.OperationsHubView }))
);
const ManagerAnalyticsView = lazy(() =>
  import('./components/ManagerAnalyticsView').then((m) => ({ default: m.ManagerAnalyticsView }))
);
const PlantTvModal = lazy(() =>
  import('./components/PlantTvModal').then((m) => ({ default: m.PlantTvModal }))
);
const UserAccessView = lazy(() =>
  import('./components/UserAccessView').then((m) => ({ default: m.UserAccessView }))
);

type TabKey =
  | 'dashboard'
  | 'executive'
  | 'machines'
  | 'scanner'
  | 'reports'
  | 'schedules'
  | 'parts'
  | 'history'
  | 'operations'
  | 'users';

const NAV_ITEMS: Array<{
  id: TabKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  activeGradient: string;
  iconColor: string;
  managerOnly?: boolean;
}> = [
  {
    id: 'dashboard',
    label: 'Dasbor Operasional',
    icon: LayoutDashboard,
    activeGradient: 'bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-500 shadow-md shadow-blue-500/25',
    iconColor: 'text-indigo-500 dark:text-indigo-400',
  },
  {
    id: 'executive',
    label: 'Analitik Manager',
    icon: BarChart3,
    activeGradient: 'bg-gradient-to-r from-indigo-700 via-violet-600 to-cyan-500 shadow-md shadow-indigo-500/30',
    iconColor: 'text-violet-600 dark:text-violet-400',
    managerOnly: true,
  },
  {
    id: 'machines',
    label: 'Mesin & IoT',
    icon: Cpu,
    activeGradient: 'bg-gradient-to-r from-cyan-600 via-teal-500 to-emerald-500 shadow-md shadow-teal-500/25',
    iconColor: 'text-cyan-600 dark:text-cyan-400',
  },
  {
    id: 'scanner',
    label: 'eScanner',
    icon: QrCode,
    activeGradient: 'bg-gradient-to-r from-violet-600 via-purple-600 to-fuchsia-500 shadow-md shadow-purple-500/25',
    iconColor: 'text-violet-600 dark:text-violet-400',
  },
  {
    id: 'reports',
    label: 'Kerusakan',
    icon: AlertOctagon,
    activeGradient: 'bg-gradient-to-r from-rose-600 via-red-500 to-orange-500 shadow-md shadow-rose-500/25',
    iconColor: 'text-rose-600 dark:text-rose-400',
  },
  {
    id: 'schedules',
    label: 'Jadwal Servis',
    icon: CalendarClock,
    activeGradient: 'bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 shadow-md shadow-amber-500/25',
    iconColor: 'text-amber-600 dark:text-amber-400',
  },
  {
    id: 'parts',
    label: 'Suku Cadang',
    icon: Package,
    activeGradient: 'bg-gradient-to-r from-emerald-600 via-teal-500 to-cyan-500 shadow-md shadow-emerald-500/25',
    iconColor: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    id: 'history',
    label: 'Histori Mesin',
    icon: History,
    activeGradient: 'bg-gradient-to-r from-sky-600 via-indigo-600 to-violet-600 shadow-md shadow-indigo-500/25',
    iconColor: 'text-sky-600 dark:text-sky-400',
  },
  {
    id: 'operations',
    label: 'LOTO & Shift',
    icon: Lock,
    activeGradient: 'bg-gradient-to-r from-amber-600 via-rose-500 to-indigo-600 shadow-md shadow-amber-500/25',
    iconColor: 'text-amber-600 dark:text-amber-400',
  },
  {
    id: 'users',
    label: 'Akses & RBAC',
    icon: Shield,
    activeGradient: 'bg-gradient-to-r from-fuchsia-600 via-pink-600 to-rose-500 shadow-md shadow-pink-500/25',
    iconColor: 'text-fuchsia-600 dark:text-fuchsia-400',
  },
];

function ViewSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-24 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-28 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
        ))}
      </div>
    </div>
  );
}

function CmmsAppShell() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    const saved = localStorage.getItem('vp_theme');
    return saved ? saved === 'dark' : true;
  });
  const [activeTab, setActiveTab] = useState<TabKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showPlantTv, setShowPlantTv] = useState(false);
  const [reportTargetMachine, setReportTargetMachine] = useState<Machine | null>(null);
  const [historyMachineId, setHistoryMachineId] = useState<string>('all');
  const [e2eePassphrase, setE2eePassphrase] = useState<string>(() => getSavedPassphrase());
  const [e2eeRevision, setE2eeRevision] = useState(0);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
      localStorage.setItem('vp_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('vp_theme', 'light');
    }
  }, [darkMode]);

  const cmms = useCmmsData(e2eePassphrase, e2eeRevision);
  const [deepLinkHandled, setDeepLinkHandled] = useState(false);

  // Open scanned QR machine history directly when launched from a QR URL (?machine=...&tab=history)
  useEffect(() => {
    if (deepLinkHandled || cmms.machines.length === 0 || typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const targetMachineParam = params.get('machine') || params.get('barcode') || params.get('scan');
    const targetTab = params.get('tab');
    if (targetMachineParam) {
      const lower = targetMachineParam.trim().toLowerCase();
      const matched = cmms.machines.find(
        (m) =>
          m.id.toLowerCase() === lower ||
          m.barcode.toLowerCase() === lower ||
          m.code.toLowerCase() === lower
      );
      if (matched) {
        setHistoryMachineId(matched.id);
        setActiveTab(targetTab === 'reports' ? 'reports' : 'history');
      }
      setDeepLinkHandled(true);
    } else if (targetTab === 'history') {
      setActiveTab('history');
      setDeepLinkHandled(true);
    }
  }, [cmms.machines, deepLinkHandled]);

  const handleUpdatePassphrase = (next: string) => {
    setSavedPassphrase(next);
    setE2eePassphrase(next);
  };

  const handleRequestPush = async () => {
    const status = await requestPushPermission();
    setPushPermission(status);
  };

  const handleOpenReportFromMachine = (machine: Machine) => {
    setReportTargetMachine(machine);
    setActiveTab('reports');
  };

  const handleOpenHistoryFromMachine = (machine: Machine) => {
    setHistoryMachineId(machine.id);
    setActiveTab('history');
  };

  if (!cmms.authReady || cmms.loadingProfile) {
    return (
      <div className="min-h-screen app-mesh-bg flex items-center justify-center text-slate-600 dark:text-slate-300">
        <div className="surface-glass px-6 py-4 rounded-2xl border border-indigo-200/70 dark:border-indigo-800/50 shadow-lg flex items-center gap-3 text-sm font-medium">
          <Activity className="w-5 h-5 text-indigo-600 dark:text-cyan-400 animate-spin" />
          <span>Menghubungkan ke Firebase & memverifikasi sesi...</span>
        </div>
      </div>
    );
  }

  if (!cmms.authUser || !cmms.userProfile) {
    return (
      <AuthGate
        onLogin={cmms.loginWithGoogle}
        authError={cmms.authError}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((prev) => !prev)}
      />
    );
  }

  if (!cmms.userProfile.isActive) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <div className="max-w-md w-full p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-white">Akun Dinonaktifkan</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Akses akun Anda saat ini dinonaktifkan oleh Admin atau Manager fasilitas.
          </p>
          <button
            type="button"
            onClick={cmms.logout}
            className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white text-sm font-medium"
          >
            Keluar
          </button>
        </div>
      </div>
    );
  }

  const isManager = cmms.userProfile.role === 'manager';
  const visibleNavItems = NAV_ITEMS.filter((item) => !item.managerOnly || isManager);
  const effectiveTab: TabKey = activeTab === 'executive' && !isManager ? 'dashboard' : activeTab;
  const unacknowledgedCount = cmms.alerts.filter((a) => !a.acknowledged).length;
  const activeLotoCount = cmms.lotoRecords.filter((l) => l.status === 'active').length;

  return (
    <div className="min-h-screen app-mesh-bg text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sticky Sidebar (256px) */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-slate-200/80 dark:border-slate-800/80 surface-glass sticky top-0 h-screen">
        <div className="h-16 px-6 flex items-center border-b border-slate-200/80 dark:border-slate-800/80">
          <span className="font-display text-lg font-extrabold tracking-tight grad-text whitespace-nowrap shrink-0">
            MonitoringMesin
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = effectiveTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 whitespace-nowrap ${
                  isActive
                    ? `${item.activeGradient} text-white`
                    : 'text-slate-700 dark:text-slate-300 hover:bg-white/80 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : item.iconColor}`} />
                  <span>{item.label}</span>
                </span>
                {item.id === 'reports' && unacknowledgedCount > 0 && (
                  <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded-md bg-gradient-to-r from-rose-600 to-orange-500 text-white shadow-xs">
                    {unacknowledgedCount}
                  </span>
                )}
                {item.id === 'operations' && activeLotoCount > 0 && (
                  <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded-md bg-gradient-to-r from-amber-500 to-rose-500 text-white shadow-xs">
                    {activeLotoCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2.5 bg-gradient-to-b from-transparent to-indigo-50/50 dark:to-indigo-950/20">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className="w-full text-left text-xs p-2 -mx-2 rounded-xl hover:bg-white/70 dark:hover:bg-slate-800/70 transition-colors flex items-center justify-between gap-2 group"
          >
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 dark:text-white truncate">
                {cmms.userProfile.displayName}
              </p>
              <p className="text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {ROLE_LABELS[cmms.userProfile.role]} · {cmms.userProfile.department}
              </p>
            </div>
            <Pencil className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-500 shrink-0" />
          </button>
          <PWAInstallButton variant="sidebar" />
          <button
            type="button"
            onClick={cmms.logout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/70 dark:bg-slate-800/70 hover:bg-white dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 text-rose-500" />
            Keluar Akun
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract (compact 48-52px on mobile, 64px on desktop) */}
        <header className="h-13 sm:h-16 px-3.5 sm:px-6 border-b border-slate-200/80 dark:border-slate-800/80 surface-glass flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/70 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-sm font-medium text-slate-500 dark:text-slate-400 truncate">
              <span className="hidden sm:inline">Plant Alpha / </span>
              <span className="font-display font-bold grad-text">
                {visibleNavItems.find((n) => n.id === effectiveTab)?.label}
              </span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />

            <button
              type="button"
              onClick={() => setShowPlantTv(true)}
              aria-label="Mode Layar TV Pabrik"
              title="Buka Mode Layar Monitor Pabrik (Plant TV)"
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/70 dark:bg-slate-800/70 hover:bg-white dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
            >
              <Monitor className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <span>Mode TV</span>
            </button>

            <button
              type="button"
              onClick={handleRequestPush}
              aria-label="Notifikasi push darurat"
              title={
                pushPermission === 'granted'
                  ? 'Notifikasi push darurat aktif'
                  : 'Aktifkan notifikasi push darurat'
              }
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/70 dark:bg-slate-800/70 hover:bg-white dark:hover:bg-slate-800 relative transition-colors"
            >
              <Bell
                className={`w-4 h-4 ${
                  pushPermission === 'granted'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              />
            </button>

            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label="Ganti mode gelap atau terang"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/70 dark:bg-slate-800/70 hover:bg-white dark:hover:bg-slate-800 transition-colors"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-indigo-600" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('scanner')}
              className="hidden sm:inline-flex items-center gap-2 px-4 py-2 rounded-xl grad-btn-primary text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <QrCode className="w-3.5 h-3.5" />
              eScanner
            </button>
          </div>
        </header>

        {/* Viewport Content */}
        <main className="flex-1 px-3.5 py-4 sm:p-6 lg:p-8 pb-20 lg:pb-8 max-w-[1440px] w-full mx-auto">
          {cmms.actionError && (
            <div
              role="alert"
              className="mb-4 p-3.5 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs sm:text-sm text-red-700 dark:text-red-300 flex items-start justify-between gap-3"
            >
              <span>{cmms.actionError}</span>
              <button
                type="button"
                onClick={cmms.clearActionError}
                aria-label="Tutup pesan error"
                className="p-1 rounded-md text-red-500 hover:bg-red-100 dark:hover:bg-red-900/40 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {cmms.dataLoading ? (
            <ViewSkeleton />
          ) : (
            <Suspense fallback={<ViewSkeleton />}>
              {effectiveTab === 'dashboard' && (
                <DashboardOverview
                  role={cmms.userProfile.role}
                  machines={cmms.machines}
                  telemetryLogs={cmms.telemetryLogs}
                  reports={cmms.reports}
                  histories={cmms.machineHistories}
                  decryptedNotes={cmms.decryptedNotes}
                  schedules={cmms.schedules}
                  spareParts={cmms.spareParts}
                  alerts={cmms.alerts}
                  lotoRecords={cmms.lotoRecords}
                  hasMoreTelemetry={cmms.hasMoreTelemetry}
                  loadingMoreTelemetry={cmms.loadingMoreTelemetry}
                  onLoadMoreTelemetry={cmms.loadMoreTelemetry}
                  onSeedData={cmms.seedInitialFacilityData}
                  onSimulateTick={cmms.recordIoTSnapshot}
                  onAcknowledgeAlert={cmms.acknowledgeAlert}
                  onUpdateAlert={cmms.updateAlert}
                  onOpenPlantTv={() => setShowPlantTv(true)}
                  onNavigateTab={(tab) => setActiveTab(tab as TabKey)}
                />
              )}

              {effectiveTab === 'executive' && isManager && (
                <ManagerAnalyticsView
                  role={cmms.userProfile.role}
                  machines={cmms.machines}
                  telemetryLogs={cmms.telemetryLogs}
                  reports={cmms.reports}
                  schedules={cmms.schedules}
                  spareParts={cmms.spareParts}
                  histories={cmms.machineHistories}
                />
              )}

              {effectiveTab === 'machines' && (
                <MachineFleetView
                  role={cmms.userProfile.role}
                  machines={cmms.machines}
                  histories={cmms.machineHistories}
                  lotoRecords={cmms.lotoRecords}
                  onAddMachine={cmms.addMachine}
                  onUpdateMachinePhoto={cmms.updateMachinePhoto}
                  onUpdateDivision={cmms.updateMachineDivision}
                  onUpdateStatus={cmms.updateMachineStatus}
                  onUpdateMachineDetails={cmms.updateMachineDetails}
                  onRecordTelemetry={cmms.recordIoTSnapshot}
                  onIngestTelemetry={cmms.ingestExternalTelemetry}
                  onOpenReportModal={handleOpenReportFromMachine}
                  onOpenHistory={handleOpenHistoryFromMachine}
                  onDeleteMachine={(id) => cmms.deleteRecord('machines', id)}
                />
              )}

              {effectiveTab === 'scanner' && (
                <EScannerView
                  role={cmms.userProfile.role}
                  machines={cmms.machines}
                  histories={cmms.machineHistories}
                  lotoRecords={cmms.lotoRecords}
                  onRecordTelemetry={cmms.recordIoTSnapshot}
                  onUpdateMachineDetails={cmms.updateMachineDetails}
                  onOpenReportModal={handleOpenReportFromMachine}
                  onOpenHistory={handleOpenHistoryFromMachine}
                />
              )}

              {effectiveTab === 'reports' && (
                <DamageReportsView
                  role={cmms.userProfile.role}
                  userProfile={cmms.userProfile}
                  machines={cmms.machines}
                  reports={cmms.reports}
                  spareParts={cmms.spareParts}
                  decryptedNotes={cmms.decryptedNotes}
                  preselectedMachine={reportTargetMachine}
                  onClearPreselected={() => setReportTargetMachine(null)}
                  e2eePassphrase={e2eePassphrase}
                  onUpdatePassphrase={handleUpdatePassphrase}
                  onBumpE2eeRevision={() => setE2eeRevision((n) => n + 1)}
                  onSubmitReport={cmms.submitDamageReport}
                  onUpdateStatus={cmms.updateReportStatus}
                  onUpdateReportPhoto={cmms.updateReportPhoto}
                  onUpdateReport={cmms.updateDamageReport}
                  onDeleteReport={(id) => cmms.deleteRecord('damageReports', id)}
                />
              )}

              {effectiveTab === 'schedules' && (
                <ServiceSchedulesView
                  role={cmms.userProfile.role}
                  userProfile={cmms.userProfile}
                  machines={cmms.machines}
                  schedules={cmms.schedules}
                  spareParts={cmms.spareParts}
                  onAddSchedule={cmms.addServiceSchedule}
                  onUpdateStatus={cmms.updateScheduleStatus}
                  onUpdateSchedule={cmms.updateServiceSchedule}
                  onDeleteSchedule={(id) => cmms.deleteRecord('serviceSchedules', id)}
                />
              )}

              {effectiveTab === 'parts' && (
                <SparePartsView
                  role={cmms.userProfile.role}
                  currentUserUid={cmms.userProfile.uid}
                  machines={cmms.machines}
                  parts={cmms.spareParts}
                  purchaseRequests={cmms.purchaseRequests}
                  onAddPart={cmms.addSparePart}
                  onAdjustStock={cmms.adjustSparePartStock}
                  onUpdatePart={cmms.updateSparePart}
                  onDeletePart={(id) => cmms.deleteRecord('spareParts', id)}
                  onCreatePurchaseRequest={cmms.createPurchaseRequest}
                  onUpdatePurchaseRequest={cmms.updatePurchaseRequest}
                  onUpdatePurchaseRequestStatus={cmms.updatePurchaseRequestStatus}
                  onDeletePurchaseRequest={(id) => cmms.deleteRecord('purchaseRequests', id)}
                />
              )}

              {effectiveTab === 'history' && (
                <MachineHistoryView
                  role={cmms.userProfile.role}
                  userProfile={cmms.userProfile}
                  machines={cmms.machines}
                  spareParts={cmms.spareParts}
                  histories={cmms.machineHistories}
                  reports={cmms.reports}
                  decryptedNotes={cmms.decryptedNotes}
                  schedules={cmms.schedules}
                  telemetryLogs={cmms.telemetryLogs}
                  selectedMachineId={historyMachineId}
                  onSelectMachineId={setHistoryMachineId}
                  onAddHistory={cmms.addMachineHistory}
                  onUpdateHistory={cmms.updateMachineHistory}
                  onDeleteHistory={(id) => cmms.deleteRecord('machineHistories', id)}
                />
              )}

              {effectiveTab === 'operations' && (
                <OperationsHubView
                  role={cmms.userProfile.role}
                  currentUserUid={cmms.userProfile.uid}
                  machines={cmms.machines}
                  lotoRecords={cmms.lotoRecords}
                  shiftHandovers={cmms.shiftHandovers}
                  onCreateLoto={cmms.createLotoRecord}
                  onUpdateLoto={cmms.updateLotoRecord}
                  onReleaseLoto={cmms.releaseLotoRecord}
                  onDeleteLoto={(id) => cmms.deleteRecord('lotoRecords', id)}
                  onCreateHandover={cmms.createShiftHandover}
                  onUpdateHandover={cmms.updateShiftHandover}
                  onAcknowledgeHandover={cmms.acknowledgeShiftHandover}
                  onDeleteHandover={(id) => cmms.deleteRecord('shiftHandovers', id)}
                />
              )}

              {effectiveTab === 'users' && (
                <UserAccessView
                  currentUser={cmms.userProfile}
                  teamUsers={cmms.teamUsers}
                  auditLogs={cmms.auditLogs}
                  pushPermission={pushPermission}
                  onRequestPush={handleRequestPush}
                  onUpdateUserAccess={cmms.updateUserAccess}
                  onUpdateOwnProfile={cmms.updateOwnProfile}
                />
              )}
            </Suspense>
          )}
        </main>
        <OfflineIndicator hasPendingSync={cmms.hasPendingSync} />

        {/* Mobile Thumb-Zone Bottom Tab Bar (<= 56px height to respect 15% mobile sticky cap) */}
        <nav
          aria-label="Navigasi utama ponsel"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-slate-200/80 dark:border-slate-800/80 surface-glass pb-[env(safe-area-inset-bottom)]"
        >
          <div className="grid grid-cols-5 h-14 items-center">
            {(
              [
                { id: 'dashboard', label: 'Dasbor', icon: LayoutDashboard },
                { id: 'machines', label: 'Mesin', icon: Cpu },
                { id: 'scanner', label: 'Scan QR', icon: QrCode },
                { id: 'reports', label: 'Lapor', icon: AlertOctagon },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                    isActive
                      ? 'text-indigo-600 dark:text-cyan-400 font-semibold'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{tab.label}</span>
                  {tab.id === 'reports' && unacknowledgedCount > 0 && (
                    <span className="absolute top-1.5 right-3 font-mono text-[10px] font-bold px-1 rounded bg-gradient-to-r from-rose-600 to-orange-500 text-white leading-tight">
                      {unacknowledgedCount}
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className={`h-full min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                effectiveTab === 'executive' ||
                effectiveTab === 'schedules' ||
                effectiveTab === 'parts' ||
                effectiveTab === 'history' ||
                effectiveTab === 'operations' ||
                effectiveTab === 'users'
                  ? 'text-indigo-600 dark:text-cyan-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Menu className="w-5 h-5" />
              <span>Menu</span>
            </button>
          </div>
        </nav>
      </div>

      {/* Mobile Drawer Navigation */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] surface-glass border-r border-slate-200/80 dark:border-slate-800/80 flex flex-col p-4 z-10">
            <div className="flex items-center justify-between pb-4 mb-3 border-b border-slate-200/80 dark:border-slate-800/80">
              <span className="font-display text-lg font-extrabold grad-text">
                MonitoringMesin
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Tutup menu"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1.5 overflow-y-auto">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const isActive = effectiveTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full min-h-[44px] flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                      isActive
                        ? `${item.activeGradient} text-white`
                        : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : item.iconColor}`} />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'reports' && unacknowledgedCount > 0 && (
                      <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded bg-gradient-to-r from-rose-600 to-orange-500 text-white">
                        {unacknowledgedCount}
                      </span>
                    )}
                    {item.id === 'operations' && activeLotoCount > 0 && (
                      <span className="font-mono text-xs font-bold px-1.5 py-0.5 rounded bg-gradient-to-r from-amber-500 to-rose-500 text-white">
                        {activeLotoCount}
                      </span>
                    )}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowPlantTv(true);
                }}
                className="w-full min-h-[44px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-cyan-700 dark:text-cyan-300 bg-cyan-50/70 dark:bg-cyan-950/30 border border-cyan-200/70 dark:border-cyan-800/50"
              >
                <Monitor className="w-4 h-4 shrink-0" />
                <span>Mode Layar TV Pabrik</span>
              </button>
            </nav>
            <div className="pt-4 border-t border-slate-200/80 dark:border-slate-800/80 space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('users');
                  setMobileMenuOpen(false);
                }}
                className="w-full text-left p-2 -mx-2 rounded-xl hover:bg-white/70 dark:hover:bg-slate-800/70 transition-colors flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {cmms.userProfile.displayName}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                    {ROLE_LABELS[cmms.userProfile.role]} · {cmms.userProfile.department}
                  </p>
                </div>
                <Pencil className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </button>
              <PWAInstallButton variant="sidebar" />
              <button
                type="button"
                onClick={cmms.logout}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/70 dark:bg-slate-800/70 text-xs font-medium"
              >
                <LogOut className="w-3.5 h-3.5 text-rose-500" />
                Keluar Akun
              </button>
            </div>
          </div>
        </div>
      )}

      {showPlantTv && (
        <Suspense fallback={null}>
          <PlantTvModal
            isOpen={showPlantTv}
            machines={cmms.machines}
            alerts={cmms.alerts}
            lotoRecords={cmms.lotoRecords}
            onClose={() => setShowPlantTv(false)}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <CmmsAppShell />
    </ErrorBoundary>
  );
}
