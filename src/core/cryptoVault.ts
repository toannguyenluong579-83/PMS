export interface EncryptedEnvelope {
  version: 1;
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  sha256: string;
  revision: number;
  updatedAt: string;
  deviceId: string;
}

const PBKDF2_ITERATIONS = 100_000;

function getSubtleOrNull(): SubtleCrypto | null {
  try {
    const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
    if (c && c.subtle) {
      return c.subtle;
    }
  } catch {
    // ignore insecure-context access errors
  }
  return null;
}

export function safeRandomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length);
  const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (c && typeof c.getRandomValues === 'function') {
    c.getRandomValues(out);
    return out;
  }
  // Fallback when WebCrypto RNG is absent in constrained environments
  const now = Date.now();
  for (let i = 0; i < length; i++) {
    out[i] = Math.floor((Math.random() * 256 + ((now >>> (i % 24)) & 0xff)) & 0xff);
  }
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const len = bytes.byteLength;
  for (let i = 0; i < len; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToBytes(b64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(b64, 'base64'));
  }
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

// ============================================================================
// Pure TypeScript SHA-256 / PBKDF2-HMAC-SHA256 / AES-256-GCM fallback
// Guarantees 100% WebCrypto-compatible encryption on HTTP LAN mobile browsers
// where window.crypto.subtle is unavailable (non-secure context).
// ============================================================================

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

const SHA256_INIT = new Uint32Array([
  0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
  0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
]);

