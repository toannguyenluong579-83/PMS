import {
  AIDocument,
  DOCUMENT_FOLDER_LABELS,
  DocumentFolderId,
  PMSState,
} from '../core/pmsData';
import {
  MAX_STORED_DOC_BYTES,
  SearchResultItem,
  canAccessProject,
  canViewDocument,
  classifyDocumentHeuristic,
  computeContextualSearch,
  getCurrentDateIso,
  getCurrentUser,
} from '../core/pmsEngine';
import { bytesToBase64 } from '../core/cryptoVault';
import { parseSseChatEvents } from '../core/aiChatHelpers';
import { BLOB_OFFLOAD_THRESHOLD_BYTES, saveEncryptedBlobFromDataUrl } from './blobVault';
import { getSessionAuthHeaders } from './pmsSession';

const MAX_GEMINI_INLINE_BYTES = 12 * 1024 * 1024; // 12 MB inline multimodal payload cap

async function readFileAsDataUrl(file: File): Promise<string | undefined> {
  if (file.size > MAX_STORED_DOC_BYTES) return undefined;
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : undefined);
    };
    reader.onerror = () => resolve(undefined);
    reader.readAsDataURL(file);
  });
}

export async function classifyFileWithAI(params: {
  file: File;
  projectCodes: string[];
  uploadedBy: string;
  isOnline: boolean;
  folderId?: DocumentFolderId;
  preferredProjectCode?: string;
}): Promise<AIDocument> {
  const { file, projectCodes, uploadedBy, isOnline, folderId, preferredProjectCode } = params;
  const isTextLike =
    file.type.startsWith('text/') ||
    /\.(txt|csv|json|md|log|xml|html)$/i.test(file.name);
  const isMultimodal =
    file.type.startsWith('image/') || file.type === 'application/pdf';

  let textContent = '';
  let base64Data: string | undefined;

  if (isTextLike) {
    textContent = (await file.text()).slice(0, 8000);
  } else if (isMultimodal && file.size <= MAX_GEMINI_INLINE_BYTES) {
    const buf = await file.arrayBuffer();
    base64Data = bytesToBase64(new Uint8Array(buf));
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  let inlineDataUrl: string | undefined = rawDataUrl;
  let blobId: string | undefined;

  if (rawDataUrl && file.size > BLOB_OFFLOAD_THRESHOLD_BYTES) {
    const saved = await saveEncryptedBlobFromDataUrl({
      dataUrl: rawDataUrl,
      mimeType: file.type || 'application/octet-stream',
      fileName: file.name,
      sizeBytes: file.size,
    });
    if (saved?.blobId && !saved.quotaError) {
      blobId = saved.blobId;
      inlineDataUrl = undefined;
    }
  }

  const baseDoc = {
    id: `DOC-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    uploadedBy,
    createdAt: getCurrentDateIso(),
    ...(folderId ? { folderId } : {}),
    ...(inlineDataUrl ? { dataUrl: inlineDataUrl } : {}),
    ...(blobId ? { blobId } : {}),
  };

  if (folderId) {
    const folderLabel = DOCUMENT_FOLDER_LABELS[folderId];
    const targetProj = preferredProjectCode || projectCodes[0] || 'DA001';
    const heuristic = classifyDocumentHeuristic(file.name, textContent, projectCodes);
    const defaultBm =
      folderId === 'thanh_toan'
        ? '9.1'
        : folderId === 'bao_cao_tuan' || folderId === 'bao_cao_thang'
        ? '9.2'
        : folderId === 'hop_dong' || folderId === 'phap_ly'
        ? '0.1'
        : heuristic.bmCode;

    return {
      ...baseDoc,
      fileName: file.name,
      projectCode: preferredProjectCode || heuristic.projectCode || targetProj,
      folderId,
      bmCode: defaultBm,
      docCategory: folderLabel,
      summary:
        textContent.trim().slice(0, 160) ||
        `Tài liệu tải lên thư mục "${folderLabel}" thuộc dự án ${preferredProjectCode || heuristic.projectCode || targetProj}.`,
      tags: Array.from(new Set([preferredProjectCode || heuristic.projectCode || targetProj, folderLabel])),
      confidence: 100,
      classifiedBy: 'manual-folder',
      contentSnippet:
        textContent.slice(0, 180) ||
        `Tệp ${file.name} lưu trong thư mục ${folderLabel}.`,
    };
  }

  if (isOnline) {
    try {
      const res = await fetch('/api/ai/classify-file', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getSessionAuthHeaders(),
        },
        body: JSON.stringify({
          fileName: file.name,
          mimeType: file.type,
          textContent,
          base64Data,
          projectCodes,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        const c = data.classification;
        if (c && c.bmCode) {
          return {
            ...baseDoc,
            fileName: file.name,
            projectCode: preferredProjectCode || c.projectCode || projectCodes[0] || 'DA001',
            bmCode: c.bmCode,
            docCategory: c.docCategory,
            summary: c.summary,
            tags: Array.isArray(c.tags) ? c.tags : [c.projectCode, `BM ${c.bmCode}`],
            confidence: Number(c.confidence) || 90,
            classifiedBy: 'gemini-ai',
            contentSnippet: textContent.slice(0, 180) || c.summary,
          };
        }
      }
    } catch {
      // Fall back smoothly to deterministic offline classifier
    }
  }

  const fallback = classifyDocumentHeuristic(file.name, textContent, projectCodes);
  return {
    ...baseDoc,
    ...fallback,
    ...(preferredProjectCode ? { projectCode: preferredProjectCode } : {}),
  };
}

export async function runContextualSearch(
  state: PMSState,
  query: string,
  isOnline: boolean
): Promise<{
  results: SearchResultItem[];
  aiInsight: string | null;
  usedAI: boolean;
}> {
  const localBaseline = computeContextualSearch(state, query);

  if (!isOnline || !query.trim()) {
    return { results: localBaseline, aiInsight: null, usedAI: false };
  }

  const actor = getCurrentUser(state);
  const candidateItems = [
    ...state.projects
      .filter((p) => canAccessProject(actor, p.code))
      .map((p) => ({
        id: `proj-${p.code}`,
        typeLabel: 'Dự án',
        projectCode: p.code,
        title: `${p.code} – ${p.name}`,
        subtitle: `Tổng mức ${p.tmdt} tỷ, dự báo ${p.fc} tỷ, đã thanh toán ${p.tt} tỷ`,
      })),
    ...state.forms
      .filter((f) => canAccessProject(actor, f.pj))
      .map((f) => ({
        id: `form-${f.id}`,
        typeLabel: 'Hồ sơ PL02',
        projectCode: f.pj,
        title: `${f.id} · ${f.title}`,
        subtitle: `${f.loc} ${f.res} ${f.amt ? f.amt + ' tỷ' : ''}`,
      })),
    ...state.logs
      .filter((l) => canAccessProject(actor, l.pj))
      .map((l) => ({
        id: `log-${l.id}`,
        typeLabel: 'Nhật ký',
        projectCode: l.pj,
        title: `${l.pj} ${l.d} ${l.w}`,
        subtitle: `${l.work} ${l.issue}`,
      })),
    ...state.risks
      .filter((r) => canAccessProject(actor, r.pj))
      .map((r) => ({
        id: `risk-${r.id}`,
        typeLabel: r.ty,
        projectCode: r.pj,
        title: `${r.pj} ${r.t}`,
        subtitle: `Mức ${r.lv} · ${r.st} · ${r.amt} tỷ`,
      })),
    ...state.documents
      .filter((d) => canViewDocument(actor, d))
      .map((d) => ({
        id: `doc-${d.id}`,
        typeLabel: d.folderId ? `Thư mục · ${DOCUMENT_FOLDER_LABELS[d.folderId]}` : 'Tài liệu AI',
        projectCode: d.projectCode,
        title: d.fileName,
        subtitle: `${d.bmCode} · ${d.summary}`,
      })),
  ];

  try {
    const res = await fetch('/api/ai/contextual-search', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getSessionAuthHeaders(),
      },
      body: JSON.stringify({ query, items: candidateItems }),
    });
    if (!res.ok) {
      return { results: localBaseline, aiInsight: null, usedAI: false };
    }
    const data = await res.json();
    const aiRes = data.result;
    if (!aiRes) {
      return { results: localBaseline, aiInsight: null, usedAI: false };
    }

    const expanded = Array.isArray(aiRes.expandedTerms) ? aiRes.expandedTerms : [];
    const merged = computeContextualSearch(state, query, expanded);
    const byId = new Map(merged.map((m) => [m.id, m]));

    if (Array.isArray(aiRes.matches)) {
      for (const m of aiRes.matches) {
        const existing = byId.get(m.id);
        if (existing) {
          existing.score = Math.max(existing.score, Number(m.score) || 70) + 20;
          existing.matchReason = `AI ngữ cảnh: ${m.reason}`;
        } else {
          const raw = candidateItems.find((c) => c.id === m.id);
          if (raw) {
            const targetView = raw.id.startsWith('proj-')
              ? `proj:${raw.projectCode}`
              : raw.id.startsWith('form-')
              ? 'forms'
              : raw.id.startsWith('log-')
              ? 'log'
              : raw.id.startsWith('risk-')
              ? 'risk'
              : 'docs';
            byId.set(m.id, {
              id: raw.id,
              type: raw.id.split('-')[0] as SearchResultItem['type'],
              typeLabel: raw.typeLabel,
              projectCode: raw.projectCode,
              title: raw.title,
              subtitle: raw.subtitle,
              score: (Number(m.score) || 70) + 20,
              matchReason: `AI ngữ cảnh: ${m.reason}`,
              targetView,
            });
          }
        }
      }
    }

    const sorted = Array.from(byId.values()).sort((a, b) => b.score - a.score);
    return {
      results: sorted,
      aiInsight: aiRes.insights || null,
      usedAI: true,
    };
  } catch {
    return { results: localBaseline, aiInsight: null, usedAI: false };
  }
}

export async function streamPmsChat(params: {
  message: string;
  history: Array<{ role: 'user' | 'model'; text: string }>;
  systemInstruction: string;
  model: string;
  signal?: AbortSignal;
  onDelta: (delta: string) => void;
}): Promise<string> {
  const { message, history, systemInstruction, model, signal, onDelta } = params;

  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...getSessionAuthHeaders(),
    },
    signal,
    body: JSON.stringify({
      message,
      history,
      systemInstruction,
      model,
    }),
  });

  if (!res.ok) {
    let errMsg = `Yêu cầu AI thất bại (HTTP ${res.status}).`;
    try {
      const payload = (await res.json()) as { error?: string };
      if (payload?.error) errMsg = payload.error;
    } catch {
      // keep fallback HTTP error
    }
    throw new Error(errMsg);
  }

  if (!res.body) {
    throw new Error('Trình duyệt không hỗ trợ luồng phản hồi (ReadableStream).');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';

  while (true) {
    const { done, value } = await reader.read();
    if (value) {
      buffer += decoder.decode(value, { stream: !done });
      const { events, remainder } = parseSseChatEvents(buffer);
      buffer = remainder;
      for (const evt of events) {
        if (evt.type === 'delta' && evt.text) {
          fullText += evt.text;
          onDelta(evt.text);
        } else if (evt.type === 'error') {
          throw new Error(evt.error || 'Lỗi trong quá trình nhận phản hồi từ Gemini.');
        }
      }
    }
    if (done) break;
  }

  if (buffer.trim()) {
    const { events } = parseSseChatEvents(`${buffer}\n\n`);
    for (const evt of events) {
      if (evt.type === 'delta' && evt.text) {
        fullText += evt.text;
        onDelta(evt.text);
      } else if (evt.type === 'error') {
        throw new Error(evt.error || 'Lỗi trong quá trình nhận phản hồi từ Gemini.');
      }
    }
  }

  return fullText;
}
