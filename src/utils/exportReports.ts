import {
  HISTORY_TYPE_META,
  type DamageReport,
  type Machine,
  type MachineHistoryEntry,
  type ServiceSchedule,
  type SparePart,
  type TelemetryLog,
} from '../types/cmms';
import { BARCODE_CENTER_LOGO_URL } from '../components/MachineQrBarcode';

function toDateSafe(ts: unknown): Date | null {
  if (!ts) return null;
  if (ts instanceof Date) return ts;
  if (typeof ts === 'object' && 'toDate' in ts && typeof (ts as { toDate: () => Date }).toDate === 'function') {
    return (ts as { toDate: () => Date }).toDate();
  }
  if (typeof ts === 'object' && 'seconds' in ts && typeof (ts as { seconds: number }).seconds === 'number') {
    return new Date((ts as { seconds: number }).seconds * 1000);
  }
  return null;
}

export function computeMttrMtbfMetrics(machines: Machine[], reports: DamageReport[]) {
  const resolvedList = reports.filter((r) => r.status === 'resolved' || r.status === 'closed');
  const durationsMin: number[] = [];

  resolvedList.forEach((r) => {
    if (typeof r.repairMinutes === 'number' && r.repairMinutes > 0) {
      durationsMin.push(r.repairMinutes);
    } else {
      const start = toDateSafe(r.createdAt);
      const end = toDateSafe(r.updatedAt);
      if (start && end && end.getTime() > start.getTime()) {
        const mins = Math.max(5, Math.round((end.getTime() - start.getTime()) / 60000));
        durationsMin.push(Math.min(10080, mins));
      }
    }
  });

  const mttrMinutes =
    durationsMin.length > 0
      ? Math.round(durationsMin.reduce((a, b) => a + b, 0) / durationsMin.length)
      : 0;

  // Monthly operating window estimation: active machines × 720h
  const fleetHours = Math.max(1, machines.length) * 720;
  const totalDowntimeHours = durationsMin.reduce((a, b) => a + b, 0) / 60;
  const operatingHours = Math.max(0, fleetHours - totalDowntimeHours);
  const mtbfHours =
    reports.length > 0 ? Math.round(operatingHours / reports.length) : fleetHours;

  return {
    mttrMinutes,
    mtbfHours,
    resolvedCount: resolvedList.length,
    measuredRepairs: durationsMin.length,
  };
}

export function computeOeeMetrics(
  machines: Machine[],
  histories: MachineHistoryEntry[],
  reports: DamageReport[]
) {
  const histIds = new Set(histories.map((h) => h.id));
  const historyDowntime = histories.reduce((sum, h) => sum + (h.downtimeMinutes || 0), 0);
  const unloggedReportDowntime = reports
    .filter((r) => !histIds.has(`rep_${r.id}`))
    .reduce((sum, r) => sum + (typeof r.repairMinutes === 'number' ? r.repairMinutes : 0), 0);
  const totalDowntimeMinutes = historyDowntime + unloggedReportDowntime;
  const totalMaintenanceCostIdr = histories.reduce((sum, h) => sum + (h.costIdr || 0), 0);

  if (machines.length === 0) {
    return {
      oeePercent: 0,
      availabilityPercent: 0,
      performancePercent: 0,
      qualityPercent: 0,
      totalDowntimeMinutes,
      totalMaintenanceCostIdr,
    };
  }

  const plannedMinutes = machines.length * 30 * 24 * 60;
  const availabilityPercent = Math.max(
    0,
    Math.min(100, Math.round(((plannedMinutes - totalDowntimeMinutes) / plannedMinutes) * 100))
  );

  const performancePercent = Math.round(
    machines.reduce((sum, m) => {
      if (m.status === 'maintenance') return sum + 40;
      if (m.status === 'critical') return sum + 68;
      if (m.status === 'warning') return sum + 86;
      return sum + Math.max(85, Math.min(100, m.healthScore));
    }, 0) / machines.length
  );

  const severeIssues =
    reports.filter((r) => r.severity === 'critical' || r.severity === 'high').length * 3 +
    machines.filter((m) => m.status === 'critical').length * 5;
  const qualityPercent = Math.max(
    55,
    Math.min(100, 100 - Math.round(severeIssues / Math.max(1, machines.length)))
  );

  const oeePercent = Math.round(
    (availabilityPercent / 100) * (performancePercent / 100) * (qualityPercent / 100) * 100
  );

  return {
    oeePercent,
    availabilityPercent,
    performancePercent,
    qualityPercent,
    totalDowntimeMinutes,
    totalMaintenanceCostIdr,
  };
}