function sha256CompressBlock(
  h: Uint32Array,
  block: Uint8Array,
  offset: number,
  w: Uint32Array
): void {
  for (let i = 0; i < 16; i++) {
    const j = offset + i * 4;
    w[i] = ((block[j] << 24) | (block[j + 1] << 16) | (block[j + 2] << 8) | block[j + 3]) >>> 0;
  }
  for (let i = 16; i < 64; i++) {
    const x = w[i - 15];
    const y = w[i - 2];
    const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
    const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
    w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
  }

  let a = h[0];
  let b = h[1];
  let c = h[2];
  let d = h[3];
  let e = h[4];
  let f = h[5];
  let g = h[6];
  let hh = h[7];

  for (let i = 0; i < 64; i++) {
    const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
    const ch = (e & f) ^ (~e & g);
    const temp1 = (hh + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
    const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
    const maj = (a & b) ^ (a & c) ^ (b & c);
    const temp2 = (S0 + maj) >>> 0;

    hh = g;
    g = f;
    f = e;
    e = (d + temp1) >>> 0;
    d = c;
    c = b;
    b = a;
    a = (temp1 + temp2) >>> 0;
  }

  h[0] = (h[0] + a) >>> 0;
  h[1] = (h[1] + b) >>> 0;
  h[2] = (h[2] + c) >>> 0;
  h[3] = (h[3] + d) >>> 0;
  h[4] = (h[4] + e) >>> 0;
  h[5] = (h[5] + f) >>> 0;
  h[6] = (h[6] + g) >>> 0;
  h[7] = (h[7] + hh) >>> 0;
}

function sha256FinalizeFromState(
  initState: Uint32Array,
  data: Uint8Array,
  priorBytes: number,
  w: Uint32Array,
  outBytes: Uint8Array
): void {
  const h = new Uint32Array(initState);
  const fullBlocksEnd = data.length - (data.length % 64);
  for (let off = 0; off < fullBlocksEnd; off += 64) {
    sha256CompressBlock(h, data, off, w);
  }

  const rem = data.length - fullBlocksEnd;
  const paddedLen = rem + 1 + 8 <= 64 ? 64 : 128;
  const tail = new Uint8Array(paddedLen);
  if (rem > 0) {
    tail.set(data.subarray(fullBlocksEnd));
  }
  tail[rem] = 0x80;

  const totalBits = (priorBytes + data.length) * 8;
  const hiBits = Math.floor(totalBits / 0x100000000);
  const loBits = totalBits >>> 0;
  const lenOff = paddedLen - 8;
  tail[lenOff] = (hiBits >>> 24) & 0xff;
  tail[lenOff + 1] = (hiBits >>> 16) & 0xff;
  tail[lenOff + 2] = (hiBits >>> 8) & 0xff;
  tail[lenOff + 3] = hiBits & 0xff;
  tail[lenOff + 4] = (loBits >>> 24) & 0xff;
  tail[lenOff + 5] = (loBits >>> 16) & 0xff;
  tail[lenOff + 6] = (loBits >>> 8) & 0xff;
  tail[lenOff + 7] = loBits & 0xff;

  sha256CompressBlock(h, tail, 0, w);
  if (paddedLen === 128) {
    sha256CompressBlock(h, tail, 64, w);
  }

  for (let i = 0; i < 8; i++) {
    const v = h[i];
    outBytes[i * 4] = (v >>> 24) & 0xff;
    outBytes[i * 4 + 1] = (v >>> 16) & 0xff;
    outBytes[i * 4 + 2] = (v >>> 8) & 0xff;
    outBytes[i * 4 + 3] = v & 0xff;
  }
}

export function pureJsSha256Bytes(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(32);
  const w = new Uint32Array(64);
  sha256FinalizeFromState(SHA256_INIT, data, 0, w, out);
  return out;
}

function sha256Compress32ByteFinal(
  initState: Uint32Array,
  msg32: Uint8Array,
  blockBuf: Uint8Array,
  w: Uint32Array,
  outWords: Uint32Array
): void {
  outWords.set(initState);
  blockBuf.fill(0);
  blockBuf.set(msg32, 0);
  blockBuf[32] = 0x80;
  // Total message length = 64 (pad) + 32 = 96 bytes = 768 bits (0x300)
  blockBuf[62] = 0x03;
  blockBuf[63] = 0x00;
  sha256CompressBlock(outWords, blockBuf, 0, w);
}

export function pureJsPbkdf2Sha256(
  passwordBytes: Uint8Array,
  salt: Uint8Array,
  iterations: number,
  dkLen: number = 32
): Uint8Array {
  const w = new Uint32Array(64);
  const keyBlock =
    passwordBytes.length > 64 ? pureJsSha256Bytes(passwordBytes) : passwordBytes;

  const ipad = new Uint8Array(64);
  const opad = new Uint8Array(64);
  for (let i = 0; i < 64; i++) {
    const kb = i < keyBlock.length ? keyBlock[i] : 0;
    ipad[i] = kb ^ 0x36;
    opad[i] = kb ^ 0x5c;
  }

  const innerBase = new Uint32Array(SHA256_INIT);
  sha256CompressBlock(innerBase, ipad, 0, w);
  const outerBase = new Uint32Array(SHA256_INIT);
  sha256CompressBlock(outerBase, opad, 0, w);

  const blockCount = Math.ceil(dkLen / 32);
  const out = new Uint8Array(blockCount * 32);
  const innerHash = new Uint8Array(32);
  const u = new Uint8Array(32);
  const accum = new Uint8Array(32);
  const blockBuf = new Uint8Array(64);
  const stateWords = new Uint32Array(8);
  const saltAndIdx = new Uint8Array(salt.length + 4);
  saltAndIdx.set(salt, 0);

  for (let blk = 1; blk <= blockCount; blk++) {
    saltAndIdx[salt.length] = (blk >>> 24) & 0xff;
    saltAndIdx[salt.length + 1] = (blk >>> 16) & 0xff;
    saltAndIdx[salt.length + 2] = (blk >>> 8) & 0xff;
    saltAndIdx[salt.length + 3] = blk & 0xff;

    sha256FinalizeFromState(innerBase, saltAndIdx, 64, w, innerHash);
    sha256FinalizeFromState(outerBase, innerHash, 64, w, u);
    accum.set(u);

    for (let iter = 1; iter < iterations; iter++) {
      sha256Compress32ByteFinal(innerBase, u, blockBuf, w, stateWords);
      for (let i = 0; i < 8; i++) {
        const sw = stateWords[i];
        innerHash[i * 4] = (sw >>> 24) & 0xff;
        innerHash[i * 4 + 1] = (sw >>> 16) & 0xff;
        innerHash[i * 4 + 2] = (sw >>> 8) & 0xff;
        innerHash[i * 4 + 3] = sw & 0xff;
      }
      sha256Compress32ByteFinal(outerBase, innerHash, blockBuf, w, stateWords);
      for (let i = 0; i < 8; i++) {
        const sw = stateWords[i];
        const b0 = (sw >>> 24) & 0xff;
        const b1 = (sw >>> 16) & 0xff;
        const b2 = (sw >>> 8) & 0xff;
        const b3 = sw & 0xff;
        u[i * 4] = b0;
        u[i * 4 + 1] = b1;
        u[i * 4 + 2] = b2;
        u[i * 4 + 3] = b3;
        accum[i * 4] ^= b0;
        accum[i * 4 + 1] ^= b1;
        accum[i * 4 + 2] ^= b2;
        accum[i * 4 + 3] ^= b3;
      }
    }

    out.set(accum, (blk - 1) * 32);
  }

  return out.slice(0, dkLen);
}

const AES_SBOX = new Uint8Array([
  0x63, 0x7c, 0x77, 0x7b, 0xf2, 0x6b, 0x6f, 0xc5, 0x30, 0x01, 0x67, 0x2b, 0xfe, 0xd7, 0xab, 0x76,
  0xca, 0x82, 0xc9, 0x7d, 0xfa, 0x59, 0x47, 0xf0, 0xad, 0xd4, 0xa2, 0xaf, 0x9c, 0xa4, 0x72, 0xc0,
  0xb7, 0xfd, 0x93, 0x26, 0x36, 0x3f, 0xf7, 0xcc, 0x34, 0xa5, 0xe5, 0xf1, 0x71, 0xd8, 0x31, 0x15,
  0x04, 0xc7, 0x23, 0xc3, 0x18, 0x96, 0x05, 0x9a, 0x07, 0x12, 0x80, 0xe2, 0xeb, 0x27, 0xb2, 0x75,
  0x09, 0x83, 0x2c, 0x1a, 0x1b, 0x6e, 0x5a, 0xa0, 0x52, 0x3b, 0xd6, 0xb3, 0x29, 0xe3, 0x2f, 0x84,
  0x53, 0xd1, 0x00, 0xed, 0x20, 0xfc, 0xb1, 0x5b, 0x6a, 0xcb, 0xbe, 0x39, 0x4a, 0x4c, 0x58, 0xcf,
  0xd0, 0xef, 0xaa, 0xfb, 0x43, 0x4d, 0x33, 0x85, 0x45, 0xf9, 0x02, 0x7f, 0x50, 0x3c, 0x9f, 0xa8,
  0x51, 0xa3, 0x40, 0x8f, 0x92, 0x9d, 0x38, 0xf5, 0xbc, 0xb6, 0xda, 0x21, 0x10, 0xff, 0xf3, 0xd2,
  0xcd, 0x0c, 0x13, 0xec, 0x5f, 0x97, 0x44, 0x17, 0xc4, 0xa7, 0x7e, 0x3d, 0x64, 0x5d, 0x19, 0x73,
  0x60, 0x81, 0x4f, 0xdc, 0x22, 0x2a, 0x90, 0x88, 0x46, 0xee, 0xb8, 0x14, 0xde, 0x5e, 0x0b, 0xdb,
  0xe0, 0x32, 0x3a, 0x0a, 0x49, 0x06, 0x24, 0x5c, 0xc2, 0xd3, 0xac, 0x62, 0x91, 0x95, 0xe4, 0x79,
  0xe7, 0xc8, 0x37, 0x6d, 0x8d, 0xd5, 0x4e, 0xa9, 0x6c, 0x56, 0xf4, 0xea, 0x65, 0x7a, 0xae, 0x08,
  0xba, 0x78, 0x25, 0x2e, 0x1c, 0xa6, 0xb4, 0xc6, 0xe8, 0xdd, 0x74, 0x1f, 0x4b, 0xbd, 0x8b, 0x8a,
  0x70, 0x3e, 0xb5, 0x66, 0x48, 0x03, 0xf6, 0x0e, 0x61, 0x35, 0x57, 0xb9, 0x86, 0xc1, 0x1d, 0x9e,
  0xe1, 0xf8, 0x98, 0x11, 0x69, 0xd9, 0x8e, 0x94, 0x9b, 0x1e, 0x87, 0xe9, 0xce, 0x55, 0x28, 0xdf,
  0x8c, 0xa1, 0x89, 0x0d, 0xbf, 0xe6, 0x42, 0x68, 0x41, 0x99, 0x2d, 0x0f, 0xb0, 0x54, 0xbb, 0x16,
]);

const AES_RCON = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40];

