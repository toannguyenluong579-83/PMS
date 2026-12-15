import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURRENT_SEED_VERSION,
  DOCUMENT_FOLDERS,
  FormItem,
  createSeedState,
  migratePMSState,
} from './pmsData';
import {
  DEFAULT_PROJECT_FILTERS,
  DEFAULT_PROJECT_SORT,
  MAX_ATTACHMENT_BYTES,
  MAX_STORED_DOC_BYTES,
  addDocumentWithPermission,
  addLogWithPermission,
  addProjectTaskWithPermission,
  addRiskWithPermission,
  advanceFormAction,
  appendFormAttachments,
  appendLogAttachments,
  calcProjectHealth,
  canAccessProject,
  canDeleteProject,
  canDownloadDocument,
  canEditProject,
  canViewDocumentFolder,
  classifyDocumentHeuristic,
  computeContextualSearch,
  computeMonthlyCashflowForecast,
  computeProjectStatusDistribution,
  confirmLogWithPermission,
  createFormWithPermission,
  createProjectWithPermission,
  createUserWithPermission,
  deleteDocumentWithPermission,
  deleteProjectWithPermission,
  deleteUserWithPermission,
  detectOverdueTasks,
  filterProjects,
  generateSmartAlerts,
  getCurrentUser,
  getFormStatusLabel,
  getProjectLifecycleStatus,
  getProjectPlannedEndDate,
  getUserFolderPermissions,
  getUserProjectPermissions,
  getVisibleDocuments,
  isFormMyTurn,
  listProjectInvestors,
  nextProjectSort,
  performFormActionWithPermission,
  removeFormAttachment,
  removeLogAttachment,
  removeProjectTaskWithPermission,
  replaceProjectTasksWithPermission,
  resetUserPasswordByAdminWithPermission,
  resolveRiskWithPermission,
  setUserBulkFolderPermissionsWithPermission,
  setUserBulkProjectPermissionsWithPermission,
  setUserFolderPermissionsWithPermission,
  setUserPasswordHash,
  setUserProjectPermissionsWithPermission,
  sortProjects,
  suggestNextFormId,
  suggestNextProjectCode,
  updateOwnProfile,
  updateProjectFinancialWithPermission,
  updateProjectTaskScheduleWithPermission,
  updateUserByAdminWithPermission,
  updateUserProjectsWithPermission,
} from './pmsEngine';

test('seed portfolio includes 10 projects DA001 through DA010 with diverse investors and statuses', () => {
  const state = createSeedState();
  assert.equal(state.projects.length, 10);
  assert.deepEqual(
    state.projects.map((p) => p.code),
    ['DA001', 'DA002', 'DA003', 'DA004', 'DA005', 'DA006', 'DA007', 'DA008', 'DA009', 'DA010']
  );
  state.projects.forEach((p) => {
    assert.equal(p.tasks.length, 6);
  });
});

test('calcProjectHealth detects DA001 budget overrun and schedule gap accurately', () => {
  const state = createSeedState();
  const da001 = state.projects.find((p) => p.code === 'DA001')!;
  const health = calcProjectHealth(da001);
  assert.equal(health.over, 20);
  assert.equal(health.st, 'R');
  assert.ok(health.late.length >= 1);

  const da003 = state.projects.find((p) => p.code === 'DA003')!;
  const h3 = calcProjectHealth(da003);
  assert.equal(h3.over, -20);
  assert.equal(h3.st, 'G');
});

test('PL02 workflow RBAC transitions advance and reject properly', () => {
  const state = createSeedState();
  // Form 3.1-DA005-007 is st=0 (Draft), chain='G'
  const draft = state.forms.find((f) => f.bm === '3.1' && f.st === 0)!;
  const eng = state.users[7]; // Minh, role E, assigned DA001, DA005, DA006
  const sup = state.users[6]; // Đặng Thu I, role G, assigned DA003..DA005, DA008..DA010

  assert.equal(isFormMyTurn(state, draft), true);
  assert.equal(getFormStatusLabel(draft), 'Nháp');

  const submitted = advanceFormAction(draft, 'ok', eng);
  assert.equal(submitted.st, 1);
  assert.equal(getFormStatusLabel(submitted), 'Chờ Giám sát');

  const approved = advanceFormAction(submitted, 'ok', sup);
  assert.equal(approved.st, 2);
  assert.equal(getFormStatusLabel(approved), 'Đã duyệt');
  assert.ok(approved.sg?.G?.n === sup.name);

  const rejected = advanceFormAction(submitted, 'no', sup);
  assert.equal(rejected.st, -1);
  assert.equal(getFormStatusLabel(rejected), 'Bị từ chối');

  const reopened = advanceFormAction(rejected, 're', eng);
  assert.equal(reopened.st, 0);
  assert.equal(reopened.v, 2);
});

test('generateSmartAlerts produces budget, late task, stale form, and high risk alerts', () => {
  const state = createSeedState();
  state.me = 0; // GĐ đầu tư sees all 10 projects
  const alerts = generateSmartAlerts(state);
  assert.ok(alerts.some((a) => a.id === 'budget-over-DA001' && a.severity === 'R'));
  assert.ok(alerts.some((a) => a.id === 'budget-over-DA007' && a.severity === 'R'));
  assert.ok(alerts.some((a) => a.category === 'approval' && a.projectCode === 'DA001'));
  assert.ok(alerts.some((a) => a.category === 'risk' && a.projectCode === 'DA004'));
});

test('computeContextualSearch finds Vietnamese semantic matches across logs, risks, and docs', () => {
  const state = createSeedState();
  state.me = 0;

  const equipResults = computeContextualSearch(state, 'thiet bi dam dui');
  assert.ok(equipResults.some((r) => r.type === 'log' && r.projectCode === 'DA001'));

  const moneyResults = computeContextualSearch(state, 'giai ngan thanh toan');
  assert.ok(moneyResults.some((r) => r.projectCode === 'DA001' && r.type === 'document'));
});

test('classifyDocumentHeuristic maps Vietnamese construction filenames to PL02 codes', () => {
  const res1 = classifyDocumentHeuristic('De_nghi_thanh_toan_dot_4_DA007.pdf', 'Gia tri 15 ty');
  assert.equal(res1.bmCode, '9.1');
  assert.equal(res1.projectCode, 'DA007');

  const res2 = classifyDocumentHeuristic('Bien_ban_nghiem_thu_cot_thep_DA003.docx');
  assert.equal(res2.bmCode, '3.2');
  assert.equal(res2.projectCode, 'DA003');
});

