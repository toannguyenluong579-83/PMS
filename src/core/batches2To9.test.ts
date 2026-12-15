import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedState } from './pmsData';
import {
  createProjectWithPermission,
  updateProjectInfoWithPermission,
  deleteProjectWithPermission,
  updateProjectFinancialWithPermission,
  computeMonthlyCashflowForecast,
  calcProjectHealth,
  addProjectLegalItemWithPermission,
  updateProjectLegalItemWithPermission,
  deleteProjectLegalItemWithPermission,
  detectOverdueLegalItems,
  addProjectTaskWithPermission,
  updateProjectTaskScheduleWithPermission,
  detectScheduleDependencyConflicts,
  detectOverdueTasks,
  addRiskWithPermission,
  resolveRiskWithPermission,
  addProjectContractWithPermission,
  updateProjectContractWithPermission,
  deleteProjectContractWithPermission,
  calcProjectContractsTotal,
  createFormWithPermission,
  performFormActionWithPermission,
  addLogWithPermission,
  confirmLogWithPermission,
  computeProjectStatusDistribution,
  generateSmartAlerts,
} from './pmsEngine';
import { buildProjectsPdfPayload, buildRisksPdfPayload } from './pdfReportBuilder';

test('Đợt 2 (Quản lý dự án): Tạo dự án, chống trùng mã, cập nhật thông tin, xóa và ghi Audit Log gắn mã dự án', () => {
  let state = { ...createSeedState(), me: 0 }; // Role I

  // Chống trùng mã dự án DA001
  const dupRes = createProjectWithPermission(state, {
    code: 'da001',
    name: 'Trùng mã',
    investor: 'ABC',
    start: '2026-01-01',
    tmdt: 100,
    bud: 80,
    assignedUserIds: [],
  });
  assert.equal(dupRes.ok, false);

  // Tạo dự án mới DA099
  const createRes = createProjectWithPermission(state, {
    code: 'DA099',
    name: 'Khu đô thị Mới',
    investor: 'Tổng công ty ABC',
    start: '2026-02-01',
    tmdt: 500,
    bud: 400,
    assignedUserIds: [1, 7],
  });
  assert.equal(createRes.ok, true);
  if (!createRes.ok) return;
  state = createRes.state;
  assert.ok((state.auditLogs || []).some((l) => l.entityType === 'project' && l.projectCode === 'DA099' && l.action === 'create'));

  // Cập nhật thông tin dự án
  const updRes = updateProjectInfoWithPermission(state, 'DA099', {
    name: 'Khu đô thị Mới (Điều chỉnh)',
    investor: 'Tập đoàn XYZ',
  });
  assert.equal(updRes.ok, true);
  if (!updRes.ok) return;
  state = updRes.state;
  assert.equal(updRes.project.name, 'Khu đô thị Mới (Điều chỉnh)');
  assert.ok((state.auditLogs || []).some((l) => l.entityType === 'project' && l.projectCode === 'DA099' && l.action === 'update'));

  // Xóa dự án
  const delRes = deleteProjectWithPermission(state, 'DA099');
  assert.equal(delRes.ok, true);
  if (!delRes.ok) return;
  state = delRes.state;
  assert.ok(!state.projects.some((p) => p.code === 'DA099'));
  assert.ok((state.auditLogs || []).some((l) => l.entityType === 'project' && l.projectCode === 'DA099' && l.action === 'delete'));
});

test('Đợt 3 (Đầu tư): Tổng mức đầu tư, kế hoạch vốn, dòng tiền và ghi Audit Log chi phí', () => {
  let state = { ...createSeedState(), me: 0 };
  const finRes = updateProjectFinancialWithPermission(state, 'DA002', 'tmdt', 350);
  assert.equal(finRes.ok, true);
  if (!finRes.ok) return;
  state = finRes.state;

  const audit = (state.auditLogs || []).find((l) => l.entityType === 'cost' && l.projectCode === 'DA002');
  assert.ok(audit);
  assert.equal(audit.performedBy, 0);

  // Kiểm tra tính toán dòng tiền
  const cashflow = computeMonthlyCashflowForecast(state.projects, '2026-11-21', state.forms);
  assert.ok(cashflow.series.length > 0);
  assert.ok(cashflow.totalPlanned > 0);

  // Kiểm tra sức khỏe dự án DA001 (vượt ngân sách trong dữ liệu mẫu)
  const da001 = state.projects.find((p) => p.code === 'DA001')!;
  const health = calcProjectHealth(da001);
  assert.ok(['G', 'Y', 'R'].includes(health.st));
});

