import {
  DOCUMENT_FOLDER_LABELS,
  PMSState,
  ROLES,
} from './pmsData';
import {
  calcProjectHealth,
  canAccessProject,
  detectOverdueTasks,
  generateSmartAlerts,
  getCurrentDateIso,
  getCurrentUser,
  getVisibleDocuments,
  getVisibleProjects,
  isFormMyTurn,
} from './pmsEngine';

export type ChatRolePresetId = 'director' | 'engineer' | 'legal_finance';
export type ChatModelMode = 'standard' | 'fast';

export interface ChatTurn {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAt: string;
  model?: string;
  rolePreset?: ChatRolePresetId;
  error?: boolean;
}

export interface ChatRolePreset {
  id: ChatRolePresetId;
  label: string;
  shortLabel: string;
  description: string;
  systemInstruction: string;
  quickPrompts: string[];
}

export interface ParsedSseChatEvent {
  type: 'delta' | 'done' | 'error';
  text?: string;
  error?: string;
}

export const CHAT_ROLE_PRESETS: Record<ChatRolePresetId, ChatRolePreset> = {
  director: {
    id: 'director',
    label: 'Cố vấn Giám đốc đầu tư',
    shortLabel: 'Giám đốc đầu tư',
    description:
      'Ưu tiên phân tích tỷ lệ giải ngân, dự án vượt TMĐT, điểm nghẽn phê duyệt và đề xuất quyết định điều hành.',
    systemInstruction: `Bạn là Cố vấn Điều hành Ban Giám đốc Đầu tư của hệ thống quản trị dự án đầu tư xây dựng PMS.
Nhiệm vụ trọng tâm:
- Tóm tắt bức tranh danh mục dự án (tổng mức đầu tư TMĐT, dự báo chi phí cuối kỳ, tỷ lệ giải ngân đã thanh toán, mức độ chậm tiến độ).
- Chỉ rõ các dự án có nguy cơ vượt TMĐT (fc > tmdt) hoặc chậm tiến độ nghiêm trọng, gắn đúng mã dự án (ví dụ DA001, DA004).
- Đề xuất thứ tự ưu tiên phê duyệt hồ sơ PL02, kiểm soát rủi ro và biện pháp điều phối nguồn lực ngắn gọn, thực tế, có số liệu cụ thể.`,
    quickPrompts: [
      'Tóm tắt các dự án đang vượt TMĐT hoặc chậm tiến độ cần xử lý gấp',
      'Thứ tự ưu tiên phê duyệt hồ sơ chờ tôi duyệt hôm nay là gì?',
      'So sánh tỷ lệ giải ngân thực tế so với tổng mức đầu tư toàn danh mục',
    ],
  },
  engineer: {
    id: 'engineer',
    label: 'Trợ lý Kỹ thuật & Giám sát PL02',
    shortLabel: 'Kỹ thuật & PL02',
    description:
      'Tập trung tiến độ từng hạng mục, công việc quá hạn, nhật ký thi công hiện trường và hồ sơ nghiệm thu PL02.',
    systemInstruction: `Bạn là Trợ lý Kỹ thuật & Giám sát hiện trường chuyên sâu quy trình nghiệm thu biểu mẫu PL02 trong PMS.
Nhiệm vụ trọng tâm:
- Phân tích tiến độ thực tế so với kế hoạch theo từng dự án và từng hạng mục/công việc chi tiết.
- Rà soát các hạng mục quá hạn (kèm số ngày quá hạn), vấn đề phát sinh từ nhật ký thi công hiện trường (thiếu thiết bị, thời tiết, nhân lực).
- Hướng dẫn kiểm tra thành phần hồ sơ nghiệm thu theo biểu mẫu PL02 (ví dụ BM 3.2, BM 5, BM 8.4, BM 9.1) và đưa ra danh sách kiểm tra kỹ thuật rõ ràng.`,
    quickPrompts: [
      'Liệt kê các hạng mục công việc bị quá hạn kèm số ngày chậm',
      'Nhật ký thi công gần đây đang ghi nhận những vướng mắc gì tại hiện trường?',
      'Kiểm tra tình trạng các biểu mẫu nghiệm thu PL02 đang chờ xử lý',
    ],
  },
  legal_finance: {
    id: 'legal_finance',
    label: 'Chuyên viên Hợp đồng & Thanh toán',
    shortLabel: 'Tài chính & Pháp lý',
    description:
      'Kiểm soát dòng tiền hợp đồng – nghiệm thu – thanh toán, hồ sơ pháp lý và danh mục tài liệu được cấp quyền.',
    systemInstruction: `Bạn là Chuyên viên Kiểm soát Hợp đồng, Thanh toán & Pháp lý dự án trong hệ thống PMS.
Nhiệm vụ trọng tâm:
- Đối chiếu giá trị hợp đồng (hd), giá trị nghiệm thu (nt), đã thanh toán (tt) và dự báo cuối kỳ (fc) so với TMĐT của từng dự án được phép truy cập.
- Rà soát độ đầy đủ các tài liệu trong thư mục Hợp Đồng, Thanh toán, Hồ sơ pháp lý, Báo cáo tuần/tháng mà người dùng hiện tại được phân quyền xem.
- Phát hiện các phát sinh chi phí hoặc chênh lệch giữa thanh toán thực tế và tiến độ khối lượng để cảnh báo kịp thời.`,
    quickPrompts: [
      'Đối chiếu giá trị hợp đồng, nghiệm thu và đã thanh toán của các dự án',
      'Kiểm tra các hồ sơ thanh toán, hợp đồng và pháp lý hiện có trong quyền của tôi',
      'Những dự án nào đang có phát sinh chi phí cần kiểm soát dòng tiền?',
    ],
  },
};