function aes256ExpandKey(key32: Uint8Array): Uint8Array {
  const w = new Uint32Array(60);
  for (let i = 0; i < 8; i++) {
    const j = i * 4;
    w[i] = ((key32[j] << 24) | (key32[j + 1] << 16) | (key32[j + 2] << 8) | key32[j + 3]) >>> 0;
  }
  const subWord = (word: number): number =>
    ((AES_SBOX[(word >>> 24) & 0xff] << 24) |
      (AES_SBOX[(word >>> 16) & 0xff] << 16) |
      (AES_SBOX[(word >>> 8) & 0xff] << 8) |
      AES_SBOX[word & 0xff]) >>>
    0;

  for (let i = 8; i < 60; i++) {
    let temp = w[i - 1];
    if (i % 8 === 0) {
      const rot = ((temp << 8) | (temp >>> 24)) >>> 0;
      temp = (subWord(rot) ^ (AES_RCON[i / 8 - 1] << 24)) >>> 0;
    } else if (i % 8 === 4) {
      temp = subWord(temp);
    }
    w[i] = (w[i - 8] ^ temp) >>> 0;
  }

  const rk = new Uint8Array(240);
  for (let i = 0; i < 60; i++) {
    const word = w[i];
    rk[i * 4] = (word >>> 24) & 0xff;
    rk[i * 4 + 1] = (word >>> 16) & 0xff;
    rk[i * 4 + 2] = (word >>> 8) & 0xff;
    rk[i * 4 + 3] = word & 0xff;
  }
  return rk;
}