test('computeProjectStatusDistribution classifies all 10 seed projects accurately', () => {
  const state = createSeedState();
  const da001 = state.projects.find((p) => p.code === 'DA001')!;
  const da002 = state.projects.find((p) => p.code === 'DA002')!;
  const da005 = state.projects.find((p) => p.code === 'DA005')!;
  const da008 = state.projects.find((p) => p.code === 'DA008')!;

  assert.equal(getProjectLifecycleStatus(da001), 'delayed');
  assert.equal(getProjectLifecycleStatus(da002), 'attention');
  assert.equal(getProjectLifecycleStatus(da005), 'in_progress');
  assert.equal(getProjectLifecycleStatus(da008), 'completed');

  const dist = computeProjectStatusDistribution(state.projects);
  const byKey = Object.fromEntries(dist.map((s) => [s.key, s]));
  assert.deepEqual(byKey.delayed.projectCodes, ['DA001', 'DA004']);
  assert.deepEqual(byKey.in_progress.projectCodes, ['DA003', 'DA005', 'DA009']);
  assert.deepEqual(byKey.attention.projectCodes, ['DA002', 'DA006', 'DA007', 'DA010']);
  assert.deepEqual(byKey.completed.projectCodes, ['DA008']);
});

test('detectOverdueTasks compares current date with planned end date and excludes completed tasks', () => {
  const state = createSeedState();
  const overdueNov16 = detectOverdueTasks(state.projects, '2026-11-16');
  assert.equal(overdueNov16.length, 1);
  assert.equal(overdueNov16[0].projectCode, 'DA004');
  assert.equal(overdueNov16[0].taskName, 'Đấu thầu');
  assert.equal(overdueNov16[0].overdueDays, 48);
  assert.equal(overdueNov16[0].severity, 'R');

  const overdueDec05 = detectOverdueTasks(state.projects, '2026-12-05');
  assert.equal(overdueDec05.length, 2);
  assert.equal(overdueDec05[0].taskName, 'Đấu thầu');
  assert.equal(overdueDec05[1].taskName, 'Thi công móng');
  assert.equal(overdueDec05[1].overdueDays, 6);
  assert.equal(overdueDec05[1].severity, 'Y');
});

test('filterProjects filters 10-project portfolio by start date, budget tier, investor, and query', () => {
  const state = createSeedState();
  const investors = listProjectInvestors(state.projects);
  assert.ok(investors.includes('Ban Quản lý Khu công nghiệp'));
  assert.ok(investors.includes('Sở Y tế Đà Nẵng'));

  const q1 = filterProjects(state.projects, {
    ...DEFAULT_PROJECT_FILTERS,
    startPeriod: 'q1_2026',
  });
  assert.deepEqual(
    q1.map((p) => p.code),
    ['DA001', 'DA002', 'DA003', 'DA006', 'DA007']
  );

  const h2 = filterProjects(state.projects, {
    ...DEFAULT_PROJECT_FILTERS,
    startPeriod: 'h2_2026',
  });
  assert.deepEqual(
    h2.map((p) => p.code),
    ['DA010']
  );

  const over500 = filterProjects(state.projects, {
    ...DEFAULT_PROJECT_FILTERS,
    budgetRange: 'over_500',
  });
  assert.deepEqual(
    over500.map((p) => p.code),
    ['DA002', 'DA006', 'DA007']
  );

  const kcnUnder300 = filterProjects(state.projects, {
    ...DEFAULT_PROJECT_FILTERS,
    investor: 'Ban Quản lý Khu công nghiệp',
    budgetRange: 'under_300',
  });
  assert.deepEqual(
    kcnUnder300.map((p) => p.code),
    ['DA004', 'DA005']
  );

  const searchBenhVien = filterProjects(state.projects, {
    ...DEFAULT_PROJECT_FILTERS,
    query: 'benh vien',
  });
  assert.deepEqual(
    searchBenhVien.map((p) => p.code),
    ['DA009']
  );
});

test('computeMonthlyCashflowForecast aggregates monthly series across all 10 projects', () => {
  const state = createSeedState();
  const res = computeMonthlyCashflowForecast(state.projects, '2026-11-16', state.forms);

  assert.equal(res.currentMonthKey, '2026-11');
  assert.ok(res.series.length >= 12);
  assert.equal(res.series[0].monthKey, '2025-10'); // DA008 started Oct 2025
  assert.equal(res.totalPlanned, 4885); // 2465 + 625 + 850 + 215 + 445 + 285
  assert.equal(res.totalActual, 1500); // 680 + 260 + 210 + 170 + 115 + 65
  assert.equal(res.pendingPaymentFormsTotal, 20);

  const currentPoint = res.series.find((p) => p.monthKey === '2026-11');
  assert.ok(currentPoint);
  assert.equal(currentPoint.isCurrentMonth, true);
  assert.ok(currentPoint.actualMonthly !== null && currentPoint.actualCumulative !== null);

  const futurePoints = res.series.filter((p) => p.monthKey > '2026-11');
  assert.ok(futurePoints.length >= 1);
  futurePoints.forEach((fp) => {
    assert.equal(fp.actualMonthly, null);
    assert.equal(fp.actualCumulative, null);
    assert.ok(fp.plannedMonthly > 0);
  });

  const lastPoint = res.series[res.series.length - 1];
  assert.ok(Math.abs(lastPoint.plannedCumulative - res.totalPlanned) < 1.5);
});

test('multi-level approval preserves attached files across tiers and supports removal and search', () => {
  const state = createSeedState();
  state.me = 0;
  const eng = state.users[7]; // Minh (E)
  const sup = state.users[6]; // Đặng Thu I (G)
  const draft = state.forms.find((f) => f.bm === '3.1' && f.st === 0)!;

  const withFile1 = appendFormAttachments(
    draft,
    [
      {
        id: 'ATT-1',
        fileName: 'Ban_ve_cot_truc5_DA005.pdf',
        mimeType: 'application/pdf',
        sizeBytes: 124_000,
        uploadedBy: eng.name,
        roleCode: eng.role,
        stepIndex: 0,
        uploadedAt: '2026-11-16',
        dataUrl: 'data:application/pdf;base64,JVBERi0xLjQ=',
      },
    ],
    eng
  );
  assert.equal(withFile1.attachments?.length, 1);

  const atSupervisor = advanceFormAction(withFile1, 'ok', eng);
  const withFile2 = appendFormAttachments(
    atSupervisor,
    [
      {
        id: 'ATT-2',
        fileName: 'Anh_kiem_tra_giam_sat.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 85_000,
        uploadedBy: sup.name,
        roleCode: sup.role,
        stepIndex: 1,
        uploadedAt: '2026-11-16',
        dataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
      },
    ],
    sup
  );
  const approved = advanceFormAction(withFile2, 'ok', sup);
  assert.equal(approved.st, 2);
  assert.equal(approved.attachments?.length, 2);

  const afterRemove = removeFormAttachment(approved, 'ATT-2');
  assert.equal(afterRemove.attachments?.length, 1);
  assert.equal(afterRemove.attachments?.[0].id, 'ATT-1');

  state.forms = state.forms.map((f) => (f.id === draft.id ? approved : f));
  const searchHits = computeContextualSearch(state, 'truc5');
  assert.ok(searchHits.some((r) => r.type === 'form' && r.id === `form-${draft.id}`));
});

