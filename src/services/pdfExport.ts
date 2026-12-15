import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { PMSState } from '../core/pmsData';
import {
  PdfReportTablePayload,
  buildProjectsPdfPayload,
  buildRisksPdfPayload,
} from '../core/pdfReportBuilder';

let cachedFonts: { regular: string; bold: string } | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function loadVietnameseFonts(): Promise<{ regular: string; bold: string } | null> {
  if (cachedFonts) return cachedFonts;
  try {
    const [regRes, boldRes] = await Promise.all([
      fetch('/fonts/DejaVuSans.ttf'),
      fetch('/fonts/DejaVuSans-Bold.ttf'),
    ]);
    if (!regRes.ok || !boldRes.ok) return null;
    const [regBuf, boldBuf] = await Promise.all([
      regRes.arrayBuffer(),
      boldRes.arrayBuffer(),
    ]);
    cachedFonts = {
      regular: arrayBufferToBase64(regBuf),
      bold: arrayBufferToBase64(boldBuf),
    };
    return cachedFonts;
  } catch {
    return null;
  }
}

async function renderPayloadToPdf(payload: PdfReportTablePayload): Promise<string> {
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  });

  const fonts = await loadVietnameseFonts();
  const fontFamily = fonts ? 'DejaVuSans' : 'helvetica';

  if (fonts) {
    doc.addFileToVFS('DejaVuSans.ttf', fonts.regular);
    doc.addFont('DejaVuSans.ttf', 'DejaVuSans', 'normal');
    doc.addFileToVFS('DejaVuSans-Bold.ttf', fonts.bold);
    doc.addFont('DejaVuSans-Bold.ttf', 'DejaVuSans', 'bold');
  }

  doc.setFont(fontFamily, 'bold');
  doc.setFontSize(14);
  doc.setTextColor(11, 107, 99); // #0b6b63
  doc.text(payload.title, 14, 16);

  doc.setFont(fontFamily, 'normal');
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `${payload.subtitle}  ·  Ngày xuất: ${payload.generatedDateVi}  ·  Người lập: ${payload.generatedBy}`,
    14,
    22
  );

  // Summary bar
  const boxWidth = 64;
  const startY = 26;
  payload.summaryItems.forEach((item, idx) => {
    const x = 14 + idx * (boxWidth + 4);
    doc.setFillColor(246, 248, 247);
    doc.setDrawColor(218, 224, 221);
    doc.roundedRect(x, startY, boxWidth, 14, 2, 2, 'FD');

    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(item.value, x + 3, startY + 6.5);

    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(item.label, x + 3, startY + 11.5);
  });

  autoTable(doc, {
    startY: 45,
    head: [payload.columns],
    body: payload.rows.length > 0 ? payload.rows : [['Không có dữ liệu phù hợp với bộ lọc hiện tại.']],
    styles: {
      font: fontFamily,
      fontSize: 8.5,
      cellPadding: 2.5,
      textColor: [29, 39, 51],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      font: fontFamily,
      fontStyle: 'bold',
      fillColor: [11, 107, 99],
      textColor: [255, 255, 255],
      fontSize: 8.5,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 249],
    },
    margin: { left: 14, right: 14 },
  });

  if (payload.secondarySection && payload.secondarySection.rows.length > 0) {
    const lastY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 100;
    const nextY = lastY + 10;

    doc.setFont(fontFamily, 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(185, 28, 28);
    doc.text(payload.secondarySection.title, 14, nextY);

    autoTable(doc, {
      startY: nextY + 3,
      head: [payload.secondarySection.columns],
      body: payload.secondarySection.rows,
      styles: {
        font: fontFamily,
        fontSize: 8.5,
        cellPadding: 2.5,
        textColor: [29, 39, 51],
        lineColor: [226, 232, 240],
        lineWidth: 0.2,
      },
      headStyles: {
        font: fontFamily,
        fontStyle: 'bold',
        fillColor: [185, 28, 28],
        textColor: [255, 255, 255],
        fontSize: 8.5,
      },
      margin: { left: 14, right: 14 },
    });
  }

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    const pageHeight = doc.internal.pageSize.getHeight();
    const pageWidth = doc.internal.pageSize.getWidth();
    doc.setFont(fontFamily, 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(120, 130, 145);
    doc.text(
      `Xuất từ hệ thống PMS · Bảo mật nội bộ`,
      14,
      pageHeight - 8
    );
    doc.text(
      `Trang ${p} / ${totalPages}`,
      pageWidth - 14,
      pageHeight - 8,
      { align: 'right' }
    );
  }

  doc.save(payload.fileName);
  return payload.fileName;
}

export async function exportProjectsReportPdf(state: PMSState): Promise<string> {
  const payload = buildProjectsPdfPayload(state);
  return renderPayloadToPdf(payload);
}

export async function exportRisksReportPdf(state: PMSState): Promise<string> {
  const payload = buildRisksPdfPayload(state);
  return renderPayloadToPdf(payload);
}