export const CHAT_ROLE_PRESET_LIST: ChatRolePreset[] = [
  CHAT_ROLE_PRESETS.director,
  CHAT_ROLE_PRESETS.engineer,
  CHAT_ROLE_PRESETS.legal_finance,
];

export function getChatModelForMode(mode: ChatModelMode): string {
  return mode === 'fast' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen';
}

export function buildRbacPortfolioContext(state: PMSState): string {
  const actor = getCurrentUser(state);
  const visibleProjects = getVisibleProjects(state);
  const currentDateIso = getCurrentDateIso();
  const refDate = new Date(currentDateIso);
  const visibleCodes = new Set(visibleProjects.map((p) => p.code));

  const totalTmdt = visibleProjects.reduce((acc, p) => acc + p.tmdt, 0);
  const totalHd = visibleProjects.reduce((acc, p) => acc + p.hd, 0);
  const totalNt = visibleProjects.reduce((acc, p) => acc + p.nt, 0);
  const totalTt = visibleProjects.reduce((acc, p) => acc + p.tt, 0);
  const totalFc = visibleProjects.reduce((acc, p) => acc + p.fc, 0);

  const overdueTasks = detectOverdueTasks(visibleProjects, currentDateIso).slice(0, 12);
  const visibleForms = state.forms.filter(
    (f) => visibleCodes.has(f.pj) && canAccessProject(actor, f.pj)
  );
  const myPendingForms = visibleForms.filter((f) => isFormMyTurn(state, f));
  const visibleRisks = state.risks.filter(
    (r) => visibleCodes.has(r.pj) && canAccessProject(actor, r.pj)
  );
  const visibleLogs = state.logs
    .filter((l) => visibleCodes.has(l.pj) && canAccessProject(actor, l.pj))
    .slice(0, 8);
  const visibleDocs = getVisibleDocuments(state);
  const alerts = generateSmartAlerts(state, refDate)
    .filter((a) => visibleCodes.has(a.projectCode))
    .slice(0, 10);

  const lines: string[] = [
    `[BỐI CẢNH DỮ LIỆU ĐƯỢC CẤP QUYỀN - NGÀY ${currentDateIso}]`,
    `Người dùng đang đăng nhập: ${actor.name} (${ROLES[actor.role]}${actor.email ? `, ${actor.email}` : ''})`,
    `Số dự án được phép truy cập: ${visibleProjects.length} dự án.`,
    `Tổng hợp tài chính danh mục (tỷ VNĐ): TMĐT=${totalTmdt.toFixed(1)}, Hợp đồng=${totalHd.toFixed(1)}, Nghiệm thu=${totalNt.toFixed(1)}, Đã thanh toán=${totalTt.toFixed(1)}, Dự báo cuối kỳ=${totalFc.toFixed(1)}.`,
    '',
    '1. DANH SÁCH DỰ ÁN HIỆN CÓ:',
  ];

  if (visibleProjects.length === 0) {
    lines.push('- Chưa được phân quyền xem dự án nào.');
  } else {
    visibleProjects.forEach((p) => {
      const h = calcProjectHealth(p, refDate);
      const statusText = h.st === 'R' ? 'ĐỎ/Nguy cơ' : h.st === 'Y' ? 'VÀNG/Cảnh báo' : 'XANH/Đúng hạn';
      lines.push(
        `- ${p.code} (${p.name}${p.investor ? `, CĐT: ${p.investor}` : ''}): Trạng thái=${statusText}, Thực tế=${h.act.toFixed(0)}%/KH=${h.plan.toFixed(0)}% (chênh ${h.gap.toFixed(1)}%), TMĐT=${p.tmdt} tỷ, HĐ=${p.hd} tỷ, NT=${p.nt} tỷ, TT=${p.tt} tỷ, Dự báo=${p.fc} tỷ${h.over > 0 ? ` [VƯỢT TMĐT +${h.over.toFixed(1)} tỷ]` : ''}.`
      );
    });
  }

  lines.push('');
  lines.push(`2. HỒ SƠ PL02 (${visibleForms.length} hồ sơ, đang chờ bạn xử lý: ${myPendingForms.length}):`);
  if (myPendingForms.length === 0) {
    lines.push('- Không có hồ sơ PL02 nào đang chờ chính người dùng này phê duyệt.');
  } else {
    myPendingForms.slice(0, 8).forEach((f) => {
      lines.push(`- [Chờ bạn] ${f.id} (${f.pj}) - ${f.title} (${f.amt ? `${f.amt} tỷ` : 'không giá trị tiền'}, tạo bởi ${f.by}, ngày ${f.d})`);
    });
  }

  lines.push('');
  lines.push(`3. HẠNG MỤC QUÁ HẠN (${overdueTasks.length}):`);
  if (overdueTasks.length === 0) {
    lines.push('- Không có hạng mục nào bị quá hạn.');
  } else {
    overdueTasks.forEach((t) => {
      lines.push(`- ${t.projectCode}: "${t.taskName}" (trễ ${t.overdueDays} ngày, hoàn thành ${t.progress}%, hạn KH ${t.plannedEnd})`);
    });
  }

  lines.push('');
  lines.push(`4. RỦI RO & PHÁT SINH (${visibleRisks.length}):`);
  if (visibleRisks.length === 0) {
    lines.push('- Không có rủi ro/phát sinh ghi nhận.');
  } else {
    visibleRisks.slice(0, 10).forEach((r) => {
      lines.push(`- ${r.pj} [${r.ty} · Mức ${r.lv} · ${r.st}]: ${r.t}${r.amt > 0 ? ` (+${r.amt} tỷ)` : ''} (Phụ trách: ${r.ow})`);
    });
  }

  lines.push('');
  lines.push(`5. NHẬT KÝ THI CÔNG GẦN ĐÂY (${visibleLogs.length}):`);
  if (visibleLogs.length === 0) {
    lines.push('- Chưa có nhật ký thi công.');
  } else {
    visibleLogs.forEach((l) => {
      lines.push(
        `- ${l.pj} (${l.d}, thời tiết: ${l.w}, nhân lực: ${l.crew}): ${l.work}${l.issue ? ` | Vướng mắc: ${l.issue}` : ''}`
      );
    });
  }

  lines.push('');
  lines.push(`6. TÀI LIỆU & THƯ MỤC ĐƯỢC PHÉP XEM (${visibleDocs.length} tệp):`);
  if (visibleDocs.length === 0) {
    lines.push('- Không có tài liệu nào thuộc phạm vi quyền xem của bạn.');
  } else {
    visibleDocs.slice(0, 15).forEach((d) => {
      const folderName = d.folderId ? DOCUMENT_FOLDER_LABELS[d.folderId] : `AI PL02 (${d.bmCode})`;
      lines.push(`- [${folderName}] ${d.projectCode} · ${d.fileName} (${d.createdAt}): ${d.summary}`);
    });
  }

  if (alerts.length > 0) {
    lines.push('');
    lines.push('7. CẢNH BÁO TỰ ĐỘNG HIỆN HÀNH:');
    alerts.forEach((a) => {
      lines.push(`- [${a.severity === 'R' ? 'Khẩn' : 'Lưu ý'}] ${a.projectCode}: ${a.message}`);
    });
  }

  return lines.join('\n');
}