test('sortProjects sorts 10 projects by name, budget, and planned endDate ascending and descending', () => {
  const state = createSeedState();
  const rows = state.projects.map((p) => ({ p }));

  const defaultOrder = sortProjects(rows, DEFAULT_PROJECT_SORT).map((r) => r.p.code);
  assert.equal(defaultOrder.length, 10);
  assert.equal(defaultOrder[0], 'DA001');
  assert.equal(defaultOrder[9], 'DA010');

  const budgetAsc = sortProjects(rows, { field: 'budget', direction: 'asc' });
  for (let i = 1; i < budgetAsc.length; i++) {
    assert.ok(budgetAsc[i - 1].p.tmdt <= budgetAsc[i].p.tmdt);
  }
  assert.equal(budgetAsc[0].p.code, 'DA004');
  assert.equal(budgetAsc[budgetAsc.length - 1].p.code, 'DA002');

  const endAsc = sortProjects(rows, { field: 'endDate', direction: 'asc' });
  for (let i = 1; i < endAsc.length; i++) {
    assert.ok(
      getProjectPlannedEndDate(endAsc[i - 1].p) <= getProjectPlannedEndDate(endAsc[i].p)
    );
  }
  assert.equal(endAsc[0].p.code, 'DA008');

  const nameAsc = sortProjects(rows, { field: 'name', direction: 'asc' });
  for (let i = 1; i < nameAsc.length; i++) {
    assert.ok(
      nameAsc[i - 1].p.name.localeCompare(nameAsc[i].p.name, 'vi', { sensitivity: 'base' }) <= 0
    );
  }

  const s1 = nextProjectSort(DEFAULT_PROJECT_SORT, 'budget');
  assert.deepEqual(s1, { field: 'budget', direction: 'asc' });
  const s2 = nextProjectSort(s1, 'budget');
  assert.deepEqual(s2, { field: 'budget', direction: 'desc' });
});

test('RBAC: only Giám đốc đầu tư (role I) can create new projects and assign initial staff', () => {
  const state = createSeedState();
  assert.equal(suggestNextProjectCode(state.projects), 'DA011');

  // Non-director roles are rejected
  for (const userId of [1, 5, 7, 10]) {
    const blocked = createProjectWithPermission(
      { ...state, me: userId },
      {
        code: 'DA011',
        name: 'Dự án thử nghiệm',
        investor: 'Sở Xây dựng',
        start: '2026-11-16',
        tmdt: 300,
        bud: 220,
      }
    );
    assert.equal(blocked.ok, false);
  }

  // Giám đốc đầu tư (me = 0) succeeds
  const created = createProjectWithPermission(
    { ...state, me: 0 },
    {
      code: 'da011',
      name: 'Khu phức hợp Công nghệ Cao',
      investor: 'Sở KH&CN Đà Nẵng',
      start: '2026-11-16',
      tmdt: 480,
      bud: 350,
      assignedUserIds: [7, 6],
    }
  );
  assert.equal(created.ok, true);
  if (!created.ok) return;

  assert.equal(created.state.projects.length, 11);
  assert.equal(created.project.code, 'DA011');
  assert.equal(created.project.tasks.length, 6);
  assert.ok(created.state.users.find((u) => u.id === 7)!.pj.includes('DA011'));
  assert.ok(created.state.users.find((u) => u.id === 6)!.pj.includes('DA011'));

  // Duplicate project code rejected
  const dup = createProjectWithPermission(created.state, {
    code: 'DA011',
    name: 'Trùng mã',
    investor: 'A',
    start: '2026-11-16',
    tmdt: 100,
    bud: 80,
  });
  assert.equal(dup.ok, false);
});

test('RBAC: only Giám đốc đầu tư can create, assign, and delete project personnel safely', () => {
  const base = createSeedState();

  // Engineer cannot create or delete personnel
  const deniedAdd = createUserWithPermission(
    { ...base, me: 7 },
    { name: 'Trần Văn Mới', email: 'moi@pms.vn', role: 'E', pj: ['DA001'] }
  );
  assert.equal(deniedAdd.ok, false);

  const deniedDel = deleteUserWithPermission({ ...base, me: 1 }, 7);
  assert.equal(deniedDel.ok, false);

  // Giám đốc đầu tư creates new personnel assigned to DA006
  const adminState = { ...base, me: 0 };
  const added = createUserWithPermission(adminState, {
    name: 'Ngô Quốc Bảo',
    email: 'Bao.Ngo@PMS.VN',
    role: 'E',
    pj: ['DA006', 'da007'],
  });
  assert.equal(added.ok, true);
  if (!added.ok) return;
  assert.equal(added.user.id, 11);
  assert.equal(added.user.email, 'bao.ngo@pms.vn');
  assert.equal(added.user.mustChangePassword, true);
  assert.deepEqual(added.user.pj, ['DA006', 'DA007']);

  // Update personnel project participation
  const updated = updateUserProjectsWithPermission(added.state, added.user.id, ['DA006', 'DA010']);
  assert.equal(updated.ok, true);
  if (!updated.ok) return;
  assert.deepEqual(
    updated.state.users.find((u) => u.id === added.user.id)?.pj,
    ['DA006', 'DA010']
  );

  // Cannot delete active self or the only Giám đốc đầu tư
  const selfDelete = deleteUserWithPermission(updated.state, 0);
  assert.equal(selfDelete.ok, false);

  // Delete an earlier user (e.g. id = 4) and verify active user lookup by ID remains exact
  const deletedEarlier = deleteUserWithPermission({ ...updated.state, me: 0 }, 4);
  assert.equal(deletedEarlier.ok, true);
  if (!deletedEarlier.ok) return;
  assert.equal(deletedEarlier.state.users.some((u) => u.id === 4), false);

  // Switching me = 11 still resolves to Ngô Quốc Bảo even after deleting id 4
  const afterSwitch = { ...deletedEarlier.state, me: 11 };
  assert.equal(getCurrentUser(afterSwitch).name, 'Ngô Quốc Bảo');

  // Creating another user generates unique id = 12 (no collision with .length!)
  const secondAdd = createUserWithPermission(deletedEarlier.state, {
    name: 'Lê Thanh Hằng',
    email: 'hang.le@pms.vn',
    role: 'G',
    pj: ['DA006'],
  });
  assert.equal(secondAdd.ok, true);
  if (!secondAdd.ok) return;
  assert.equal(secondAdd.user.id, 12);
});

