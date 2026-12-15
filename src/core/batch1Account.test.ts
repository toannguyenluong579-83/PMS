import test from 'node:test';
import assert from 'node:assert/strict';
import { createSeedState, migratePMSState, DEFAULT_USER_PASSWORD } from './pmsData';
import { authenticateUserByEmail } from './authEngine';
import {
  recordAccessLog,
  recordAuditLog,
  createUserWithPermission,
  updateUserByAdminWithPermission,
  resetUserPasswordByAdminWithPermission,
  deleteUserWithPermission,
  setUserProjectPermissionsWithPermission,
  setUserFolderPermissionsWithPermission,
} from './pmsEngine';

test('Đợt 1: Nhật ký truy cập (Access Logs) ghi nhận đăng nhập thành công, thất bại và đăng xuất', async () => {
  let state = createSeedState();
  assert.deepEqual(state.accessLogs, []);

  // 1. Thử đăng nhập sai mật khẩu
  const badAuth = await authenticateUserByEmail(state.users, 'hoanganh@pms.vn', 'sai-mat-khau');
  assert.equal(badAuth.ok, false);
  const resFail = recordAccessLog(state, {
    userEmail: 'hoanganh@pms.vn',
    action: 'login_failed',
    note: !badAuth.ok ? badAuth.error : '',
    userAgent: 'NodeTest/1.0',
  });
  state = resFail.state;
  assert.equal(state.accessLogs?.length, 1);
  assert.equal(state.accessLogs?.[0].action, 'login_failed');
  assert.equal(state.accessLogs?.[0].userEmail, 'hoanganh@pms.vn');

  // 2. Đăng nhập thành công
  const goodAuth = await authenticateUserByEmail(state.users, 'hoanganh@pms.vn', DEFAULT_USER_PASSWORD);
  assert.equal(goodAuth.ok, true);
  if (goodAuth.ok) {
    const resSuccess = recordAccessLog(state, {
      userId: goodAuth.user.id,
      userName: goodAuth.user.name,
      userEmail: goodAuth.user.email || 'hoanganh@pms.vn',
      role: goodAuth.user.role,
      action: 'login_success',
      userAgent: 'NodeTest/1.0',
    });
    state = resSuccess.state;
    assert.equal(state.accessLogs?.length, 2);
    assert.equal(state.accessLogs?.[0].action, 'login_success');
    assert.equal(state.accessLogs?.[0].userId, goodAuth.user.id);
    assert.equal(state.accessLogs?.[0].role, 'I');
  }

  // 3. Đăng xuất
  const resLogout = recordAccessLog(state, {
    userId: 0,
    userName: 'Nguyễn Hoàng Anh',
    userEmail: 'hoanganh@pms.vn',
    role: 'I',
    action: 'logout',
  });
  state = resLogout.state;
  assert.equal(state.accessLogs?.length, 3);
  assert.equal(state.accessLogs?.[0].action, 'logout');
});

test('Đợt 1: Giới hạn bộ nhớ nhật ký truy cập (1000) và kiểm toán (2000) & migratePMSState', () => {
  let state = createSeedState();
  for (let i = 0; i < 1005; i++) {
    state = recordAccessLog(state, {
      userEmail: `user${i}@pms.vn`,
      action: 'login_success',
    }).state;
  }
  assert.equal(state.accessLogs?.length, 1000);
  assert.equal(state.accessLogs?.[0].userEmail, 'user1004@pms.vn');

  // migratePMSState bảo toàn accessLogs và auditLogs kể cả khi nâng cấp từ seedVersion cũ
  const withAudit = recordAuditLog(state, {
    entityType: 'project',
    entityId: 'DA001',
    projectCode: 'DA001',
    action: 'update',
    performedBy: 0,
    description: 'Kiểm tra bảo toàn audit log',
  }).state;

  const legacyState = { ...withAudit, seedVersion: 4 };
  const migRes = migratePMSState(legacyState);
  assert.equal(migRes.migrated, true);
  assert.equal(migRes.state.accessLogs?.length, 1000);
  assert.equal(migRes.state.auditLogs?.length, 1);
  assert.equal(migRes.state.auditLogs?.[0].projectCode, 'DA001');
});

