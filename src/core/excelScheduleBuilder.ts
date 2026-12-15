import * as XLSX from 'xlsx';
import { DAY_MS, Project, ProjectTask, clamp } from './pmsData';
import {
  getCurrentDateIso,
  getTaskStatus,
  isValidIsoDate,
  normalizeVietnamese,
  validateAndNormalizeTasks,
} from './pmsEngine';

export interface ExcelScheduleRow {
  STT: number;
  'Mã dự án': string;
  'Hạng mục': string;
  'Bắt đầu kế hoạch': string;
  'Kết thúc kế hoạch': string;
  'Số ngày': number;
  'Hoàn thành thực tế': string;
  '% Hoàn thành': number;
  'Trạng thái': string;
  'Công việc chi tiết': string;
}

export type ParseScheduleResult =
  | {
      ok: true;
      tasks: ProjectTask[];
      sheetName: string;
      summary: {
        total: number;
        updated: number;
        added: number;
        warnings: string[];
      };
    }
  | {
      ok: false;
      error: string;
    };

export function buildProjectScheduleRows(
  project: Pick<Project, 'code' | 'tasks'>
): ExcelScheduleRow[] {
  return project.tasks.map((t, idx) => {
    const startMs = new Date(`${t.ps}T00:00:00Z`).getTime();
    const endMs = new Date(`${t.pe}T00:00:00Z`).getTime();
    const durationDays =
      !Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs
        ? Math.max(1, Math.round((endMs - startMs) / DAY_MS))
        : 1;

    return {
      STT: idx + 1,
      'Mã dự án': project.code || 'DA-MOI',
      'Hạng mục': t.n,
      'Bắt đầu kế hoạch': t.ps,
      'Kết thúc kế hoạch': t.pe,
      'Số ngày': durationDays,
      'Hoàn thành thực tế': t.ae || '',
      '% Hoàn thành': clamp(Math.round(t.p), 0, 100),
      'Trạng thái': getTaskStatus(t),
      'Công việc chi tiết': t.detail || '',
    };
  });
}

export function buildProjectScheduleWorkbook(
  project: Pick<Project, 'code' | 'name' | 'tasks'>
): XLSX.WorkBook {
  const rows = buildProjectScheduleRows(project);
  const wb = XLSX.utils.book_new();

  const ws = XLSX.utils.json_to_sheet(rows, {
    header: [
      'STT',
      'Mã dự án',
      'Hạng mục',
      'Bắt đầu kế hoạch',
      'Kết thúc kế hoạch',
      'Số ngày',
      'Hoàn thành thực tế',
      '% Hoàn thành',
      'Trạng thái',
      'Công việc chi tiết',
    ],
  });

  ws['!cols'] = [
    { wch: 6 },
    { wch: 12 },
    { wch: 26 },
    { wch: 18 },
    { wch: 18 },
    { wch: 10 },
    { wch: 18 },
    { wch: 14 },
    { wch: 16 },
    { wch: 52 },
  ];

  XLSX.utils.book_append_sheet(wb, ws, 'Bảng tiến độ');

  const guideRows = [
    {
      'Cột trong bảng tiến độ': 'Hạng mục',
      'Bắt buộc': 'Có',
      'Định dạng / Quy ước': 'Tên giai đoạn hoặc hạng mục công việc (VD: Pháp lý, Thi công móng)',
    },
    {
      'Cột trong bảng tiến độ': 'Bắt đầu kế hoạch',
      'Bắt buộc': 'Có',
      'Định dạng / Quy ước': 'YYYY-MM-DD hoặc DD/MM/YYYY hoặc ô Date của Excel (VD: 2026-01-15)',
    },
    {
      'Cột trong bảng tiến độ': 'Kết thúc kế hoạch',
      'Bắt buộc': 'Có',
      'Định dạng / Quy ước': 'YYYY-MM-DD hoặc DD/MM/YYYY (>= Bắt đầu kế hoạch)',
    },
    {
      'Cột trong bảng tiến độ': '% Hoàn thành',
      'Bắt buộc': 'Không (mặc định 0)',
      'Định dạng / Quy ước': 'Số từ 0 đến 100 (hoặc định dạng 0% trong Excel)',
    },
    {
      'Cột trong bảng tiến độ': 'Hoàn thành thực tế',
      'Bắt buộc': 'Không',
      'Định dạng / Quy ước': 'YYYY-MM-DD hoặc DD/MM/YYYY (để trống nếu chưa đạt 100%)',
    },
    {
      'Cột trong bảng tiến độ': 'Công việc chi tiết',
      'Bắt buộc': 'Không',
      'Định dạng / Quy ước': 'Mô tả các đầu việc chi tiết cần triển khai trong hạng mục',
    },
  ];
  const guideWs = XLSX.utils.json_to_sheet(guideRows);
  guideWs['!cols'] = [{ wch: 24 }, { wch: 18 }, { wch: 68 }];
  XLSX.utils.book_append_sheet(wb, guideWs, 'Hướng dẫn nhập');

  return wb;
}

