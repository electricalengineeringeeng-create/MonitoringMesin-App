import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  type DocumentData,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  onSnapshotsInSync,
  orderBy,
  query,
  type QueryDocumentSnapshot,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  BOOTSTRAP_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  uploadDamagePhotoToStorage,
  uploadPhotoToStorage,
} from '../firebase';
import {
  type AuditLog,
  type DamageReport,
  type EmergencyAlert,
  FIELD_LIMITS,
  formatIdSafe,
  type Machine,
  MACHINE_PHOTO_PRESETS,
  type MachineHistoryEntry,
  type MachineHistoryType,
  type MachineStatus,
  type MaintenanceType,
  type ReportSeverity,
  type ReportStatus,
  type ScheduleStatus,
  type ServiceSchedule,
  type SparePart,
  type TelemetryLog,
  type UserProfile,
  type UserRole,
  type WorkOrderChecklistItem,
} from '../types/cmms';
import {
  decryptPayloadE2EE,
  encryptPayloadE2EE,
  getAllDivisionPassphrases,
  getDivisionPassphrase,
} from '../utils/crypto';
import { getEscalationSettings, triggerEmergencyPush } from '../utils/notifications';

const MACHINE_PHOTOS = MACHINE_PHOTO_PRESETS.map((p) => p.url);

