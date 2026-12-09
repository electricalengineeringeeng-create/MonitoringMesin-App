import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  FlipHorizontal2,
  Image as ImageIcon,
  Link2,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
  ZoomIn,
} from 'lucide-react';

type CropAspect = 'original' | '16:9' | '4:3' | '1:1';

interface PhotoEditorModalProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  initialUrl?: string;
  presets?: ReadonlyArray<{ label: string; url: string }>;
  allowUrlInput?: boolean;
  allowRemove?: boolean;
  onClose: () => void;
  onSave: (nextUrl: string) => Promise<void> | void;
}

const ASPECT_OPTIONS: Array<{ id: CropAspect; label: string; ratio: number | null }> = [
  { id: 'original', label: 'Asli', ratio: null },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '1:1', label: '1:1', ratio: 1 },
];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string, useCors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (useCors && !src.startsWith('data:') && !src.startsWith('/')) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal memuat gambar untuk diproses.'));
    img.src = src;
  });
}

export function PhotoEditorModal({
  isOpen,
  title,
  subtitle,
  initialUrl = '',
  presets,
  allowUrlInput = true,
  allowRemove = true,
  onClose,
  onSave,
}: PhotoEditorModalProps) {
  const [sourceUrl, setSourceUrl] = useState(initialUrl);
  const [urlInput, setUrlInput] = useState('');
  const [showUrlBox, setShowUrlBox] = useState(false);

  const [rotation, setRotation] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [panX, setPanX] = useState(0); // -100..100 percentage offset
  const [panY, setPanY] = useState(0);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [aspect, setAspect] = useState<CropAspect>('original');

  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const loadedImgRef = useRef<HTMLImageElement | null>(null);
  const [imgVersion, setImgVersion] = useState(0);
  const [corsTainted, setCorsTainted] = useState(false);

  const dragStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  }>({ active: false, startX: 0, startY: 0, origPanX: 0, origPanY: 0 });

  const resetTransforms = () => {
    setRotation(0);
    setFlipH(false);
    setZoom(1);
    setPanX(0);
    setPanY(0);
    setBrightness(100);
    setContrast(100);
    setAspect('original');
  };

  useEffect(() => {
    if (!isOpen) return;
    setSourceUrl(initialUrl);
    setUrlInput(initialUrl.startsWith('http') ? initialUrl : '');
    setShowUrlBox(false);
    setErrorMsg(null);
    resetTransforms();
  }, [isOpen, initialUrl]);

  // Load current image for live canvas preview
  useEffect(() => {
    if (!isOpen || !sourceUrl) {
      loadedImgRef.current = null;
      setCorsTainted(false);
      return;
    }

    let cancelled = false;
    async function load() {
      setErrorMsg(null);
      try {
        const img = await loadImageElement(sourceUrl, true);
        if (!cancelled) {
          loadedImgRef.current = img;
          setCorsTainted(false);
          setImgVersion((v) => v + 1);
        }
      } catch {
        try {
          const imgNoCors = await loadImageElement(sourceUrl, false);
          if (!cancelled) {
            loadedImgRef.current = imgNoCors;
            setCorsTainted(true);
            setImgVersion((v) => v + 1);
          }
        } catch {
          if (!cancelled) {
            loadedImgRef.current = null;
            setCorsTainted(false);
            setErrorMsg('Gambar tidak dapat dimuat. Pastikan URL atau file gambar valid.');
          }
        }
      }
    }
    void load();
    return () => {
      cancelled = true;
    };
  }, [isOpen, sourceUrl]);

  // Render live canvas preview
  useEffect(() => {
    if (!isOpen) return;
    const canvas = previewCanvasRef.current;
    const img = loadedImgRef.current;
    if (!canvas || !img) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const rotRad = (rotation * Math.PI) / 180;
    const isQuarterTurn = rotation === 90 || rotation === 270;
    const baseW = isQuarterTurn ? img.naturalHeight || img.height : img.naturalWidth || img.width;
    const baseH = isQuarterTurn ? img.naturalWidth || img.width : img.naturalHeight || img.height;

    const safeBaseW = Math.max(1, baseW);
    const safeBaseH = Math.max(1, baseH);

    const aspectOpt = ASPECT_OPTIONS.find((a) => a.id === aspect);
    const targetRatio = aspectOpt?.ratio ?? safeBaseW / safeBaseH;

    const maxPreviewW = 720;
    const outW = maxPreviewW;
    const outH = Math.max(180, Math.round(outW / targetRatio));
    canvas.width = outW;
    canvas.height = outH;

    ctx.clearRect(0, 0, outW, outH);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, outW, outH);

    const coverScale = Math.max(outW / safeBaseW, outH / safeBaseH) * zoom;
    const offsetX = (panX / 100) * (outW * 0.45);
    const offsetY = (panY / 100) * (outH * 0.45);

    ctx.save();
    ctx.translate(outW / 2 + offsetX, outH / 2 + offsetY);
    ctx.rotate(rotRad);
    ctx.scale(flipH ? -coverScale : coverScale, coverScale);
    if ('filter' in ctx) {
      ctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
    }
    const drawW = img.naturalWidth || img.width;
    const drawH = img.naturalHeight || img.height;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();
  }, [isOpen, imgVersion, rotation, flipH, zoom, panX, panY, brightness, contrast, aspect]);

  if (!isOpen) return null;

  const isEdited =
    rotation !== 0 ||
    flipH ||
    zoom !== 1 ||
    panX !== 0 ||
    panY !== 0 ||
    brightness !== 100 ||
    contrast !== 100 ||
    aspect !== 'original';

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setSourceUrl(dataUrl);
      resetTransforms();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membaca file.');
    }
  };

  const handleApplyUrl = () => {
    const clean = urlInput.trim();
    if (!clean) return;
    if (!clean.startsWith('https://') && !clean.startsWith('http://') && !clean.startsWith('/')) {
      setErrorMsg('URL harus diawali https://, http://, atau path aset /...');
      return;
    }
    setErrorMsg(null);
    setSourceUrl(clean);
    resetTransforms();
    setShowUrlBox(false);
  };

  const exportCanvasToCompressedDataUrl = (): string => {
    const img = loadedImgRef.current;
    if (!img) throw new Error('Gambar belum siap disimpan.');

    const rotRad = (rotation * Math.PI) / 180;
    const isQuarterTurn = rotation === 90 || rotation === 270;
    const baseW = Math.max(1, isQuarterTurn ? img.naturalHeight || img.height : img.naturalWidth || img.width);
    const baseH = Math.max(1, isQuarterTurn ? img.naturalWidth || img.width : img.naturalHeight || img.height);
    const aspectOpt = ASPECT_OPTIONS.find((a) => a.id === aspect);
    const targetRatio = aspectOpt?.ratio ?? baseW / baseH;

    const exportW = Math.min(840, Math.max(480, baseW));
    const exportH = Math.max(200, Math.round(exportW / targetRatio));

    const offscreen = document.createElement('canvas');
    offscreen.width = exportW;
    offscreen.height = exportH;
    const ctx = offscreen.getContext('2d');
    if (!ctx) throw new Error('Canvas tidak tersedia di browser ini.');

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, exportW, exportH);

    const coverScale = Math.max(exportW / baseW, exportH / baseH) * zoom;
    const offsetX = (panX / 100) * (exportW * 0.45);
    const offsetY = (panY / 100) * (exportH * 0.45);

    ctx.save();
    ctx.translate(exportW / 2 + offsetX, exportH / 2 + offsetY);
    ctx.rotate(rotRad);
    ctx.scale(flipH ? -coverScale : coverScale, coverScale);
    if ('filter' in ctx) {
      ctx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
    }
    const drawW = img.naturalWidth || img.width;
    const drawH = img.naturalHeight || img.height;
    ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    let out = offscreen.toDataURL('image/jpeg', 0.72);
    if (out.length > 265000) {
      out = offscreen.toDataURL('image/jpeg', 0.52);
    }
    if (out.length > 265000) {
      out = offscreen.toDataURL('image/jpeg', 0.36);
    }
    return out.slice(0, 275000);
  };

  const handleSaveClick = async () => {
    setErrorMsg(null);
    setSaving(true);
    try {
      if (!sourceUrl) {
        await onSave('');
        onClose();
        return;
      }

      const isLocalOrRemoteUrl =
        sourceUrl.startsWith('/src/') || sourceUrl.startsWith('http://') || sourceUrl.startsWith('https://');

      if (!isEdited && isLocalOrRemoteUrl) {
        await onSave(sourceUrl);
        onClose();
        return;
      }

      if (corsTainted) {
        if (!isEdited) {
          await onSave(sourceUrl);
          onClose();
          return;
        }
        setErrorMsg(
          'Server gambar URL ini membatasi crop/putar langsung. Klik Reset Edit untuk menyimpan URL asli, atau unggah gambar dari perangkat untuk mengedit.'
        );
        return;
      }

      const finalDataUrl = exportCanvasToCompressedDataUrl();
      await onSave(finalDataUrl);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menyimpan perubahan foto.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveClick = async () => {
    setErrorMsg(null);
    setSaving(true);
    try {
      await onSave('');
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus foto.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <div className="w-full max-w-2xl rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-6 my-auto max-h-[94vh] overflow-y-auto space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <ImageIcon className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span>{title}</span>
            </h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup editor foto"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Source Action Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            className="min-h-[40px] inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Pilih Galeri / File</span>
          </button>

          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            className="min-h-[40px] inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Ambil Kamera</span>
          </button>

          {allowUrlInput && (
            <button
              type="button"
              onClick={() => setShowUrlBox((v) => !v)}
              className="min-h-[40px] inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Pakai URL</span>
            </button>
          )}

          <input
            ref={galleryInputRef}
            type="file"
            accept="image/*"
            onChange={handleFilePicked}
            className="hidden"
          />
          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handleFilePicked}
            className="hidden"
          />
        </div>

        {showUrlBox && allowUrlInput && (
          <div className="flex flex-col sm:flex-row gap-2 p-3 rounded-lg bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
            <input
              type="url"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://contoh.com/foto-mesin.jpg"
              className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
            />
            <button
              type="button"
              onClick={handleApplyUrl}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-slate-900 dark:bg-indigo-600 text-white text-xs font-medium whitespace-nowrap"
            >
              Terapkan URL
            </button>
          </div>
        )}

        {/* Canvas Preview Area */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 overflow-hidden">
          {sourceUrl ? (
            <div
              className="relative flex items-center justify-center min-h-[220px] max-h-[340px] touch-none select-none cursor-grab active:cursor-grabbing"
              onPointerDown={(e) => {
                dragStateRef.current = {
                  active: true,
                  startX: e.clientX,
                  startY: e.clientY,
                  origPanX: panX,
                  origPanY: panY,
                };
              }}
              onPointerMove={(e) => {
                if (!dragStateRef.current.active) return;
                const dx = e.clientX - dragStateRef.current.startX;
                const dy = e.clientY - dragStateRef.current.startY;
                setPanX(Math.max(-100, Math.min(100, Math.round(dragStateRef.current.origPanX + dx * 0.35))));
                setPanY(Math.max(-100, Math.min(100, Math.round(dragStateRef.current.origPanY + dy * 0.35))));
              }}
              onPointerUp={() => {
                dragStateRef.current.active = false;
              }}
              onPointerLeave={() => {
                dragStateRef.current.active = false;
              }}
            >
              <canvas
                ref={previewCanvasRef}
                className="max-w-full max-h-[320px] w-auto h-auto object-contain"
              />
              <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-slate-950/75 text-[10px] font-mono text-slate-300 pointer-events-none">
                Geser untuk atur posisi · {aspect === 'original' ? 'Rasio Asli' : `Crop ${aspect}`}
              </span>
            </div>
          ) : (
            <div className="min-h-[200px] flex flex-col items-center justify-center text-slate-400 p-6 text-center">
              <ImageIcon className="w-10 h-10 mb-2 text-slate-600" />
              <p className="text-xs font-medium text-slate-300">Belum ada foto terpilih</p>
              <p className="text-[11px] text-slate-500 mt-1">
                Pilih foto dari galeri, kamera, preset, atau URL di atas.
              </p>
            </div>
          )}
        </div>

        {/* Editing Controls */}
        {sourceUrl && (
          <div className="space-y-3 p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 270) % 360)}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Putar -90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>Putar +90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => setFlipH((f) => !f)}
                  className={`min-h-[36px] inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors ${
                    flipH
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  <FlipHorizontal2 className="w-3.5 h-3.5" />
                  <span>Balik</span>
                </button>
              </div>

              <div className="flex items-center gap-1 p-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
                {ASPECT_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAspect(opt.id)}
                    className={`px-2 py-1 rounded text-[11px] font-medium transition-colors ${
                      aspect === opt.id
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <label className="block text-xs">
                <span className="flex items-center justify-between text-slate-600 dark:text-slate-300 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <ZoomIn className="w-3.5 h-3.5" />
                    Zoom
                  </span>
                  <span className="font-mono">{zoom.toFixed(1)}x</span>
                </span>
                <input
                  type="range"
                  min={1}
                  max={2.5}
                  step={0.1}
                  value={zoom}
                  onChange={(e) => setZoom(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </label>

              <label className="block text-xs">
                <span className="flex items-center justify-between text-slate-600 dark:text-slate-300 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Kecerahan
                  </span>
                  <span className="font-mono">{brightness}%</span>
                </span>
                <input
                  type="range"
                  min={60}
                  max={150}
                  step={5}
                  value={brightness}
                  onChange={(e) => setBrightness(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </label>

              <label className="block text-xs">
                <span className="flex items-center justify-between text-slate-600 dark:text-slate-300 mb-1">
                  <span>Kontras</span>
                  <span className="font-mono">{contrast}%</span>
                </span>
                <input
                  type="range"
                  min={60}
                  max={150}
                  step={5}
                  value={contrast}
                  onChange={(e) => setContrast(Number(e.target.value))}
                  className="w-full accent-indigo-600"
                />
              </label>
            </div>

            {isEdited && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={resetTransforms}
                  className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                >
                  Reset Editan Gambar
                </button>
              </div>
            )}
          </div>
        )}

        {/* Preset Gallery (for Machines) */}
        {presets && presets.length > 0 && (
          <div>
            <p className="text-xs font-medium text-slate-600 dark:text-slate-300 mb-2">
              Atau Pilih Foto Galeri Mesin Pabrik:
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {presets.map((preset) => (
                <button
                  key={preset.url}
                  type="button"
                  onClick={() => {
                    setSourceUrl(preset.url);
                    resetTransforms();
                  }}
                  className={`group relative rounded-lg overflow-hidden border text-left transition-all ${
                    sourceUrl === preset.url
                      ? 'border-indigo-600 ring-2 ring-indigo-500/30'
                      : 'border-slate-200 dark:border-slate-700 hover:border-indigo-400'
                  }`}
                >
                  <img
                    src={preset.url}
                    alt={preset.label}
                    className="w-full h-14 object-cover"
                  />
                  <span className="block px-2 py-1 text-[11px] font-medium bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 truncate">
                    {preset.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300">
            {errorMsg}
          </div>
        )}

        {/* Footer */}
        <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div>
            {allowRemove && sourceUrl && (
              <button
                type="button"
                disabled={saving}
                onClick={handleRemoveClick}
                className="w-full sm:w-auto min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Hapus Foto</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={handleSaveClick}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs sm:text-sm font-medium"
            >
              <Check className="w-4 h-4" />
              <span>{saving ? 'Menyimpan...' : 'Simpan Foto'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
