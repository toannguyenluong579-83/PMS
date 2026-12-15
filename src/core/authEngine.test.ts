import test from 'node:test';
import assert from 'node:assert/strict';
import { AppUser, DEFAULT_USER_PASSWORD, createSeedState } from './pmsData';
import {
  authenticateUserByEmail,
  hashUserPassword,
  isValidEmail,
  normalizeEmail,
  sanitizeUser,
  sanitizeUsers,
  verifyUserPassword,
} from './authEngine';
import { resetUserPasswordByAdminWithPermission, setUserPasswordHash } from './pmsEngine';

test('authEngine validates and normalizes emails properly', () => {
  assert.equal(normalizeEmail('  HoangAnh@PMS.VN '), 'hoanganh@pms.vn');
  assert.equal(isValidEmail('hoanganh@pms.vn'), true);
  assert.equal(isValidEmail('invalid-email'), false);
  assert.equal(isValidEmail(''), false);
});

test('only personnel with assigned email can authenticate with default password 123456@', async () => {
  const seed = createSeedState();
  const users: AppUser[] = [
    ...seed.users,
    {
      id: 99,
      name: 'Nhân sự chưa cấp email',
      role: 'E',
      pj: ['DA001'],
    },
  ];

  // Valid Director login with default password (case-insensitive email)
  const okRes = await authenticateUserByEmail(users, '  HOANGANH@pms.vn ', DEFAULT_USER_PASSWORD);
  assert.equal(okRes.ok, true);
  if (okRes.ok) {
    assert.equal(okRes.user.id, 0);
  }

  // Wrong password rejected
  const badPwd = await authenticateUserByEmail(users, 'hoanganh@pms.vn', 'wrongpass');
  assert.equal(badPwd.ok, false);

  // Unknown email rejected
  const unknown = await authenticateUserByEmail(users, 'nguoilat@pms.vn', DEFAULT_USER_PASSWORD);
  assert.equal(unknown.ok, false);
});

test('password hashing, verification, and admin reset to default password 123456@', async () => {
  const seed = { ...createSeedState(), me: 0 };
  const target = seed.users.find((u) => u.id === 7)!;

  assert.equal(await verifyUserPassword(target, '123456@'), true);

  const hash = await hashUserPassword('MySecret#2026');
  assert.ok(hash.startsWith('v2$100000$'));

  const changed = setUserPasswordHash(seed, 7, hash);
  assert.equal(changed.ok, true);
  if (!changed.ok) return;

  // Old default password now fails; new password succeeds
  const oldAuth = await authenticateUserByEmail(changed.state.users, 'minh@pms.vn', '123456@');
  assert.equal(oldAuth.ok, false);

  const newAuth = await authenticateUserByEmail(
    changed.state.users,
    'minh@pms.vn',
    'MySecret#2026'
  );
  assert.equal(newAuth.ok, true);

  // Legacy v1$ hash remains verifiable for seamless migration
  const { computeSha256Hex } = await import('./cryptoVault');
  const legacyDigest = await computeSha256Hex('pms-auth-v1:legacysalt:LegacyPass#99');
  const legacyUser: AppUser = {
    ...target,
    passwordHash: `v1$legacysalt$${legacyDigest}`,
  };
  assert.equal(await verifyUserPassword(legacyUser, 'LegacyPass#99'), true);
  assert.equal(await verifyUserPassword(legacyUser, 'WrongPass'), false);

  // Director resets password back to default 123456@
  const resetRes = resetUserPasswordByAdminWithPermission(changed.state, 7);
  assert.equal(resetRes.ok, true);
  if (!resetRes.ok) return;

  const afterReset = await authenticateUserByEmail(
    resetRes.state.users,
    'minh@pms.vn',
    DEFAULT_USER_PASSWORD
  );
  assert.equal(afterReset.ok, true);
});

test('sanitizeUser and sanitizeUsers remove passwordHash from user objects', () => {
  const userWithHash: AppUser = {
    id: 10,
    name: 'Kiểm thử viên',
    role: 'E',
    pj: ['DA001'],
    email: 'test@pms.vn',
    passwordHash: 'v2$100000$salt$digest',
  };

  const safe = sanitizeUser(userWithHash);
  assert.equal(safe.id, 10);
  assert.equal(safe.name, 'Kiểm thử viên');
  assert.equal(safe.email, 'test@pms.vn');
  assert.equal(safe.passwordHash, undefined);
  assert.equal('passwordHash' in safe, false);

  const safeList = sanitizeUsers([userWithHash, { ...userWithHash, id: 11 }]);
  assert.equal(safeList.length, 2);
  assert.equal('passwordHash' in safeList[0], false);
  assert.equal('passwordHash' in safeList[1], false);
});
