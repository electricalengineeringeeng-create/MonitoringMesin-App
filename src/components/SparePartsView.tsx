import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Minus,
  Package,
  PackageCheck,
  Pencil,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  Machine,
  PurchaseRequest,
  PurchaseRequestStatus,
  SparePart,
  UserRole,
} from '../types/cmms';

interface SparePartsViewProps {
  role: UserRole;
  currentUserUid?: string;
  machines: Machine[];
  parts: SparePart[];
  purchaseRequests?: PurchaseRequest[];
  onAddPart: (input: {
    partNumber: string;
    name: string;
    category: string;
    stock: number;
    minStock: number;
    unit: string;
    unitPrice: number;
    location: string;
    compatibleMachines: string[];
  }) => Promise<void>;
  onAdjustStock: (part: SparePart, delta: number) => Promise<void>;
  onUpdatePart: (
    part: SparePart,
    updates: {
      name?: string;
      category?: string;
      stock?: number;
      minStock?: number;
      unit?: string;
      unitPrice?: number;
      location?: string;
      compatibleMachines?: string[];
    }
  ) => Promise<void>;
  onDeletePart: (partId: string) => Promise<void>;
  onCreatePurchaseRequest?: (input: {
    part: SparePart;
    requestedQty: number;
    urgency: 'normal' | 'urgent';
    notes?: string;
  }) => Promise<void>;
  onUpdatePurchaseRequest?: (
    req: PurchaseRequest,
    updates: {
      requestedQty?: number;
      estimatedUnitPrice?: number;
      urgency?: 'normal' | 'urgent';
      notes?: string;
    }
  ) => Promise<void>;
  onUpdatePurchaseRequestStatus?: (
    req: PurchaseRequest,
    nextStatus: PurchaseRequestStatus,
    notes?: string
  ) => Promise<void>;
  onDeletePurchaseRequest?: (id: string) => Promise<void>;
}

const PR_STATUS_META: Record<PurchaseRequestStatus, { label: string; badgeClass: string }> = {
  pending: {
    label: 'Menunggu Persetujuan',
    badgeClass:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800',
  },
  approved: {
    label: 'Disetujui',
    badgeClass:
      'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800',
  },
  ordered: {
    label: 'Sedang Dipesan (PO)',
    badgeClass:
      'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800',
  },
  received: {
    label: 'Diterima (+Stok)',
    badgeClass:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800',
  },
  rejected: {
    label: 'Ditolak',
    badgeClass:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800',
  },
};

