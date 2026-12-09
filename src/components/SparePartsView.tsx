import { useMemo, useState } from 'react';
import { Minus, Package, Plus, Search, Trash2, X } from 'lucide-react';
import type { Machine, SparePart, UserRole } from '../types/cmms';

interface SparePartsViewProps {
  role: UserRole;
  machines: Machine[];
  parts: SparePart[];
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
  onDeletePart: (partId: string) => Promise<void>;
}

export function SparePartsView({
  role,
  machines,
  parts,
  onAddPart,
  onAdjustStock,
  onDeletePart,
}: SparePartsViewProps) {
  const [search, setSearch] = useState('');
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

  const canManageParts = role === 'admin' || role === 'manager';
  const canAdjustStock =
    role === 'admin' ||
    role === 'manager' ||
    role === 'supervisor' ||
    role === 'technician' ||
    role === 'staff';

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

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold tracking-tight grad-text">
            Manajemen Suku Cadang (Spare Parts)
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-0.5">
            Total {parts.length} jenis komponen · Nilai aset gudang{' '}
            <span className="font-mono font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">
              Rp {totalInventoryValue.toLocaleString('id-ID')}
            </span>
          </p>
        </div>

        {canManageParts && (
          <button
            type="button"
            onClick={() => setShowModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl grad-btn-primary text-white text-xs font-semibold"
          >
            <Plus className="w-4 h-4" />
            Tambah Suku Cadang
          </button>
        )}
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari part number, nama komponen, atau rak..."
          className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200/80 dark:border-slate-800/80 surface-glass text-sm"
        />
      </div>

      {filtered.length === 0 ? (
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

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="font-mono text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                      Rp {part.unitPrice.toLocaleString('id-ID')}
                    </span>

                    <div className="flex items-center gap-2">
                      {canAdjustStock && (
                        <>
                          <button
                            type="button"
                            disabled={part.stock <= 0}
                            onClick={() => onAdjustStock(part, -1)}
                            aria-label={`Kurangi stok ${part.name}`}
                            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                          >
                            <Minus className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onAdjustStock(part, 1)}
                            aria-label={`Tambah stok ${part.name}`}
                            className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Plus className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      {role === 'admin' && (
                        <button
                          type="button"
                          onClick={() => onDeletePart(part.id)}
                          className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-red-600"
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
                  <th className="py-3.5 px-4 text-right">Mutasi Cepat</th>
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
    </div>
  );
}