export async function exportAnalyticsAndDamageToPDF(
  machines: Machine[],
  telemetryLogs: TelemetryLog[],
  reports: DamageReport[],
  schedules: ServiceSchedule[],
  parts: SparePart[],
  decryptedNotes: Record<string, string>
): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const nowStr = new Date().toLocaleString('id-ID');
  const today = new Date().toISOString().slice(0, 10);

  const operationalCount = machines.filter((m) => m.status === 'operational').length;
  const warningCount = machines.filter((m) => m.status === 'warning').length;
  const criticalCount = machines.filter((m) => m.status === 'critical').length;
  const maintenanceCount = machines.filter((m) => m.status === 'maintenance').length;

  const avgHealth =
    machines.length > 0
      ? (machines.reduce((acc, m) => acc + m.healthScore, 0) / machines.length).toFixed(1)
      : '0.0';
  const avgTemp =
    machines.length > 0
      ? (machines.reduce((acc, m) => acc + m.temperature, 0) / machines.length).toFixed(1)
      : '0.0';
  const avgVib =
    machines.length > 0
      ? (machines.reduce((acc, m) => acc + m.vibration, 0) / machines.length).toFixed(2)
      : '0.00';
  const totalPowerKw = machines.reduce((acc, m) => acc + m.powerKw, 0).toFixed(1);

  const openReports = reports.filter((r) => r.status === 'open').length;
  const inProgressReports = reports.filter((r) => r.status === 'in_progress').length;
  const resolvedReports = reports.filter(
    (r) => r.status === 'resolved' || r.status === 'closed'
  ).length;
  const criticalReports = reports.filter((r) => r.severity === 'critical').length;

  const overdueSchedules = schedules.filter(
    (s) => s.status !== 'completed' && (s.dueDate < today || s.status === 'overdue')
  ).length;
  const lowStockParts = parts.filter((p) => p.stock <= p.minStock).length;
  const reliability = computeMttrMtbfMetrics(machines, reports);

  const divisionMap = new Map<string, Machine[]>();
  machines.forEach((m) => {
    const divName = m.division?.trim() || 'Divisi Umum';
    const arr = divisionMap.get(divName) || [];
    arr.push(m);
    divisionMap.set(divName, arr);
  });

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 297, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(16);
  doc.text('MonitoringMesin — Ringkasan Analitik per Divisi & Laporan Kerusakan', 14, 12);
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Dicetak: ${nowStr} | Divisi: ${divisionMap.size} | MTTR: ${reliability.mttrMinutes} mnt | MTBF: ${reliability.mtbfHours} jam | Sampel Telemetry: ${telemetryLogs.length} log`,
    14,
    20
  );

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(12);
  doc.text('1. Ringkasan Analitik Operasional, Reliabilitas (MTTR/MTBF) & Sensor IoT', 14, 35);

  autoTable(doc, {
    startY: 38,
    head: [['Metrik Analitik', 'Nilai', 'Metrik Kerusakan & Reliabilitas', 'Nilai']],
    body: [
      [
        'Total Mesin Terpantau',
        `${machines.length} unit (${operationalCount} Operasional, ${warningCount} Peringatan, ${criticalCount} Kritis, ${maintenanceCount} Perawatan)`,
        'Total Laporan Kerusakan',
        `${reports.length} laporan (${criticalReports} Kritis)`,
      ],
      [
        'Rata-Rata Health Score',
        `${avgHealth}%`,
        'Status Penanganan Kerusakan',
        `${openReports} Terbuka · ${inProgressReports} Diproses · ${resolvedReports} Selesai`,
      ],
      [
        'Rata-Rata Suhu & Vibrasi',
        `${avgTemp} °C · ${avgVib} mm/s`,
        'MTTR & MTBF Armada',
        `MTTR ${reliability.mttrMinutes} menit · MTBF ${reliability.mtbfHours} jam`,
      ],
      [
        'Total Beban Daya Terukur',
        `${totalPowerKw} kW`,
        'Servis Terlambat & Stok Menipis',
        `${overdueSchedules} jadwal terlambat · ${lowStockParts} part di bawah min`,
      ],
    ],
    styles: { fontSize: 8.5, cellPadding: 3 },
    headStyles: { fillColor: [79, 70, 229] },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 55 },
      1: { cellWidth: 85 },
      2: { fontStyle: 'bold', cellWidth: 55 },
      3: { cellWidth: 74 },
    },
  });

  const afterSummaryY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 82;
  doc.setFontSize(12);
  doc.text('2. Pengelompokan Performa Mesin per Divisi', 14, afterSummaryY + 10);

  autoTable(doc, {
    startY: afterSummaryY + 13,
    head: [['Nama Divisi', 'Jumlah Unit', 'Operasional', 'Peringatan/Kritis', 'Rata-Rata Health', 'Rata-Rata Suhu', 'Total Daya (kW)']],
    body:
      divisionMap.size > 0
        ? Array.from(divisionMap.entries()).map(([divName, list]) => {
            const op = list.filter((m) => m.status === 'operational').length;
            const issue = list.filter((m) => m.status === 'warning' || m.status === 'critical').length;
            const health = (list.reduce((a, b) => a + b.healthScore, 0) / list.length).toFixed(1);
            const temp = (list.reduce((a, b) => a + b.temperature, 0) / list.length).toFixed(1);
            const kw = list.reduce((a, b) => a + b.powerKw, 0).toFixed(1);
            return [divName, `${list.length} unit`, `${op}`, `${issue}`, `${health}%`, `${temp} °C`, `${kw} kW`];
          })
        : [['-', '0', '-', '-', '-', '-', '-']],
    styles: { fontSize: 8.5 },
    headStyles: { fillColor: [15, 118, 110] },
  });

  const afterDivY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 130;
  doc.setFontSize(12);
  doc.text('3. Analitik Kondisi & Telemetry per Mesin', 14, afterDivY + 10);

  autoTable(doc, {
    startY: afterDivY + 13,
    head: [
      [
        'Kode',
        'Divisi',
        'Nama Mesin',
        'Lokasi',
        'Status',
        'Health',
        'Suhu (°C)',
        'Vibrasi (mm/s)',
        'Daya (kW)',
        'Servis Berikutnya',
      ],
    ],
    body:
      machines.length > 0
        ? machines.map((m) => [
            m.code,
            m.division?.trim() || 'Divisi Umum',
            m.name,
            m.location,
            m.status.toUpperCase(),
            `${m.healthScore}%`,
            m.temperature.toFixed(1),
            m.vibration.toFixed(2),
            m.powerKw.toFixed(1),
            m.nextServiceDate,
          ])
        : [['-', '-', 'Belum ada data mesin terdaftar', '-', '-', '-', '-', '-', '-', '-']],
    styles: { fontSize: 8 },
    headStyles: { fillColor: [30, 41, 59] },
  });

  doc.addPage();
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text('4. Daftar Laporan Kerusakan & Catatan Teknis (E2EE Terdekripsi)', 14, 16);

  autoTable(doc, {
    startY: 20,
    head: [
      [
        'Kode & Mesin',
        'Judul Kerusakan',
        'Severity / Status',
        'Pelapor / PIC',
        'Catatan Teknis (Decrypted)',
        'Suku Cadang & Resolusi',
      ],
    ],
    body:
      reports.length > 0
        ? reports.map((r) => [
            `${r.machineCode}\n${r.machineName}`,
            r.title,
            `${r.severity.toUpperCase()}\n${r.status.toUpperCase()}${r.repairMinutes ? ` (${r.repairMinutes} mnt)` : ''}`,
            `${r.reporterName}\nPIC: ${r.assignedTo || '-'}`,
            decryptedNotes[r.id] || '[Terenkripsi]',
            `${r.partsUsedSummary ? `Part: ${r.partsUsedSummary}\n` : ''}${r.resolutionNote || '-'}`,
          ])
        : [['-', 'Belum ada laporan kerusakan tercatat', '-', '-', '-', '-']],
    styles: { fontSize: 8, overflow: 'linebreak' },
    headStyles: { fillColor: [185, 28, 28] },
    columnStyles: {
      0: { cellWidth: 38 },
      1: { cellWidth: 42 },
      2: { cellWidth: 34 },
      3: { cellWidth: 34 },
      4: { cellWidth: 70 },
      5: { cellWidth: 51 },
    },
  });

  const reportsWithDataUrlPhotos = reports.filter(
    (r) => Boolean(r.photoDataUrl) && r.photoDataUrl?.startsWith('data:image/')
  );
  if (reportsWithDataUrlPhotos.length > 0) {
    doc.addPage();
    doc.setFontSize(12);
    doc.text('5. Lampiran Foto Bukti Kerusakan Lapangan', 14, 16);

    let cursorX = 14;
    let cursorY = 24;
    reportsWithDataUrlPhotos.slice(0, 6).forEach((rep, idx) => {
      if (!rep.photoDataUrl) return;
      try {
        doc.setFontSize(8.5);
        doc.setTextColor(30, 41, 59);
        doc.text(`${idx + 1}. ${rep.machineCode} — ${rep.title.slice(0, 48)}`, cursorX, cursorY);
        doc.addImage(rep.photoDataUrl, 'JPEG', cursorX, cursorY + 3, 82, 54);
      } catch {
        // Ignore invalid image formats during PDF embedding
      }
      cursorX += 92;
      if (cursorX > 220) {
        cursorX = 14;
        cursorY += 72;
      }
    });
  }

  doc.save(`MonitoringMesin-Analitik-Kerusakan-${today}.pdf`);
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

export async function exportBatchBarcodesToPDF(
  machines: Machine[],
  containerMap: Record<string, HTMLDivElement | null>,
  divisionLabel = 'Semua Divisi',
  histories: MachineHistoryEntry[] = []
): Promise<void> {
  if (machines.length === 0) return;

  const histCountMap = new Map<string, number>();
  histories.forEach((h) => {
    histCountMap.set(h.machineId, (histCountMap.get(h.machineId) || 0) + 1);
  });

  const { default: jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const today = new Date().toISOString().slice(0, 10);

  let logoImg: HTMLImageElement | null = null;
  try {
    logoImg = await loadImg(BARCODE_CENTER_LOGO_URL);
  } catch {
    logoImg = null;
  }

  // A4 portrait: 210 x 297 mm; 2 cols x 3 rows = 6 labels per page
  const colPositions = [15, 110];
  const rowPositions = [24, 112, 200];
  const cardW = 85;
  const cardH = 82;

  const drawPageHeader = () => {
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(`MonitoringMesin — Cetak Massal Label QR/Barcode (${divisionLabel})`, 15, 13);
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`Dicetak: ${new Date().toLocaleString('id-ID')} · Total ${machines.length} unit`, 15, 18.5);
  };

  drawPageHeader();

  for (let i = 0; i < machines.length; i++) {
    const pageSlot = i % 6;
    if (i > 0 && pageSlot === 0) {
      doc.addPage();
      drawPageHeader();
    }

    const col = pageSlot % 2;
    const row = Math.floor(pageSlot / 2);
    const x = colPositions[col];
    const y = rowPositions[row];

    const m = machines[i];
    const container = containerMap[m.id];
    const svgEl = container?.querySelector('svg');

    if (svgEl) {
      const width = 460;
      const height = 445;
      const qrSize = 310;
      const qrX = (width - qrSize) / 2;
      const qrY = 48;

      const cloned = svgEl.cloneNode(true) as SVGSVGElement;
      cloned.querySelectorAll('image').forEach((n) => n.remove());
      cloned.setAttribute('width', String(qrSize));
      cloned.setAttribute('height', String(qrSize));

      const xml = new XMLSerializer().serializeToString(cloned);
      const svgUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 3;
        ctx.strokeRect(8, 8, width - 16, height - 16);

        ctx.fillStyle = '#4F46E5';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('MONITORINGMESIN · ASET MESIN', width / 2, 32);

        const qrImg = await loadImg(svgUrl);
        ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

        const cx = width / 2;
        const cy = qrY + qrSize / 2;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, 42, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#E2E8F0';
        ctx.stroke();
        ctx.restore();

        if (logoImg) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, 37, 0, Math.PI * 2);
          ctx.clip();
          ctx.drawImage(logoImg, cx - 37, cy - 37, 74, 74);
          ctx.restore();
        }

        ctx.fillStyle = '#0F172A';
        ctx.font = 'bold 21px monospace';
        ctx.fillText(m.barcode, width / 2, 390);

        const subtitle = `${m.code} · ${m.name}`;
        ctx.fillStyle = '#334155';
        ctx.font = '600 14px sans-serif';
        ctx.fillText(subtitle.length > 36 ? `${subtitle.slice(0, 33)}...` : subtitle, width / 2, 414);

        ctx.fillStyle = '#64748B';
        ctx.font = '500 12px sans-serif';
        const histCount = histCountMap.get(m.id) || 0;
        ctx.fillText(
          `${m.division?.trim() || 'Divisi Umum'} · ${histCount} Histori · Servis ${m.lastServiceDate}`,
          width / 2,
          432
        );

        doc.addImage(canvas.toDataURL('image/png'), 'PNG', x, y, cardW, cardH);
      }
    }
  }

  doc.save(`MonitoringMesin-Batch-Barcode-${today}.pdf`);
}

export async function exportFullReportToExcel(
  machines: Machine[],
  reports: DamageReport[],
  schedules: ServiceSchedule[],
  parts: SparePart[],
  decryptedNotes: Record<string, string>
): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const reliability = computeMttrMtbfMetrics(machines, reports);

  const summaryRows = [
    { Metrik: 'Total Mesin', Nilai: machines.length },
    { Metrik: 'Total Laporan Kerusakan', Nilai: reports.length },
    { Metrik: 'Kerusakan Selesai (Resolved/Closed)', Nilai: reliability.resolvedCount },
    { Metrik: 'MTTR Rata-Rata (Menit)', Nilai: reliability.mttrMinutes },
    { Metrik: 'MTBF Estimasi Armada (Jam)', Nilai: reliability.mtbfHours },
  ];

  const machineRows = machines.map((m) => ({
    Kode: m.code,
    Barcode: m.barcode,
    Divisi: m.division?.trim() || 'Divisi Umum',
    Nama: m.name,
    Kategori: m.category,
    Lokasi: m.location,
    Status: m.status,
    HealthScore: m.healthScore,
    Suhu_C: m.temperature,
    Vibrasi_mms: m.vibration,
    Tekanan_Bar: m.pressure,
    RPM: m.rpm,
    Daya_kW: m.powerKw,
    ServisTerakhir: m.lastServiceDate,
    ServisBerikutnya: m.nextServiceDate,
  }));

  const reportRows = reports.map((r) => ({
    KodeMesin: r.machineCode,
    NamaMesin: r.machineName,
    Judul: r.title,
    Severity: r.severity,
    Status: r.status,
    Pelapor: r.reporterName,
    PIC: r.assignedTo || '-',
    DurasiPerbaikan_Menit: r.repairMinutes ?? '-',
    SukuCadangTerpakai: r.partsUsedSummary || '-',
    CatatanTeknis: decryptedNotes[r.id] || r.encryptedPayload,
    CatatanResolusi: r.resolutionNote || '-',
  }));

  const scheduleRows = schedules.map((s) => ({
    KodeMesin: s.machineCode,
    NamaMesin: s.machineName,
    JudulTugas: s.title,
    Tipe: s.maintenanceType,
    JatuhTempo: s.dueDate,
    Prioritas: s.priority,
    Status: s.status,
    PIC: s.assignedTo || '-',
    Catatan: s.notes || '-',
  }));

  const partRows = parts.map((p) => ({
    PartNumber: p.partNumber,
    Nama: p.name,
    Kategori: p.category,
    Stok: p.stock,
    MinStok: p.minStock,
    Unit: p.unit,
    HargaSatuan: p.unitPrice,
    LokasiRak: p.location,
    Kompatibel: p.compatibleMachines.join(', '),
  }));

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Ringkasan MTTR_MTBF');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(machineRows), 'Mesin & IoT');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(reportRows), 'Laporan Kerusakan');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(scheduleRows), 'Jadwal Servis');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(partRows), 'Suku Cadang');

  XLSX.writeFile(wb, `MonitoringMesin-Data-Maintenance-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export async function exportMachineHistoryToPDF(params: {
  scopeLabel: string;
  histories: MachineHistoryEntry[];
  reports: DamageReport[];
  schedules: ServiceSchedule[];
  decryptedNotes: Record<string, string>;
}): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const today = new Date().toISOString().slice(0, 10);
  const totalDowntime = params.histories.reduce((sum, h) => sum + (h.downtimeMinutes || 0), 0);
  const totalCost = params.histories.reduce((sum, h) => sum + (h.costIdr || 0), 0);

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 297, 25, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text(`MonitoringMesin — Histori Mesin & Jejak Perawatan (${params.scopeLabel})`, 14, 11.5);
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Dicetak: ${new Date().toLocaleString('id-ID')} | Catatan: ${params.histories.length} | Downtime: ${totalDowntime} mnt | Biaya: Rp ${totalCost.toLocaleString('id-ID')}`,
    14,
    19.5
  );

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11.5);
  doc.text('1. Catatan Histori Pemeliharaan, Perbaikan & Suku Cadang', 14, 34);

  autoTable(doc, {
    startY: 37,
    head: [['Tanggal', 'Kode & Mesin', 'Kategori', 'Judul & Catatan Teknis', 'Teknisi', 'Downtime', 'Suku Cadang & Biaya']],
    body:
      params.histories.length > 0
        ? params.histories.map((h) => [
            h.eventDate,
            `${h.machineCode}\n${h.machineName}`,
            HISTORY_TYPE_META[h.category]?.label || h.category,
            `${h.title}\n${h.notes}`,
            h.technicianName,
            `${h.downtimeMinutes || 0} mnt`,
            `${h.partsUsed || '-'}\nRp ${(h.costIdr || 0).toLocaleString('id-ID')}`,
          ])
        : [['-', '-', '-', 'Belum ada catatan histori mesin pada filter ini', '-', '-', '-']],
    styles: { fontSize: 8, overflow: 'linebreak' },
    headStyles: { fillColor: [79, 70, 229] },
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 38 },
      2: { cellWidth: 30 },
      3: { cellWidth: 82 },
      4: { cellWidth: 30 },
      5: { cellWidth: 20 },
      6: { cellWidth: 47 },
    },
  });

  const afterHistoryY =
    (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 120;
  doc.setFontSize(11.5);
  doc.text('2. Ringkasan Insiden Kerusakan & Jadwal Servis Terkait', 14, afterHistoryY + 10);

  const combinedRelated = [
    ...params.reports.map((r) => [
      'Laporan Kerusakan',
      r.machineCode,
      `${r.title} (${r.severity.toUpperCase()} / ${r.status.toUpperCase()})`,
      params.decryptedNotes[r.id] || '[Terenkripsi]',
      r.assignedTo || r.reporterName,
    ]),
    ...params.schedules.map((s) => [
      'Jadwal Servis',
      s.machineCode,
      `${s.title} (${s.maintenanceType} / ${s.status.toUpperCase()})`,
      s.notes || '-',
      `${s.dueDate} · ${s.assignedTo || '-'}`,
    ]),
  ];

  autoTable(doc, {
    startY: afterHistoryY + 13,
    head: [['Sumber', 'Kode Mesin', 'Judul / Status', 'Keterangan', 'PIC / Target']],
    body:
      combinedRelated.length > 0
        ? combinedRelated
        : [['-', '-', 'Tidak ada insiden kerusakan atau jadwal servis terkait', '-', '-']],
    styles: { fontSize: 8, overflow: 'linebreak' },
    headStyles: { fillColor: [30, 41, 59] },
  });

  doc.save(`MonitoringMesin-Histori-${today}.pdf`);
}

export async function exportMachineHistoryToExcel(params: {
  scopeLabel: string;
  histories: MachineHistoryEntry[];
  reports: DamageReport[];
  schedules: ServiceSchedule[];
  decryptedNotes: Record<string, string>;
}): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  const historyRows = params.histories.map((h) => ({
    Tanggal: h.eventDate,
    KodeMesin: h.machineCode,
    NamaMesin: h.machineName,
    Kategori: HISTORY_TYPE_META[h.category]?.label || h.category,
    Judul: h.title,
    CatatanTeknis: h.notes,
    Teknisi: h.technicianName,
    Downtime_Menit: h.downtimeMinutes || 0,
    SukuCadang: h.partsUsed || '-',
    EstimasiBiaya_IDR: h.costIdr || 0,
  }));

  const relatedReports = params.reports.map((r) => ({
    KodeMesin: r.machineCode,
    NamaMesin: r.machineName,
    Judul: r.title,
    Severity: r.severity,
    Status: r.status,
    Catatan: params.decryptedNotes[r.id] || r.encryptedPayload,
    Resolusi: r.resolutionNote || '-',
    Durasi_Menit: r.repairMinutes ?? 0,
  }));

  const relatedSchedules = params.schedules.map((s) => ({
    KodeMesin: s.machineCode,
    NamaMesin: s.machineName,
    TugasServis: s.title,
    Tipe: s.maintenanceType,
    JatuhTempo: s.dueDate,
    Status: s.status,
    PIC: s.assignedTo || '-',
    Catatan: s.notes || '-',
  }));

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(historyRows), 'Histori Mesin');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(relatedReports), 'Laporan Kerusakan');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(relatedSchedules), 'Jadwal Servis');

  const safeSlug = params.scopeLabel.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 32) || 'Semua';
  XLSX.writeFile(wb, `MonitoringMesin-Histori-${safeSlug}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export interface ManagerExecutiveExportPayload {
  scopeLabel: string;
  oeePercent: number;
  mttrMinutes: number;
  mtbfHours: number;
  totalMaintCostIdr: number;
  totalDowntimeLossIdr: number;
  monthlyEnergyCostIdr: number;
  deadStockCapitalIdr: number;
  badActors: Array<{
    code: string;
    name: string;
    division: string;
    incidents: number;
    downtimeMinutes: number;
    maintCostIdr: number;
    downtimeLossIdr: number;
  }>;
  predictiveRows: Array<{
    code: string;
    name: string;
    riskScore: number;
    trendLabel: string;
    tempNow: number;
    vibNow: number;
    estDaysToThreshold: string;
  }>;
  technicianRows: Array<{
    name: string;
    resolvedCount: number;
    avgMttrMinutes: number;
    slaPercent: number;
  }>;
  partTurnoverRows: Array<{
    partNumber: string;
    name: string;
    stock: number;
    usageCount: number;
    classification: string;
    capitalIdr: number;
  }>;
}

