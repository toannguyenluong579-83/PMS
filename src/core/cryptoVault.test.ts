import test from 'node:test';
import assert from 'node:assert/strict';
import {
  base64ToBytes,
  computeSha256Hex,
  decryptPayload,
  deriveSyncChannelId,
  encryptPayload,
  pureJsAes256GcmDecrypt,
  pureJsAes256GcmEncrypt,
  pureJsPbkdf2Sha256,
  pureJsSha256Bytes,
} from './cryptoVault';
import { hashUserPassword, verifyUserPassword } from './authEngine';
import { createSeedState } from './pmsData';

test('encryptPayload & decryptPayload roundtrip full PMS state with AES-256-GCM', async () => {
  const seed = createSeedState();
  const passphrase = 'BaoMatPMS-2026-TestKey!';
  const envelope = await encryptPayload(seed, passphrase, {
    revision: seed.revision,
    updatedAt: seed.updatedAt,
    deviceId: 'unit-test-device',
  });

  assert.equal(envelope.alg, 'AES-256-GCM');
  assert.equal(envelope.kdf, 'PBKDF2-SHA256');
  assert.ok(envelope.ciphertextB64.length > 100);
  assert.ok(!envelope.ciphertextB64.includes('Hòa Xuân'));

  const decrypted = await decryptPayload<typeof seed>(envelope, passphrase);
  assert.equal(decrypted.projects.length, 10);
  assert.equal(decrypted.projects[0].name, 'Nhà ở xã hội Hòa Xuân');
  assert.equal(decrypted.forms.length, 10);
});

test('decryptPayload rejects wrong passphrase', async () => {
  const envelope = await encryptPayload({ secret: 'DA001-520ty' }, 'correct-passphrase', {
    revision: 1,
    updatedAt: '2026-11-16T00:00:00Z',
    deviceId: 'dev1',
  });

  await assert.rejects(
    () => decryptPayload(envelope, 'wrong-passphrase'),
    /Sai mật khẩu mã hóa đầu cuối/
  );
});

test('deriveSyncChannelId is deterministic and hides raw passphrase', async () => {
  const id1 = await deriveSyncChannelId('my-vault-key');
  const id2 = await deriveSyncChannelId('my-vault-key');
  const id3 = await deriveSyncChannelId('other-key');
  assert.equal(id1, id2);
  assert.notEqual(id1, id3);
  assert.equal(id1.length, 24);
  assert.ok(!id1.includes('my-vault-key'));
});

test('pure-JS SHA-256 / PBKDF2-HMAC-SHA256 / AES-256-GCM interoperates 100% with WebCrypto', async () => {
  const sampleText = 'PMS-Tiến độ & Ghi chú phê duyệt Việt Nam 2026!@#';
  const subtleSha = await computeSha256Hex(sampleText);
  const pureSha = Array.from(pureJsSha256Bytes(new TextEncoder().encode(sampleText)))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  assert.equal(pureSha, subtleSha);

  // Encrypt with native WebCrypto -> decrypt with pure-JS AES-GCM + PBKDF2
  const passphrase = 'Mobile-HTTP-LAN-Sync-Key';
  const payload = { ok: true, msg: 'Hồ sơ DA001 đã phê duyệt', count: 42 };
  const webCryptoEnv = await encryptPayload(payload, passphrase, {
    revision: 7,
    updatedAt: '2026-11-18T10:00:00Z',
    deviceId: 'pc-chrome',
  });

  const salt = base64ToBytes(webCryptoEnv.saltB64);
  const iv = base64ToBytes(webCryptoEnv.ivB64);
  const cipher = base64ToBytes(webCryptoEnv.ciphertextB64);
  const derivedKey = pureJsPbkdf2Sha256(
    new TextEncoder().encode(passphrase),
    salt,
    webCryptoEnv.iterations,
    32
  );
  const plainBytes = pureJsAes256GcmDecrypt(derivedKey, iv, cipher);
  assert.ok(plainBytes, 'pureJsAes256GcmDecrypt must verify WebCrypto GCM tag');
  const parsed = JSON.parse(new TextDecoder().decode(plainBytes!)) as typeof payload;
  assert.deepEqual(parsed, payload);

  // Encrypt with pure-JS -> verify roundtrip & decryptPayload compatibility
  const rawPlain = new TextEncoder().encode('PureJS->WebCrypto');
  const pureCipher = pureJsAes256GcmEncrypt(derivedKey, iv, rawPlain);
  assert.deepEqual(Array.from(pureCipher), Array.from(await (async () => {
    const k = await globalThis.crypto.subtle.importKey('raw', derivedKey as BufferSource, 'AES-GCM', false, ['encrypt']);
    return new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, k, rawPlain));
  })()));
});

test('encryptPayload, decryptPayload, and password auth succeed when crypto.subtle is unavailable (HTTP LAN mobile)', async () => {
  const origDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  const origCrypto = globalThis.crypto;
  // Simulate HTTP non-secure context where crypto.subtle is undefined
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    value: {
      getRandomValues: origCrypto.getRandomValues.bind(origCrypto),
      subtle: undefined,
    },
  });

  try {
    const seed = createSeedState();
    const env = await encryptPayload(seed, 'BaoMatLAN123', {
      revision: 3,
      updatedAt: '2026-11-18T12:00:00Z',
      deviceId: 'iphone-lan-http',
    });
    const out = await decryptPayload<typeof seed>(env, 'BaoMatLAN123');
    assert.equal(out.projects.length, 10);

    const chanId = await deriveSyncChannelId('BaoMatLAN123');
    assert.equal(chanId.length, 24);

    const hash = await hashUserPassword('MatKhauMoi@2026');
    const mockUser = { ...seed.users[0], passwordHash: hash };
    assert.equal(await verifyUserPassword(mockUser, 'MatKhauMoi@2026'), true);
    assert.equal(await verifyUserPassword(mockUser, 'SaiMatKhau'), false);
  } finally {
    if (origDescriptor) {
      Object.defineProperty(globalThis, 'crypto', origDescriptor);
    }
  }
});
