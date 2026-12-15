import test from 'node:test';
import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';
import { createSeedState } from './pmsData';
import {
  exportProjectScheduleWorkbookBuffer,
  parseProjectScheduleWorkbook,
} from './excelScheduleBuilder';

test('exportProjectScheduleWorkbookBuffer + parseProjectScheduleWorkbook preserves tasks, dates, progress, and detailed work', () => {
  const state = createSeedState();
  const da001 = state.projects.find((p) => p.code === 'DA001')!;
  const projectWithDetails = {
    ...da001,
    tasks: da001.tasks.map((t, idx) =>
      idx === 4
        ? {
            ...t,
            detail: 'Hoàn thiện kết cấu tầng 9–12, đổ bê tông dầm sàn tầng 10',
          }
        : t
    ),
  };

  const buffer = exportProjectScheduleWorkbookBuffer(projectWithDetails);
  assert.ok(buffer.byteLength > 1000);

  const parsed = parseProjectScheduleWorkbook(buffer, da001.tasks);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.sheetName, 'Bảng tiến độ');
  assert.equal(parsed.tasks.length, da001.tasks.length);
  assert.equal(parsed.summary.updated, 6);
  assert.equal(parsed.summary.added, 0);
  assert.equal(
    parsed.tasks[4].detail,
    'Hoàn thiện kết cấu tầng 9–12, đổ bê tông dầm sàn tầng 10'
  );
  assert.equal(parsed.tasks[4].p, da001.tasks[4].p);
  assert.equal(parsed.tasks[0].ps, da001.tasks[0].ps);
  assert.equal(parsed.tasks[0].pe, da001.tasks[0].pe);
  assert.equal(parsed.tasks[0].ae, da001.tasks[0].ae);
});

test('parseProjectScheduleWorkbook parses DD/MM/YYYY dates, Excel serial dates, % cell format, and title offset rows', () => {
  const wb = XLSX.utils.book_new();
  const aoa = [
    ['BÁO CÁO TIẾN ĐỘ CHI TIẾT DỰ ÁN DA001'],
    [],
    ['Hạng mục', 'Ngày bắt đầu', 'Ngày kết thúc', 'Tiến độ (%)', 'Công việc chi tiết'],
    ['Pháp lý & QH', '01/01/2026', '31/03/2026', '100%', 'Hoàn tất GPXD, PCCC'],
    ['Thi công phần thân', 46143, 46387, 0.65, 'Đổ sàn tầng 10, lắp dựng cốt thép cột'],
    ['Nghiệm thu & PCCC', '2027-01-01', '2027-02-15', 20, 'Chạy thử liên động bơm chữa cháy'],
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  // Format row 5 percent cell as Excel %
  ws['D5'].z = '0%';
  ws['D5'].w = '65%';

  XLSX.utils.book_append_sheet(wb, ws, 'Tiến độ chi tiết');
  const buf = new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer);

  const res = parseProjectScheduleWorkbook(buf, createSeedState().projects[0].tasks);
  assert.equal(res.ok, true);
  if (!res.ok) return;

  assert.equal(res.tasks.length, 3);
  assert.equal(res.tasks[0].ps, '2026-01-01');
  assert.equal(res.tasks[0].pe, '2026-03-31');
  assert.equal(res.tasks[0].p, 100);
  assert.equal(res.tasks[0].detail, 'Hoàn tất GPXD, PCCC');

  // Excel serial 46143 -> 2026-05-01, 46387 -> 2026-12-31
  assert.equal(res.tasks[1].ps, '2026-05-01');
  assert.equal(res.tasks[1].pe, '2026-12-31');
  assert.equal(res.tasks[1].p, 65);
  assert.equal(res.tasks[1].detail, 'Đổ sàn tầng 10, lắp dựng cốt thép cột');

  assert.equal(res.tasks[2].ps, '2027-01-01');
  assert.equal(res.tasks[2].pe, '2027-02-15');
  assert.equal(res.tasks[2].p, 20);
});

test('parseProjectScheduleWorkbook rejects invalid end dates or missing required columns gracefully', () => {
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ['Hạng mục', 'Bắt đầu kế hoạch', 'Kết thúc kế hoạch'],
    ['Móng cọc', '2026-05-10', '2026-04-01'],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, 'Bảng tiến độ');
  const buf = new Uint8Array(XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer);

  const res = parseProjectScheduleWorkbook(buf);
  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.ok(res.error.includes('không được nhỏ hơn ngày bắt đầu'));
  }
});