test('RBAC granular matrix: Giám đốc đầu tư customizes view/edit/delete per user per project', () => {
  const base = createSeedState();
  const minh = base.users.find((u) => u.id === 7)!; // Engineer on DA001, DA005, DA006
  const dirA = base.users.find((u) => u.id === 1)!; // Project Director on DA001, DA002

  // Verify default role permissions
  assert.deepEqual(getUserProjectPermissions(base.users[0], 'DA001'), {
    view: true,
    edit: true,
    delete: true,
  });
  assert.deepEqual(getUserProjectPermissions(minh, 'DA001'), {
    view: true,
    edit: true,
    delete: false,
  });
  assert.deepEqual(getUserProjectPermissions(minh, 'DA002'), {
    view: false,
    edit: false,
    delete: false,
  });
  assert.deepEqual(getUserProjectPermissions(dirA, 'DA001'), {
    view: true,
    edit: true,
    delete: true,
  });

  // Non-I roles cannot modify granular permissions
  const denied = setUserProjectPermissionsWithPermission(
    { ...base, me: 1 },
    7,
    'DA001',
    { edit: false }
  );
  assert.equal(denied.ok, false);

  // Director sets Minh on DA001 to view-only (disable edit)
  const restricted = setUserProjectPermissionsWithPermission(
    { ...base, me: 0 },
    7,
    'DA001',
    { edit: false }
  );
  assert.equal(restricted.ok, true);
  if (!restricted.ok) return;
  assert.deepEqual(restricted.permissions, { view: true, edit: false, delete: false });

  const restrictedMinh = restricted.state.users.find((u) => u.id === 7)!;
  assert.equal(canAccessProject(restrictedMinh, 'DA001'), true);
  assert.equal(canEditProject(restrictedMinh, 'DA001'), false);
  assert.equal(canDeleteProject(restrictedMinh, 'DA001'), false);

  // Minh still can submit/edit on DA005 draft, but NOT if draft is on DA001
  const da005Draft = restricted.state.forms.find((f) => f.bm === '3.1' && f.st === 0)!;
  assert.equal(isFormMyTurn({ ...restricted.state, me: 7 }, da005Draft), true);
  const da001Draft = { ...da005Draft, id: '3.1-DA001-TEST', pj: 'DA001' };
  assert.equal(isFormMyTurn({ ...restricted.state, me: 7 }, da001Draft), false);

  // Enabling delete automatically activates view, and granting delete to Minh on DA002 lets Minh delete DA002
  const grantDel = setUserProjectPermissionsWithPermission(
    restricted.state,
    7,
    'DA002',
    { delete: true }
  );
  assert.equal(grantDel.ok, true);
  if (!grantDel.ok) return;
  assert.deepEqual(grantDel.permissions, { view: true, edit: false, delete: true });
  const upgradedMinh = grantDel.state.users.find((u) => u.id === 7)!;
  assert.ok(upgradedMinh.pj.includes('DA002'));
  assert.equal(canDeleteProject(upgradedMinh, 'DA002'), true);

  const deletedByMinh = deleteProjectWithPermission({ ...grantDel.state, me: 7 }, 'DA002');
  assert.equal(deletedByMinh.ok, true);
  if (!deletedByMinh.ok) return;
  assert.equal(deletedByMinh.state.projects.some((p) => p.code === 'DA002'), false);

  // Disabling view revokes edit and delete and removes project from pj
  const revokeView = setUserProjectPermissionsWithPermission(
    grantDel.state,
    7,
    'DA005',
    { view: false }
  );
  assert.equal(revokeView.ok, true);
  if (!revokeView.ok) return;
  assert.deepEqual(revokeView.permissions, { view: false, edit: false, delete: false });
  assert.equal(
    revokeView.state.users.find((u) => u.id === 7)!.pj.includes('DA005'),
    false
  );

  // Cannot revoke active Giám đốc đầu tư self-view
  const selfRevoke = setUserProjectPermissionsWithPermission(
    revokeView.state,
    0,
    'DA001',
    { view: false }
  );
  assert.equal(selfRevoke.ok, false);

  // Bulk permission update across multiple projects
  const bulk = setUserBulkProjectPermissionsWithPermission(
    revokeView.state,
    7,
    ['DA003', 'DA004'],
    { view: true, edit: false, delete: false }
  );
  assert.equal(bulk.ok, true);
  if (!bulk.ok) return;
  const bulkMinh = bulk.state.users.find((u) => u.id === 7)!;
  assert.equal(canAccessProject(bulkMinh, 'DA003'), true);
  assert.equal(canEditProject(bulkMinh, 'DA003'), false);
  assert.equal(canAccessProject(bulkMinh, 'DA004'), true);
});

test('migratePMSState upgrades legacy 5-project seed vaults to 10 projects without losing custom edits', () => {
  const full = createSeedState();
  const legacy5 = {
    ...full,
    seedVersion: undefined,
    revision: 15,
    projects: full.projects.slice(0, 5),
    users: full.users.map((u) =>
      u.id === 7 ? { ...u, pj: ['DA001', 'DA005'] } : u
    ),
  };

  const { state: upgraded, migrated } = migratePMSState(legacy5);
  assert.equal(migrated, true);
  assert.equal(upgraded.seedVersion, CURRENT_SEED_VERSION);
  assert.equal(upgraded.projects.length, 10);
  assert.ok(upgraded.users.find((u) => u.id === 7)!.pj.includes('DA006'));

  // Calling again is a no-op
  const second = migratePMSState(upgraded);
  assert.equal(second.migrated, false);
});

test('createProjectWithPermission accepts custom phase progress, dates, and detailed tasks', () => {
  const base = { ...createSeedState(), me: 0 };

  // Invalid end date < start date should fail cleanly
  const badDates = createProjectWithPermission(base, {
    code: 'DA012',
    name: 'Dự án sai ngày',
    investor: 'Sở Xây dựng',
    start: '2026-11-16',
    tmdt: 200,
    bud: 150,
    tasks: [
      {
        n: 'Pháp lý',
        ps: '2026-12-01',
        pe: '2026-11-01',
        p: 50,
        ae: '',
        detail: 'Hoàn tất hồ sơ 1/500',
      },
    ],
  });
  assert.equal(badDates.ok, false);

  const created = createProjectWithPermission(base, {
    code: 'DA012',
    name: 'Trung tâm Thể thao Hòa Xuân',
    investor: 'Sở VH&TT',
    start: '2026-10-01',
    tmdt: 420,
    bud: 310,
    tasks: [
      {
        n: 'Pháp lý & QH',
        ps: '2026-10-01',
        pe: '2026-11-30',
        p: 100,
        ae: '2026-11-25',
        detail: 'Phê duyệt QH 1/500, ĐTM, GPXD giai đoạn 1',
      },
      {
        n: 'Thi công hạ tầng',
        ps: '2026-12-01',
        pe: '2027-04-30',
        p: 35,
        ae: '',
        detail: 'San nền, ép cọc khu khán đài A',
      },
    ],
  });
  assert.equal(created.ok, true);
  if (!created.ok) return;

  assert.equal(created.project.tasks.length, 2);
  assert.equal(created.project.tasks[0].p, 100);
  assert.equal(created.project.tasks[0].detail, 'Phê duyệt QH 1/500, ĐTM, GPXD giai đoạn 1');
  assert.equal(getProjectPlannedEndDate(created.project), '2027-04-30');

  // Task detail is indexed by contextual search
  const searchHits = computeContextualSearch(created.state, 'khan dai');
  assert.ok(searchHits.some((r) => r.type === 'project' && r.projectCode === 'DA012'));
});

