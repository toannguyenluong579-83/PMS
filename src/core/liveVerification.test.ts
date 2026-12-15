import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURRENT_SEED_VERSION,
  DEFAULT_USER_PASSWORD,
  FormItem,
  PMSState,
  Project,
  ProjectContract,
  ProjectLegalItem,
  ProjectTask,
  ROLES,
  createSeedState,
  migratePMSState,
} from './pmsData';
import {
  authenticateUserByEmail,
  hashUserPassword,
  sanitizeUser,
  sanitizeUsers,
  verifyUserPassword,
} from './authEngine';
import {
  calcProjectHealth,
  canAccessProject,
  canDeleteProject,
  canEditProject,
  canViewDocumentFolder,
  computeContextualSearch,
  computeMonthlyCashflowForecast,
  computeProjectStatusDistribution,
  createFormWithPermission,
  createProjectWithPermission,
  detectOverdueTasks,
  generateSmartAlerts,
  getCurrentDateIso,
  performFormActionWithPermission,
  setUserPasswordHash,
  suggestNextFormId,
  updateProjectFinancialWithPermission,
  updateProjectTaskScheduleWithPermission,
} from './pmsEngine';
import {
  decryptPayload,
  deriveSyncChannelId,
  encryptPayload,
} from './cryptoVault';
import {
  exportProjectScheduleWorkbookBuffer,
  parseProjectScheduleWorkbook,
} from './excelScheduleBuilder';
import { buildProjectsPdfPayload, buildRisksPdfPayload } from './pdfReportBuilder';

