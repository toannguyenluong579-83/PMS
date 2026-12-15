import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHAT_ROLE_PRESETS,
  ChatTurn,
  buildFullSystemInstruction,
  buildRbacPortfolioContext,
  getChatModelForMode,
  parseSseChatEvents,
  sanitizeChatHistoryForApi,
} from './aiChatHelpers.ts';
import { createSeedState } from './pmsData.ts';

test('getChatModelForMode selects gemini-4-hydrogen for standard and gemini-3.1-flash-lite for fast', () => {
  assert.equal(getChatModelForMode('standard'), 'gemini-4-hydrogen');
  assert.equal(getChatModelForMode('fast'), 'gemini-3.1-flash-lite');
});

test('CHAT_ROLE_PRESETS provides distinct roles with non-empty systemInstruction and quickPrompts', () => {
  const ids = Object.keys(CHAT_ROLE_PRESETS) as Array<keyof typeof CHAT_ROLE_PRESETS>;
  assert.deepEqual(ids.sort(), ['director', 'engineer', 'legal_finance']);
  for (const id of ids) {
    const preset = CHAT_ROLE_PRESETS[id];
    assert.ok(preset.systemInstruction.length > 80);
    assert.ok(preset.quickPrompts.length >= 3);
  }
  assert.notEqual(
    CHAT_ROLE_PRESETS.director.systemInstruction,
    CHAT_ROLE_PRESETS.engineer.systemInstruction
  );
  assert.notEqual(
    CHAT_ROLE_PRESETS.engineer.systemInstruction,
    CHAT_ROLE_PRESETS.legal_finance.systemInstruction
  );
});

test('buildRbacPortfolioContext enforces project & folder RBAC isolation for staff user', () => {
  const seed = createSeedState();
  // User 1 = Minh (Kỹ sư hiện trường, projects: DA001, DA002, DA006; no locked folder access by default)
  const staffUserIndex = seed.users.findIndex((u) => u.email === 'minh@pms.vn');
  assert.ok(staffUserIndex >= 0);

  const staffState = { ...seed, me: staffUserIndex };
  const staffContext = buildRbacPortfolioContext(staffState);

  // Should contain Minh's assigned projects
  assert.ok(staffContext.includes('DA001'));
  // Should NOT leak unassigned project DA004 or locked folder payment/contract docs
  assert.equal(staffContext.includes('DA004'), false);
  assert.equal(staffContext.includes('DeNghi_ThanhToan_Dot3_DA001.txt'), false);
  assert.equal(staffContext.includes('HopDong_ThiCongXayLap_DA001_So12.txt'), false);

  // Director (role I = Nguyễn Hoàng Anh) sees full portfolio & folder docs
  const directorIndex = seed.users.findIndex((u) => u.role === 'I');
  assert.ok(directorIndex >= 0);
  const directorState = { ...seed, me: directorIndex };
  const directorContext = buildRbacPortfolioContext(directorState);
  assert.ok(directorContext.includes('DA004'));
  assert.ok(directorContext.includes('HopDong_ThiCongXayLap_DA001_So12.txt'));
  assert.ok(directorContext.includes('DeNghi_ThanhToan_Dot3_DA001.txt'));
});

test('buildFullSystemInstruction combines selected role systemInstruction and RBAC portfolio context', () => {
  const state = createSeedState();
  const instruction = buildFullSystemInstruction(state, 'legal_finance');
  assert.ok(instruction.includes('Hợp đồng, Thanh toán & Pháp lý'));
  assert.ok(instruction.includes('[BỐI CẢNH DỮ LIỆU ĐƯỢC CẤP QUYỀN'));
  assert.ok(instruction.includes('DA001'));
});

test('sanitizeChatHistoryForApi filters error/empty turns, ensures user-first turn, and caps length', () => {
  const rawTurns: ChatTurn[] = [
    { id: '0', role: 'model', text: 'Lời chào đầu', createdAt: '08:00' },
    { id: '1', role: 'user', text: '  Câu hỏi 1  ', createdAt: '08:01' },
    { id: '2', role: 'model', text: 'Lỗi mạng', createdAt: '08:01', error: true },
    { id: '3', role: 'model', text: 'Trả lời 1', createdAt: '08:02' },
    { id: '4', role: 'user', text: '   ', createdAt: '08:03' },
    { id: '5', role: 'user', text: 'Câu hỏi 2', createdAt: '08:04' },
  ];

  const clean = sanitizeChatHistoryForApi(rawTurns, 10);
  assert.deepEqual(clean, [
    { role: 'user', text: 'Câu hỏi 1' },
    { role: 'model', text: 'Trả lời 1' },
    { role: 'user', text: 'Câu hỏi 2' },
  ]);
});

test('parseSseChatEvents reassembles partial SSE buffers cleanly and parses delta, done, and error events', () => {
  const chunk1 = 'data: {"type":"delta","text":"Xin "}\n\ndata: {"type":"del';
  const res1 = parseSseChatEvents(chunk1);
  assert.deepEqual(res1.events, [{ type: 'delta', text: 'Xin ' }]);
  assert.equal(res1.remainder, 'data: {"type":"del');

  const chunk2 = `${res1.remainder}ta","text":"chào"}\r\n\r\ndata: {"type":"done"}\n\n`;
  const res2 = parseSseChatEvents(chunk2);
  assert.deepEqual(res2.events, [
    { type: 'delta', text: 'chào' },
    { type: 'done' },
  ]);
  assert.equal(res2.remainder, '');

  const chunkErr = 'data: {"type":"error","error":"Quota exceeded"}\n\n';
  const resErr = parseSseChatEvents(chunkErr);
  assert.deepEqual(resErr.events, [{ type: 'error', error: 'Quota exceeded' }]);
});