test('schedule mutation helpers enforce RBAC, validate start/end dates, and support add/remove/replace', () => {
  const base = createSeedState();

  // Grant Minh (id=7) view-only on DA001
  const viewOnlyRes = setUserProjectPermissionsWithPermission(
    { ...base, me: 0 },
    7,
    'DA001',
    { view: true, edit: false, delete: false }
  );
  assert.equal(viewOnlyRes.ok, true);
  if (!viewOnlyRes.ok) return;

  const blockedUpdate = updateProjectTaskScheduleWithPermission(
    { ...viewOnlyRes.state, me: 7 },
    'DA001',
    4,
    { ps: '2026-08-01', pe: '2027-01-15', p: 60 }
  );
  assert.equal(blockedUpdate.ok, false);

  // Director (me=0) updates DA001 task 4 start/end dates, %, and detailed sub-work
  const okUpdate = updateProjectTaskScheduleWithPermission(
    { ...viewOnlyRes.state, me: 0 },
    'DA001',
    4,
    {
      ps: '2026-08-01',
      pe: '2027-02-20',
      p: 65,
      detail: 'Đổ bê tông cột tầng 12, lắp dựng cốp pha dầm sàn tầng 13',
    }
  );
  assert.equal(okUpdate.ok, true);
  if (!okUpdate.ok) return;
  const da001 = okUpdate.state.projects.find((p) => p.code === 'DA001')!;
  assert.equal(da001.tasks[4].ps, '2026-08-01');
  assert.equal(da001.tasks[4].pe, '2027-02-20');
  assert.equal(da001.tasks[4].p, 65);
  assert.equal(getProjectPlannedEndDate(da001), '2027-02-20');

  // Reject pe < ps
  const invalidEnd = updateProjectTaskScheduleWithPermission(okUpdate.state, 'DA001', 4, {
    pe: '2026-07-01',
  });
  assert.equal(invalidEnd.ok, false);

  // Add & remove task
  const added = addProjectTaskWithPermission(okUpdate.state, 'DA001', {
    n: 'Cảnh quan & PCCC',
    ps: '2027-01-01',
    pe: '2027-03-01',
    p: 10,
    detail: 'Nghiệm thu hệ thống PCCC và cây xanh nội khu',
  });
  assert.equal(added.ok, true);
  if (!added.ok) return;
  assert.equal(added.state.projects.find((p) => p.code === 'DA001')!.tasks.length, 7);

  const removed = removeProjectTaskWithPermission(added.state, 'DA001', 6);
  assert.equal(removed.ok, true);
  if (!removed.ok) return;
  assert.equal(removed.state.projects.find((p) => p.code === 'DA001')!.tasks.length, 6);

  // Replace tasks atomically
  const replaced = replaceProjectTasksWithPermission(removed.state, 'DA001', [
    {
      n: 'Giai đoạn tổng hợp',
      ps: '2026-01-01',
      pe: '2026-12-31',
      p: 80,
      ae: '',
      detail: 'Theo dõi hợp nhất từ Excel',
    },
  ]);
  assert.equal(replaced.ok, true);
  if (!replaced.ok) return;
  // Cannot delete final remaining task
  const cantDeleteLast = removeProjectTaskWithPermission(replaced.state, 'DA001', 0);
  assert.equal(cantDeleteLast.ok, false);
});

test('site log attachments support appending, removing, seed presence, and contextual search', () => {
  const state = createSeedState();
  state.me = 0;

  const log1 = state.logs.find((l) => l.id === 'LOG-001')!;
  assert.ok(log1.attachments && log1.attachments.length >= 1);

  const eng = state.users.find((u) => u.id === 7)!;
  const newAtt = {
    id: 'ATT-LOG-TEST-1',
    fileName: 'Anh_hien_truong_cot_trucB2.jpg',
    mimeType: 'image/jpeg',
    sizeBytes: 51_200,
    uploadedBy: eng.name,
    roleCode: eng.role,
    stepIndex: 0,
    uploadedAt: '2026-11-16',
    dataUrl: 'data:image/jpeg;base64,/9j/4AAQ',
  };

  const withAdded = appendLogAttachments(log1, [newAtt]);
  assert.equal(withAdded.attachments?.length, (log1.attachments?.length || 0) + 1);
  assert.ok(withAdded.attachments?.some((a) => a.id === 'ATT-LOG-TEST-1'));

  // No-op when adding empty array
  const unchanged = appendLogAttachments(withAdded, []);
  assert.equal(unchanged, withAdded);

  // Contextual search indexes attachment filename and uploader
  const searchState = {
    ...state,
    logs: state.logs.map((l) => (l.id === 'LOG-001' ? withAdded : l)),
  };
  const hits = computeContextualSearch(searchState, 'trucb2');
  assert.ok(hits.some((r) => r.type === 'log' && r.id === 'log-LOG-001'));

  // Remove attachment by ID
  const afterRemove = removeLogAttachment(withAdded, 'ATT-LOG-TEST-1');
  assert.equal(afterRemove.attachments?.length, log1.attachments?.length || 0);
  assert.equal(
    afterRemove.attachments?.some((a) => a.id === 'ATT-LOG-TEST-1'),
    false
  );
});

test('migratePMSState upgrades seedVersion 2 vaults with log attachments and missing dashboard widgets safely', () => {
  const full = createSeedState();
  const v2Vault = {
    ...full,
    seedVersion: 2,
    revision: 8,
    logs: full.logs.map((l) =>
      l.id === 'LOG-001' ? { ...l, attachments: undefined } : l
    ),
    layout: {
      ...full.layout,
      widgetOrder: ['kpis', 'portfolioTable', 'smartAlerts'] as typeof full.layout.widgetOrder,
      hiddenWidgets: ['overdueTasks'] as typeof full.layout.hiddenWidgets,
    },
  };

  const { state: upgraded, migrated } = migratePMSState(v2Vault);
  assert.equal(migrated, true);
  assert.equal(upgraded.seedVersion, CURRENT_SEED_VERSION);
  assert.equal(upgraded.revision, 8);
  const upgradedLog1 = upgraded.logs.find((l) => l.id === 'LOG-001')!;
  assert.ok(upgradedLog1.attachments && upgradedLog1.attachments.length === 1);
  assert.ok(upgraded.layout.widgetOrder.includes('cashflowChart'));
  assert.ok(upgraded.layout.widgetOrder.includes('statusChart'));
  // Explicitly hidden widgets stay hidden and aren't forced back into widgetOrder
  assert.equal(upgraded.layout.widgetOrder.includes('overdueTasks'), false);
});

