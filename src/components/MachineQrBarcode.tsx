import { forwardRef } from 'react';
import { QRCodeSVG } from 'qrcode.react';

export const BARCODE_CENTER_LOGO_URL =
  '/assets/aistudio/Screenshot_20261209_102038_Opera_Mini_eeb427e9.jpg';

export function buildMachineQrPayload(machine: {
  id: string;
  code: string;
  barcode: string;
}): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/?machine=${encodeURIComponent(machine.id)}&barcode=${encodeURIComponent(machine.barcode)}&tab=history`;
  }
  return machine.barcode;
}

export function parseMachineQrLookup(rawInput: string): {
  displayCode: string;
  candidates: string[];
} {
  const trimmed = rawInput.trim();
  const candidates: string[] = [];
  if (trimmed) candidates.push(trimmed.toLowerCase());

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.includes('?')) {
    try {
      const parsedUrl = new URL(
        trimmed.startsWith('http') ? trimmed : `https://local.app/${trimmed.replace(/^\/+/, '')}`
      );
      const mId = parsedUrl.searchParams.get('machine');
      const bCode = parsedUrl.searchParams.get('barcode') || parsedUrl.searchParams.get('scan');
      const code = parsedUrl.searchParams.get('code');
      if (bCode) candidates.unshift(bCode.trim().toLowerCase());
      if (mId) candidates.push(mId.trim().toLowerCase());
      if (code) candidates.push(code.trim().toLowerCase());
      return {
        displayCode: bCode || mId || code || trimmed,
        candidates: Array.from(new Set(candidates)),
      };
    } catch {
      // Fall through to plain lookup
    }
  }

  if (trimmed.startsWith('{')) {
    try {
      const obj = JSON.parse(trimmed) as { machineId?: string; barcode?: string; code?: string };
      if (obj.barcode) candidates.unshift(obj.barcode.trim().toLowerCase());
      if (obj.code) candidates.push(obj.code.trim().toLowerCase());
      if (obj.machineId) candidates.push(obj.machineId.trim().toLowerCase());
      return {
        displayCode: obj.barcode || obj.code || obj.machineId || trimmed,
        candidates: Array.from(new Set(candidates)),
      };
    } catch {
      // Ignore malformed JSON
    }
  }

  return { displayCode: trimmed, candidates };
}

interface MachineQrBarcodeProps {
  value: string;
  size?: number;
  logoSize?: number;
  alt?: string;
}

export const MachineQrBarcode = forwardRef<HTMLDivElement, MachineQrBarcodeProps>(
  function MachineQrBarcode(
    { value, size = 200, logoSize = Math.round(size * 0.2), alt = 'Logo Mesin' },
    ref
  ) {
    return (
      <div
        ref={ref}
        className="relative inline-flex items-center justify-center bg-white"
        style={{ width: size, height: size }}
      >
        <QRCodeSVG
          value={value}
          size={size}
          level="Q"
          bgColor="#FFFFFF"
          fgColor="#0F172A"
          imageSettings={{
            src: BARCODE_CENTER_LOGO_URL,
            width: logoSize,
            height: logoSize,
            excavate: true,
          }}
        />
        <div
          className="pointer-events-none absolute inset-0 flex items-center justify-center"
          aria-hidden="true"
        >
          <div
            className="rounded-full bg-white p-0.5 overflow-hidden border border-slate-200 flex items-center justify-center"
            style={{ width: logoSize + 4, height: logoSize + 4 }}
          >
            <img
              src={BARCODE_CENTER_LOGO_URL}
              alt={alt}
              className="w-full h-full object-cover rounded-full"
            />
          </div>
        </div>
      </div>
    );
  }
);

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

export async function downloadMachineBarcodePng(params: {
  containerEl: HTMLDivElement | null;
  barcode: string;
  code: string;
  name: string;
  division?: string;
  historySummary?: string;
}): Promise<void> {
  const { containerEl, barcode, code, name, division, historySummary } = params;
  const svgEl = containerEl?.querySelector('svg');
  if (!svgEl) {
    throw new Error('Elemen QR barcode tidak ditemukan.');
  }

  const width = 560;
  const height = 730;
  const qrSize = 440;
  const qrX = (width - qrSize) / 2;
  const qrY = 74;

  const clonedSvg = svgEl.cloneNode(true) as SVGSVGElement;
  clonedSvg.querySelectorAll('image').forEach((node) => node.remove());
  clonedSvg.setAttribute('width', String(qrSize));
  clonedSvg.setAttribute('height', String(qrSize));

  const svgXml = new XMLSerializer().serializeToString(clonedSvg);
  const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgXml)}`;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas tidak tersedia di browser.');
  }

  // Background card
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 14, width - 28, height - 28);

  // Label header
  ctx.fillStyle = '#4F46E5';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('MONITORINGMESIN · LABEL ASET', width / 2, 48);

  // Draw pure vector QR SVG
  const qrImg = await loadImage(svgDataUrl);
  ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

  // Draw circular centered logo
  const centerX = width / 2;
  const centerY = qrY + qrSize / 2;
  const badgeRadius = 58;
  const logoRadius = 52;

  ctx.save();
  ctx.beginPath();
  ctx.arc(centerX, centerY, badgeRadius, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#E2E8F0';
  ctx.stroke();
  ctx.restore();

  try {
    const logoImg = await loadImage(BARCODE_CENTER_LOGO_URL);
    ctx.save();
    ctx.beginPath();
    ctx.arc(centerX, centerY, logoRadius, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(
      logoImg,
      centerX - logoRadius,
      centerY - logoRadius,
      logoRadius * 2,
      logoRadius * 2
    );
    ctx.restore();
  } catch {
    // Fallback cleanly with QR intact if logo image fails to load
  }

  // Footer machine metadata
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(barcode, width / 2, 565);

  const safeTitle = `${code} · ${name}`;
  ctx.fillStyle = '#334155';
  ctx.font = '600 18px sans-serif';
  ctx.fillText(
    safeTitle.length > 42 ? `${safeTitle.slice(0, 39)}...` : safeTitle,
    width / 2,
    605
  );

  ctx.fillStyle = '#64748B';
  ctx.font = '500 16px sans-serif';
  ctx.fillText(division?.trim() || 'Divisi Umum', width / 2, 638);

  ctx.fillStyle = '#4F46E5';
  ctx.font = '600 14px sans-serif';
  const histLine = historySummary || 'Pindai QR untuk membuka Histori Mesin';
  ctx.fillText(
    histLine.length > 52 ? `${histLine.slice(0, 49)}...` : histLine,
    width / 2,
    672
  );

  const safeFilename = `Barcode-${barcode.replace(/[^a-zA-Z0-9_-]/g, '_')}.png`;

  const triggerDownload = (href: string, revokeAfter: boolean) => {
    const link = document.createElement('a');
    link.href = href;
    link.download = safeFilename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (revokeAfter) {
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    }
  };

  await new Promise<void>((resolve) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          triggerDownload(URL.createObjectURL(blob), true);
        } else {
          triggerDownload(canvas.toDataURL('image/png'), false);
        }
        resolve();
      },
      'image/png',
      1.0
    );
  });
}
