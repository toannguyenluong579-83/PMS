import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import {
  buildZipBuffer,
  collectProjectSourceEntries,
  computeCrc32,
  shouldIncludeProjectPath,
} from './zipBuilder';

test('buildZipBuffer produces valid ZIP structure with CRC32 and deflate payload', () => {
  const helloText = 'Xin chào PMS Quản trị đầu tư - Dự án mẫu '.repeat(12);
  const entries = [
    { name: 'pms-du-an-vscode/README.md', data: Buffer.from(helloText, 'utf8') },
    { name: 'pms-du-an-vscode/empty.txt', data: Buffer.alloc(0) },
  ];

  const zipBuf = buildZipBuffer(entries);

  // Local file header signature
  assert.equal(zipBuf.readUInt32LE(0), 0x04034b50);
  // EOCD at the end (last 22 bytes when comment len is 0)
  const eocdOffset = zipBuf.length - 22;
  assert.equal(zipBuf.readUInt32LE(eocdOffset), 0x06054b50);
  assert.equal(zipBuf.readUInt16LE(eocdOffset + 8), 2);
  assert.equal(zipBuf.readUInt16LE(eocdOffset + 10), 2);

  // Verify first entry decompresses back to original UTF-8 bytes
  const nameLen = zipBuf.readUInt16LE(26);
  const compMethod = zipBuf.readUInt16LE(8);
  const compSize = zipBuf.readUInt32LE(18);
  const storedCrc = zipBuf.readUInt32LE(14);
  const payloadStart = 30 + nameLen;
  const payload = zipBuf.subarray(payloadStart, payloadStart + compSize);
  const restored = compMethod === 8 ? zlib.inflateRawSync(payload) : payload;
  assert.equal(restored.toString('utf8'), helloText);
  assert.equal(storedCrc, computeCrc32(Buffer.from(helloText, 'utf8')));
});

test('shouldIncludeProjectPath excludes secrets, caches, and node_modules while preserving VS Code and source files', () => {
  assert.equal(shouldIncludeProjectPath('package.json'), true);
  assert.equal(shouldIncludeProjectPath('.vscode/launch.json'), true);
  assert.equal(shouldIncludeProjectPath('.env.example'), true);
  assert.equal(shouldIncludeProjectPath('src/App.tsx'), true);

  assert.equal(shouldIncludeProjectPath('node_modules/react/index.js'), false);
  assert.equal(shouldIncludeProjectPath('dist/index.html'), false);
  assert.equal(shouldIncludeProjectPath('dev-dist/sw.js'), false);
  assert.equal(shouldIncludeProjectPath('.aistudio/foo.json'), false);
  assert.equal(shouldIncludeProjectPath('.playwright-cli/snap.yml'), false);
  assert.equal(shouldIncludeProjectPath('.env'), false);
  assert.equal(shouldIncludeProjectPath('.env.local'), false);
  assert.equal(shouldIncludeProjectPath('.env.production'), false);
});

test('collectProjectSourceEntries collects workspace files for VS Code package', () => {
  const rootDir = path.resolve(process.cwd());
  if (!fs.existsSync(path.join(rootDir, 'package.json'))) return;

  const entries = collectProjectSourceEntries(rootDir);
  const names = entries.map((e) => e.name);
  assert.ok(names.includes('pms-du-an-vscode/package.json'));
  assert.ok(names.includes('pms-du-an-vscode/server.ts'));
  assert.ok(names.includes('pms-du-an-vscode/.vscode/launch.json'));
  assert.ok(names.includes('pms-du-an-vscode/README.md'));
  assert.ok(names.some((n) => n.startsWith('pms-du-an-vscode/src/')));
  assert.ok(!names.some((n) => n.includes('node_modules')));
  assert.ok(!names.some((n) => n.endsWith('/.env')));
});