export function exportProjectScheduleWorkbookBuffer(
  project: Pick<Project, 'code' | 'name' | 'tasks'>
): Uint8Array {
  const wb = buildProjectScheduleWorkbook(project);
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Uint8Array(out);
}

type MappedColumn = 'n' | 'ps' | 'pe' | 'p' | 'ae' | 'detail';

function detectColumnRole(headerText: string): MappedColumn | null {
  const norm = normalizeVietnamese(headerText);
  if (!norm) return null;

  if (
    norm.includes('chi tiet') ||
    norm.includes('cong viec chi tiet') ||
    norm.includes('noi dung') ||
    norm.includes('mo ta') ||
    norm.includes('ghi chu') ||
    norm === 'detail' ||
    norm === 'details' ||
    norm === 'notes'
  ) {
    return 'detail';
  }

  if (
    norm.includes('%') ||
    headerText.includes('%') ||
    norm.includes('tien do') ||
    norm.includes('phan tram') ||
    norm.includes('progress')
  ) {
    return 'p';
  }

  if (
    norm.includes('thuc te') ||
    norm.includes('actual') ||
    norm === 'ae' ||
    norm.includes('ngay hoan thanh')
  ) {
    return 'ae';
  }

  if (
    norm.includes('bat dau') ||
    norm.includes('khoi cong') ||
    norm.includes('start') ||
    norm === 'ps'
  ) {
    return 'ps';
  }

  if (
    norm.includes('ket thuc') ||
    norm.includes('han hoan thanh') ||
    norm.includes('ban giao') ||
    norm.includes('end') ||
    norm === 'pe'
  ) {
    return 'pe';
  }

  if (
    norm.includes('hang muc') ||
    norm.includes('ten cong viec') ||
    norm.includes('cong viec') ||
    norm.includes('giai doan') ||
    norm === 'task' ||
    norm === 'phase' ||
    norm === 'name'
  ) {
    return 'n';
  }

  return null;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function parseExcelDateCell(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.v === undefined || cell.v === null) return '';

  if (cell.v instanceof Date && !Number.isNaN(cell.v.getTime())) {
    return cell.v.toISOString().slice(0, 10);
  }

  if (typeof cell.v === 'number' && Number.isFinite(cell.v) && cell.v > 60) {
    const utcMs = Math.round((cell.v - 25569) * DAY_MS);
    const d = new Date(utcMs);
    if (!Number.isNaN(d.getTime())) {
      const iso = d.toISOString().slice(0, 10);
      if (isValidIsoDate(iso)) return iso;
    }
  }

  const rawText = String(cell.w ?? cell.v ?? '').trim();
  if (!rawText || rawText === '–' || rawText === '-') return '';

  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/.exec(rawText);
  if (isoMatch) {
    const iso = `${isoMatch[1]}-${pad2(Number(isoMatch[2]))}-${pad2(Number(isoMatch[3]))}`;
    if (isValidIsoDate(iso)) return iso;
  }

  const dmyMatch = /^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/.exec(rawText);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (y < 100) y += 2000;
    const iso = `${y}-${pad2(m)}-${pad2(d)}`;
    if (isValidIsoDate(iso)) return iso;
  }

  return '';
}

function parseExcelPercentCell(cell: XLSX.CellObject | undefined): number {
  if (!cell || cell.v === undefined || cell.v === null) return 0;

  if (typeof cell.v === 'number' && Number.isFinite(cell.v)) {
    const isPercentFormat =
      (typeof cell.z === 'string' && cell.z.includes('%')) ||
      (typeof cell.w === 'string' && cell.w.includes('%'));
    if (isPercentFormat && cell.v >= 0 && cell.v <= 1) {
      return clamp(Math.round(cell.v * 100), 0, 100);
    }
    return clamp(Math.round(cell.v), 0, 100);
  }

  const raw = String(cell.w ?? cell.v ?? '')
    .trim()
    .replace('%', '')
    .replace(',', '.');
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0;
  return clamp(Math.round(num), 0, 100);
}

function parseExcelTextCell(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.v === undefined || cell.v === null) return '';
  return String(cell.v).trim();
}