test('user email uniqueness, admin editing/reset, and own profile/password updates enforce permissions', () => {
  const adminState = { ...createSeedState(), me: 0 };

  const invalid = createUserWithPermission(adminState, {
    name: 'Thiếu Email',
    email: 'not-an-email',
    role: 'E',
    pj: ['DA001'],
  });
  assert.equal(invalid.ok, false);

  const dupEmail = createUserWithPermission(adminState, {
    name: 'Trùng Email',
    email: 'MINH@PMS.VN',
    role: 'E',
    pj: ['DA001'],
  });
  assert.equal(dupEmail.ok, false);

  const nonAdminEdit = updateUserByAdminWithPermission({ ...adminState, me: 7 }, 8, {
    email: 'new8@pms.vn',
  });
  assert.equal(nonAdminEdit.ok, false);
  const nonAdminReset = resetUserPasswordByAdminWithPermission({ ...adminState, me: 7 }, 8);
  assert.equal(nonAdminReset.ok, false);

  const edited = updateUserByAdminWithPermission(adminState, 8, {
    email: 'ha.new@pms.vn',
    phone: '0912345678',
    department: 'Ban QLDA Miền Nam',
  });
  assert.equal(edited.ok, true);
  if (!edited.ok) return;
  assert.equal(edited.user.email, 'ha.new@pms.vn');
  assert.equal(edited.user.phone, '0912345678');

  const profileUpdated = updateOwnProfile(edited.state, 8, {
    name: 'Đỗ Thu Hà (Cập nhật)',
    phone: '0988777666',
    department: 'Khối Hạ tầng',
  });
  assert.equal(profileUpdated.ok, true);
  if (!profileUpdated.ok) return;
  assert.equal(profileUpdated.user.name, 'Đỗ Thu Hà (Cập nhật)');

  const hashSet = setUserPasswordHash(profileUpdated.state, 8, 'v1$abc$1234');
  assert.equal(hashSet.ok, true);
  if (!hashSet.ok) return;
  assert.equal(hashSet.state.users.find((u) => u.id === 8)?.mustChangePassword, false);

  const reset = resetUserPasswordByAdminWithPermission(hashSet.state, 8);
  assert.equal(reset.ok, true);
  if (!reset.ok) return;
  assert.equal(reset.user.passwordHash, undefined);
  assert.equal(reset.user.mustChangePassword, true);
});

test('advanceFormAction records approval & rejection notes across tiers and indexes them in search', () => {
  const state = createSeedState();
  const draftForm = {
    id: 'DA001-3.2-99',
    bm: '3.2',
    pj: 'DA001',
    title: 'Nghiệm thu cốp pha dầm sàn tầng 12',
    loc: 'Tầng 12',
    res: 'Đạt',
    amt: 0,
    std: 'TCVN 4453:1995',
    note: 'Trình nghiệm thu đợt 12',
    by: 'Minh',
    d: '2026-11-18',
    st: 0,
    v: 1,
    log: [],
    attachments: [],
    approvalNotes: [],
  };

  const engineer = state.users.find((u) => u.role === 'E')!;
  const supervisor = state.users.find((u) => u.role === 'G')!;
  const director = state.users.find((u) => u.role === 'D')!;

  // Step 0 -> 1 (Engineer submits with note)
  const submitted = advanceFormAction(
    draftForm,
    'ok',
    engineer,
    '2026-11-18',
    'Đã hoàn thiện hồ sơ bản vẽ hoàn công tầng 12'
  );
  assert.equal(submitted.st, 1);
  assert.equal(submitted.note, 'Đã hoàn thiện hồ sơ bản vẽ hoàn công tầng 12');
  assert.equal(submitted.approvalNotes?.length, 1);
  assert.equal(submitted.approvalNotes?.[0].roleCode, 'E');
  assert.equal(submitted.approvalNotes?.[0].action, 'ok');
  assert.ok(submitted.log[0].includes('Ghi chú: "Đã hoàn thiện hồ sơ bản vẽ hoàn công tầng 12"'));

  // Step 1 -> 0 (Supervisor requests revision with reason)
  const returned = advanceFormAction(
    submitted,
    'back',
    supervisor,
    '2026-11-18',
    'Thiếu phiếu kết quả nén mẫu bê tông R7'
  );
  assert.equal(returned.st, 0);
  assert.equal(returned.note, 'Thiếu phiếu kết quả nén mẫu bê tông R7');
  assert.equal(returned.approvalNotes?.length, 2);
  assert.equal(returned.approvalNotes?.[1].action, 'back');

  // Re-submit & pass supervisor -> Director rejects with reason
  const resubmitted = advanceFormAction(returned, 'ok', engineer, '2026-11-18', 'Đã bổ sung R7');
  const approvedBySup = advanceFormAction(resubmitted, 'ok', supervisor, '2026-11-18', '');
  assert.equal(approvedBySup.note, 'Đã bổ sung R7'); // empty optional note preserves prior latest note
  assert.equal(approvedBySup.approvalNotes?.length, 3); // didn't push empty note entry

  const rejected = advanceFormAction(
    approvedBySup,
    'no',
    director,
    '2026-11-18',
    'Sai quy cách thép đai cột biên so với thiết kế'
  );
  assert.equal(rejected.st, -1);
  assert.equal(rejected.note, 'Sai quy cách thép đai cột biên so với thiết kế');
  assert.equal(rejected.approvalNotes?.length, 4);
  assert.equal(rejected.approvalNotes?.[3].action, 'no');
  assert.equal(rejected.approvalNotes?.[3].roleCode, 'D');

  // Reopen with note
  const reopened = advanceFormAction(
    rejected,
    're',
    engineer,
    '2026-11-19',
    'Đã thay thế đúng cốt thép đai'
  );
  assert.equal(reopened.st, 0);
  assert.equal(reopened.v, 2);
  assert.equal(reopened.approvalNotes?.length, 5);
  assert.equal(reopened.approvalNotes?.[4].action, 're');

  // Contextual search indexes approvalNotes & rejection reasons
  const searchState = { ...state, forms: [reopened, ...state.forms] };
  const hits = computeContextualSearch(searchState, 'thép đai cột biên');
  assert.ok(hits.some((r) => r.type === 'form' && r.id === 'form-DA001-3.2-99'));
});