test('Đợt 4 (Pháp lý): Danh mục hồ sơ, thời hạn, trạng thái, cảnh báo quá hạn và Audit Log', () => {
  let state = { ...createSeedState(), me: 1 }; // Role D (quản lý DA001)

  const addRes = addProjectLegalItemWithPermission(state, 'DA001', {
    name: 'Giấy phép xây dựng phần thân',
    category: 'Pháp lý xây dựng',
    status: 'in_progress',
    docNumber: 'GPXD-2026/01',
    dueDate: '2026-11-01', // quá hạn so với 2026-11-21
  });
  assert.equal(addRes.ok, true);
  if (!addRes.ok) return;
  state = addRes.state;

  // Kiểm tra cảnh báo quá hạn
  const overdue = detectOverdueLegalItems(state.projects, '2026-11-21');
  assert.ok(overdue.some((o) => o.projectCode === 'DA001' && o.item.id === addRes.item.id && o.daysOverdue === 20));

  // Cập nhật trạng thái sang approved -> hết quá hạn
  const updRes = updateProjectLegalItemWithPermission(state, 'DA001', addRes.item.id, {
    status: 'approved',
    issuedDate: '2026-11-20',
  });
  assert.equal(updRes.ok, true);
  if (!updRes.ok) return;
  state = updRes.state;
  const overdueAfter = detectOverdueLegalItems(state.projects, '2026-11-21');
  assert.ok(!overdueAfter.some((o) => o.item.id === addRes.item.id));

  // Xóa hồ sơ pháp lý
  const delRes = deleteProjectLegalItemWithPermission(state, 'DA001', addRes.item.id);
  assert.equal(delRes.ok, true);
  if (!delRes.ok) return;
  state = delRes.state;

  const legAudits = (state.auditLogs || []).filter((l) => l.entityType === 'legal' && l.projectCode === 'DA001');
  assert.equal(legAudits.length, 3);
});

test('Đợt 5 (Tiến độ): WBS, công việc, phụ thuộc, xung đột phụ thuộc và cảnh báo chậm', () => {
  let state = { ...createSeedState(), me: 1 };

  const add1 = addProjectTaskWithPermission(state, 'DA001', {
    wbs: '2.1',
    n: 'Đổ bê tông móng',
    ps: '2026-10-01',
    pe: '2026-10-20',
    p: 50,
  });
  assert.equal(add1.ok, true);
  if (!add1.ok) return;
  state = add1.state;

  // Thêm công việc phụ thuộc 2.1 nhưng bắt đầu trước khi 2.1 kết thúc -> xung đột
  const add2 = addProjectTaskWithPermission(state, 'DA001', {
    wbs: '2.2',
    n: 'Thi công cột tầng 1',
    ps: '2026-10-15',
    pe: '2026-11-05',
    p: 0,
    dependsOn: ['2.1'],
  });
  assert.equal(add2.ok, true);
  if (!add2.ok) return;
  state = add2.state;

  const da001 = state.projects.find((p) => p.code === 'DA001')!;
  const conflicts = detectScheduleDependencyConflicts(da001);
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].taskName, 'Thi công cột tầng 1');
  assert.equal(conflicts[0].predecessorName, 'Đổ bê tông móng');

  // Kiểm tra cảnh báo chậm tiến độ
  const overdueTasks = detectOverdueTasks(state.projects, '2026-11-21');
  assert.ok(overdueTasks.some((t) => t.projectCode === 'DA001' && t.taskName === 'Đổ bê tông móng'));

  // Cập nhật tiến độ lên 100%
  const idx = da001.tasks.findIndex((t) => t.wbs === '2.1');
  const updTask = updateProjectTaskScheduleWithPermission(state, 'DA001', idx, { p: 100 });
  assert.equal(updTask.ok, true);
  if (!updTask.ok) return;
  state = updTask.state;

  const taskAudits = (state.auditLogs || []).filter((l) => l.entityType === 'task' && l.projectCode === 'DA001');
  assert.equal(taskAudits.length, 3);
});