test('Đợt 1: Quản trị tài khoản & phân quyền tự động ghi nhận Audit Logs đầy đủ người thực hiện và thời gian', () => {
  let state = createSeedState();
  const adminId = 0; // Vai trò I - Giám đốc đầu tư
  state = { ...state, me: adminId };

  // 1. Tạo nhân sự mới
  const createRes = createUserWithPermission(state, {
    name: 'Nguyễn Kiểm Toán',
    email: 'kiemtoan@pms.vn',
    role: 'E',
    pj: ['DA001'],
  });
  assert.equal(createRes.ok, true, !createRes.ok ? createRes.error : '');
  if (!createRes.ok) return;
  state = createRes.state;
  const newUserId = createRes.user.id;
  assert.ok((state.auditLogs || []).some((l) => l.entityType === 'user' && l.action === 'create' && l.performedBy === adminId));

  // 2. Cập nhật thông tin nhân sự
  const updateRes = updateUserByAdminWithPermission(state, newUserId, {
    department: 'Phòng Kiểm soát nội bộ',
  });
  assert.equal(updateRes.ok, true);
  if (!updateRes.ok) return;
  state = updateRes.state;
  assert.ok((state.auditLogs || []).some((l) => l.entityType === 'user' && l.action === 'update'));

  // 3. Đặt lại mật khẩu
  const resetRes = resetUserPasswordByAdminWithPermission(state, newUserId);
  assert.equal(resetRes.ok, true);
  if (!resetRes.ok) return;
  state = resetRes.state;
  assert.ok((state.auditLogs || []).some((l) => l.entityType === 'user' && l.action === 'update' && l.description.includes('Khôi phục mật khẩu')));

  // 4. Phân quyền dự án -> phải có projectCode gắn với bản ghi kiểm toán
  const pjPermRes = setUserProjectPermissionsWithPermission(state, newUserId, 'DA001', {
    view: true,
    edit: true,
  });
  assert.equal(pjPermRes.ok, true);
  if (!pjPermRes.ok) return;
  state = pjPermRes.state;
  const pjAudit = (state.auditLogs || []).find(
    (l) => l.entityType === 'permission' && l.projectCode === 'DA001'
  );
  assert.ok(pjAudit, 'Phải có audit log gắn mã dự án DA001 khi phân quyền dự án');
  assert.equal(pjAudit.performedBy, adminId);

  // 5. Phân quyền thư mục hồ sơ
  const folderPermRes = setUserFolderPermissionsWithPermission(state, newUserId, 'phap_ly', {
    view: true,
    download: true,
  });
  assert.equal(folderPermRes.ok, true);
  if (!folderPermRes.ok) return;
  state = folderPermRes.state;
  assert.ok(
    (state.auditLogs || []).some(
      (l) =>
        l.entityType === 'permission' &&
        typeof l.details === 'object' &&
        l.details !== null &&
        l.details.folderId === 'phap_ly'
    )
  );

  // 6. Xóa nhân sự
  const delRes = deleteUserWithPermission(state, newUserId);
  assert.equal(delRes.ok, true);
  if (!delRes.ok) return;
  state = delRes.state;
  assert.ok((state.auditLogs || []).some((l) => l.entityType === 'user' && l.action === 'delete'));

  // 7. Người dùng không có quyền (Kỹ sư E, userId = 7) không được phép tạo nhân sự
  const auditCountBefore = (state.auditLogs || []).length;
  const unauthState = { ...state, me: 7 };
  const unauthRes = createUserWithPermission(unauthState, {
    name: 'Kẻ mạo danh',
    email: 'fake@pms.vn',
    role: 'I',
    pj: [],
  });
  assert.equal(unauthRes.ok, false);
  assert.equal((unauthState.auditLogs || []).length, auditCountBefore);
});