export function buildFullSystemInstruction(
  state: PMSState,
  presetId: ChatRolePresetId
): string {
  const preset = CHAT_ROLE_PRESETS[presetId] || CHAT_ROLE_PRESETS.director;
  const portfolioContext = buildRbacPortfolioContext(state);

  return `${preset.systemInstruction}

Quy tắc trả lời bắt buộc:
1. Luôn trả lời bằng tiếng Việt rõ ràng, mạch lạc, định dạng gạch đầu dòng ngắn gọn dễ đọc.
2. CHỈ sử dụng dữ liệu trong phần "BỐI CẢNH DỮ LIỆU ĐƯỢC CẤP QUYỀN" dưới đây; tuyệt đối không bịa số liệu hoặc suy đoán dữ liệu dự án/thư mục không có trong ngữ cảnh.
3. Nếu người dùng hỏi về dự án hoặc thư mục không nằm trong dữ liệu được cấp quyền, hãy thông báo lịch sự rằng tài liệu/dự án đó không nằm trong phạm vi dữ liệu hiện có hoặc quyền truy cập của tài khoản.

${portfolioContext}`;
}

export function sanitizeChatHistoryForApi(
  turns: ChatTurn[],
  maxTurns = 16
): Array<{ role: 'user' | 'model'; text: string }> {
  const valid = turns.filter((t) => !t.error && t.text.trim().length > 0);
  const sliced = valid.slice(-maxTurns);
  // Gemini chat history should start with a 'user' message when non-empty
  while (sliced.length > 0 && sliced[0].role !== 'user') {
    sliced.shift();
  }
  return sliced.map((t) => ({
    role: t.role,
    text: t.text.trim(),
  }));
}

export function parseSseChatEvents(chunkBuffer: string): {
  events: ParsedSseChatEvent[];
  remainder: string;
} {
  const events: ParsedSseChatEvent[] = [];
  const normalized = chunkBuffer.replace(/\r\n/g, '\n');
  const frames = normalized.split('\n\n');
  const remainder = frames.pop() ?? '';

  for (const frame of frames) {
    const trimmedFrame = frame.trim();
    if (!trimmedFrame) continue;
    const dataLines: string[] = [];
    for (const line of trimmedFrame.split('\n')) {
      if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) continue;
    const jsonText = dataLines.join('\n');
    try {
      const parsed = JSON.parse(jsonText) as ParsedSseChatEvent;
      if (
        parsed &&
        (parsed.type === 'delta' || parsed.type === 'done' || parsed.type === 'error')
      ) {
        events.push(parsed);
      }
    } catch {
      // Ignore malformed SSE comment/partial frame
    }
  }

  return { events, remainder };
}