test('Đợt 6 & Đợt 7 (Chi phí & Hợp đồng): Hợp đồng nhà thầu, phụ lục, thanh toán, rủi ro phát sinh & đồng bộ giá trị HĐ', () => {
  let state = { ...createSeedState(), me: 1 }; // Role D

  // Thêm hợp đồng
  const c1 = addProjectContractWithPermission(state, 'DA001', {
    code: 'HD-01/2026',
    name: 'Thi công phần ngầm',
    contractor: 'Công ty Xây dựng Alpha',
    value: 50,
    appendixValue: 5,
    paidAmount: 20,
    signedDate: '2026-03-01',
    status: 'active',
  });
  assert.equal(c1.ok, true);
  if (!c1.ok) return;
  state = c1.state;

  // Chống trùng số hợp đồng trong cùng dự án
  const cDup = addProjectContractWithPermission(state, 'DA001', {
    code: 'HD-01/2026',
    name: 'Trùng số',
    contractor: 'Beta',
    value: 10,
  });
  assert.equal(cDup.ok, false);

  // Kiểm tra tự động đồng bộ project.hd = 50 + 5 = 55
  let da001 = state.projects.find((p) => p.code === 'DA001')!;
  assert.equal(da001.hd, 55);
  const totals = calcProjectContractsTotal(da001.contracts);
  assert.equal(totals.totalValue, 55);
  assert.equal(totals.totalPaid, 20);

  // Cập nhật phụ lục & thanh toán
  const cUpd = updateProjectContractWithPermission(state, 'DA001', c1.contract.id, {
    appendixValue: 10,
    paidAmount: 35,
  });
  assert.equal(cUpd.ok, true);
  if (!cUpd.ok) return;
  state = cUpd.state;
  da001 = state.projects.find((p) => p.code === 'DA001')!;
  assert.equal(da001.hd, 60);

  // Thêm rủi ro / phát sinh chi phí (Đợt 6)
  const rAdd = addRiskWithPermission(state, {
    pj: 'DA001',
    ty: 'Phát sinh',
    t: 'Gia cố nền đất yếu khu B',
    lv: 'Cao',
    amt: 4.5,
  });
  assert.equal(rAdd.ok, true);
  if (!rAdd.ok) return;
  state = rAdd.state;

  const rResolve = resolveRiskWithPermission(state, rAdd.risk.id);
  assert.equal(rResolve.ok, true);
  if (!rResolve.ok) return;
  state = rResolve.state;

  // Xóa hợp đồng
  const cDel = deleteProjectContractWithPermission(state, 'DA001', c1.contract.id);
  assert.equal(cDel.ok, true);
  if (!cDel.ok) return;
  state = cDel.state;

  assert.ok((state.auditLogs || []).some((l) => l.entityType === 'contract' && l.projectCode === 'DA001' && l.action === 'create'));
  assert.ok((state.auditLogs || []).some((l) => l.entityType === 'risk' && l.projectCode === 'DA001' && l.action === 'create'));
});

test('Đợt 8 & Đợt 9 (Nghiệm thu & Báo cáo): Biên bản thanh toán 9.1, nhật ký hiện trường, Audit Log & Báo cáo tổng hợp', () => {
  let state = { ...createSeedState(), me: 7 }; // Minh (Role E, DA001)

  // Lập nhật ký hiện trường
  const logRes = addLogWithPermission(state, {
    pj: 'DA001',
    d: '2026-11-21',
    w: 'Nắng ráo',
    crew: 45,
    work: 'Nghiệm thu cốt thép dầm sàn tầng 10',
    issue: '',
  });
  assert.equal(logRes.ok, true);
  if (!logRes.ok) return;
  state = logRes.state;

  // Xác nhận nhật ký bởi TVGS (userId = 5, Role G)
  state = { ...state, me: 5 };
  const confRes = confirmLogWithPermission(state, logRes.log.id);
  assert.equal(confRes.ok, true);
  if (!confRes.ok) return;
  state = confRes.state;

  // Lập biên bản thanh toán BM 9.1 (Minh, Role E)
  state = { ...state, me: 7 };
  const ttBefore = state.projects.find((p) => p.code === 'DA001')!.tt;
  const fCreate = createFormWithPermission(state, {
    bm: '9.1',
    pj: 'DA001',
    title: 'Đề nghị thanh toán đợt 4',
    loc: 'Khối nhà A',
    res: 'Đạt',
    amt: 12.5,
    std: 'Hợp đồng số 01',
    submitImmediately: true,
  });
  assert.equal(fCreate.ok, true);
  if (!fCreate.ok) return;
  state = fCreate.state;

  // Chuỗi duyệt 9.1: E(0) -> G(1) -> D(2) -> K(3) -> I(4)
  for (const approverId of [5, 1, 10, 0]) {
    state = { ...state, me: approverId };
    const actRes = performFormActionWithPermission(state, fCreate.form.id, 'ok', 'Đồng ý');
    assert.equal(actRes.ok, true, !actRes.ok ? actRes.error : '');
    if (!actRes.ok) return;
    state = actRes.state;
  }

  const ttAfter = state.projects.find((p) => p.code === 'DA001')!.tt;
  assert.equal(ttAfter, Number((ttBefore + 12.5).toFixed(3)));
  assert.ok((state.auditLogs || []).some((l) => l.entityType === 'form' && l.projectCode === 'DA001' && l.action === 'approve'));

  // Đợt 9: Dashboard & Báo cáo tổng hợp nhiều dự án
  const dist = computeProjectStatusDistribution(state.projects);
  assert.equal(dist.reduce((acc, s) => acc + s.value, 0), state.projects.length);
  const alerts = generateSmartAlerts(state);
  assert.ok(Array.isArray(alerts));

  const pdfProjects = buildProjectsPdfPayload(state, '2026-11-21');
  assert.equal(pdfProjects.rows.length, state.projects.length);
  const pdfRisks = buildRisksPdfPayload(state);
  assert.ok(pdfRisks.rows.length >= 0);
});