function xtime(a: number): number {
  return ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff;
}

function aes256EncryptBlock(rk: Uint8Array, input: Uint8Array, output: Uint8Array): void {
  const s = new Uint8Array(16);
  for (let i = 0; i < 16; i++) s[i] = input[i] ^ rk[i];

  for (let round = 1; round <= 14; round++) {
    for (let i = 0; i < 16; i++) s[i] = AES_SBOX[s[i]];

    // ShiftRows
    let t = s[1];
    s[1] = s[5];
    s[5] = s[9];
    s[9] = s[13];
    s[13] = t;

    t = s[2];
    s[2] = s[10];
    s[10] = t;
    t = s[6];
    s[6] = s[14];
    s[14] = t;

    t = s[15];
    s[15] = s[11];
    s[11] = s[7];
    s[7] = s[3];
    s[3] = t;

    if (round < 14) {
      // MixColumns
      for (let c = 0; c < 16; c += 4) {
        const a0 = s[c];
        const a1 = s[c + 1];
        const a2 = s[c + 2];
        const a3 = s[c + 3];
        const u = a0 ^ a1 ^ a2 ^ a3;
        s[c] = a0 ^ u ^ xtime(a0 ^ a1);
        s[c + 1] = a1 ^ u ^ xtime(a1 ^ a2);
        s[c + 2] = a2 ^ u ^ xtime(a2 ^ a3);
        s[c + 3] = a3 ^ u ^ xtime(a3 ^ a0);
      }
    }

    const rOff = round * 16;
    for (let i = 0; i < 16; i++) s[i] ^= rk[rOff + i];
  }

  output.set(s);
}

function gfMul128(x: Uint8Array, y: Uint8Array): Uint8Array {
  const z = new Uint8Array(16);
  const v = new Uint8Array(y);
  for (let byteIdx = 0; byteIdx < 16; byteIdx++) {
    const xb = x[byteIdx];
    for (let bit = 7; bit >= 0; bit--) {
      if ((xb >>> bit) & 1) {
        for (let k = 0; k < 16; k++) z[k] ^= v[k];
      }
      const lsb = v[15] & 1;
      for (let k = 15; k > 0; k--) {
        v[k] = (v[k] >>> 1) | ((v[k - 1] & 1) << 7);
      }
      v[0] = v[0] >>> 1;
      if (lsb) v[0] ^= 0xe1;
    }
  }
  return z;
}

function ghash(h: Uint8Array, aad: Uint8Array, cipher: Uint8Array): Uint8Array {
  let y: Uint8Array = new Uint8Array(16);
  const feedBlock = (blk: Uint8Array) => {
    for (let i = 0; i < 16; i++) y[i] ^= blk[i];
    y = gfMul128(y, h);
  };

  const feedPadded = (buf: Uint8Array) => {
    const block = new Uint8Array(16);
    for (let off = 0; off < buf.length; off += 16) {
      const end = Math.min(off + 16, buf.length);
      block.fill(0);
      block.set(buf.subarray(off, end), 0);
      feedBlock(block);
    }
  };

  if (aad.length > 0) feedPadded(aad);
  if (cipher.length > 0) feedPadded(cipher);

  const lenBlock = new Uint8Array(16);
  const aadBits = aad.length * 8;
  const cBits = cipher.length * 8;
  const aadHi = Math.floor(aadBits / 0x100000000);
  const aadLo = aadBits >>> 0;
  const cHi = Math.floor(cBits / 0x100000000);
  const cLo = cBits >>> 0;
  lenBlock[0] = (aadHi >>> 24) & 0xff;
  lenBlock[1] = (aadHi >>> 16) & 0xff;
  lenBlock[2] = (aadHi >>> 8) & 0xff;
  lenBlock[3] = aadHi & 0xff;
  lenBlock[4] = (aadLo >>> 24) & 0xff;
  lenBlock[5] = (aadLo >>> 16) & 0xff;
  lenBlock[6] = (aadLo >>> 8) & 0xff;
  lenBlock[7] = aadLo & 0xff;
  lenBlock[8] = (cHi >>> 24) & 0xff;
  lenBlock[9] = (cHi >>> 16) & 0xff;
  lenBlock[10] = (cHi >>> 8) & 0xff;
  lenBlock[11] = cHi & 0xff;
  lenBlock[12] = (cLo >>> 24) & 0xff;
  lenBlock[13] = (cLo >>> 16) & 0xff;
  lenBlock[14] = (cLo >>> 8) & 0xff;
  lenBlock[15] = cLo & 0xff;
  feedBlock(lenBlock);

  return y;
}