export async function exportManagerExecutivePDF(
  payload: ManagerExecutiveExportPayload
): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const today = new Date().toISOString().slice(0, 10);

  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 297, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(15);
  doc.text(`MonitoringMesin — Laporan Analitik Eksekutif Manager (${payload.scopeLabel})`, 14, 12);
  doc.setFontSize(9.5);
  doc.setTextColor(203, 213, 225);
  doc.text(
    `Dicetak: ${new Date().toLocaleString('id-ID')} | OEE: ${payload.oeePercent}% | MTTR: ${payload.mttrMinutes} mnt | MTBF: ${payload.mtbfHours} jam`,
    14,
    20
  );

  doc.setTextColor(15, 23, 42);
  doc.setFontSize(11.5);
  doc.text('1. Ringkasan Finansial & Reliabilitas Eksekutif', 14, 34);

  autoTable(doc, {
    startY: 37,
    head: [['Indikator Eksekutif', 'Nilai', 'Indikator Operasional & Gudang', 'Nilai']],
    body: [
      [
        'Total Biaya Perawatan (TCO)',
        `Rp ${payload.totalMaintCostIdr.toLocaleString('id-ID')}`,
        'OEE / MTTR / MTBF',
        `${payload.oeePercent}% · ${payload.mttrMinutes} mnt · ${payload.mtbfHours} jam`,
      ],
      [
        'Estimasi Kerugian Downtime',
        `Rp ${payload.totalDowntimeLossIdr.toLocaleString('id-ID')}`,
        'Estimasi Biaya Listrik / Bulan',
        `Rp ${payload.monthlyEnergyCostIdr.toLocaleString('id-ID')}`,
      ],
      [
        'Total Dampak Biaya (TCO + Downtime)',
        `Rp ${(payload.totalMaintCostIdr + payload.totalDowntimeLossIdr).toLocaleString('id-ID')}`,
        'Modal Dead Stock Suku Cadang',
        `Rp ${payload.deadStockCapitalIdr.toLocaleString('id-ID')}`,
      ],
    ],
    styles: { fontSize: 8.5, cellPadding: 3 },
    headStyles: { fillColor: [79, 70, 229] },
  });

  const y1 = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 75;
  doc.setFontSize(11.5);
  doc.text('2. Top Bad Actors (Biaya & Kerugian Downtime Tertinggi)', 14, y1 + 9);
  autoTable(doc, {
    startY: y1 + 12,
    head: [['Kode', 'Mesin', 'Divisi', 'Insiden', 'Downtime', 'Biaya Servis', 'Kerugian Downtime']],
    body:
      payload.badActors.length > 0
        ? payload.badActors.map((b) => [
            b.code,
            b.name,
            b.division,
            `${b.incidents}`,
            `${b.downtimeMinutes} mnt`,
            `Rp ${b.maintCostIdr.toLocaleString('id-ID')}`,
            `Rp ${b.downtimeLossIdr.toLocaleString('id-ID')}`,
          ])
        : [['-', 'Tidak ada data insiden/biaya', '-', '-', '-', '-', '-']],
    styles: { fontSize: 8 },
    headStyles: { fillColor: [185, 28, 28] },
  });

  doc.addPage();
  doc.setFontSize(11.5);
  doc.text('3. Prediksi Kerusakan (Predictive Maintenance) & Kinerja Teknisi', 14, 16);
  autoTable(doc, {
    startY: 20,
    head: [['Kode', 'Mesin', 'Skor Risiko', 'Tren Sensor', 'Suhu / Vibrasi', 'Est. Batas Kritis']],
    body:
      payload.predictiveRows.length > 0
        ? payload.predictiveRows.map((p) => [
            p.code,
            p.name,
            `${p.riskScore}%`,
            p.trendLabel,
            `${p.tempNow.toFixed(1)} °C · ${p.vibNow.toFixed(2)} mm/s`,
            p.estDaysToThreshold,
          ])
        : [['-', 'Belum ada data mesin', '-', '-', '-', '-']],
    styles: { fontSize: 8 },
    headStyles: { fillColor: [15, 118, 110] },
  });

  const y2 = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 90;
  doc.setFontSize(11.5);
  doc.text('4. Kinerja Tim Teknisi (SLA) & Perputaran Suku Cadang', 14, y2 + 9);
  autoTable(doc, {
    startY: y2 + 12,
    head: [['Teknisi / PIC', 'Tiket Selesai', 'Rata-Rata MTTR', 'SLA <= 4 Jam']],
    body:
      payload.technicianRows.length > 0
        ? payload.technicianRows.map((t) => [
            t.name,
            `${t.resolvedCount}`,
            `${t.avgMttrMinutes} mnt`,
            `${t.slaPercent}%`,
          ])
        : [['-', 'Belum ada data penyelesaian tiket teknisi', '-', '-']],
    styles: { fontSize: 8 },
    headStyles: { fillColor: [30, 41, 59] },
  });

  doc.save(`MonitoringMesin-Eksekutif-Manager-${today}.pdf`);
}

