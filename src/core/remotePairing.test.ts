import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMobilePairingUrl,
  generateCustomRoomPassphrase,
  isLoopbackHost,
  normalizeRemoteBaseUrl,
  parsePairingParamFromUrl,
} from './remotePairing';

test('normalizeRemoteBaseUrl validates http/https origins and strips paths', () => {
  assert.equal(
    normalizeRemoteBaseUrl('https://ais-pre-demo.asia-east1.run.app/#sync'),
    'https://ais-pre-demo.asia-east1.run.app'
  );
  assert.equal(normalizeRemoteBaseUrl('http://127.0.0.1:3000/abc'), 'http://127.0.0.1:3000');
  assert.equal(normalizeRemoteBaseUrl('javascript:alert(1)'), '');
  assert.equal(normalizeRemoteBaseUrl('not-a-url'), '');
});

test('isLoopbackHost distinguishes local PC URLs from remote Cloud URLs', () => {
  assert.equal(isLoopbackHost('127.0.0.1'), true);
  assert.equal(isLoopbackHost('http://127.0.0.1:3000'), true);
  assert.equal(isLoopbackHost('http://localhost:3000'), true);
  assert.equal(isLoopbackHost('https://ais-pre-demo.asia-east1.run.app'), false);
});

test('buildMobilePairingUrl and parsePairingParamFromUrl roundtrip Vietnamese UTF-8 passphrases safely', () => {
  const plainUrl = buildMobilePairingUrl({
    baseUrl: 'https://pms-cloud.example.com/',
    passphrase: 'MậtKhẩu-2026!',
    includePassphrase: false,
  });
  assert.equal(plainUrl, 'https://pms-cloud.example.com/#sync');

  const pairedUrl = buildMobilePairingUrl({
    baseUrl: 'https://pms-cloud.example.com/',
    passphrase: 'MậtKhẩu-2026!',
    includePassphrase: true,
    remoteRelayUrl: 'https://relay.example.com',
  });
  assert.ok(pairedUrl.startsWith('https://pms-cloud.example.com/?pair='));
  assert.ok(pairedUrl.endsWith('#sync'));

  const urlObj = new URL(pairedUrl);
  const parsed = parsePairingParamFromUrl(urlObj.search);
  assert.deepEqual(parsed, {
    passphrase: 'MậtKhẩu-2026!',
    remoteUrl: 'https://relay.example.com',
  });
});

test('generateCustomRoomPassphrase produces PMS-XXXX-XXXX format', () => {
  const code = generateCustomRoomPassphrase();
  assert.match(code, /^PMS-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
});