function gcmInc32(cb: Uint8Array): void {
  for (let i = 15; i >= 12; i--) {
    cb[i] = (cb[i] + 1) & 0xff;
    if (cb[i] !== 0) break;
  }
}

function gcmBuildJ0(h: Uint8Array, iv: Uint8Array): Uint8Array {
  if (iv.length === 12) {
    const j0 = new Uint8Array(16);
    j0.set(iv, 0);
    j0[15] = 1;
    return j0;
  }
  return ghash(h, new Uint8Array(0), iv);
}

function gcmGctr(rk: Uint8Array, icb: Uint8Array, input: Uint8Array): Uint8Array {
  const out = new Uint8Array(input.length);
  const cb = new Uint8Array(icb);
  const ks = new Uint8Array(16);
  for (let off = 0; off < input.length; off += 16) {
    aes256EncryptBlock(rk, cb, ks);
    const take = Math.min(16, input.length - off);
    for (let i = 0; i < take; i++) {
      out[off + i] = input[off + i] ^ ks[i];
    }
    gcmInc32(cb);
  }
  return out;
}

export function pureJsAes256GcmEncrypt(
  key32: Uint8Array,
  iv: Uint8Array,
  plaintext: Uint8Array
): Uint8Array {
  const rk = aes256ExpandKey(key32);
  const h = new Uint8Array(16);
  aes256EncryptBlock(rk, new Uint8Array(16), h);

  const j0 = gcmBuildJ0(h, iv);
  const icb = new Uint8Array(j0);
  gcmInc32(icb);

  const cipher = gcmGctr(rk, icb, plaintext);
  const s = ghash(h, new Uint8Array(0), cipher);
  const tag = gcmGctr(rk, j0, s);

  const combined = new Uint8Array(cipher.length + 16);
  combined.set(cipher, 0);
  combined.set(tag, cipher.length);
  return combined;
}

export function pureJsAes256GcmDecrypt(
  key32: Uint8Array,
  iv: Uint8Array,
  cipherWithTag: Uint8Array
): Uint8Array | null {
  if (cipherWithTag.length < 16) return null;
  const cipher = cipherWithTag.subarray(0, cipherWithTag.length - 16);
  const recvTag = cipherWithTag.subarray(cipherWithTag.length - 16);

  const rk = aes256ExpandKey(key32);
  const h = new Uint8Array(16);
  aes256EncryptBlock(rk, new Uint8Array(16), h);

  const j0 = gcmBuildJ0(h, iv);
  const s = ghash(h, new Uint8Array(0), cipher);
  const expectedTag = gcmGctr(rk, j0, s);

  let diff = 0;
  for (let i = 0; i < 16; i++) {
    diff |= expectedTag[i] ^ recvTag[i];
  }
  if (diff !== 0) return null;

  const icb = new Uint8Array(j0);
  gcmInc32(icb);
  return gcmGctr(rk, icb, cipher);
}

// ============================================================================
// Unified WebCrypto + Transparent Pure-JS Fallback Public API
// ============================================================================