test('document folder RBAC: defaults locked for staff, only Giám đốc đầu tư grants view/download, and enforces upload/delete/search', () => {
  const base = createSeedState();
  const director = base.users.find((u) => u.role === 'I')!;
  const dirA = base.users.find((u) => u.id === 1)!; // Project Director on DA001, DA002
  const minh = base.users.find((u) => u.id === 7)!; // Engineer on DA001, DA005, DA006

  // All 5 structured folders exist with seed documents & downloadable dataUrl
  assert.deepEqual(
    DOCUMENT_FOLDERS.map((f) => f.id),
    ['hop_dong', 'thanh_toan', 'phap_ly', 'bao_cao_tuan', 'bao_cao_thang']
  );
  DOCUMENT_FOLDERS.forEach((f) => {
    assert.deepEqual(getUserFolderPermissions(director, f.id), { view: true, download: true });
    assert.deepEqual(getUserFolderPermissions(dirA, f.id), { view: false, download: false });
    assert.deepEqual(getUserFolderPermissions(minh, f.id), { view: false, download: false });
    const seedDoc = base.documents.find((d) => d.folderId === f.id);
    assert.ok(seedDoc, `Expected seed doc for folder ${f.id}`);
    assert.ok(seedDoc.dataUrl?.startsWith('data:'));
  });

  // Non-director cannot change folder permissions
  const deniedGrant = setUserFolderPermissionsWithPermission(
    { ...base, me: dirA.id },
    minh.id,
    'hop_dong',
    { view: true, download: true }
  );
  assert.equal(deniedGrant.ok, false);

  const deniedBulk = setUserBulkFolderPermissionsWithPermission(
    { ...base, me: dirA.id },
    minh.id,
    ['hop_dong'],
    { view: true, download: false }
  );
  assert.equal(deniedBulk.ok, false);

  // Cannot revoke director permissions
  const directorRevoke = setUserFolderPermissionsWithPermission(
    { ...base, me: director.id },
    director.id,
    'hop_dong',
    { view: false }
  );
  assert.equal(directorRevoke.ok, false);

  // Before permission: Minh cannot see folder docs or upload into hop_dong, nor find them via contextual search
  const minhVisibleBefore = getVisibleDocuments({ ...base, me: minh.id });
  assert.equal(
    minhVisibleBefore.some((d) => d.folderId === 'hop_dong'),
    false
  );
  const blockedUpload = addDocumentWithPermission(
    { ...base, me: minh.id },
    {
      id: 'DOC-TEST-BLOCKED',
      fileName: 'HD_BiMat_DA001.pdf',
      sizeBytes: 1024,
      mimeType: 'application/pdf',
      projectCode: 'DA001',
      folderId: 'hop_dong',
      bmCode: '9.1',
      docCategory: 'Hợp Đồng',
      summary: 'Hợp đồng bí mật',
      tags: ['hợp đồng'],
      uploadedBy: minh.name,
      createdAt: '2026-11-18',
      confidence: 100,
      classifiedBy: 'manual-folder',
      contentSnippet: 'Nội dung hợp đồng gói thầu bí mật',
    }
  );
  assert.equal(blockedUpload.ok, false);
  const hiddenSearchHits = computeContextualSearch({ ...base, me: minh.id }, 'Hợp đồng tổng thầu EPC');
  assert.equal(
    hiddenSearchHits.some((h) => h.id === 'doc-DOC-004'),
    false
  );

  // Director grants Minh view-only on hop_dong, and download:true on bao_cao_tuan (which auto-enables view)
  const grantViewOnly = setUserFolderPermissionsWithPermission(
    { ...base, me: director.id },
    minh.id,
    'hop_dong',
    { view: true }
  );
  assert.equal(grantViewOnly.ok, true);
  if (!grantViewOnly.ok) return;
  assert.deepEqual(grantViewOnly.permissions, { view: true, download: false });

  const grantDownload = setUserFolderPermissionsWithPermission(
    grantViewOnly.state,
    minh.id,
    'bao_cao_tuan',
    { download: true }
  );
  assert.equal(grantDownload.ok, true);
  if (!grantDownload.ok) return;
  assert.deepEqual(grantDownload.permissions, { view: true, download: true });

  const updatedMinh = grantDownload.state.users.find((u) => u.id === minh.id)!;
  assert.equal(canViewDocumentFolder(updatedMinh, 'hop_dong'), true);
  assert.equal(canViewDocumentFolder(updatedMinh, 'thanh_toan'), false);

  const hopDongDoc = grantDownload.state.documents.find((d) => d.folderId === 'hop_dong')!;
  const tuanDoc = grantDownload.state.documents.find((d) => d.folderId === 'bao_cao_tuan')!;
  assert.equal(canDownloadDocument(updatedMinh, hopDongDoc), false); // View-only!
  assert.equal(canDownloadDocument(updatedMinh, tuanDoc), true); // View + Download!

  // Minh can now find hop_dong docs in contextual search & upload to hop_dong on assigned project DA001
  const allowedSearchHits = computeContextualSearch(
    { ...grantDownload.state, me: minh.id },
    'Hợp đồng tổng thầu EPC'
  );
  assert.ok(allowedSearchHits.some((h) => h.id === 'doc-DOC-004'));

  const allowedUpload = addDocumentWithPermission(
    { ...grantDownload.state, me: minh.id },
    {
      id: 'DOC-TEST-MINH',
      fileName: 'PhuLuc_HopDong_DA001.txt',
      sizeBytes: 512,
      mimeType: 'text/plain',
      projectCode: 'DA001',
      folderId: 'hop_dong',
      bmCode: '9.1',
      docCategory: 'Hợp Đồng',
      summary: 'Phụ lục tiến độ DA001',
      tags: ['hợp đồng'],
      uploadedBy: minh.name,
      createdAt: '2026-11-18',
      confidence: 100,
      classifiedBy: 'manual-folder',
      contentSnippet: 'Nội dung phụ lục',
    }
  );
  assert.equal(allowedUpload.ok, true);
  if (!allowedUpload.ok) return;

  // Another non-director user (dirA) cannot delete Minh's uploaded doc, nor delete seed doc uploaded by Phương Anh
  const dirACantDeleteSeed = deleteDocumentWithPermission(
    { ...allowedUpload.state, me: dirA.id },
    hopDongDoc.id
  );
  assert.equal(dirACantDeleteSeed.ok, false);

  // Director can delete any doc; turning off view auto-revokes download
  const revokeTuan = setUserFolderPermissionsWithPermission(
    { ...allowedUpload.state, me: director.id },
    minh.id,
    'bao_cao_tuan',
    { view: false }
  );
  assert.equal(revokeTuan.ok, true);
  if (!revokeTuan.ok) return;
  assert.deepEqual(revokeTuan.permissions, { view: false, download: false });

  // Bulk grant by Director enables selected folders at once
  const bulkGranted = setUserBulkFolderPermissionsWithPermission(
    revokeTuan.state,
    minh.id,
    ['phap_ly', 'bao_cao_thang'],
    { view: false, download: true }
  );
  assert.equal(bulkGranted.ok, true);
  if (!bulkGranted.ok) return;
  const bulkMinh = bulkGranted.state.users.find((u) => u.id === minh.id)!;
  assert.deepEqual(getUserFolderPermissions(bulkMinh, 'phap_ly'), { view: true, download: true });
  assert.deepEqual(getUserFolderPermissions(bulkMinh, 'bao_cao_thang'), { view: true, download: true });

  const deletedByDirector = deleteDocumentWithPermission(
    { ...bulkGranted.state, me: director.id },
    'DOC-TEST-MINH'
  );
  assert.equal(deletedByDirector.ok, true);
  if (!deletedByDirector.ok) return;
  assert.equal(
    deletedByDirector.state.documents.some((d) => d.id === 'DOC-TEST-MINH'),
    false
  );
});

test('migratePMSState upgrades seedVersion 4 vaults to version 5 with structured document folders', () => {
  const full = createSeedState();
  const v4Vault = {
    ...full,
    seedVersion: 4,
    revision: 22,
    documents: full.documents.filter((d) => ['DOC-001', 'DOC-002', 'DOC-003'].includes(d.id)).map((d) => ({
      ...d,
      folderId: undefined,
      dataUrl: undefined,
    })),
  };

  const { state: upgraded, migrated } = migratePMSState(v4Vault);
  assert.equal(migrated, true);
  assert.equal(upgraded.seedVersion, CURRENT_SEED_VERSION);
  assert.equal(upgraded.revision, 22);

  // DOC-002 gets mapped to thanh_toan and missing folder seed docs (DOC-004..007) are appended
  const doc002 = upgraded.documents.find((d) => d.id === 'DOC-002')!;
  assert.equal(doc002.folderId, 'thanh_toan');
  DOCUMENT_FOLDERS.forEach((f) => {
    assert.ok(
      upgraded.documents.some((d) => d.folderId === f.id),
      `Migrated state should include seed doc for ${f.id}`
    );
  });

  // Re-running migration is a no-op
  const second = migratePMSState(upgraded);
  assert.equal(second.migrated, false);
});