export async function exportManagerExecutiveExcel(
  payload: ManagerExecutiveExportPayload
): Promise<void> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    { Metrik: 'Cakupan Divisi', Nilai: payload.scopeLabel },
    { Metrik: 'OEE Armada (%)', Nilai: payload.oeePercent },
    { Metrik: 'MTTR (Menit)', Nilai: payload.mttrMinutes },
    { Metrik: 'MTBF (Jam)', Nilai: payload.mtbfHours },
    { Metrik: 'Total Biaya Perawatan (Rp)', Nilai: payload.totalMaintCostIdr },
    { Metrik: 'Kerugian Downtime (Rp)', Nilai: payload.totalDowntimeLossIdr },
    { Metrik: 'Estimasi Listrik Bulanan (Rp)', Nilai: payload.monthlyEnergyCostIdr },
    { Metrik: 'Modal Dead Stock (Rp)', Nilai: payload.deadStockCapitalIdr },
  ];

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Ringkasan Eksekutif');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(payload.badActors), 'Bad Actors & Biaya');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(payload.predictiveRows), 'Prediksi Risiko');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(payload.technicianRows), 'Kinerja Teknisi');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(payload.partTurnoverRows), 'Perputaran Spare Part');

  XLSX.writeFile(wb, `MonitoringMesin-Eksekutif-Manager-${new Date().toISOString().slice(0, 10)}.xlsx`);
}