export async function computeSha256Hex(text: string): Promise<string> {
  const encoded = new TextEncoder().encode(text);
  const subtle = getSubtleOrNull();
  const bytes = subtle
    ? new Uint8Array(await subtle.digest('SHA-256', encoded))
    : pureJsSha256Bytes(encoded);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function deriveSyncChannelId(passphrase: string): Promise<string> {
  const digest = await computeSha256Hex(`pms-e2ee-channel-v1:${passphrase}`);
  return digest.slice(0, 24);
}

export async function deriveChannelAuthToken(passphrase: string): Promise<string> {
  return computeSha256Hex(`pms-e2ee-channel-auth-v1:${passphrase}`);
}

export async function derivePbkdf2BitsHex(
  secret: string,
  salt: Uint8Array,
  iterations: number = PBKDF2_ITERATIONS,
  byteLength: number = 32
): Promise<string> {
  const secretBytes = new TextEncoder().encode(secret);
  const subtle = getSubtleOrNull();
  let derivedBytes: Uint8Array;
  if (subtle) {
    const keyMaterial = await subtle.importKey('raw', secretBytes, 'PBKDF2', false, ['deriveBits']);
    const bits = await subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: salt as BufferSource,
        iterations,
        hash: 'SHA-256',
      },
      keyMaterial,
      byteLength * 8
    );
    derivedBytes = new Uint8Array(bits);
  } else {
    derivedBytes = pureJsPbkdf2Sha256(secretBytes, salt, iterations, byteLength);
  }
  return Array.from(derivedBytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function deriveAesGcmKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const subtle = getSubtleOrNull();
  if (!subtle) {
    throw new Error('SubtleCrypto unavailable; use encryptPayload/decryptPayload directly.');
  }
  const keyMaterial = await subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptPayload<T>(
  data: T,
  passphrase: string,
  meta: { revision: number; updatedAt: string; deviceId: string }
): Promise<EncryptedEnvelope> {
  if (!passphrase || passphrase.length < 4) {
    throw new Error('Mật khẩu mã hóa đầu cuối phải có ít nhất 4 ký tự.');
  }
  const salt = safeRandomBytes(16);
  const iv = safeRandomBytes(12);
  const plaintext = JSON.stringify(data);
  const encoded = new TextEncoder().encode(plaintext);

  const subtle = getSubtleOrNull();
  let cipherBytes: Uint8Array;
  if (subtle) {
    const key = await deriveAesGcmKey(passphrase, salt, PBKDF2_ITERATIONS);
    const cipherBuffer = await subtle.encrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      encoded
    );
    cipherBytes = new Uint8Array(cipherBuffer);
  } else {
    const passBytes = new TextEncoder().encode(passphrase);
    const rawKey = pureJsPbkdf2Sha256(passBytes, salt, PBKDF2_ITERATIONS, 32);
    cipherBytes = pureJsAes256GcmEncrypt(rawKey, iv, encoded);
  }

  const sha256 = await computeSha256Hex(plaintext);

  return {
    version: 1,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    saltB64: bytesToBase64(salt),
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(cipherBytes),
    sha256,
    revision: meta.revision,
    updatedAt: meta.updatedAt,
    deviceId: meta.deviceId,
  };
}

export async function decryptPayload<T>(
  envelope: EncryptedEnvelope,
  passphrase: string
): Promise<T> {
  const salt = base64ToBytes(envelope.saltB64);
  const iv = base64ToBytes(envelope.ivB64);
  const ciphertext = base64ToBytes(envelope.ciphertextB64);
  const iterations = envelope.iterations || PBKDF2_ITERATIONS;
  const subtle = getSubtleOrNull();

  try {
    let plainBytes: Uint8Array;
    if (subtle) {
      const key = await deriveAesGcmKey(passphrase, salt, iterations);
      const plainBuffer = await subtle.decrypt(
        { name: 'AES-GCM', iv: iv as BufferSource },
        key,
        ciphertext as BufferSource
      );
      plainBytes = new Uint8Array(plainBuffer);
    } else {
      const passBytes = new TextEncoder().encode(passphrase);
      const rawKey = pureJsPbkdf2Sha256(passBytes, salt, iterations, 32);
      const decrypted = pureJsAes256GcmDecrypt(rawKey, iv, ciphertext);
      if (!decrypted) {
        throw new Error('Authentication tag mismatch.');
      }
      plainBytes = decrypted;
    }

    const plaintext = new TextDecoder().decode(plainBytes);
    const checksum = await computeSha256Hex(plaintext);
    if (envelope.sha256 && checksum !== envelope.sha256) {
      throw new Error('Dữ liệu giải mã không khớp chữ ký toàn vẹn SHA-256.');
    }
    return JSON.parse(plaintext) as T;
  } catch (err) {
    if (err instanceof Error && err.message.includes('SHA-256')) {
      throw err;
    }
    throw new Error('Sai mật khẩu mã hóa đầu cuối hoặc gói dữ liệu bị hỏng.');
  }
}