export function parseProjectScheduleWorkbook(
  data: ArrayBuffer | Uint8Array,
  existingTasks: ProjectTask[] = []
): ParseScheduleResult {
  let wb: XLSX.WorkBook;
  try {
    wb = XLSX.read(data, { type: 'array', cellDates: false });
  } catch {
    return {
      ok: false,
      error: 'Không thể đọc file Excel. Vui lòng kiểm tra định dạng .xlsx, .xls hoặc .csv hợp lệ.',
    };
  }

  if (!wb.SheetNames.length) {
    return { ok: false, error: 'File Excel không có trang tính (sheet) nào.' };
  }

  const preferredSheet =
    wb.SheetNames.find((name) => {
      const norm = normalizeVietnamese(name);
      return (
        norm.includes('tien do') ||
        norm.includes('bang tien do') ||
        norm.includes('schedule')
      );
    }) || wb.SheetNames[0];

  const ws = wb.Sheets[preferredSheet];
  if (!ws || !ws['!ref']) {
    return { ok: false, error: `Trang tính "${preferredSheet}" đang trống.` };
  }

  const range = XLSX.utils.decode_range(ws['!ref']);
  let headerRow = -1;
  let colMap: Partial<Record<MappedColumn, number>> = {};

  const maxScanRow = Math.min(range.e.r, range.s.r + 12);
  for (let r = range.s.r; r <= maxScanRow; r++) {
    const candidate: Partial<Record<MappedColumn, number>> = {};
    for (let c = range.s.c; c <= range.e.c; c++) {
      const cell = ws[XLSX.utils.encode_cell({ r, c })] as XLSX.CellObject | undefined;
      const text = parseExcelTextCell(cell);
      const role = detectColumnRole(text);
      if (role && candidate[role] === undefined) {
        candidate[role] = c;
      }
    }
    if (
      candidate.n !== undefined &&
      (candidate.ps !== undefined || candidate.pe !== undefined || candidate.p !== undefined)
    ) {
      headerRow = r;
      colMap = candidate;
      break;
    }
  }

  if (headerRow === -1 || colMap.n === undefined) {
    return {
      ok: false,
      error:
        'Không tìm thấy cột tiêu đề chuẩn trong file Excel (cần ít nhất cột "Hạng mục", "Bắt đầu kế hoạch", "Kết thúc kế hoạch"). Hãy tải file Excel mẫu từ nút "Xuất Excel tiến độ" để xem cấu trúc chuẩn.',
    };
  }

  if (colMap.ps === undefined || colMap.pe === undefined) {
    return {
      ok: false,
      error:
        'File Excel thiếu cột "Bắt đầu kế hoạch" hoặc "Kết thúc kế hoạch". Vui lòng kiểm tra lại tiêu đề cột.',
    };
  }

  const existingByNormName = new Map<string, ProjectTask>();
  existingTasks.forEach((t) => {
    existingByNormName.set(normalizeVietnamese(t.n), t);
  });

  const rawTasks: ProjectTask[] = [];
  const warnings: string[] = [];

  for (let r = headerRow + 1; r <= range.e.r; r++) {
    const nameCell = ws[XLSX.utils.encode_cell({ r, c: colMap.n })] as
      | XLSX.CellObject
      | undefined;
    const psCell = ws[XLSX.utils.encode_cell({ r, c: colMap.ps })] as
      | XLSX.CellObject
      | undefined;
    const peCell = ws[XLSX.utils.encode_cell({ r, c: colMap.pe })] as
      | XLSX.CellObject
      | undefined;
    const pCell =
      colMap.p !== undefined
        ? (ws[XLSX.utils.encode_cell({ r, c: colMap.p })] as XLSX.CellObject | undefined)
        : undefined;
    const aeCell =
      colMap.ae !== undefined
        ? (ws[XLSX.utils.encode_cell({ r, c: colMap.ae })] as XLSX.CellObject | undefined)
        : undefined;
    const detailCell =
      colMap.detail !== undefined
        ? (ws[XLSX.utils.encode_cell({ r, c: colMap.detail })] as XLSX.CellObject | undefined)
        : undefined;

    const n = parseExcelTextCell(nameCell);
    const ps = parseExcelDateCell(psCell);
    const pe = parseExcelDateCell(peCell);
    const detail = parseExcelTextCell(detailCell);

    // Skip completely empty rows
    if (!n && !ps && !pe && !detail) continue;

    if (!n) {
      return {
        ok: false,
        error: `Dòng ${r + 1} trong Excel thiếu tên "Hạng mục".`,
      };
    }
    if (!ps || !pe) {
      return {
        ok: false,
        error: `Dòng ${r + 1} ("${n}") thiếu hoặc sai định dạng ngày Bắt đầu / Kết thúc (cần YYYY-MM-DD hoặc DD/MM/YYYY).`,
      };
    }

    const p = pCell ? parseExcelPercentCell(pCell) : 0;
    const parsedAe = parseExcelDateCell(aeCell);
    const ae = p === 100 ? parsedAe || getCurrentDateIso() : '';
    if (p < 100 && parsedAe) {
      warnings.push(`Dòng ${r + 1} ("${n}") chưa đạt 100% nên bỏ qua ngày hoàn thành thực tế.`);
    }

    rawTasks.push({
      n,
      ps,
      pe,
      p,
      ae,
      ...(detail ? { detail } : {}),
    });
  }

  if (rawTasks.length === 0) {
    return {
      ok: false,
      error: 'Không có dòng dữ liệu hạng mục nào trong bảng Excel.',
    };
  }

  const check = validateAndNormalizeTasks(rawTasks);
  if (!check.ok) {
    return { ok: false, error: check.error };
  }

  let updated = 0;
  let added = 0;
  check.tasks.forEach((t) => {
    if (existingByNormName.has(normalizeVietnamese(t.n))) {
      updated += 1;
    } else {
      added += 1;
    }
  });

  return {
    ok: true,
    tasks: check.tasks,
    sheetName: preferredSheet,
    summary: {
      total: check.tasks.length,
      updated,
      added,
      warnings,
    },
  };
}