export function SparePartsView({
  role,
  currentUserUid = '',
  machines,
  parts,
  purchaseRequests = [],
  onAddPart,
  onAdjustStock,
  onUpdatePart,
  onDeletePart,
  onCreatePurchaseRequest,
  onUpdatePurchaseRequest,
  onUpdatePurchaseRequestStatus,
  onDeletePurchaseRequest,
}: SparePartsViewProps) {
  const [activeSubTab, setActiveSubTab] = useState<'inventory' | 'pr'>('inventory');
  const [search, setSearch] = useState('');
  const [prStatusFilter, setPrStatusFilter] = useState<'all' | PurchaseRequestStatus>('all');
  const [showModal, setShowModal] = useState(false);

  const [partNumber, setPartNumber] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Bearing & Spindle');
  const [stock, setStock] = useState(10);
  const [minStock, setMinStock] = useState(4);
  const [unit, setUnit] = useState('pcs');
  const [unitPrice, setUnitPrice] = useState(350000);
  const [location, setLocation] = useState('Rak A-01');
  const [selectedMachines, setSelectedMachines] = useState<string[]>([]);

  // Edit Spare Part Modal State
  const [editingPart, setEditingPart] = useState<SparePart | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editStock, setEditStock] = useState(0);
  const [editMinStock, setEditMinStock] = useState(0);
  const [editUnit, setEditUnit] = useState('pcs');
  const [editUnitPrice, setEditUnitPrice] = useState(0);
  const [editLocation, setEditLocation] = useState('');
  const [editCompatMachines, setEditCompatMachines] = useState<string[]>([]);
  const [savingEdit, setSavingEdit] = useState(false);

  // Create Purchase Request Modal State
  const [showPrModal, setShowPrModal] = useState(false);
  const [prPartId, setPrPartId] = useState('');
  const [prQty, setPrQty] = useState(5);
  const [prUrgency, setPrUrgency] = useState<'normal' | 'urgent'>('normal');
  const [prNotes, setPrNotes] = useState('');
  const [submittingPr, setSubmittingPr] = useState(false);

  // Edit Purchase Request Modal State
  const [editingPr, setEditingPr] = useState<PurchaseRequest | null>(null);
  const [editPrQty, setEditPrQty] = useState(1);
  const [editPrPrice, setEditPrPrice] = useState(0);
  const [editPrUrgency, setEditPrUrgency] = useState<'normal' | 'urgent'>('normal');
  const [editPrNotes, setEditPrNotes] = useState('');
  const [savingPrEdit, setSavingPrEdit] = useState(false);

  const canManageParts = role === 'admin' || role === 'manager';
  const canAdjustStock =
    role === 'admin' ||
    role === 'manager' ||
    role === 'supervisor' ||
    role === 'technician' ||
    role === 'staff';

  const pendingPrCount = useMemo(
    () => purchaseRequests.filter((r) => r.status === 'pending').length,
    [purchaseRequests]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return parts.filter(
      (p) =>
        !q ||
        p.partNumber.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q)
    );
  }, [parts, search]);

  const filteredPrs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return purchaseRequests.filter((req) => {
      if (prStatusFilter !== 'all' && req.status !== prStatusFilter) return false;
      if (!q) return true;
      return (
        req.partNumber.toLowerCase().includes(q) ||
        req.partName.toLowerCase().includes(q) ||
        req.requestedByName.toLowerCase().includes(q) ||
        (req.notes || '').toLowerCase().includes(q)
      );
    });
  }, [purchaseRequests, prStatusFilter, search]);

  const totalInventoryValue = useMemo(
    () => parts.reduce((acc, p) => acc + p.stock * p.unitPrice, 0),
    [parts]
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!partNumber.trim() || !name.trim()) return;
    await onAddPart({
      partNumber,
      name,
      category,
      stock,
      minStock,
      unit,
      unitPrice,
      location,
      compatibleMachines: selectedMachines,
    });
    setPartNumber('');
    setName('');
    setSelectedMachines([]);
    setShowModal(false);
  };

  const toggleMachineCompat = (code: string) => {
    setSelectedMachines((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const openEditPartModal = (part: SparePart) => {
    setEditingPart(part);
    setEditName(part.name);
    setEditCategory(part.category);
    setEditStock(part.stock);
    setEditMinStock(part.minStock);
    setEditUnit(part.unit);
    setEditUnitPrice(part.unitPrice);
    setEditLocation(part.location);
    setEditCompatMachines(part.compatibleMachines || []);
  };

  const toggleEditCompat = (code: string) => {
    setEditCompatMachines((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const handleSavePartEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPart) return;
    setSavingEdit(true);
    try {
      await onUpdatePart(editingPart, {
        stock: editStock,
        ...(canManageParts
          ? {
              name: editName,
              category: editCategory,
              minStock: editMinStock,
              unit: editUnit,
              unitPrice: editUnitPrice,
              location: editLocation,
              compatibleMachines: editCompatMachines,
            }
          : {}),
      });
      setEditingPart(null);
    } finally {
      setSavingEdit(false);
    }
  };

  const openCreatePrModal = (targetPart?: SparePart) => {
    const part = targetPart || parts[0];
    if (!part) return;
    const isLow = part.stock <= part.minStock;
    const suggested = isLow
      ? Math.max(1, part.minStock * 2 - part.stock)
      : Math.max(1, part.minStock);
    setPrPartId(part.id);
    setPrQty(suggested);
    setPrUrgency(isLow ? 'urgent' : 'normal');
    setPrNotes(
      isLow
        ? `Stok saat ini (${part.stock} ${part.unit}) di bawah minimum (${part.minStock}).`
        : ''
    );
    setShowPrModal(true);
  };

  const handleCreatePr = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onCreatePurchaseRequest) return;
    const part = parts.find((p) => p.id === prPartId) || parts[0];
    if (!part) return;
    setSubmittingPr(true);
    try {
      await onCreatePurchaseRequest({
        part,
        requestedQty: prQty,
        urgency: prUrgency,
        notes: prNotes,
      });
      setShowPrModal(false);
      setActiveSubTab('pr');
    } finally {
      setSubmittingPr(false);
    }
  };

  const openEditPrModal = (req: PurchaseRequest) => {
    setEditingPr(req);
    setEditPrQty(req.requestedQty);
    setEditPrPrice(req.estimatedUnitPrice);
    setEditPrUrgency(req.urgency);
    setEditPrNotes(req.notes || '');
  };

  const handleSavePrEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPr || !onUpdatePurchaseRequest) return;
    setSavingPrEdit(true);
    try {
      await onUpdatePurchaseRequest(editingPr, {
        requestedQty: editPrQty,
        estimatedUnitPrice: editPrPrice,
        urgency: editPrUrgency,
        notes: editPrNotes,
      });
      setEditingPr(null);
    } finally {
      setSavingPrEdit(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight grad-text">
            Manajemen Suku Cadang & Pembelian (PR)
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
            Total {parts.length} jenis komponen · Nilai aset gudang{' '}
            <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
              Rp {totalInventoryValue.toLocaleString('id-ID')}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex items-center p-1 rounded-xl surface-glass border border-slate-200/80 dark:border-slate-800/80">
            <button
              type="button"
              onClick={() => setActiveSubTab('inventory')}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                activeSubTab === 'inventory'
                  ? 'bg-gradient-to-r from-emerald-600 to-cyan-500 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              Stok Gudang ({parts.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('pr')}
              className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
                activeSubTab === 'pr'
                  ? 'bg-gradient-to-r from-indigo-600 to-cyan-500 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <ShoppingCart className="w-3.5 h-3.5" />
              Permintaan Pembelian ({purchaseRequests.length})
              {pendingPrCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-rose-500 text-white text-[10px] font-mono">
                  {pendingPrCount}
                </span>
              )}
            </button>
          </div>

          {activeSubTab === 'inventory' && canManageParts && (
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl grad-btn-primary text-white text-xs font-semibold whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Tambah Suku Cadang
            </button>
          )}

          {activeSubTab === 'pr' && canAdjustStock && onCreatePurchaseRequest && parts.length > 0 && (
            <button
              type="button"
              onClick={() => openCreatePrModal()}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl grad-btn-primary text-white text-xs font-semibold whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Buat Pengajuan Pembelian
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              activeSubTab === 'inventory'
                ? 'Cari part number, nama komponen, atau rak...'
                : 'Cari part number, nama komponen, atau pemohon PR...'
            }
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800/80 surface-glass text-sm"
          />
        </div>

        {activeSubTab === 'pr' && (
          <div className="flex items-center gap-1 p-1 rounded-xl surface-glass border border-slate-200/80 dark:border-slate-800/80 overflow-x-auto no-scrollbar">
            {(['all', 'pending', 'approved', 'ordered', 'received', 'rejected'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setPrStatusFilter(st)}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-medium whitespace-nowrap ${
                  prStatusFilter === st
                    ? 'bg-gradient-to-r from-indigo-500 to-cyan-500 text-white'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {st === 'all' ? 'Semua' : PR_STATUS_META[st].label}
              </button>
            ))}
          </div>
        )}
      </div>

      {activeSubTab === 'inventory' ? (
        filtered.length === 0 ? (
          <div className="p-12 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass text-center">
            <Package className="w-10 h-10 text-indigo-400 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              Data suku cadang belum tersedia.
            </p>
          </div>
        ) : (
          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass overflow-hidden shadow-sm">
            {/* Mobile Card List */}
            <div className="md:hidden divide-y divide-slate-100/80 dark:divide-slate-800/80">
              {filtered.map((part) => {
                const isLow = part.stock <= part.minStock;
                return (
                  <div key={part.id} className="p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                          {part.partNumber} · {part.location}
                        </p>
                        <h3 className="font-medium text-sm text-slate-900 dark:text-white mt-0.5">
                          {part.name}
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {part.category}
                          {part.compatibleMachines.length > 0 &&
                            ` · ${part.compatibleMachines.join(', ')}`}
                        </p>
                      </div>
                      <div className="text-right shrink-0 font-mono tabular-nums">
                        <span
                          className={`text-base font-bold ${
                            isLow
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {part.stock}
                        </span>
                        <p className="text-[11px] text-slate-400">
                          Min {part.minStock} {part.unit}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                        Rp {part.unitPrice.toLocaleString('id-ID')}
                      </span>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {canAdjustStock && (
                          <>
                            <button
                              type="button"
                              disabled={part.stock <= 0}
                              onClick={() => onAdjustStock(part, -1)}
                              aria-label={`Kurangi stok ${part.name}`}
                              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onAdjustStock(part, 1)}
                              aria-label={`Tambah stok ${part.name}`}
                              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                            {onCreatePurchaseRequest && (
                              <button
                                type="button"
                                onClick={() => openCreatePrModal(part)}
                                className="min-h-[40px] px-2.5 inline-flex items-center gap-1 rounded-lg border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 text-xs font-medium text-amber-800 dark:text-amber-200"
                              >
                                <ShoppingCart className="w-3.5 h-3.5" />
                                Ajukan Beli
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditPartModal(part)}
                              aria-label={`Edit ${part.name}`}
                              className="min-h-[40px] px-2.5 inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
                            >
                              <Pencil className="w-3.5 h-3.5 text-indigo-500" />
                              Edit
                            </button>
                          </>
                        )}
                        {role === 'admin' && (
                          <button
                            type="button"
                            onClick={() => onDeletePart(part.id)}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-600"
                            aria-label={`Hapus ${part.name}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200/70 dark:border-slate-800/70 bg-gradient-to-r from-indigo-50/50 via-transparent to-cyan-50/50 dark:from-indigo-950/30 dark:via-transparent dark:to-cyan-950/20 text-xs font-medium text-slate-500 dark:text-slate-400">
                    <th className="py-3.5 px-4">Part Number</th>
                    <th className="py-3.5 px-4">Komponen</th>
                    <th className="py-3.5 px-4">Lokasi</th>
                    <th className="py-3.5 px-4 text-right">Harga Satuan</th>
                    <th className="py-3.5 px-4 text-right">Stok / Min</th>
                    <th className="py-3.5 px-4 text-right">Aksi & Mutasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100/80 dark:divide-slate-800/80 text-sm">
                  {filtered.map((part) => {
                    const isLow = part.stock <= part.minStock;
                    return (
                      <tr key={part.id} className="hover:bg-indigo-50/40 dark:hover:bg-slate-800/40">
                        <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-900 dark:text-white">
                          {part.partNumber}
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-slate-900 dark:text-white">{part.name}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {part.category}
                            {part.compatibleMachines.length > 0 &&
                              ` · Mesin: ${part.compatibleMachines.join(', ')}`}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                          {part.location}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                          Rp {part.unitPrice.toLocaleString('id-ID')}
                        </td>
                        <td className="py-3.5 px-4 text-right font-mono tabular-nums">
                          <span
                            className={`text-sm font-bold ${
                              isLow
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-emerald-600 dark:text-emerald-400'
                            }`}
                          >
                            {part.stock}
                          </span>
                          <span className="text-xs text-slate-400 ml-1">
                            / {part.minStock} {part.unit}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {canAdjustStock && (
                              <>
                                <button
                                  type="button"
                                  disabled={part.stock <= 0}
                                  onClick={() => onAdjustStock(part, -1)}
                                  title="Pakai 1 unit untuk perbaikan"
                                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                                >
                                  <Minus className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onAdjustStock(part, 1)}
                                  title="Tambah 1 unit stok"
                                  className="p-1.5 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                </button>
                                {onCreatePurchaseRequest && (
                                  <button
                                    type="button"
                                    onClick={() => openCreatePrModal(part)}
                                    title="Ajukan permintaan pembelian restock"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-amber-200 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 hover:brightness-95 text-xs font-medium text-amber-800 dark:text-amber-200 whitespace-nowrap"
                                  >
                                    <ShoppingCart className="w-3.5 h-3.5" />
                                    Ajukan Beli
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditPartModal(part)}
                                  title="Edit detail & stok suku cadang"
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200"
                                >
                                  <Pencil className="w-3.5 h-3.5 text-indigo-500" />
                                  Edit
                                </button>
                              </>
                            )}
                            {role === 'admin' && (
                              <button
                                type="button"
                                onClick={() => onDeletePart(part.id)}
                                className="p-1.5 rounded-md text-slate-400 hover:text-red-600"
                                aria-label={`Hapus ${part.name}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : filteredPrs.length === 0 ? (
        <div className="p-12 rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass text-center">
          <ShoppingCart className="w-10 h-10 text-indigo-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            Belum ada Permintaan Pembelian (Purchase Request) suku cadang.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Gunakan tombol "Ajukan Beli" pada stok gudang untuk mengajukan restock suku cadang.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredPrs.map((req) => {
            const stMeta = PR_STATUS_META[req.status] || PR_STATUS_META.pending;
            const totalEst = req.requestedQty * req.estimatedUnitPrice;
            const canEditThis =
              canManageParts || (req.status === 'pending' && req.requestedByUid === currentUserUid);
            return (
              <div
                key={req.id}
                className="rounded-2xl border border-slate-200/80 dark:border-slate-800/80 surface-glass p-4 sm:p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className={`px-2 py-0.5 rounded-md border font-semibold ${stMeta.badgeClass}`}>
                      {stMeta.label}
                    </span>
                    {req.urgency === 'urgent' && (
                      <span className="px-2 py-0.5 rounded-md bg-rose-600 text-white text-[11px] font-semibold">
                        URGENT
                      </span>
                    )}
                    <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                      {req.partNumber}
                    </span>
                  </div>
                  <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white">
                    {req.partName}
                  </h3>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                    <span>Qty: <strong>{req.requestedQty}</strong></span>
                    <span aria-hidden="true">·</span>
                    <span>Harga Satuan: Rp {req.estimatedUnitPrice.toLocaleString('id-ID')}</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-indigo-700 dark:text-indigo-300 font-semibold">
                      Est. Total: Rp {totalEst.toLocaleString('id-ID')}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Pemohon: <strong className="text-slate-700 dark:text-slate-200">{req.requestedByName}</strong>
                    {req.approvedByName && (
                      <> · Diproses oleh <strong className="text-slate-700 dark:text-slate-200">{req.approvedByName}</strong></>
                    )}
                    {req.notes && <> · Catatan: {req.notes}</>}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {canEditThis && onUpdatePurchaseRequest && req.status !== 'received' && (
                    <button
                      type="button"
                      onClick={() => openEditPrModal(req)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Pencil className="w-3.5 h-3.5 text-indigo-500" />
                      Edit
                    </button>
                  )}

                  {canManageParts && onUpdatePurchaseRequestStatus && req.status === 'pending' && (
                    <>
                      <button
                        type="button"
                        onClick={() => onUpdatePurchaseRequestStatus(req, 'approved')}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl grad-btn-emerald text-white text-xs font-semibold"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Setujui
                      </button>
                      <button
                        type="button"
                        onClick={() => onUpdatePurchaseRequestStatus(req, 'rejected')}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-medium hover:bg-rose-50 dark:hover:bg-rose-950/30"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Tolak
                      </button>
                    </>
                  )}

                  {canManageParts && onUpdatePurchaseRequestStatus && req.status === 'approved' && (
                    <button
                      type="button"
                      onClick={() => onUpdatePurchaseRequestStatus(req, 'ordered')}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl grad-btn-primary text-white text-xs font-semibold"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" />
                      Tandai Dipesan (PO)
                    </button>
                  )}

                  {canAdjustStock &&
                    onUpdatePurchaseRequestStatus &&
                    (req.status === 'approved' || req.status === 'ordered') && (
                      <button
                        type="button"
                        onClick={() => onUpdatePurchaseRequestStatus(req, 'received')}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl grad-btn-emerald text-white text-xs font-semibold"
                      >
                        <PackageCheck className="w-3.5 h-3.5" />
                        Barang Diterima (+Stok)
                      </button>
                    )}

                  {canManageParts && onDeletePurchaseRequest && (
                    <button
                      type="button"
                      onClick={() => onDeletePurchaseRequest(req.id)}
                      aria-label={`Hapus PR ${req.partNumber}`}
                      className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}


      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 my-8 shadow-2xl">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                Tambah Stok Suku Cadang
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Part Number
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={40}
                    value={partNumber}
                    onChange={(e) => setPartNumber(e.target.value)}
                    placeholder="SP-BRG-6305"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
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
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Nama Suku Cadang
                </label>
                <input
                  required
                  minLength={2}
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Mis. Bearing Spindle NSK 7014C"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Stok Awal
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={stock}
                    onChange={(e) => setStock(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Stok Min
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={minStock}
                    onChange={(e) => setMinStock(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Satuan
                  </label>
                  <input
                    required
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Lokasi Rak
                  </label>
                  <input
                    required
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Harga Satuan (IDR)
                </label>
                <input
                  type="number"
                  min={0}
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              {machines.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Kompatibel dengan Mesin
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {machines.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleMachineCompat(m.code)}
                        className={`px-2.5 py-1 rounded-md text-xs font-mono border transition-colors ${
                          selectedMachines.includes(m.code)
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {m.code}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl grad-btn-primary text-white text-sm font-semibold"
                >
                  Simpan Suku Cadang
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Edit Spare Part Modal */}
      {editingPart && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 my-8 shadow-2xl">
            <div className="flex items-start justify-between gap-3 mb-5">
              <div>
                <div className="flex items-center gap-2">
                  <Pencil className="w-5 h-5 text-indigo-600" />
                  <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                    Edit Suku Cadang
                  </h3>
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                  Part Number: {editingPart.partNumber} (SKU tetap)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPart(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePartEdit} className="space-y-4">
              {!canManageParts && (
                <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-950/30 text-xs text-amber-800 dark:text-amber-200">
                  Anda dapat memperbarui jumlah <strong>Stok Saat Ini</strong> secara langsung. Nama komponen, rak, harga satuan, dan stok minimum hanya dapat diubah oleh Admin / Manager.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Nama Suku Cadang
                  </label>
                  <input
                    required
                    minLength={2}
                    maxLength={120}
                    disabled={!canManageParts}
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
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
                    disabled={!canManageParts}
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Stok Saat Ini
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    required
                    value={editStock}
                    onChange={(e) => setEditStock(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Stok Min
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={100000}
                    disabled={!canManageParts}
                    value={editMinStock}
                    onChange={(e) => setEditMinStock(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Satuan
                  </label>
                  <input
                    required
                    maxLength={24}
                    disabled={!canManageParts}
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Lokasi Rak
                  </label>
                  <input
                    required
                    maxLength={80}
                    disabled={!canManageParts}
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm disabled:opacity-60"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Harga Satuan (IDR)
                </label>
                <input
                  type="number"
                  min={0}
                  max={1000000000}
                  disabled={!canManageParts}
                  value={editUnitPrice}
                  onChange={(e) => setEditUnitPrice(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono disabled:opacity-60"
                />
              </div>

              {machines.length > 0 && canManageParts && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Kompatibel dengan Mesin
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {machines.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => toggleEditCompat(m.code)}
                        className={`px-2.5 py-1 rounded-md text-xs font-mono border transition-colors ${
                          editCompatMachines.includes(m.code)
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {m.code}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingPart(null)}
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

      {/* Create Purchase Request Modal */}
      {showPrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-5 h-5 text-indigo-600" />
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Ajukan Pembelian Suku Cadang (PR)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPrModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreatePr} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Komponen Suku Cadang
                </label>
                <select
                  required
                  value={prPartId}
                  onChange={(e) => setPrPartId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  {parts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.partNumber} — {p.name} (Stok: {p.stock} {p.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jumlah Pengajuan
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={100000}
                    value={prQty}
                    onChange={(e) => setPrQty(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Urgensi
                  </label>
                  <select
                    value={prUrgency}
                    onChange={(e) => setPrUrgency(e.target.value as 'normal' | 'urgent')}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="normal">Normal</option>
                    <option value="urgent">Urgent (Stok Kritis)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Catatan / Alasan Pengajuan (Opsional)
                </label>
                <textarea
                  maxLength={400}
                  rows={2}
                  value={prNotes}
                  onChange={(e) => setPrNotes(e.target.value)}
                  placeholder="Mis. Untuk persiapan overhaul bulan depan"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPrModal(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={submittingPr}
                  className="px-4 py-2 rounded-xl grad-btn-primary disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {submittingPr ? 'Mengajukan...' : 'Kirim Pengajuan PR'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Purchase Request Modal */}
      {editingPr && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl surface-glass border border-slate-200/80 dark:border-slate-800/80 p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Edit Pengajuan Pembelian
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                  {editingPr.partNumber} · {editingPr.partName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingPr(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSavePrEdit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Jumlah (Qty)
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    max={100000}
                    value={editPrQty}
                    onChange={(e) => setEditPrQty(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Est. Harga Satuan (Rp)
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    max={1000000000}
                    value={editPrPrice}
                    onChange={(e) => setEditPrPrice(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Urgensi
                </label>
                <select
                  value={editPrUrgency}
                  onChange={(e) => setEditPrUrgency(e.target.value as 'normal' | 'urgent')}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                >
                  <option value="normal">Normal</option>
                  <option value="urgent">Urgent</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Catatan
                </label>
                <textarea
                  maxLength={400}
                  rows={2}
                  value={editPrNotes}
                  onChange={(e) => setEditPrNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingPr(null)}
                  className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingPrEdit}
                  className="px-4 py-2 rounded-xl grad-btn-primary disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {savingPrEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

