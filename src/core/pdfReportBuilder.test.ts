import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedState } from './pmsData';
import { buildProjectsPdfPayload, buildRisksPdfPayload } from './pdfReportBuilder';

test('buildProjectsPdfPayload formats all 10 visible projects and overdue summary accurately', () => {
  const state = createSeedState();
  // Giám đốc đầu tư sees all 10 projects (sum tmdt = 4900 tỷ)
  state.me = 0;
  const payload = buildProjectsPdfPayload(state, '2026-11-16');

  assert.equal(payload.fileName, 'PMS_Danh_Sach_Du_An_2026-11-16.pdf');
  assert.equal(payload.rows.length, 10);
  assert.equal(payload.rows[0][0], 'DA001');
  assert.ok(payload.rows[0][1].includes('Nhà ở xã hội Hòa Xuân'));
  assert.equal(payload.summaryItems[0].value, '10');
  assert.equal(payload.summaryItems[1].value, '4920 tỷ');
  assert.ok(payload.secondarySection);
  assert.equal(payload.secondarySection!.rows.length, 1);
  assert.equal(payload.secondarySection!.rows[0][0], 'DA004');

  // Switch back to Minh (assigned DA001, DA005, DA006)
  state.me = 7;
  const scoped = buildProjectsPdfPayload(state, '2026-11-16');
  assert.equal(scoped.rows.length, 3);
});

test('buildRisksPdfPayload respects RBAC scope and computes risk summary totals', () => {
  const state = createSeedState();
  state.me = 0;
  const payload = buildRisksPdfPayload(state, '2026-11-16');

  assert.equal(payload.fileName, 'PMS_Bao_Cao_Rui_Ro_2026-11-16.pdf');
  assert.equal(payload.rows.length, 3);
  assert.equal(payload.summaryItems[1].value, '2'); // 2 high-severity risks
  assert.equal(payload.summaryItems[3].value, '1.5 tỷ');

  state.me = 7; // Minh sees DA001, DA005, DA006 -> only risk #1 on DA001
  const scoped = buildRisksPdfPayload(state, '2026-11-16');
  assert.equal(scoped.rows.length, 1);
  assert.ok(scoped.rows[0][1].startsWith('DA001'));
});