test('RBAC domain actions enforce project permissions, non-negative finances, zero-division guard & collision-free form IDs', () => {
  const base = createSeedState();
  assert.equal(MAX_ATTACHMENT_BYTES, 10 * 1024 * 1024);
  assert.equal(MAX_STORED_DOC_BYTES, 25 * 1024 * 1024);

  // Collision-free form IDs pick max numeric sequence + 1 even with gaps
  const gappedForms = [
    { ...base.forms[0], id: '3.2-DA001-005' },
    { ...base.forms[0], id: '3.2-DA001-002' },
  ];
  assert.equal(suggestNextFormId(gappedForms, '3.2', 'DA001'), '3.2-DA001-006');

  // View-only engineer cannot create forms, write logs, or update finances
  const restricted = setUserProjectPermissionsWithPermission(
    { ...base, me: 0 },
    7,
    'DA001',
    { edit: false }
  );
  assert.equal(restricted.ok, true);
  if (!restricted.ok) return;

  const minhState = { ...restricted.state, me: 7 };
  assert.equal(
    createFormWithPermission(minhState, {
      bm: '3.2',
      pj: 'DA001',
      title: 'Nghiệm thu thử',
      loc: 'A',
      res: 'Đạt',
      amt: 0,
      std: '',
    }).ok,
    false
  );
  assert.equal(
    addLogWithPermission(minhState, {
      pj: 'DA001',
      d: '2026-11-20',
      w: 'Nắng',
      crew: 20,
      work: 'Đổ bê tông',
      issue: '',
    }).ok,
    false
  );

  // Accountant / Director cannot set negative finances or tmdt <= 0
  const dirState = { ...base, me: 0 };
  assert.equal(updateProjectFinancialWithPermission(dirState, 'DA001', 'tt', -10).ok, false);
  assert.equal(updateProjectFinancialWithPermission(dirState, 'DA001', 'tmdt', 0).ok, false);
  assert.equal(updateProjectFinancialWithPermission(minhState, 'DA001', 'tt', 100).ok, false);

  const finOk = updateProjectFinancialWithPermission(dirState, 'DA001', 'tt', 150);
  assert.equal(finOk.ok, true);

  // Non-supervisor cannot confirm site log; non-D/I cannot resolve risk
  const openLog = base.logs.find((l) => !l.ok)!;
  assert.equal(confirmLogWithPermission({ ...base, me: 7 }, openLog.id).ok, false);
  const openRisk = base.risks.find((r) => r.st !== 'Đã xử lý')!;
  assert.equal(resolveRiskWithPermission({ ...base, me: 7 }, openRisk.id).ok, false);

  // Rejection requires reason in performFormActionWithPermission
  const waitingForm = base.forms.find((f) => f.st === 1 && f.pj === 'DA003')!;
  const noReasonReject = performFormActionWithPermission(
    { ...base, me: 6 },
    waitingForm.id,
    'no',
    ''
  );
  assert.equal(noReasonReject.ok, false);
  const withReasonReject = performFormActionWithPermission(
    { ...base, me: 6 },
    waitingForm.id,
    'no',
    'Chưa đạt tiêu chuẩn nghiệm thu bể số 2'
  );
  assert.equal(withReasonReject.ok, true);

  // Zero tmdt in synthetic project does not produce NaN% in generateSmartAlerts
  const zeroProjState = {
    ...dirState,
    projects: dirState.projects.map((p) =>
      p.code === 'DA001' ? { ...p, tmdt: 0, fc: 0 } : p
    ),
  };
  const alerts = generateSmartAlerts(zeroProjState);
  assert.ok(alerts.every((a) => !a.message.includes('NaN') && !a.message.includes('Infinity')));
});

test('performFormActionWithPermission automatically updates project.tt when BM 9.1 is approved at final step', () => {
  const base = createSeedState();
  const dirUser = base.users.find((u) => u.role === 'I')!;
  const proj = base.projects.find((p) => p.code === 'DA001')!;
  const initialTt = proj.tt;

  const form91: FormItem = {
    id: '9.1-DA001-999',
    bm: '9.1',
    pj: 'DA001',
    title: 'Thanh toán đợt cuối',
    loc: '',
    st: 4,
    amt: 15.5,
    res: '',
    std: '',
    note: '',
    v: 1,
    by: 'Minh',
    d: '2026-11-20',
    log: [],
  };

  const stateWithForm = {
    ...base,
    me: dirUser.id,
    forms: [...base.forms, form91],
  };

  const result = performFormActionWithPermission(
    stateWithForm,
    '9.1-DA001-999',
    'ok',
    'Đã duyệt quyết toán',
    '2026-11-20'
  );

  assert.equal(result.ok, true);
  if (result.ok) {
    const updatedProj = result.state.projects.find((p) => p.code === 'DA001')!;
    assert.equal(updatedProj.tt, Number((initialTt + 15.5).toFixed(3)));
    assert.equal(result.form.st, 5);
  }
});

test('suggestNextFormId avoids collisions and produces unique IDs', () => {
  const forms: FormItem[] = [
    { id: '3.2-DA001-001', bm: '3.2', pj: 'DA001', title: '', loc: '', st: 0, amt: 0, res: '', std: '', note: '', v: 1, by: '', d: '', log: [] },
    { id: '3.2-DA001-002', bm: '3.2', pj: 'DA001', title: '', loc: '', st: 0, amt: 0, res: '', std: '', note: '', v: 1, by: '', d: '', log: [] },
    { id: '3.2-DA001-003', bm: '3.2', pj: 'DA001', title: '', loc: '', st: 0, amt: 0, res: '', std: '', note: '', v: 1, by: '', d: '', log: [] },
  ];
  assert.equal(suggestNextFormId(forms, '3.2', 'DA001'), '3.2-DA001-004');
});

test('Project contracts and legalChecklist fields are supported and migrated seamlessly', () => {
  const seed = createSeedState();
  assert.ok(Array.isArray(seed.projects[0].contracts));
  assert.ok(Array.isArray(seed.projects[0].legalChecklist));

  // Legacy state without contracts / legalChecklist
  const legacyRaw = {
    ...seed,
    seedVersion: 1,
    projects: seed.projects.map((p) => {
      const { contracts: _c, legalChecklist: _l, ...rest } = p;
      return rest;
    }),
  };

  const { state: migrated } = migratePMSState(legacyRaw as any);
  assert.ok(Array.isArray(migrated.projects[0].contracts));
  assert.ok(Array.isArray(migrated.projects[0].legalChecklist));
});