export function useCmmsData(e2eePassphrase: string, e2eeRevision = 0) {
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [machines, setMachines] = useState<Machine[]>([]);
  const [liveTelemetryLogs, setLiveTelemetryLogs] = useState<TelemetryLog[]>([]);
  const [extraTelemetryLogs, setExtraTelemetryLogs] = useState<TelemetryLog[]>([]);
  const [hasMoreTelemetry, setHasMoreTelemetry] = useState(false);
  const [loadingMoreTelemetry, setLoadingMoreTelemetry] = useState(false);
  const lastTelemetryDocRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);

  const [reports, setReports] = useState<DamageReport[]>([]);
  const [decryptedNotes, setDecryptedNotes] = useState<Record<string, string>>({});
  const [schedules, setSchedules] = useState<ServiceSchedule[]>([]);
  const [spareParts, setSpareParts] = useState<SparePart[]>([]);
  const [machineHistories, setMachineHistories] = useState<MachineHistoryEntry[]>([]);
  const [alerts, setAlerts] = useState<EmergencyAlert[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [teamUsers, setTeamUsers] = useState<UserProfile[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [hasPendingSync, setHasPendingSync] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const userProfileRef = useRef<UserProfile | null>(null);
  userProfileRef.current = userProfile;

  const reportsRef = useRef<DamageReport[]>([]);
  reportsRef.current = reports;
  const decryptedNotesRef = useRef<Record<string, string>>({});
  decryptedNotesRef.current = decryptedNotes;
  const historiesRef = useRef<MachineHistoryEntry[]>([]);
  historiesRef.current = machineHistories;

  const seenAlertIdsRef = useRef<Set<string>>(new Set());
  const initialAlertsLoadedRef = useRef(false);
  const decryptCacheRef = useRef<Map<string, string>>(new Map());
  const extraTelemetryCountRef = useRef(0);
  extraTelemetryCountRef.current = extraTelemetryLogs.length;

  const clearActionError = useCallback(() => setActionError(null), []);

  const reportFirestoreFailure = useCallback((err: unknown, op: OperationType, path: string) => {
    try {
      handleFirestoreError(err, op, path);
    } catch (wrapped) {
      const raw = err instanceof Error ? err.message : String(err);
      const isPerm = raw.toLowerCase().includes('permission');
      const friendly = isPerm
        ? `Izin akses atau validasi data ditolak pada ${path}. Pastikan peran akun & isian formulir sudah sesuai.`
        : `Gagal memproses data (${path}): ${raw}`;
      setActionError(friendly);
      console.warn('Handled CMMS operation error:', wrapped);
    }
  }, []);

  const telemetryLogs = useMemo(() => {
    if (extraTelemetryLogs.length === 0) return liveTelemetryLogs;
    const seen = new Set(liveTelemetryLogs.map((l) => l.id));
    return [...liveTelemetryLogs, ...extraTelemetryLogs.filter((l) => !seen.has(l.id))];
  }, [liveTelemetryLogs, extraTelemetryLogs]);

  const loadOrCreateUserProfile = useCallback(async (firebaseUser: User) => {
    setLoadingProfile(true);
    setAuthError(null);
    try {
      const userRef = doc(db, 'users', firebaseUser.uid);
      const snap = await getDoc(userRef);
      const isBootstrap =
        firebaseUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase() &&
        firebaseUser.emailVerified;

      if (!snap.exists()) {
        const initialRole: UserRole = isBootstrap ? 'admin' : 'operator';
        const newProfile = {
          uid: firebaseUser.uid,
          displayName: (firebaseUser.displayName || 'Pengguna Baru').slice(0, 100),
          role: initialRole,
          department: isBootstrap ? 'Engineering & Manajemen' : 'Operasi Lantai Produksi',
          isActive: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(userRef, newProfile);

        await setDoc(doc(db, 'users', firebaseUser.uid, 'private', 'info'), {
          uid: firebaseUser.uid,
          email: (firebaseUser.email || 'user@plant.local').slice(0, 160),
          updatedAt: serverTimestamp(),
        });

        setUserProfile({
          uid: firebaseUser.uid,
          displayName: newProfile.displayName,
          role: initialRole,
          department: newProfile.department,
          isActive: true,
          email: firebaseUser.email || undefined,
        });
      } else {
        const data = snap.data() as UserProfile;
        let privateEmail = firebaseUser.email || undefined;
        try {
          const privSnap = await getDoc(doc(db, 'users', firebaseUser.uid, 'private', 'info'));
          if (privSnap.exists()) {
            privateEmail = (privSnap.data() as { email?: string }).email || privateEmail;
          }
        } catch {
          // Optional private info lookup
        }
        setUserProfile({ ...data, uid: firebaseUser.uid, email: privateEmail });
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : 'Gagal memuat profil pengguna.';
      const lower = raw.toLowerCase();
      if (lower.includes('permission') || lower.includes('insufficient')) {
        setAuthError(
          'Akses Firestore ditolak (Missing or insufficient permissions). Pastikan isi file firestore.rules sudah dipublikasikan di Firebase Console (monitoringmesin-kmil -> Firestore Database -> Rules -> Publish).'
        );
      } else if (lower.includes('app check') || lower.includes('app-check')) {
        setAuthError(
          'Firebase App Check aktif pada Firestore proyek monitoringmesin-kmil. Buka Firebase Console -> App Check -> APIs -> Cloud Firestore lalu klik Unenforce (atau isi VITE_FIREBASE_RECAPTCHA_SITE_KEY).'
        );
      } else {
        setAuthError(raw);
      }
    } finally {
      setLoadingProfile(false);
      setAuthReady(true);
    }
  }, []);

  // 1. Auth & Bootstrap Profile Gate
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setAuthUser(firebaseUser);
      setAuthError(null);
      if (!firebaseUser) {
        setUserProfile(null);
        setAuthReady(true);
        setDataLoading(false);
        return;
      }

      await loadOrCreateUserProfile(firebaseUser);
    });

    return () => unsub();
  }, [loadOrCreateUserProfile]);

  const authUid = authUser?.uid;
  const profileUid = userProfile?.uid;
  const profileRole = userProfile?.role;
  const profileActive = userProfile?.isActive;

  // 2. Real-time Firestore Subscriptions (primitive dependency keys prevent redundant re-subscriptions)
  useEffect(() => {
    if (!authReady || !authUid || !profileUid || !profileRole || !profileActive) {
      return;
    }

    setDataLoading(true);
    const unsubs: Array<() => void> = [];

    // Machines
    unsubs.push(
      onSnapshot(
        query(collection(db, 'machines'), orderBy('code', 'asc'), limit(50)),
        (snap) => {
          setMachines(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Machine, 'id'>) })));
          setDataLoading(false);
        },
        (err) => {
          setDataLoading(false);
          reportFirestoreFailure(err, OperationType.LIST, 'machines');
        }
      )
    );

    // Telemetry Logs (bounded initial page of 30 + cursor loadMoreTelemetry for quota efficiency)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'telemetryLogs'), orderBy('recordedAt', 'desc'), limit(30)),
        (snap) => {
          const docs = snap.docs;
          setLiveTelemetryLogs(
            docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TelemetryLog, 'id'>) }))
          );
          if (extraTelemetryCountRef.current === 0) {
            lastTelemetryDocRef.current = docs.length > 0 ? docs[docs.length - 1] : null;
            setHasMoreTelemetry(docs.length === 30);
          }
        },
        (err) => reportFirestoreFailure(err, OperationType.LIST, 'telemetryLogs')
      )
    );

    // Damage Reports (scoped for operator & staff, full for technician/supervisor+)
    const reportsQuery =
      profileRole === 'operator' || profileRole === 'staff'
        ? query(
            collection(db, 'damageReports'),
            where('reporterId', '==', authUid),
            limit(50)
          )
        : query(collection(db, 'damageReports'), orderBy('createdAt', 'desc'), limit(50));

    unsubs.push(
      onSnapshot(
        reportsQuery,
        (snap) => {
          setReports(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DamageReport, 'id'>) }))
          );
        },
        (err) => reportFirestoreFailure(err, OperationType.LIST, 'damageReports')
      )
    );

    // Service Schedules
    unsubs.push(
      onSnapshot(
        query(collection(db, 'serviceSchedules'), orderBy('dueDate', 'asc'), limit(50)),
        (snap) => {
          setSchedules(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ServiceSchedule, 'id'>) }))
          );
        },
        (err) => reportFirestoreFailure(err, OperationType.LIST, 'serviceSchedules')
      )
    );

    // Spare Parts
    unsubs.push(
      onSnapshot(
        query(collection(db, 'spareParts'), orderBy('partNumber', 'asc'), limit(50)),
        (snap) => {
          setSpareParts(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SparePart, 'id'>) }))
          );
        },
        (err) => reportFirestoreFailure(err, OperationType.LIST, 'spareParts')
      )
    );

    // Machine Histories (single-field orderBy avoids composite index requirement)
    unsubs.push(
      onSnapshot(
        query(collection(db, 'machineHistories'), orderBy('eventDate', 'desc'), limit(80)),
        (snap) => {
          setMachineHistories(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MachineHistoryEntry, 'id'>) }))
          );
        },
        (err) => reportFirestoreFailure(err, OperationType.LIST, 'machineHistories')
      )
    );

    // Alerts + Push Notification Trigger
    unsubs.push(
      onSnapshot(
        query(collection(db, 'alerts'), orderBy('createdAt', 'desc'), limit(30)),
        (snap) => {
          const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EmergencyAlert, 'id'>) }));
          if (initialAlertsLoadedRef.current && getEscalationSettings().autoNotifyCritical) {
            list.forEach((alertItem) => {
              if (!seenAlertIdsRef.current.has(alertItem.id) && !alertItem.acknowledged) {
                triggerEmergencyPush(
                  alertItem.severity === 'emergency'
                    ? `DARURAT MESIN: ${alertItem.machineName}`
                    : `Peringatan Mesin: ${alertItem.machineName}`,
                  alertItem.message
                );
              }
            });
          }
          list.forEach((a) => seenAlertIdsRef.current.add(a.id));
          initialAlertsLoadedRef.current = true;
          setAlerts(list);
        },
        (err) => reportFirestoreFailure(err, OperationType.LIST, 'alerts')
      )
    );

    // Audit Logs (Supervisor, Manager & Admin)
    if (profileRole === 'admin' || profileRole === 'manager' || profileRole === 'supervisor') {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(40)),
          (snap) => {
            setAuditLogs(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLog, 'id'>) }))
            );
          },
          (err) => reportFirestoreFailure(err, OperationType.LIST, 'auditLogs')
        )
      );
    } else {
      setAuditLogs([]);
    }

    // Users list (Admin & Manager only)
    if (profileRole === 'admin' || profileRole === 'manager') {
      unsubs.push(
        onSnapshot(
          query(collection(db, 'users'), limit(50)),
          (snap) => {
            setTeamUsers(snap.docs.map((d) => ({ ...(d.data() as UserProfile), uid: d.id })));
          },
          (err) => reportFirestoreFailure(err, OperationType.LIST, 'users')
        )
      );
    } else if (userProfileRef.current) {
      setTeamUsers([userProfileRef.current]);
    }

    // Track Firestore offline cache write synchronization
    unsubs.push(
      onSnapshotsInSync(db, () => {
        setHasPendingSync(false);
      })
    );

    return () => {
      unsubs.forEach((fn) => fn());
    };
  }, [authReady, authUid, profileUid, profileRole, profileActive, reportFirestoreFailure]);

  const loadMoreTelemetry = useCallback(async () => {
    if (!lastTelemetryDocRef.current || loadingMoreTelemetry) return;
    setLoadingMoreTelemetry(true);
    try {
      const snap = await getDocs(
        query(
          collection(db, 'telemetryLogs'),
          orderBy('recordedAt', 'desc'),
          startAfter(lastTelemetryDocRef.current),
          limit(30)
        )
      );
      const nextDocs = snap.docs;
      if (nextDocs.length > 0) {
        lastTelemetryDocRef.current = nextDocs[nextDocs.length - 1];
        const nextItems = nextDocs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<TelemetryLog, 'id'>),
        }));
        setExtraTelemetryLogs((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...nextItems.filter((x) => !seen.has(x.id))];
        });
      }
      setHasMoreTelemetry(nextDocs.length === 30);
    } catch (err) {
      reportFirestoreFailure(err, OperationType.LIST, 'telemetryLogs');
    } finally {
      setLoadingMoreTelemetry(false);
    }
  }, [loadingMoreTelemetry, reportFirestoreFailure]);

  // 3. Decrypt E2EE Damage Reports in parallel (supports per-division keys + global key fallback)
  useEffect(() => {
    let active = true;
    const divisionKeys = getAllDivisionPassphrases();
    const machineDivMap = new Map(machines.map((m) => [m.id, m.division?.trim() || 'Divisi Umum']));

    async function runDecrypt() {
      const entries = await Promise.all(
        reports.map(async (rep) => {
          const divName = machineDivMap.get(rep.machineId) || '';
          const divKey = (divName && divisionKeys[divName]) || '';
          const cacheKey = `${divKey}::${e2eePassphrase}::${e2eeRevision}::${rep.id}::${rep.encryptedPayload}`;
          const cached = decryptCacheRef.current.get(cacheKey);
          if (cached !== undefined) {
            return [rep.id, cached] as const;
          }

          let res = divKey
            ? await decryptPayloadE2EE(rep.encryptedPayload, divKey)
            : await decryptPayloadE2EE(rep.encryptedPayload, e2eePassphrase);

          if (!res.decrypted && divKey && divKey !== e2eePassphrase) {
            res = await decryptPayloadE2EE(rep.encryptedPayload, e2eePassphrase);
          }

          decryptCacheRef.current.set(cacheKey, res.text);
          return [rep.id, res.text] as const;
        })
      );
      if (active) {
        setDecryptedNotes(Object.fromEntries(entries));
      }
    }
    runDecrypt();
    return () => {
      active = false;
    };
  }, [reports, machines, e2eePassphrase, e2eeRevision]);

  const writeAuditLog = useCallback(
    async (action: string, targetCollection: string, targetId: string, summary: string) => {
      const user = userProfileRef.current;
      if (!authUser || !user) return;
      try {
        await addDoc(collection(db, 'auditLogs'), {
          actorUid: authUser.uid,
          actorName: user.displayName.slice(0, 100),
          actorRole: user.role,
          action: action.slice(0, 64),
          targetCollection: targetCollection.slice(0, 40),
          targetId: targetId.slice(0, 128),
          summary: summary.slice(0, 400),
          createdAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking audit record
      }
    },
    [authUser]
  );

  const loginWithGoogle = useCallback(async () => {
    setAuthError(null);
    if (auth.currentUser && !userProfileRef.current) {
      await loadOrCreateUserProfile(auth.currentUser);
      return;
    }
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user && !userProfileRef.current) {
        await loadOrCreateUserProfile(cred.user);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Login Google dibatalkan atau gagal.';
      const lower = msg.toLowerCase();
      if (msg.includes('auth/unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : '';
        setAuthError(
          `Domain "${host}" belum diizinkan di Firebase Console. Buka Firebase Console (monitoringmesin-kmil) -> Authentication -> Settings -> Authorized domains -> Add domain, lalu masukkan: ${host}`
        );
      } else if (msg.includes('auth/configuration-not-found')) {
        setAuthError(
          'Firebase Authentication belum diaktifkan pada proyek "monitoringmesin-kmil". Buka Firebase Console -> Authentication -> klik Get started -> pilih Google -> aktifkan Enable lalu Save.'
        );
      } else if (
        msg.includes('auth/firebase-app-check-token-is-invalid') ||
        lower.includes('app check')
      ) {
        setAuthError(
          'Firebase App Check sedang di-Enforce pada proyek "monitoringmesin-kmil" tanpa token klien. Buka Firebase Console -> App Check -> APIs -> Authentication (dan Cloud Firestore) lalu ubah ke Unenforce, atau tambahkan VITE_FIREBASE_RECAPTCHA_SITE_KEY.'
        );
      } else if (msg.includes('auth/operation-not-allowed')) {
        setAuthError(
          'Login Google belum diaktifkan pada proyek "monitoringmesin-kmil". Buka Firebase Console -> Authentication -> Sign-in method -> Google -> aktifkan Enable lalu Save.'
        );
      } else if (msg.includes('auth/popup-blocked')) {
        setAuthError(
          'Pop-up login Google diblokir oleh browser. Izinkan pop-up untuk situs ini lalu klik Masuk kembali.'
        );
      } else if (
        msg.includes('auth/popup-closed-by-user') ||
        msg.includes('auth/cancelled-popup-request')
      ) {
        setAuthError('Jendela login Google ditutup sebelum proses selesai. Silakan coba lagi.');
      } else if (msg.includes('auth/network-request-failed')) {
        setAuthError(
          'Koneksi jaringan gagal saat menghubungi Firebase Authentication. Periksa internet Anda lalu coba lagi.'
        );
      } else {
        setAuthError(msg);
      }
    }
  }, [loadOrCreateUserProfile]);

  const logout = useCallback(async () => {
    await signOut(auth);
  }, []);

  // 4. Explicit Admin/Manager Demo Seeding
  const seedInitialFacilityData = useCallback(async () => {
    if (!authUser || !userProfile || (userProfile.role !== 'admin' && userProfile.role !== 'manager')) {
      return;
    }

    const today = new Date();
    const fmtDate = (offsetDays: number) => {
      const d = new Date(today);
      d.setDate(d.getDate() + offsetDays);
      return d.toISOString().slice(0, 10);
    };
    const dateKey = today.toISOString().slice(0, 10);

    const sampleMachines = [
      {
        id: 'CNC-5X-01',
        code: 'CNC-5X-01',
        barcode: 'VP-CNC-001',
        name: 'DMU 60 eVo 5-Axis CNC',
        division: 'Divisi Machining',
        category: 'CNC Machining',
        location: 'Lini A - Bay 01',
        imageUrl: MACHINE_PHOTOS[0],
        status: 'operational' as MachineStatus,
        healthScore: 94,
        temperature: 46.2,
        vibration: 1.4,
        pressure: 6.8,
        rpm: 11800,
        powerKw: 18.4,
        lastServiceDate: fmtDate(-24),
        nextServiceDate: fmtDate(6),
        serviceIntervalDays: 30,
      },
      {
        id: 'HYD-500-02',
        code: 'HYD-500-02',
        barcode: 'VP-HYD-002',
        name: 'Forge-Tec Hydraulic Press 500T',
        division: 'Divisi Stamping & Press',
        category: 'Hydraulic Press',
        location: 'Lini B - Bay 04',
        imageUrl: MACHINE_PHOTOS[1],
        status: 'warning' as MachineStatus,
        healthScore: 73,
        temperature: 69.5,
        vibration: 4.8,
        pressure: 240.5,
        rpm: 1450,
        powerKw: 34.2,
        lastServiceDate: fmtDate(-58),
        nextServiceDate: fmtDate(2),
        serviceIntervalDays: 60,
      },
      {
        id: 'CMP-90-03',
        code: 'CMP-90-03',
        barcode: 'VP-CMP-003',
        name: 'GA 90 VSD+ Screw Compressor',
        division: 'Divisi Utilitas',
        category: 'Air Compressor',
        location: 'Utilitas - Ruang Kompresor 3',
        imageUrl: MACHINE_PHOTOS[2],
        status: 'operational' as MachineStatus,
        healthScore: 91,
        temperature: 52.1,
        vibration: 1.9,
        pressure: 8.2,
        rpm: 2980,
        powerKw: 42.0,
        lastServiceDate: fmtDate(-12),
        nextServiceDate: fmtDate(48),
        serviceIntervalDays: 60,
      },
      {
        id: 'RBT-35-04',
        code: 'RBT-35-04',
        barcode: 'VP-RBT-004',
        name: 'CR-35iA 6-Axis Assembly Arm',
        division: 'Divisi Otomasi & Robotik',
        category: 'Industrial Robotics',
        location: 'Sel Otomasi - Station 4',
        imageUrl: MACHINE_PHOTOS[3],
        status: 'critical' as MachineStatus,
        healthScore: 54,
        temperature: 81.4,
        vibration: 7.6,
        pressure: 5.5,
        rpm: 3600,
        powerKw: 12.8,
        lastServiceDate: fmtDate(-95),
        nextServiceDate: fmtDate(-5),
        serviceIntervalDays: 90,
      },
    ];

    try {
      const batch1 = writeBatch(db);
      for (const m of sampleMachines) {
        const { id, ...rest } = m;
        batch1.set(doc(db, 'machines', id), {
          ...rest,
          ownerId: authUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const sampleParts = [
        {
          partNumber: 'SP-BRG-6208',
          name: 'SKF Deep Groove Bearing 6208-2RS',
          category: 'Bearing & Spindle',
          stock: 14,
          minStock: 6,
          unit: 'pcs',
          unitPrice: 425000,
          location: 'Rak A-02',
          compatibleMachines: ['CNC-5X-01', 'CMP-90-03'],
        },
        {
          partNumber: 'SP-SL-HYD500',
          name: 'Kit Seal Silinder Hidrolik Viton 250 Bar',
          category: 'Seal & Gasket',
          stock: 3,
          minStock: 5,
          unit: 'set',
          unitPrice: 1850000,
          location: 'Rak B-11',
          compatibleMachines: ['HYD-500-02'],
        },
        {
          partNumber: 'SP-FLT-AIR90',
          name: 'Element Filter Separator Kompresor GA90',
          category: 'Filter & Pelumas',
          stock: 8,
          minStock: 4,
          unit: 'pcs',
          unitPrice: 1150000,
          location: 'Rak C-04',
          compatibleMachines: ['CMP-90-03'],
        },
        {
          partNumber: 'SP-SRV-FANUC35',
          name: 'Encoder Kabel & Drive Belt Axis-3',
          category: 'Elektronik & Servo',
          stock: 2,
          minStock: 4,
          unit: 'unit',
          unitPrice: 3400000,
          location: 'Rak D-01',
          compatibleMachines: ['RBT-35-04'],
        },
      ];

      for (const p of sampleParts) {
        batch1.set(doc(db, 'spareParts', p.partNumber), {
          ...p,
          updatedBy: authUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch1.commit();

      const rbtKey = getDivisionPassphrase('Divisi Otomasi & Robotik', e2eePassphrase);
      const encryptedNote = await encryptPayloadE2EE(
        'Terdeteksi lonjakan suhu 81.4°C dan vibrasi 7.6 mm/s pada joint Axis-3 saat beban puncak. Perlu inspeksi bearing dan pelumasan servo segera.',
        rbtKey
      );

      const batch2 = writeBatch(db);
      for (const m of sampleMachines) {
        batch2.set(doc(collection(db, 'telemetryLogs')), {
          machineId: m.id,
          machineName: m.name,
          temperature: m.temperature,
          vibration: m.vibration,
          pressure: m.pressure,
          rpm: m.rpm,
          powerKw: m.powerKw,
          healthScore: m.healthScore,
          dateKey,
          recordedBy: authUser.uid,
          recordedAt: serverTimestamp(),
        });
      }

      batch2.set(doc(collection(db, 'serviceSchedules')), {
        machineId: 'HYD-500-02',
        machineName: 'Forge-Tec Hydraulic Press 500T',
        machineCode: 'HYD-500-02',
        title: 'Penggantian Oli Hidrolik & Filter Tekanan Tinggi',
        maintenanceType: 'preventive',
        dueDate: fmtDate(2),
        priority: 'urgent',
        status: 'scheduled',
        assignedTo: userProfile.displayName,
        notes: 'Periksa kebocoran seal silinder utama dan kalibrasi pressure gauge.',
        createdBy: authUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch2.set(doc(collection(db, 'serviceSchedules')), {
        machineId: 'RBT-35-04',
        machineName: 'CR-35iA 6-Axis Assembly Arm',
        machineCode: 'RBT-35-04',
        title: 'Kalibrasi Servo Axis-3 & Pengecekan Bearing',
        maintenanceType: 'calibration',
        dueDate: fmtDate(-5),
        priority: 'urgent',
        status: 'overdue',
        assignedTo: userProfile.displayName,
        notes: 'Vibrasi melebihi ambang 6.0 mm/s. Jadwalkan inspeksi segera.',
        createdBy: authUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch2.set(doc(collection(db, 'damageReports')), {
        machineId: 'RBT-35-04',
        machineName: 'CR-35iA 6-Axis Assembly Arm',
        machineCode: 'RBT-35-04',
        reporterId: authUser.uid,
        reporterName: userProfile.displayName,
        severity: 'critical',
        title: 'Overheat & Vibrasi Berlebih pada Joint Axis-3',
        encryptedPayload: encryptedNote,
        isEncrypted: true,
        status: 'open',
        assignedTo: userProfile.displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch2.set(doc(collection(db, 'alerts')), {
        machineId: 'RBT-35-04',
        machineName: 'CR-35iA 6-Axis Assembly Arm',
        severity: 'emergency',
        message: 'Suhu servo mencapai 81.4°C dan getaran 7.6 mm/s. Segera lakukan inspeksi!',
        acknowledged: false,
        createdBy: authUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch2.set(doc(collection(db, 'machineHistories')), {
        machineId: 'CNC-5X-01',
        machineCode: 'CNC-5X-01',
        machineName: 'DMU 60 eVo 5-Axis CNC',
        eventDate: fmtDate(-24),
        category: 'preventive',
        title: 'Servis Rutin Spindle & Penggantian Bearing 6208',
        notes: 'Pembersihan filter coolant, cek runout spindle 0.004 mm, dan penggantian bearing utama berjalan lancar.',
        technicianName: userProfile.displayName,
        downtimeMinutes: 95,
        partsUsed: '1 pcs SKF Deep Groove Bearing 6208-2RS (SP-BRG-6208)',
        costIdr: 425000,
        createdBy: authUser.uid,
        updatedBy: authUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch2.set(doc(collection(db, 'machineHistories')), {
        machineId: 'HYD-500-02',
        machineCode: 'HYD-500-02',
        machineName: 'Forge-Tec Hydraulic Press 500T',
        eventDate: fmtDate(-14),
        category: 'parts_replacement',
        title: 'Penggantian Kit Seal Silinder Hidrolik Utama',
        notes: 'Rembesan oli pada silinder 250 Bar teratasi setelah penggantian kit seal Viton dan flushing line balik.',
        technicianName: userProfile.displayName,
        downtimeMinutes: 140,
        partsUsed: '1 set Kit Seal Silinder Hidrolik Viton 250 Bar (SP-SL-HYD500)',
        costIdr: 1850000,
        createdBy: authUser.uid,
        updatedBy: authUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch2.set(doc(collection(db, 'machineHistories')), {
        machineId: 'RBT-35-04',
        machineCode: 'RBT-35-04',
        machineName: 'CR-35iA 6-Axis Assembly Arm',
        eventDate: fmtDate(-3),
        category: 'inspection',
        title: 'Inspeksi Awal Vibrasi & Encoder Joint Axis-3',
        notes: 'Ditemukan keausan awal pada drive belt dan kenaikan suhu motor servo. Direkomendasikan penjadwalan kalibrasi ulang.',
        technicianName: userProfile.displayName,
        downtimeMinutes: 45,
        partsUsed: '',
        costIdr: 0,
        createdBy: authUser.uid,
        updatedBy: authUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch2.commit();
      await writeAuditLog('SEED_FACILITY', 'machines', 'seed-init', 'Inisialisasi 4 mesin, suku cadang, jadwal, histori & log awal.');
    } catch (err) {
      reportFirestoreFailure(err, OperationType.WRITE, 'machines/seed');
    }
  }, [authUser, userProfile, e2eePassphrase, writeAuditLog, reportFirestoreFailure]);

  // 5. CRUD Actions
  const addMachine = useCallback(
    async (payload: {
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
    }) => {
      if (!authUser) return;
      setActionError(null);
      const rawCode = formatIdSafe(payload.code.toUpperCase()).slice(0, FIELD_LIMITS.MACHINE_CODE_MAX);
      const id = rawCode.length >= 2 ? rawCode : `${rawCode}-01`;
      const rawBarcode = formatIdSafe(payload.barcode.trim() || `VP-${id}`).slice(0, FIELD_LIMITS.BARCODE_MAX);
      const safeBarcode = rawBarcode.length >= 3 ? rawBarcode : `VP-${id}`.slice(0, FIELD_LIMITS.BARCODE_MAX);
      const safeName = payload.name.trim().slice(0, FIELD_LIMITS.NAME_MAX);
      const safeDivision = (payload.division.trim().length >= 2 ? payload.division.trim() : 'Divisi Umum').slice(0, 80);
      const safeCategory = (payload.category.trim().length >= 2 ? payload.category.trim() : 'Umum').slice(0, FIELD_LIMITS.CATEGORY_MAX);
      const safeLocation = (payload.location.trim().length >= 2 ? payload.location.trim() : 'Lantai Produksi').slice(0, FIELD_LIMITS.LOCATION_MAX);
      if (safeName.length < 2) {
        setActionError('Nama mesin minimal 2 karakter.');
        return;
      }
      const path = `machines/${id}`;
      try {
        let resolvedImageUrl =
          payload.imageUrl !== undefined
            ? payload.imageUrl
            : MACHINE_PHOTOS[machines.length % MACHINE_PHOTOS.length];
        if (resolvedImageUrl.startsWith('data:image/')) {
          resolvedImageUrl = await uploadPhotoToStorage(
            'machine-photos',
            id,
            authUser.uid,
            resolvedImageUrl
          );
        }

        await setDoc(doc(db, 'machines', id), {
          code: id,
          barcode: safeBarcode,
          name: safeName,
          division: safeDivision,
          category: safeCategory,
          location: safeLocation,
          imageUrl: resolvedImageUrl.slice(0, FIELD_LIMITS.PHOTO_DATA_URL_MAX),
          status: payload.status || 'operational',
          healthScore: 98,
          temperature: 44.0,
          vibration: 1.2,
          pressure: 6.5,
          rpm: 2400,
          powerKw: 15.0,
          lastServiceDate: new Date().toISOString().slice(0, 10),
          nextServiceDate: payload.nextServiceDate,
          serviceIntervalDays: Math.max(1, Math.min(3650, Number(payload.serviceIntervalDays) || 30)),
          ownerId: authUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog(
          'ADD_MACHINE',
          'machines',
          id,
          `Mendaftarkan mesin ${id} (${safeName}) di ${safeDivision}`
        );
      } catch (err) {
        reportFirestoreFailure(err, OperationType.CREATE, path);
      }
    },
    [authUser, machines.length, writeAuditLog, reportFirestoreFailure]
  );

  const updateMachinePhoto = useCallback(
    async (machineId: string, nextImageUrl: string) => {
      if (!authUser) return;
      setActionError(null);
      try {
        let resolvedUrl = nextImageUrl.trim();
        if (resolvedUrl.startsWith('data:image/')) {
          resolvedUrl = await uploadPhotoToStorage(
            'machine-photos',
            machineId,
            authUser.uid,
            resolvedUrl
          );
        }
        await updateDoc(doc(db, 'machines', machineId), {
          imageUrl: resolvedUrl.slice(0, FIELD_LIMITS.PHOTO_DATA_URL_MAX),
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog(
          'UPDATE_MACHINE_PHOTO',
          'machines',
          machineId,
          resolvedUrl ? `Memperbarui foto unit mesin ${machineId}` : `Menghapus foto unit mesin ${machineId}`
        );
      } catch (err) {
        reportFirestoreFailure(err, OperationType.UPDATE, `machines/${machineId}`);
      }
    },
    [authUser, writeAuditLog, reportFirestoreFailure]
  );

  const updateMachineDivision = useCallback(
    async (machineId: string, division: string) => {
      const cleanDiv = division.trim().slice(0, 80);
      if (cleanDiv.length < 2) return;
      setActionError(null);
      try {
        await updateDoc(doc(db, 'machines', machineId), {
          division: cleanDiv,
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog(
          'CHANGE_DIVISION',
          'machines',
          machineId,
          `Memindahkan mesin ${machineId} ke ${cleanDiv}`
        );
      } catch (err) {
        reportFirestoreFailure(err, OperationType.UPDATE, `machines/${machineId}`);
      }
    },
    [writeAuditLog, reportFirestoreFailure]
  );

  const updateMachineStatus = useCallback(
    async (machineId: string, status: MachineStatus) => {
      if (!authUser) return;
      setActionError(null);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setHasPendingSync(true);
      }
      try {
        await updateDoc(doc(db, 'machines', machineId), {
          status,
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog(
          'UPDATE_MACHINE_STATUS',
          'machines',
          machineId,
          `Status mesin ${machineId} diubah menjadi ${status}`
        );
      } catch (err) {
        reportFirestoreFailure(err, OperationType.UPDATE, `machines/${machineId}`);
      }
    },
    [authUser, writeAuditLog, reportFirestoreFailure]
  );

  const recordIoTSnapshot = useCallback(
    async (
      machine: Machine,
      override?: Partial<Pick<Machine, 'temperature' | 'vibration' | 'pressure' | 'rpm' | 'powerKw'>>
    ) => {
      if (!authUser) return;
      const temp = Number((override?.temperature ?? machine.temperature + (Math.random() * 4 - 1.8)).toFixed(1));
      const vib = Number(Math.max(0.2, override?.vibration ?? machine.vibration + (Math.random() * 1.2 - 0.5)).toFixed(2));
      const pres = Number(Math.max(0, override?.pressure ?? machine.pressure + (Math.random() * 2 - 1)).toFixed(1));
      const rpm = Math.max(0, Math.round(override?.rpm ?? machine.rpm + (Math.random() * 140 - 70)));
      const powerKw = Number(Math.max(0, override?.powerKw ?? machine.powerKw + (Math.random() * 1.5 - 0.7)).toFixed(1));

      let healthScore = 100 - Math.max(0, temp - 45) * 0.9 - Math.max(0, vib - 1.5) * 6.5;
      healthScore = Math.max(15, Math.min(100, Math.round(healthScore)));

      let status: MachineStatus = machine.status === 'maintenance' ? 'maintenance' : 'operational';
      if (status !== 'maintenance') {
        if (temp >= 78 || vib >= 6.5 || healthScore < 60) status = 'critical';
        else if (temp >= 65 || vib >= 4.0 || healthScore < 80) status = 'warning';
        else status = 'operational';
      }

      const dateKey = new Date().toISOString().slice(0, 10);
      try {
        await updateDoc(doc(db, 'machines', machine.id), {
          temperature: temp,
          vibration: vib,
          pressure: pres,
          rpm,
          powerKw,
          healthScore,
          status,
          updatedAt: serverTimestamp(),
        });

        await addDoc(collection(db, 'telemetryLogs'), {
          machineId: machine.id,
          machineName: machine.name,
          temperature: temp,
          vibration: vib,
          pressure: pres,
          rpm,
          powerKw,
          healthScore,
          dateKey,
          recordedBy: authUser.uid,
          recordedAt: serverTimestamp(),
        });

        if (status === 'critical') {
          await addDoc(collection(db, 'alerts'), {
            machineId: machine.id,
            machineName: machine.name,
            severity: 'emergency',
            message: `Anomali IoT terdeteksi: Suhu ${temp}°C, Vibrasi ${vib} mm/s (Health ${healthScore}%).`,
            acknowledged: false,
            createdBy: authUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          if (machine.status !== 'critical') {
            const actorName = (userProfileRef.current?.displayName || 'Sistem IoT').slice(0, 120);
            await addDoc(collection(db, 'machineHistories'), {
              machineId: machine.id,
              machineCode: machine.code.slice(0, FIELD_LIMITS.MACHINE_CODE_MAX),
              machineName: machine.name.slice(0, FIELD_LIMITS.NAME_MAX),
              eventDate: dateKey,
              category: 'inspection',
              title: `Anomali IoT Kritis (${temp}°C · ${vib} mm/s)`.slice(0, FIELD_LIMITS.TITLE_MAX),
              notes: `Status mesin berubah menjadi KRITIS saat rekam sensor IoT. Suhu ${temp}°C, Vibrasi ${vib} mm/s, Tekanan ${pres} Bar, ${rpm} RPM, Daya ${powerKw} kW, Health Score ${healthScore}%.`.slice(
                0,
                FIELD_LIMITS.NOTES_MAX
              ),
              technicianName: actorName,
              downtimeMinutes: 0,
              partsUsed: '',
              costIdr: 0,
              photoDataUrl: '',
              createdBy: authUser.uid,
              updatedBy: authUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch (err) {
        reportFirestoreFailure(err, OperationType.UPDATE, `machines/${machine.id}`);
      }
    },
    [authUser, reportFirestoreFailure]
  );

  const submitDamageReport = useCallback(
    async (input: {
      machine: Machine;
      title: string;
      description: string;
      severity: ReportSeverity;
      photoDataUrl?: string;
    }) => {
      if (!authUser || !userProfile) return;
      setActionError(null);
      const safeTitle = input.title.trim().slice(0, FIELD_LIMITS.TITLE_MAX);
      if (safeTitle.length < 3) {
        setActionError('Judul kerusakan minimal 3 karakter.');
        return;
      }

      try {
        const divisionKey = getDivisionPassphrase(input.machine.division, e2eePassphrase);
        const encryptedPayload = await encryptPayloadE2EE(input.description, divisionKey);

        let resolvedPhotoUrl: string | undefined;
        if (input.photoDataUrl) {
          resolvedPhotoUrl = await uploadDamagePhotoToStorage(
            input.machine.id,
            authUser.uid,
            input.photoDataUrl
          );
        }

        const docPayload: Record<string, unknown> = {
          machineId: input.machine.id,
          machineName: input.machine.name.slice(0, FIELD_LIMITS.NAME_MAX),
          machineCode: input.machine.code.slice(0, FIELD_LIMITS.MACHINE_CODE_MAX),
          reporterId: authUser.uid,
          reporterName: userProfile.displayName.slice(0, 100),
          severity: input.severity,
          title: safeTitle,
          encryptedPayload,
          isEncrypted: true,
          status: 'open',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (resolvedPhotoUrl) {
          docPayload.photoDataUrl = resolvedPhotoUrl.slice(0, FIELD_LIMITS.PHOTO_DATA_URL_MAX);
        }
        const createdRef = await addDoc(collection(db, 'damageReports'), docPayload);

        if (input.severity === 'critical' || input.severity === 'high') {
          await addDoc(collection(db, 'alerts'), {
            machineId: input.machine.id,
            machineName: input.machine.name,
            severity: input.severity === 'critical' ? 'emergency' : 'warning',
            message: `Laporan ${input.severity.toUpperCase()}: ${safeTitle.slice(0, 120)}`,
            acknowledged: false,
            createdBy: authUser.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        await writeAuditLog(
          'CREATE_DAMAGE_REPORT',
          'damageReports',
          createdRef.id,
          `Laporan ${input.severity} pada ${input.machine.code}: ${safeTitle.slice(0, 120)}`
        );
      } catch (err) {
        reportFirestoreFailure(err, OperationType.CREATE, 'damageReports');
      }
    },
    [authUser, userProfile, e2eePassphrase, writeAuditLog, reportFirestoreFailure]
  );

  const updateReportStatus = useCallback(
    async (
      reportId: string,
      status: ReportStatus,
      assignedTo?: string,
      resolutionNote?: string,
      extra?: {
        repairMinutes?: number;
        consumedPart?: { part: SparePart; quantity: number };
      }
    ) => {
      if (!authUser) return;
      setActionError(null);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setHasPendingSync(true);
      }
      try {
        const updatePayload: Record<string, unknown> = {
          status,
          updatedAt: serverTimestamp(),
        };
        if (assignedTo !== undefined) updatePayload.assignedTo = assignedTo.slice(0, 120);
        if (resolutionNote !== undefined) {
          updatePayload.resolutionNote = resolutionNote.slice(0, FIELD_LIMITS.NOTES_MAX);
        }
        if (extra?.repairMinutes !== undefined && Number.isFinite(extra.repairMinutes)) {
          updatePayload.repairMinutes = Math.max(0, Math.min(100000, Math.round(extra.repairMinutes)));
        }

        let partSummary = '';
        let partCostIdr = 0;
        if (extra?.consumedPart && extra.consumedPart.quantity > 0) {
          const { part, quantity } = extra.consumedPart;
          const nextStock = Math.max(0, part.stock - quantity);
          await updateDoc(doc(db, 'spareParts', part.id), {
            stock: nextStock,
            updatedBy: authUser.uid,
            updatedAt: serverTimestamp(),
          });
          partSummary = `${quantity} ${part.unit} ${part.name} (${part.partNumber})`.slice(0, 300);
          partCostIdr = Math.max(0, Math.round((part.unitPrice || 0) * quantity));
          updatePayload.partsUsedSummary = partSummary;
        }

        await updateDoc(doc(db, 'damageReports', reportId), updatePayload);

        // Auto-create Machine History entry when damage report is resolved or closed
        if (status === 'resolved' || status === 'closed') {
          const targetReport = reportsRef.current.find((r) => r.id === reportId);
          const autoHistId = `rep_${reportId}`;
          const alreadyLogged = historiesRef.current.some((h) => h.id === autoHistId);
          if (targetReport && !alreadyLogged) {
            const decryptedText = decryptedNotesRef.current[reportId] || '';
            const combinedNotes = [
              resolutionNote?.trim() || targetReport.resolutionNote || 'Perbaikan selesai diverifikasi.',
              decryptedText && !decryptedText.startsWith('[') ? `Gejala awal: ${decryptedText}` : '',
            ]
              .filter(Boolean)
              .join('\n')
              .slice(0, FIELD_LIMITS.NOTES_MAX);

            await setDoc(doc(db, 'machineHistories', autoHistId), {
              machineId: targetReport.machineId,
              machineCode: targetReport.machineCode.slice(0, FIELD_LIMITS.MACHINE_CODE_MAX),
              machineName: targetReport.machineName.slice(0, FIELD_LIMITS.NAME_MAX),
              eventDate: new Date().toISOString().slice(0, 10),
              category: extra?.consumedPart ? 'parts_replacement' : 'corrective',
              title: `Perbaikan: ${targetReport.title}`.slice(0, FIELD_LIMITS.TITLE_MAX),
              notes: combinedNotes || '-',
              technicianName: (
                assignedTo ||
                targetReport.assignedTo ||
                userProfileRef.current?.displayName ||
                'Teknisi'
              ).slice(0, 120),
              downtimeMinutes: Math.max(
                0,
                Math.min(100000, Math.round(extra?.repairMinutes ?? targetReport.repairMinutes ?? 0))
              ),
              partsUsed: (partSummary || targetReport.partsUsedSummary || '').slice(0, 300),
              costIdr: partCostIdr,
              photoDataUrl: (targetReport.photoDataUrl || '').slice(0, FIELD_LIMITS.PHOTO_DATA_URL_MAX),
              createdBy: authUser.uid,
              updatedBy: authUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }

        await writeAuditLog(
          'UPDATE_DAMAGE_STATUS',
          'damageReports',
          reportId,
          `Status laporan ${reportId} diubah ke ${status}${partSummary ? ` · Pemakaian part: ${partSummary}` : ''}`
        );
      } catch (err) {
        reportFirestoreFailure(err, OperationType.UPDATE, `damageReports/${reportId}`);
      }
    },
    [authUser, writeAuditLog, reportFirestoreFailure]
  );

  const updateReportPhoto = useCallback(
    async (reportId: string, machineId: string, nextPhotoDataUrl: string) => {
      if (!authUser) return;
      setActionError(null);
      try {
        let resolvedUrl = nextPhotoDataUrl.trim();
        if (resolvedUrl.startsWith('data:image/')) {
          resolvedUrl = await uploadDamagePhotoToStorage(machineId, authUser.uid, resolvedUrl);
        }
        await updateDoc(doc(db, 'damageReports', reportId), {
          photoDataUrl: resolvedUrl.slice(0, FIELD_LIMITS.PHOTO_DATA_URL_MAX),
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog(
          'UPDATE_REPORT_PHOTO',
          'damageReports',
          reportId,
          resolvedUrl
            ? `Memperbarui foto bukti laporan kerusakan ${reportId}`
            : `Menghapus foto bukti laporan kerusakan ${reportId}`
        );
      } catch (err) {
        reportFirestoreFailure(err, OperationType.UPDATE, `damageReports/${reportId}`);
      }
    },
    [authUser, writeAuditLog, reportFirestoreFailure]
  );

  const addServiceSchedule = useCallback(
    async (input: {
      machine: Machine;
      title: string;
      maintenanceType: MaintenanceType;
      dueDate: string;
      priority: 'normal' | 'urgent';
      assignedTo?: string;
      notes?: string;
    }) => {
      if (!authUser) return;
      setActionError(null);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setHasPendingSync(true);
      }
      const safeTitle = input.title.trim().slice(0, FIELD_LIMITS.TITLE_MAX);
      if (safeTitle.length < 3) {
        setActionError('Nama tugas servis minimal 3 karakter.');
        return;
      }
      try {
        const createdRef = await addDoc(collection(db, 'serviceSchedules'), {
          machineId: input.machine.id,
          machineName: input.machine.name.slice(0, FIELD_LIMITS.NAME_MAX),
          machineCode: input.machine.code.slice(0, FIELD_LIMITS.MACHINE_CODE_MAX),
          title: safeTitle,
          maintenanceType: input.maintenanceType,
          dueDate: input.dueDate,
          priority: input.priority,
          status: 'scheduled',
          assignedTo: (input.assignedTo || '').slice(0, 120),
          notes: (input.notes || '').slice(0, FIELD_LIMITS.NOTES_MAX),
          createdBy: authUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog(
          'CREATE_SCHEDULE',
          'serviceSchedules',
          createdRef.id,
          `Jadwal ${input.maintenanceType} untuk ${input.machine.code} jatuh tempo ${input.dueDate}`
        );
      } catch (err) {
        reportFirestoreFailure(err, OperationType.CREATE, 'serviceSchedules');
      }
    },
    [authUser, writeAuditLog, reportFirestoreFailure]
  );

  const updateScheduleStatus = useCallback(
    async (
      schedule: ServiceSchedule,
      nextStatus: ScheduleStatus,
      notes?: string,
      workOrderExtra?: {
        downtimeMinutes?: number;
        technicianName?: string;
        consumedPart?: { part: SparePart; quantity: number };
        checklistResults?: WorkOrderChecklistItem[];
        photoDataUrl?: string;
      }
    ) => {
      if (!authUser) return;
      setActionError(null);
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        setHasPendingSync(true);
      }
      try {
        const checklistText =
          workOrderExtra?.checklistResults && workOrderExtra.checklistResults.length > 0
            ? 'Checklist Inspeksi:\n' +
              workOrderExtra.checklistResults
                .map(
                  (c) =>
                    `[${c.status === 'pass' ? 'OK' : c.status === 'fail' ? 'GAGAL' : 'N/A'}] ${c.label}`
                )
                .join('\n')
            : '';

        const finalNotes = [notes ?? schedule.notes ?? '', checklistText]
          .filter((v) => v && v.trim().length > 0)
          .join('\n\n')
          .slice(0, FIELD_LIMITS.NOTES_MAX);

        let partSummary = '';
        let partCostIdr = 0;
        if (workOrderExtra?.consumedPart && workOrderExtra.consumedPart.quantity > 0) {
          const { part, quantity } = workOrderExtra.consumedPart;
          const nextStock = Math.max(0, part.stock - quantity);
          await updateDoc(doc(db, 'spareParts', part.id), {
            stock: nextStock,
            updatedBy: authUser.uid,
            updatedAt: serverTimestamp(),
          });
          partSummary = `${quantity} ${part.unit} ${part.name} (${part.partNumber})`.slice(0, 300);
          partCostIdr = Math.max(0, Math.round((part.unitPrice || 0) * quantity));
        }

        await updateDoc(doc(db, 'serviceSchedules', schedule.id), {
          status: nextStatus,
          notes: finalNotes,
          updatedAt: serverTimestamp(),
        });

        if (nextStatus === 'completed') {
          const machine = machines.find((m) => m.id === schedule.machineId);
          const todayStr = new Date().toISOString().slice(0, 10);
          if (machine) {
            const nextDate = new Date();
            nextDate.setDate(nextDate.getDate() + (machine.serviceIntervalDays || 30));
            await updateDoc(doc(db, 'machines', machine.id), {
              lastServiceDate: todayStr,
              nextServiceDate: nextDate.toISOString().slice(0, 10),
              status: 'operational',
              healthScore: Math.max(machine.healthScore, 92),
              updatedAt: serverTimestamp(),
            });
          }

          // Auto-create Machine History entry from Work Order completion
          const autoHistId = `sch_${schedule.id}`;
          const alreadyLogged = historiesRef.current.some((h) => h.id === autoHistId);
          if (!alreadyLogged) {
            let resolvedPhoto = workOrderExtra?.photoDataUrl?.trim() || '';
            if (resolvedPhoto.startsWith('data:image/')) {
              resolvedPhoto = await uploadPhotoToStorage(
                'history-photos',
                schedule.machineId,
                authUser.uid,
                resolvedPhoto
              );
            }

            const mappedCategory: MachineHistoryType =
              schedule.maintenanceType === 'calibration'
                ? 'calibration'
                : schedule.maintenanceType === 'inspection'
                  ? 'inspection'
                  : schedule.maintenanceType === 'overhaul' || workOrderExtra?.consumedPart
                    ? 'parts_replacement'
                    : 'preventive';

            await setDoc(doc(db, 'machineHistories', autoHistId), {
              machineId: schedule.machineId,
              machineCode: schedule.machineCode.slice(0, FIELD_LIMITS.MACHINE_CODE_MAX),
              machineName: schedule.machineName.slice(0, FIELD_LIMITS.NAME_MAX),
              eventDate: todayStr,
              category: mappedCategory,
              title: schedule.title.slice(0, FIELD_LIMITS.TITLE_MAX),
              notes: (finalNotes || `Penyelesaian jadwal servis ${schedule.maintenanceType}.`).slice(
                0,
                FIELD_LIMITS.NOTES_MAX
              ),
              technicianName: (
                workOrderExtra?.technicianName ||
                schedule.assignedTo ||
                userProfileRef.current?.displayName ||
                'Teknisi'
              ).slice(0, 120),
              downtimeMinutes: Math.max(
                0,
                Math.min(100000, Math.round(workOrderExtra?.downtimeMinutes ?? 30))
              ),
              partsUsed: partSummary,
              costIdr: partCostIdr,
              photoDataUrl: resolvedPhoto.slice(0, FIELD_LIMITS.PHOTO_DATA_URL_MAX),
              createdBy: authUser.uid,
              updatedBy: authUser.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        await writeAuditLog(
          'UPDATE_SCHEDULE_STATUS',
          'serviceSchedules',
          schedule.id,
          `Jadwal "${schedule.title}" (${schedule.machineCode}) diubah menjadi ${nextStatus}${partSummary ? ` · Part: ${partSummary}` : ''}`
        );
      } catch (err) {
        reportFirestoreFailure(err, OperationType.UPDATE, `serviceSchedules/${schedule.id}`);
      }
    },
    [authUser, machines, writeAuditLog, reportFirestoreFailure]
  );

  const addSparePart = useCallback(
    async (input: {
      partNumber: string;
      name: string;
      category: string;
      stock: number;
      minStock: number;
      unit: string;
      unitPrice: number;
      location: string;
      compatibleMachines: string[];
    }) => {
      if (!authUser) return;
      setActionError(null);
      const rawPart = formatIdSafe(input.partNumber.toUpperCase()).slice(0, 40);
      const id = rawPart.length >= 2 ? rawPart : `${rawPart}-01`;
      const safeName = input.name.trim().slice(0, 120);
      const safeCategory = (input.category.trim().length >= 2 ? input.category.trim() : 'Umum').slice(0, 60);
      if (safeName.length < 2) {
        setActionError('Nama suku cadang minimal 2 karakter.');
        return;
      }
      try {
        await setDoc(doc(db, 'spareParts', id), {
          partNumber: id,
          name: safeName,
          category: safeCategory,
          stock: Math.max(0, Number(input.stock) || 0),
          minStock: Math.max(0, Number(input.minStock) || 0),
          unit: input.unit.trim().slice(0, 24) || 'pcs',
          unitPrice: Math.max(0, Number(input.unitPrice) || 0),
          location: (input.location.trim() || 'Rak Umum').slice(0, 80),
          compatibleMachines: input.compatibleMachines.slice(0, 20),
          updatedBy: authUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog(
          'ADD_SPARE_PART',
          'spareParts',
          id,
          `Menambahkan SKU suku cadang ${id} (${safeName}) stok awal ${input.stock}`
        );
      } catch (err) {
        reportFirestoreFailure(err, OperationType.CREATE, `spareParts/${id}`);
      }
    },
    [authUser, writeAuditLog, reportFirestoreFailure]
  );

  const adjustSparePartStock = useCallback(
    async (part: SparePart, delta: number) => {
      if (!authUser) return;
      setActionError(null);
      const nextStock = Math.max(0, part.stock + delta);
      try {
        await updateDoc(doc(db, 'spareParts', part.id), {
          stock: nextStock,
          updatedBy: authUser.uid,
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog(
          'ADJUST_PART_STOCK',
          'spareParts',
          part.id,
          `Mutasi stok ${part.partNumber} (${delta >= 0 ? `+${delta}` : delta}) menjadi ${nextStock} ${part.unit}`
        );
      } catch (err) {
        reportFirestoreFailure(err, OperationType.UPDATE, `spareParts/${part.id}`);
      }
    },
    [authUser, writeAuditLog, reportFirestoreFailure]
  );

  const acknowledgeAlert = useCallback(
    async (alertId: string) => {
      if (!userProfile) return;
      setActionError(null);
      try {
        await updateDoc(doc(db, 'alerts', alertId), {
          acknowledged: true,
          acknowledgedBy: userProfile.displayName.slice(0, 120),
          updatedAt: serverTimestamp(),
        });
        await writeAuditLog('ACK_ALERT', 'alerts', alertId, `Mengkonfirmasi penanganan alert ${alertId}`);
      } catch (err) {
        reportFirestoreFailure(err, OperationType.UPDATE, `alerts/${alertId}`);
      }
    },
    [userProfile, writeAuditLog, reportFirestoreFailure]
  );

  const updateUserAccess = useCallback(
    async (targetUid: string, updates: { role?: UserRole; department?: string; isActive?: boolean }) => {
      setActionError(null);
      try {
        const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
        if (updates.role !== undefined) payload.role = updates.role;
        if (updates.department !== undefined) payload.department = updates.department.slice(0, 80);
        if (updates.isActive !== undefined) payload.isActive = updates.isActive;
        await updateDoc(doc(db, 'users', targetUid), payload);
        await writeAuditLog(
          'UPDATE_USER_RBAC',
          'users',
          targetUid,
          `Pembaruan akses akun ${targetUid}: ${JSON.stringify(updates)}`
        );
      } catch (err) {
        reportFirestoreFailure(err, OperationType.UPDATE, `users/${targetUid}`);
      }
    },
    [writeAuditLog, reportFirestoreFailure]
  );

  const addMachineHistory = useCallback(
    async (input: {
      machine: Machine;
      eventDate: string;
      category: MachineHistoryType;
      title: string;
      notes: string;
      technicianName: string;
      downtimeMinutes: number;
      partsUsed?: string;
      costIdr?: number;
      photoDataUrl?: string;
    }) => {
      if (!authUser || !userProfile) return;
      setActionError(null);
      const safeTitle = input.title.trim().slice(0, FIELD_LIMITS.TITLE_MAX);
      const safeNotes = (input.notes.trim() || '-').slice(0, FIELD_LIMITS.NOTES_MAX);
      const safeTech = (input.technicianName.trim() || userProfile.displayName || 'Teknisi').slice(0, 120);
      if (safeTitle.length < 3) {
        setActionError('Judul catatan histori minimal 3 karakter.');
        return;
      }

      try {
        let resolvedPhoto = input.photoDataUrl?.trim() || '';
        if (resolvedPhoto.startsWith('data:image/')) {
          resolvedPhoto = await uploadPhotoToStorage(
            'history-photos',
            input.machine.id,
            authUser.uid,
            resolvedPhoto
          );
        }

        const payload: Record<string, unknown> = {
          machineId: input.machine.id,
          machineCode: input.machine.code.slice(0, FIELD_LIMITS.MACHINE_CODE_MAX),
          machineName: input.machine.name.slice(0, FIELD_LIMITS.NAME_MAX),
          eventDate: input.eventDate.slice(0, 20),
          category: input.category,
          title: safeTitle,
          notes: safeNotes,
          technicianName: safeTech,
          downtimeMinutes: Math.max(0, Math.min(100000, Math.round(Number(input.downtimeMinutes) || 0))),
          partsUsed: (input.partsUsed || '').trim().slice(0, 300),
          costIdr: Math.max(0, Math.min(1000000000, Math.round(Number(input.costIdr) || 0))),
          photoDataUrl: resolvedPhoto.slice(0, FIELD_LIMITS.PHOTO_DATA_URL_MAX),
          createdBy: authUser.uid,
          updatedBy: authUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        const createdRef = await addDoc(collection(db, 'machineHistories'), payload);
        await writeAuditLog(
          'CREATE_MACHINE_HISTORY',
          'machineHistories',
          createdRef.id,
          `Menambah histori ${input.machine.code} (${input.eventDate}): ${safeTitle.slice(0, 120)}`
        );
      } catch (err) {
        reportFirestoreFailure(err, OperationType.CREATE, 'machineHistories');
      }
    },
    [authUser, userProfile, writeAuditLog, reportFirestoreFailure]
  );

  const updateMachineHistory = useCallback(
    async (
      historyId: string,
      machineId: string,
      input: {
        eventDate: string;
        category: MachineHistoryType;
        title: string;
        notes: string;
        technicianName: string;
        downtimeMinutes: number;
        partsUsed?: string;
        costIdr?: number;
        photoDataUrl?: string;
      }
    ) => {
      if (!authUser || !userProfile) return;
      setActionError(null);
      const safeTitle = input.title.trim().slice(0, FIELD_LIMITS.TITLE_MAX);
      const safeNotes = (input.notes.trim() || '-').slice(0, FIELD_LIMITS.NOTES_MAX);
      const safeTech = (input.technicianName.trim() || userProfile.displayName || 'Teknisi').slice(0, 120);
      if (safeTitle.length < 3) {
        setActionError('Judul catatan histori minimal 3 karakter.');
        return;
      }

      try {
        let resolvedPhoto = (input.photoDataUrl ?? '').trim();
        if (resolvedPhoto.startsWith('data:image/')) {
          resolvedPhoto = await uploadPhotoToStorage(
            'history-photos',
            machineId,
            authUser.uid,
            resolvedPhoto
          );
        }

        await updateDoc(doc(db, 'machineHistories', historyId), {
          eventDate: input.eventDate.slice(0, 20),
          category: input.category,
          title: safeTitle,
          notes: safeNotes,
          technicianName: safeTech,
          downtimeMinutes: Math.max(0, Math.min(100000, Math.round(Number(input.downtimeMinutes) || 0))),
          partsUsed: (input.partsUsed || '').trim().slice(0, 300),
          costIdr: Math.max(0, Math.min(1000000000, Math.round(Number(input.costIdr) || 0))),
          photoDataUrl: resolvedPhoto.slice(0, FIELD_LIMITS.PHOTO_DATA_URL_MAX),
          updatedBy: authUser.uid,
          updatedAt: serverTimestamp(),
        });

        await writeAuditLog(
          'UPDATE_MACHINE_HISTORY',
          'machineHistories',
          historyId,
          `Memperbarui histori mesin ${machineId}: ${safeTitle.slice(0, 120)}`
        );
      } catch (err) {
        reportFirestoreFailure(err, OperationType.UPDATE, `machineHistories/${historyId}`);
      }
    },
    [authUser, userProfile, writeAuditLog, reportFirestoreFailure]
  );

  const deleteRecord = useCallback(
    async (
      colName:
        | 'machines'
        | 'damageReports'
        | 'serviceSchedules'
        | 'spareParts'
        | 'alerts'
        | 'machineHistories',
      docId: string
    ) => {
      setActionError(null);
      try {
        await deleteDoc(doc(db, colName, docId));
        await writeAuditLog('DELETE_RECORD', colName, docId, `Menghapus dokumen ${colName}/${docId}`);
      } catch (err) {
        reportFirestoreFailure(err, OperationType.DELETE, `${colName}/${docId}`);
      }
    },
    [writeAuditLog, reportFirestoreFailure]
  );

  return {
    authReady,
    authUser,
    userProfile,
    loadingProfile,
    authError,
    actionError,
    clearActionError,
    dataLoading,
    hasPendingSync,
    machines,
    telemetryLogs,
    hasMoreTelemetry,
    loadingMoreTelemetry,
    loadMoreTelemetry,
    reports,
    decryptedNotes,
    schedules,
    spareParts,
    machineHistories,
    alerts,
    auditLogs,
    teamUsers,
    loginWithGoogle,
    logout,
    seedInitialFacilityData,
    addMachine,
    updateMachinePhoto,
    updateMachineDivision,
    updateMachineStatus,
    recordIoTSnapshot,
    submitDamageReport,
    updateReportStatus,
    updateReportPhoto,
    addServiceSchedule,
    updateScheduleStatus,
    addSparePart,
    adjustSparePartStock,
    acknowledgeAlert,
    updateUserAccess,
    addMachineHistory,
    updateMachineHistory,
    deleteRecord,
  };
}