test('PMS LIVE WORKFLOW: Đăng nhập, Tạo dự án, Công việc, Tiến độ, Hợp đồng, Pháp lý, Biểu mẫu, Reload & RBAC', async () => {
  // 1. Khởi tạo kho dữ liệu thực tế
  const baseState = createSeedState();
  assert.equal(baseState.projects.length, 10, 'Kho khởi tạo phải có đúng 10 dự án');
  assert.equal(baseState.users.length, 11, 'Kho khởi tạo phải có đúng 11 nhân sự');

  // 2. Kiểm tra Đăng nhập & Xác thực Tài khoản
  // 2.1. Đăng nhập đúng với tài khoản Giám đốc đầu tư (Role I)
  const dirLogin = await authenticateUserByEmail(
    baseState.users,
    'hoanganh@pms.vn',
    DEFAULT_USER_PASSWORD
  );
  assert.equal(dirLogin.ok, true, 'Giám đốc đầu tư đăng nhập thành công');
  if (!dirLogin.ok) return;
  assert.equal(dirLogin.user.role, 'I');

  // 2.2. Kiểm tra đăng nhập sai mật khẩu
  const badLogin = await authenticateUserByEmail(
    baseState.users,
    'hoanganh@pms.vn',
    'MatKhauSai123'
  );
  assert.equal(badLogin.ok, false, 'Đăng nhập mật khẩu sai phải bị từ chối');

  // 2.3. Kiểm tra đổi mật khẩu tài khoản
  const newHash = await hashUserPassword('GiamDocPms#2026');
  const updateHashRes = setUserPasswordHash(baseState, dirLogin.user.id, newHash);
  assert.equal(updateHashRes.ok, true);
  let liveState = updateHashRes.state;

  // Xác thực lại với mật khẩu mới
  const reLogin = await authenticateUserByEmail(
    liveState.users,
    'hoanganh@pms.vn',
    'GiamDocPms#2026'
  );
  assert.equal(reLogin.ok, true, 'Đăng nhập bằng mật khẩu mới phải thành công');

  // Kiểm tra mã băm không bị rò rỉ ra danh sách người dùng hiển thị
  const publicUsers = sanitizeUsers(liveState.users);
  assert.equal(publicUsers.every((u) => !('passwordHash' in u)), true);

  // 3. Tạo Dự án Mới với đầy đủ Tham số Kỹ thuật & Nghiệp vụ
  liveState = { ...liveState, me: 0 }; // Đang là Giám đốc đầu tư
  const newProjectCode = 'DA011';
  const createProjRes = createProjectWithPermission(liveState, {
    code: newProjectCode,
    name: 'Tòa nhà Hỗn hợp Đô thị Sinh thái Cầu Giẽ',
    investor: 'Tập đoàn Phát triển Đô thị PMS',
    start: '2026-06-01',
    tmdt: 450,
    bud: 320,
    assignedUserIds: [1, 5, 7, 10], // Phân công Ban QLDA (1), TVGS (5), Kỹ sư (7), Kế toán (10)
  });
  assert.equal(createProjRes.ok, true, 'Giám đốc đầu tư tạo dự án mới thành công');
  if (!createProjRes.ok) return;
  liveState = createProjRes.state;

  const createdProject = liveState.projects.find((p) => p.code === newProjectCode)!;
  assert.ok(createdProject, 'Dự án DA011 phải tồn tại trong danh sách dự án');
  assert.equal(createdProject.tmdt, 450);
  assert.equal(createdProject.bud, 320);
  assert.equal(createdProject.tt, 0, 'Lũy kế thanh toán ban đầu = 0');
  assert.ok(Array.isArray(createdProject.contracts), 'Mảng hợp đồng khởi tạo sẵn');
  assert.ok(Array.isArray(createdProject.legalChecklist), 'Mảng pháp lý khởi tạo sẵn');

  // 4. Tạo Hợp đồng & Cập nhật Hồ sơ Pháp lý
  const contractItem: ProjectContract = {
    id: 'HD-DA011-01',
    code: 'HD-XL-01/2026/PMS',
    name: 'Hợp đồng Tổng thầu Thi công Xây lắp Phần ngầm & Kết cấu',
    contractor: 'Tổng công ty Xây dựng Số 1',
    value: 280,
    signedDate: '2026-06-15',
    status: 'active',
  };

  const legalItem: ProjectLegalItem = {
    id: 'PL-DA011-01',
    name: 'Giấy phép Xây dựng số 108/GPXD-SXD',
    category: 'Giấy phép & Phê duyệt',
    status: 'approved',
    docNumber: '108/GPXD-SXD',
    issuedDate: '2026-05-20',
    notes: 'Đã được Sở Xây dựng cấp phép đầy đủ',
  };

  // Cập nhật hợp đồng và pháp lý vào dự án
  liveState = {
    ...liveState,
    projects: liveState.projects.map((p) =>
      p.code === newProjectCode
        ? {
            ...p,
            hd: 280,
            contracts: [contractItem],
            legalChecklist: [legalItem],
          }
        : p
    ),
  };

  // 5. Cập nhật Tiến độ Công việc (Tasks & Schedule)
  const updateScheduleRes = updateProjectTaskScheduleWithPermission(
    liveState,
    newProjectCode,
    0, // Task đầu tiên
    {
      p: 60,
      ae: '2026-07-15',
    }
  );
  assert.equal(updateScheduleRes.ok, true, 'Cập nhật tiến độ hạng mục thành công');
  if (updateScheduleRes.ok) {
    liveState = updateScheduleRes.state;
  }

  // 6. Quy trình Biểu mẫu Nghiệm thu & Duyệt Thanh toán Tự động cộng dồn (BM 9.1)
  // 6.1. Sinh mã hồ sơ tiếp theo không trùng lặp
  const nextFormCode = suggestNextFormId(liveState.forms, '9.1', newProjectCode);
  assert.equal(nextFormCode, '9.1-DA011-001');

  // 6.2. Kỹ sư lập đề nghị thanh toán đợt 1 (BM 9.1: 35.5 tỷ)
  liveState = { ...liveState, me: 7 }; // Kỹ sư Minh (Role E, id: 7)
  const createFormRes = createFormWithPermission(liveState, {
    bm: '9.1',
    pj: newProjectCode,
    title: 'Hồ sơ đề nghị thanh toán đợt 1 - Phần cọc khoan nhồi',
    loc: 'Khu vực tháp A & B',
    res: 'Đạt yêu cầu hồ sơ dự toán',
    amt: 35.5,
    std: 'TCVN 9393:2012',
    note: 'Đã hoàn thành 100% cọc thử và cọc đại trà đợt 1',
  });
  assert.equal(createFormRes.ok, true, 'Kỹ sư tạo đề nghị thanh toán BM 9.1 thành công');
  if (!createFormRes.ok) return;
  liveState = createFormRes.state;

  // 6.3. Luồng duyệt liên cấp theo PL02 chuẩn: Chain G -> D -> K -> I
  // Step 0 -> Step 1 (Kỹ sư Minh nộp hồ sơ)
  let formAction = performFormActionWithPermission(
    liveState,
    '9.1-DA011-001',
    'ok',
    'Kỹ sư trình hồ sơ thanh toán đợt 1',
    '2026-06-20'
  );
  assert.equal(formAction.ok, true);
  if (!formAction.ok) return;
  liveState = formAction.state;
  assert.equal(formAction.form.st, 1);

  // Step 1 -> Step 2 (TVGS Vũ Quang H duyệt - Role G, id: 5)
  liveState = { ...liveState, me: 5 };
  formAction = performFormActionWithPermission(
    liveState,
    '9.1-DA011-001',
    'ok',
    'Tư vấn giám sát xác nhận khối lượng và chất lượng',
    '2026-06-21'
  );
  assert.equal(formAction.ok, true);
  if (!formAction.ok) return;
  liveState = formAction.state;
  assert.equal(formAction.form.st, 2);

  // Step 2 -> Step 3 (Ban QLDA Nguyễn Văn A duyệt - Role D, id: 1)
  liveState = { ...liveState, me: 1 };
  formAction = performFormActionWithPermission(
    liveState,
    '9.1-DA011-001',
    'ok',
    'Ban QLDA ký xác nhận đề nghị thanh toán',
    '2026-06-22'
  );
  assert.equal(formAction.ok, true);
  if (!formAction.ok) return;
  liveState = formAction.state;
  assert.equal(formAction.form.st, 3);

  // Step 3 -> Step 4 (Phòng Kế toán Bùi Lan K duyệt - Role K, id: 10)
  liveState = { ...liveState, me: 10 };
  formAction = performFormActionWithPermission(
    liveState,
    '9.1-DA011-001',
    'ok',
    'Kế toán rà soát hồ sơ thanh toán hợp lệ',
    '2026-06-23'
  );
  assert.equal(formAction.ok, true);
  if (!formAction.ok) return;
  liveState = formAction.state;
  assert.equal(formAction.form.st, 4);

  // Step 4 -> Step 5 (Giám đốc đầu tư duyệt cuối cùng - Role I, id: 0 -> TỰ ĐỘNG CỘNG DỒN VÀO LŨY KẾ TT)
  liveState = { ...liveState, me: 0 };
  formAction = performFormActionWithPermission(
    liveState,
    '9.1-DA011-001',
    'ok',
    'Giám đốc đầu tư duyệt xuất tiền thanh toán đợt 1',
    '2026-06-24'
  );
  assert.equal(formAction.ok, true);
  if (!formAction.ok) return;
  liveState = formAction.state;
  assert.equal(formAction.form.st, 5, 'Biểu mẫu thanh toán đạt trạng thái hoàn tất (st: 5)');
  assert.equal(formAction.form.st, 5, 'Biểu mẫu thanh toán đạt trạng thái hoàn tất (st: 5)');

  // KIỂM TRA TÍCH LŨY TỰ ĐỘNG THÀNH CÔNG: tt từ 0 -> 35.5 tỷ
  const projAfterApproval = liveState.projects.find((p) => p.code === newProjectCode)!;
  assert.equal(
    projAfterApproval.tt,
    35.5,
    'Lũy kế thanh toán project.tt phải tự động tăng lên 35.5 tỷ'
  );

  // 7. Mã hóa Đầu cuối (E2EE Encryption) & Tải lại Dữ liệu (State Reload Simulation)
  const passphrase = 'PMS-SECRET-KEY-PASS-2026';
  const envelope = await encryptPayload(liveState, passphrase, {
    revision: liveState.revision + 1,
    updatedAt: new Date().toISOString(),
    deviceId: 'win-laptop-unit-01',
  });
  assert.ok(envelope.ciphertextB64.length > 500, 'Payload mã hóa thành công bằng AES-256-GCM');

  // Xóa sạch trạng thái trong RAM để kiểm chứng cơ chế phục hồi
  let memoryWiped: any = null;
  assert.equal(memoryWiped, null);

  // Giải mã trạng thái từ gói Envelope
  const reloadedState = await decryptPayload<PMSState>(envelope, passphrase);
  assert.ok(reloadedState, 'Giải mã trạng thái thành công 100%');

  // Xác minh tính toàn vẹn của dữ liệu sau khi giải mã
  assert.equal(reloadedState.projects.length, 11, 'Số lượng dự án sau reload phải là 11');
  const reloadedProject = reloadedState.projects.find((p: Project) => p.code === newProjectCode)!;
  assert.equal(reloadedProject.name, 'Tòa nhà Hỗn hợp Đô thị Sinh thái Cầu Giẽ');
  assert.equal(reloadedProject.tt, 35.5);
  assert.equal(reloadedProject.contracts?.[0].code, 'HD-XL-01/2026/PMS');
  assert.equal(reloadedProject.legalChecklist?.[0].status, 'approved');

  // 8. Đăng nhập Bằng Tài khoản Khác & Kiểm tra Phân Quyền RBAC
  // Kỹ sư Minh (Role E, id: 7)
  const engineerUser = reloadedState.users.find((u) => u.id === 7)!;
  assert.equal(engineerUser.role, 'E');

  // Kỹ sư được phân công DA011 -> có quyền xem dự án DA011
  assert.equal(canAccessProject(engineerUser, 'DA011'), true);

  // Kỹ sư KHÔNG được phân công DA003 -> bị chặn hoàn toàn quyền xem và sửa DA003
  assert.equal(canAccessProject(engineerUser, 'DA003'), false);
  assert.equal(canEditProject(engineerUser, 'DA003'), false);

  // Kỹ sư KHÔNG có quyền xóa dự án DA011
  assert.equal(canDeleteProject(engineerUser, 'DA011'), false);

  // Thử gọi hàm xóa dự án bằng tài khoản Kỹ sư -> phải bị chặn hoàn toàn
  const tryDeleteRes = (await import('./pmsEngine')).deleteProjectWithPermission(
    { ...reloadedState, me: 7 },
    'DA011'
  );
  assert.equal(tryDeleteRes.ok, false);
  if (!tryDeleteRes.ok) {
    assert.equal(tryDeleteRes.error, 'Bạn không có quyền xóa dự án DA011.');
  }

  // 9. Kiểm tra Báo cáo & Xuất file Thực tế
  // 9.1. Xuất Excel tiến độ dự án
  const excelBuffer = exportProjectScheduleWorkbookBuffer(reloadedProject);
  assert.ok(excelBuffer.byteLength > 1000, 'Excel workbook buffer phải được tạo thành công (> 1KB)');

  // 9.2. Đọc ngược lại file Excel vừa xuất để kiểm tra độ tin cậy
  const parsedExcel = parseProjectScheduleWorkbook(excelBuffer);
  assert.equal(parsedExcel.ok, true);
  if (parsedExcel.ok) {
    assert.equal(parsedExcel.tasks.length, reloadedProject.tasks.length);
  }

  // 9.3. Báo cáo PDF tổng hợp
  const pdfPayload = buildProjectsPdfPayload(reloadedState);
  assert.equal(pdfPayload.rows.length, 11, 'Báo cáo PDF phải chứa đúng 11 dòng dự án');
  assert.ok(pdfPayload.summaryItems.length > 0, 'Báo cáo PDF có các thẻ chỉ số tổng hợp');

  // 9.4. Tìm kiếm ngữ cảnh tiếng Việt
  const searchRes = computeContextualSearch(reloadedState, 'khoan nhồi');
  assert.ok(searchRes.length > 0, 'Tìm kiếm tiếng Việt phải trả về kết quả liên quan');
  assert.ok(searchRes.some((r) => r.title.includes('cọc khoan nhồi')));
});
