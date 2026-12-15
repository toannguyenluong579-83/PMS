import React, { useMemo, useRef, useState } from 'react';
import {
  Download,
  Eye,
  FileText,
  Folder,
  FolderLock,
  FolderTree,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UploadCloud,
  Users,
} from 'lucide-react';
import {
  AIDocument,
  DOCUMENT_FOLDERS,
  DOCUMENT_FOLDER_LABELS,
  DocumentFolderId,
  DocumentFolderPermissionSet,
  PMSState,
  ROLES,
  formatViDate,
} from '../core/pmsData';
import {
  canDownloadDocument,
  canEditProject,
  canRole,
  canViewDocument,
  canViewDocumentFolder,
  getCurrentUser,
  getUserFolderPermissions,
  getVisibleProjects,
} from '../core/pmsEngine';
import { classifyFileWithAI } from '../services/aiClient';
import { resolveBlobDataUrl, triggerBlobDownload } from '../services/blobVault';
import { ConfirmModal } from './ConfirmModal';

type FolderFilterKey = 'all' | 'general' | DocumentFolderId;

interface AIDocumentsViewProps {
  state: PMSState;
  isOnline: boolean;
  onAddDocument: (doc: AIDocument) => { ok: true } | { ok: false; error: string };
  onDeleteDocument: (docId: string) => { ok: true } | { ok: false; error: string };
  onSetUserFolderPermissions: (
    targetUserId: number,
    folderId: DocumentFolderId,
    nextPartial: Partial<DocumentFolderPermissionSet>
  ) => { ok: true } | { ok: false; error: string };
  onSetUserBulkFolderPermissions: (
    targetUserId: number,
    folderIds: DocumentFolderId[],
    perm: DocumentFolderPermissionSet
  ) => { ok: true } | { ok: false; error: string };
  onOpenSearch: () => void;
  onNotify?: (msg: string) => void;
}

export const AIDocumentsView: React.FC<AIDocumentsViewProps> = ({
  state,
  isOnline,
  onAddDocument,
  onDeleteDocument,
  onSetUserFolderPermissions,
  onSetUserBulkFolderPermissions,
  onOpenSearch,
  onNotify,
}) => {
  const user = getCurrentUser(state);
  const isInvestorDirector = canRole(user, 'I');
  const visibleProjects = getVisibleProjects(state);
  const visibleCodes = visibleProjects.map((p) => p.code);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [selectedFolder, setSelectedFolder] = useState<FolderFilterKey>('all');
  const [uploadTargetFolder, setUploadTargetFolder] = useState<'auto_ai' | DocumentFolderId>('hop_dong');
  const [uploadProjectCode, setUploadProjectCode] = useState<string>(() => visibleCodes[0] || 'DA001');
  const [classifying, setClassifying] = useState(false);
  const [filterProj, setFilterProj] = useState('');
  const [filterText, setFilterText] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [permPanelOpen, setPermPanelOpen] = useState(false);
  const [permMode, setPermMode] = useState<'byFolder' | 'byUser'>('byFolder');
  const [permSelectedFolder, setPermSelectedFolder] = useState<DocumentFolderId>('hop_dong');
  const [permSelectedUserId, setPermSelectedUserId] = useState<number>(() => {
    const staff = state.users.find((u) => u.role !== 'I');
    return staff?.id ?? state.users[0]?.id ?? 0;
  });
  const [docToDelete, setDocToDelete] = useState<AIDocument | null>(null);

  const allowedUploadFolders = useMemo(
    () =>
      DOCUMENT_FOLDERS.filter(
        (f) => isInvestorDirector || canViewDocumentFolder(user, f.id)
      ),
    [isInvestorDirector, user]
  );

  // Sync active upload target folder when clicking a folder tab
  const handleSelectFolderTab = (nextKey: FolderFilterKey) => {
    setSelectedFolder(nextKey);
    if (nextKey === 'general') {
      setUploadTargetFolder('auto_ai');
    } else if (nextKey !== 'all') {
      if (isInvestorDirector || canViewDocumentFolder(user, nextKey)) {
        setUploadTargetFolder(nextKey);
      }
    }
    setErrorMsg(null);
  };

  const effectiveUploadFolder: 'auto_ai' | DocumentFolderId = useMemo(() => {
    if (uploadTargetFolder === 'auto_ai') return 'auto_ai';
    if (isInvestorDirector || canViewDocumentFolder(user, uploadTargetFolder)) {
      return uploadTargetFolder;
    }
    return allowedUploadFolders[0]?.id ?? 'auto_ai';
  }, [uploadTargetFolder, isInvestorDirector, user, allowedUploadFolders]);

  const effectiveUploadProj = visibleCodes.includes(uploadProjectCode)
    ? uploadProjectCode
    : visibleCodes[0] || 'DA001';

  const isSelectedFolderLocked =
    selectedFolder !== 'all' &&
    selectedFolder !== 'general' &&
    !isInvestorDirector &&
    !canViewDocumentFolder(user, selectedFolder);

  const visibleDocuments = useMemo(
    () => state.documents.filter((d) => canViewDocument(user, d)),
    [state.documents, user]
  );

  const filteredDocs = useMemo(() => {
    return visibleDocuments.filter((d) => {
      if (selectedFolder === 'general' && d.folderId) return false;
      if (selectedFolder !== 'all' && selectedFolder !== 'general' && d.folderId !== selectedFolder) {
        return false;
      }
      if (filterProj && d.projectCode !== filterProj) return false;
      if (filterText.trim()) {
        const q = filterText.toLowerCase();
        const folderName = d.folderId ? DOCUMENT_FOLDER_LABELS[d.folderId].toLowerCase() : '';
        return (
          d.fileName.toLowerCase().includes(q) ||
          d.summary.toLowerCase().includes(q) ||
          d.docCategory.toLowerCase().includes(q) ||
          folderName.includes(q) ||
          d.tags.some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [visibleDocuments, selectedFolder, filterProj, filterText]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    if (isSelectedFolderLocked) {
      setErrorMsg('Bạn chưa được Giám đốc đầu tư cấp quyền tải tệp vào thư mục này.');
      return;
    }
    setClassifying(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const targetFolderId =
        effectiveUploadFolder === 'auto_ai' ? undefined : effectiveUploadFolder;
      for (const file of Array.from(files)) {
        const doc = await classifyFileWithAI({
          file,
          projectCodes: visibleCodes,
          uploadedBy: user.name,
          isOnline,
          folderId: targetFolderId,
          preferredProjectCode: effectiveUploadProj,
        });
        const res = onAddDocument(doc);
        if (!res.ok) {
          setErrorMsg(res.error);
          break;
        }
        setStatusMsg(
          targetFolderId
            ? `Đã tải lên "${doc.fileName}" vào thư mục "${DOCUMENT_FOLDER_LABELS[targetFolderId]}" (${doc.projectCode}).`
            : `Đã phân loại "${doc.fileName}" vào ${doc.projectCode} · Biểu mẫu ${doc.bmCode} (${
                doc.classifiedBy === 'gemini-ai' ? 'Gemini AI' : 'Bộ phân loại ngoại tuyến'
              }, tin cậy ${doc.confidence}%).`
        );
      }
    } finally {
      setClassifying(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleUploadSample = async () => {
    if (isSelectedFolderLocked) {
      setErrorMsg('Bạn chưa được Giám đốc đầu tư cấp quyền vào thư mục này.');
      return;
    }
    const targetFolderId =
      effectiveUploadFolder === 'auto_ai' ? undefined : effectiveUploadFolder;
    const sampleTitleByFolder: Record<DocumentFolderId, { name: string; body: string }> = {
      hop_dong: {
        name: `PhuLuc_HopDong_${effectiveUploadProj}.txt`,
        body: `PHỤ LỤC HỢP ĐỒNG XÂY LẮP - ${effectiveUploadProj}\nNội dung: Điều chỉnh tiến độ & khối lượng bổ sung.\nNgười lập: ${user.name}`,
      },
      thanh_toan: {
        name: `HoSo_ThanhToan_DotMoi_${effectiveUploadProj}.txt`,
        body: `HỒ SƠ ĐỀ NGHỊ THANH TOÁN - ${effectiveUploadProj}\nGiá trị đề nghị giải ngân: 12.5 tỷ VNĐ.\nNgười lập: ${user.name}`,
      },
      phap_ly: {
        name: `QuyetDinh_PheDuyet_PhapLy_${effectiveUploadProj}.txt`,
        body: `HỒ SƠ PHÁP LÝ DỰ ÁN - ${effectiveUploadProj}\nQuyết định thẩm định PCCC & Giấy phép xây dựng.\nNgười lưu trữ: ${user.name}`,
      },
      bao_cao_tuan: {
        name: `BaoCao_Tuan_HienTruong_${effectiveUploadProj}.txt`,
        body: `BÁO CÁO TUẦN CÔNG TRƯỜNG - ${effectiveUploadProj}\nKhối lượng hoàn thành tuần: Đạt 100% kế hoạch tuần.\nNgười lập: ${user.name}`,
      },
      bao_cao_thang: {
        name: `BaoCao_Thang_TongHop_${effectiveUploadProj}.txt`,
        body: `BÁO CÁO TỔNG HỢP THÁNG - ${effectiveUploadProj}\nTổng hợp sản lượng, dòng tiền và rủi ro tháng.\nNgười lập: ${user.name}`,
      },
    };
    const sampleSpec = targetFolderId
      ? sampleTitleByFolder[targetFolderId]
      : {
          name: `BB_NghiemThu_ThepD20_${effectiveUploadProj}.txt`,
          body: `BIÊN BẢN NGHIỆM THU VẬT LIỆU THÉP D20 - DỰ ÁN ${effectiveUploadProj}. Kết quả thí nghiệm đạt TCVN.`,
        };
    const sampleFile = new File([sampleSpec.body], sampleSpec.name, { type: 'text/plain' });
    setClassifying(true);
    setErrorMsg(null);
    try {
      const doc = await classifyFileWithAI({
        file: sampleFile,
        projectCodes: visibleCodes,
        uploadedBy: user.name,
        isOnline,
        folderId: targetFolderId,
        preferredProjectCode: effectiveUploadProj,
      });
      const res = onAddDocument(doc);
      if (!res.ok) {
        setErrorMsg(res.error);
      } else {
        setStatusMsg(
          targetFolderId
            ? `Đã tải tệp mẫu "${doc.fileName}" vào thư mục "${DOCUMENT_FOLDER_LABELS[targetFolderId]}".`
            : `Đã phân loại mẫu "${doc.fileName}" → ${doc.projectCode} · Biểu mẫu ${doc.bmCode}.`
        );
      }
    } finally {
      setClassifying(false);
    }
  };

  const handleDownloadDoc = async (doc: AIDocument) => {
    if (!canDownloadDocument(user, doc)) {
      const folderLabel = doc.folderId ? DOCUMENT_FOLDER_LABELS[doc.folderId] : 'tài liệu';
      const msg = `Bạn chưa được Giám đốc đầu tư cấp quyền tải về từ thư mục "${folderLabel}".`;
      setErrorMsg(msg);
      onNotify?.(msg);
      return;
    }

    if (doc.dataUrl) {
      triggerBlobDownload(doc.dataUrl, doc.fileName, doc.mimeType);
      return;
    }

    if (doc.blobId) {
      const resolved = await resolveBlobDataUrl(doc.blobId);
      if (resolved) {
        triggerBlobDownload(resolved, doc.fileName, doc.mimeType);
        return;
      }
      const msg = isOnline
        ? `Không tải được tệp gốc "${doc.fileName}" từ kho lưu trữ (sai khóa E2EE hoặc tệp không tồn tại).`
        : `Tệp "${doc.fileName}" đang lưu trên máy chủ đồng bộ và chưa có bản đệm ngoại tuyến trên thiết bị này.`;
      setErrorMsg(msg);
      onNotify?.(msg);
      return;
    }

    const summaryFallback = `${doc.fileName}\nDự án: ${doc.projectCode}\nDanh mục: ${doc.docCategory}\nTóm tắt: ${doc.summary}\nNội dung: ${doc.contentSnippet}`;
    const blob = new Blob([summaryFallback], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = doc.fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const activePermUser =
    state.users.find((u) => u.id === permSelectedUserId) ||
    state.users.find((u) => u.role !== 'I') ||
    state.users[0];

  return (
    <div className="min-w-0 w-full max-w-full space-y-5 overflow-x-hidden">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
            Kho tài liệu & Thư mục nghiệp vụ
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Quản lý Hợp Đồng, Thanh toán, Hồ sơ pháp lý, Báo cáo tuần/tháng theo phân quyền Giám đốc đầu tư & phân loại AI
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isInvestorDirector && (
            <button
              type="button"
              onClick={() => setPermPanelOpen((v) => !v)}
              aria-expanded={permPanelOpen}
              className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-semibold transition ${
                permPanelOpen
                  ? 'border-[#0b6b63] bg-[#0b6b63] text-white dark:border-[#3fb6a8] dark:bg-[#3fb6a8] dark:text-slate-950'
                  : 'border-[#0b6b63]/40 bg-[#e6f1ef]/70 text-[#0b6b63] hover:bg-[#e6f1ef] dark:border-[#3fb6a8]/40 dark:bg-[#17302f]/60 dark:text-[#3fb6a8]'
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              Phân quyền thư mục
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSearch}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Search className="h-4 w-4 text-[#0b6b63] dark:text-[#3fb6a8]" />
            Tìm kiếm ngữ cảnh
          </button>
        </div>
      </div>

      {/* Inline Folder RBAC Matrix for Investor Director */}
      {isInvestorDirector && permPanelOpen && (
        <section
          aria-label="Phân quyền thư mục tài liệu"
          className="space-y-3 rounded-xl border border-[#0b6b63]/30 bg-white p-4 shadow-xs dark:border-[#3fb6a8]/30 dark:bg-[#18222b]"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <ShieldCheck className="h-4 w-4 text-[#0b6b63] dark:text-[#3fb6a8]" />
                Phân quyền thư mục (chỉ Giám đốc đầu tư)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Chỉ định rõ nhân sự nào được phép <strong>Xem</strong> và <strong>Tải về</strong> tệp trong từng thư mục nghiệp vụ
              </p>
            </div>

            <div
              role="group"
              aria-label="Chế độ xem phân quyền thư mục"
              className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-[#10171d]"
            >
              <button
                type="button"
                onClick={() => setPermMode('byFolder')}
                aria-pressed={permMode === 'byFolder'}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  permMode === 'byFolder'
                    ? 'bg-white text-[#0b6b63] shadow-xs dark:bg-[#18222b] dark:text-[#3fb6a8]'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Folder className="h-3.5 w-3.5" />
                Theo thư mục
              </button>
              <button
                type="button"
                onClick={() => setPermMode('byUser')}
                aria-pressed={permMode === 'byUser'}
                className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                  permMode === 'byUser'
                    ? 'bg-white text-[#0b6b63] shadow-xs dark:bg-[#18222b] dark:text-[#3fb6a8]'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                Theo nhân sự
              </button>
            </div>
          </div>

          {permMode === 'byFolder' && (
            <div className="space-y-3">
              <label className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 sm:flex-nowrap">
                <span className="shrink-0">Thư mục:</span>
                <select
                  aria-label="Chọn thư mục để phân quyền"
                  value={permSelectedFolder}
                  onChange={(e) => setPermSelectedFolder(e.target.value as DocumentFolderId)}
                  className="min-h-[38px] w-full min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                >
                  {DOCUMENT_FOLDERS.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.label} – {f.description}
                    </option>
                  ))}
                </select>
              </label>

              {/* Mobile cards */}
              <div className="space-y-2 md:hidden">
                {state.users.map((u) => {
                  const fp = getUserFolderPermissions(u, permSelectedFolder);
                  const isDir = u.role === 'I';
                  return (
                    <div
                      key={`${u.id}-fm`}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2 text-xs dark:border-slate-700 dark:bg-[#10171d]"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900 dark:text-slate-100">
                          {u.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {ROLES[u.role]}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <label className="flex items-center gap-1.5 text-[11px] font-medium">
                          <input
                            type="checkbox"
                            checked={fp.view}
                            disabled={isDir}
                            aria-label={`Quyền xem thư mục ${DOCUMENT_FOLDER_LABELS[permSelectedFolder]} cho ${u.name}`}
                            onChange={(e) =>
                              onSetUserFolderPermissions(u.id, permSelectedFolder, {
                                view: e.target.checked,
                              })
                            }
                            className="h-4 w-4 accent-[#0b6b63]"
                          />
                          Xem
                        </label>
                        <label className="flex items-center gap-1.5 text-[11px] font-medium">
                          <input
                            type="checkbox"
                            checked={fp.download}
                            disabled={isDir}
                            aria-label={`Quyền tải về thư mục ${DOCUMENT_FOLDER_LABELS[permSelectedFolder]} cho ${u.name}`}
                            onChange={(e) =>
                              onSetUserFolderPermissions(u.id, permSelectedFolder, {
                                download: e.target.checked,
                              })
                            }
                            className="h-4 w-4 accent-[#0b6b63]"
                          />
                          Tải về
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden max-h-64 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-700 md:block">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">Nhân sự</th>
                      <th className="px-3 py-2.5 font-medium">Vai trò</th>
                      <th className="px-3 py-2.5 text-center font-medium">Được xem</th>
                      <th className="px-3 py-2.5 text-center font-medium">Được tải về</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {state.users.map((u) => {
                      const fp = getUserFolderPermissions(u, permSelectedFolder);
                      const isDir = u.role === 'I';
                      return (
                        <tr key={u.id}>
                          <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                            {u.name}
                          </td>
                          <td className="px-3 py-2 text-slate-500 dark:text-slate-400">
                            {ROLES[u.role]}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={fp.view}
                              disabled={isDir}
                              aria-label={`Quyền xem thư mục ${DOCUMENT_FOLDER_LABELS[permSelectedFolder]} cho ${u.name}`}
                              onChange={(e) =>
                                onSetUserFolderPermissions(u.id, permSelectedFolder, {
                                  view: e.target.checked,
                                })
                              }
                              className="h-4 w-4 cursor-pointer accent-[#0b6b63] disabled:cursor-not-allowed disabled:opacity-50"
                            />
                          </td>
                          <td className="px-3 py-2 text-center">
                            <input
                              type="checkbox"
                              checked={fp.download}
                              disabled={isDir}
                              aria-label={`Quyền tải về thư mục ${DOCUMENT_FOLDER_LABELS[permSelectedFolder]} cho ${u.name}`}
                              onChange={(e) =>
                                onSetUserFolderPermissions(u.id, permSelectedFolder, {
                                  download: e.target.checked,
                                })
                              }
                              className="h-4 w-4 cursor-pointer accent-[#0b6b63] disabled:cursor-not-allowed disabled:opacity-50"
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {permMode === 'byUser' && activePermUser && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="flex min-w-0 flex-1 items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <span className="shrink-0">Nhân sự:</span>
                  <select
                    aria-label="Chọn nhân sự để phân quyền thư mục"
                    value={activePermUser.id}
                    onChange={(e) => setPermSelectedUserId(Number(e.target.value))}
                    className="min-h-[38px] w-full min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                  >
                    {state.users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} – {ROLES[u.role]}
                      </option>
                    ))}
                  </select>
                </label>

                {activePermUser.role !== 'I' && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        onSetUserBulkFolderPermissions(
                          activePermUser.id,
                          DOCUMENT_FOLDERS.map((f) => f.id),
                          { view: true, download: false }
                        )
                      }
                      className="min-h-[32px] rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200"
                    >
                      Chỉ xem tất cả
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSetUserBulkFolderPermissions(
                          activePermUser.id,
                          DOCUMENT_FOLDERS.map((f) => f.id),
                          { view: true, download: true }
                        )
                      }
                      className="min-h-[32px] rounded-md bg-[#0b6b63] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                    >
                      Xem & Tải tất cả
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onSetUserBulkFolderPermissions(
                          activePermUser.id,
                          DOCUMENT_FOLDERS.map((f) => f.id),
                          { view: false, download: false }
                        )
                      }
                      className="min-h-[32px] rounded-md border border-red-200 bg-white px-2.5 py-1 text-[11px] font-medium text-red-600 hover:bg-red-50 dark:border-red-900/60 dark:bg-[#10171d] dark:text-red-400"
                    >
                      Thu hồi tất cả
                    </button>
                  </div>
                )}
              </div>

              <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 dark:divide-slate-800 dark:border-slate-700">
                {DOCUMENT_FOLDERS.map((folder) => {
                  const fp = getUserFolderPermissions(activePermUser, folder.id);
                  const isDir = activePermUser.role === 'I';
                  return (
                    <div
                      key={folder.id}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {folder.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {folder.description}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-4">
                        <label className="flex items-center gap-1.5 font-medium">
                          <input
                            type="checkbox"
                            checked={fp.view}
                            disabled={isDir}
                            aria-label={`Quyền xem ${folder.label} cho ${activePermUser.name}`}
                            onChange={(e) =>
                              onSetUserFolderPermissions(activePermUser.id, folder.id, {
                                view: e.target.checked,
                              })
                            }
                            className="h-4 w-4 accent-[#0b6b63]"
                          />
                          Xem
                        </label>
                        <label className="flex items-center gap-1.5 font-medium">
                          <input
                            type="checkbox"
                            checked={fp.download}
                            disabled={isDir}
                            aria-label={`Quyền tải về ${folder.label} cho ${activePermUser.name}`}
                            onChange={(e) =>
                              onSetUserFolderPermissions(activePermUser.id, folder.id, {
                                download: e.target.checked,
                              })
                            }
                            className="h-4 w-4 accent-[#0b6b63]"
                          />
                          Tải về
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Bật quyền Tải về sẽ tự động bật quyền Xem. Tắt quyền Xem sẽ tự động ẩn toàn bộ tệp và thu hồi quyền Tải về trong thư mục đó.
          </p>
        </section>
      )}

      {/* Folder Cards Grid */}
      <div
        role="tablist"
        aria-label="Danh sách thư mục tài liệu"
        className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-7"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedFolder === 'all'}
          onClick={() => handleSelectFolderTab('all')}
          className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
            selectedFolder === 'all'
              ? 'border-[#0b6b63] bg-[#e6f1ef]/70 dark:border-[#3fb6a8] dark:bg-[#17302f]/60'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#18222b] dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <FolderTree className="h-4 w-4 text-[#0b6b63] dark:text-[#3fb6a8]" />
            <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {visibleDocuments.length} tệp
            </span>
          </div>
          <div className="mt-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            Tất cả được phép
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
            Tổng hợp hồ sơ
          </div>
        </button>

        {DOCUMENT_FOLDERS.map((folder) => {
          const perm = getUserFolderPermissions(user, folder.id);
          const count = visibleDocuments.filter((d) => d.folderId === folder.id).length;
          const active = selectedFolder === folder.id;
          return (
            <button
              key={folder.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectFolderTab(folder.id)}
              className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
                active
                  ? 'border-[#0b6b63] bg-[#e6f1ef]/70 dark:border-[#3fb6a8] dark:bg-[#17302f]/60'
                  : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#18222b] dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                {perm.view ? (
                  <Folder className="h-4 w-4 text-[#0b6b63] dark:text-[#3fb6a8]" />
                ) : (
                  <FolderLock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                )}
                <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {perm.view ? `${count} tệp` : 'Khóa'}
                </span>
              </div>
              <div className="mt-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                {folder.label}
              </div>
              <div className="mt-0.5 flex items-center gap-1 text-[10px]">
                {isInvestorDirector ? (
                  <span className="text-[#0b6b63] dark:text-[#3fb6a8]">Toàn quyền</span>
                ) : perm.download ? (
                  <span className="text-emerald-600 dark:text-emerald-400">Xem & Tải về</span>
                ) : perm.view ? (
                  <span className="text-amber-600 dark:text-amber-400">Chỉ xem</span>
                ) : (
                  <span className="text-slate-400">Chưa cấp quyền</span>
                )}
              </div>
            </button>
          );
        })}

        <button
          type="button"
          role="tab"
          aria-selected={selectedFolder === 'general'}
          onClick={() => handleSelectFolderTab('general')}
          className={`flex flex-col justify-between rounded-xl border p-3 text-left transition ${
            selectedFolder === 'general'
              ? 'border-[#0b6b63] bg-[#e6f1ef]/70 dark:border-[#3fb6a8] dark:bg-[#17302f]/60'
              : 'border-slate-200 bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-[#18222b] dark:hover:border-slate-700'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <Sparkles className="h-4 w-4 text-[#0b6b63] dark:text-[#3fb6a8]" />
            <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {visibleDocuments.filter((d) => !d.folderId).length} tệp
            </span>
          </div>
          <div className="mt-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            Tài liệu AI chung
          </div>
          <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
            Phân loại PL02
          </div>
        </button>
      </div>

      {/* Locked Folder Notice vs Upload & File View */}
      {isSelectedFolderLocked ? (
        <div
          role="status"
          className="flex flex-col items-center justify-center rounded-xl border border-amber-200 bg-amber-50/70 p-8 text-center dark:border-amber-900/50 dark:bg-amber-950/20"
        >
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
            <Lock className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
            Thư mục “{DOCUMENT_FOLDER_LABELS[selectedFolder]}” đang bị giới hạn truy cập
          </h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Chỉ <strong>Giám đốc đầu tư</strong> mới có quyền phân quyền cho phép nhân sự được{' '}
            <strong>Xem</strong> và <strong>Tải về</strong> tài liệu trong thư mục này. Hãy liên hệ Giám đốc đầu tư để được cấp quyền.
          </p>
        </div>
      ) : (
        <>
          {/* Upload Dropzone */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFiles(e.dataTransfer.files);
            }}
            className="rounded-xl border border-dashed border-slate-300 bg-white p-5 text-center dark:border-slate-700 dark:bg-[#18222b]"
          >
            <input
              ref={fileInputRef}
              type="file"
              multiple
              aria-label="Chọn tệp để tải lên thư mục"
              className="hidden"
              onChange={(e) => handleFiles(e.target.files)}
            />
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#e6f1ef] text-[#0b6b63] dark:bg-[#17302f] dark:text-[#3fb6a8]">
              <UploadCloud className="h-5 w-5" />
            </div>
            <h2 className="mt-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
              Tải tệp lên thư mục hoặc phân loại AI tự động
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Chọn thư mục đích và dự án, sau đó kéo thả hoặc chọn tệp (PDF, Word, Excel, Ảnh, TXT · tối đa 25MB/tệp) để lưu đồng bộ mã hóa E2EE.
            </p>

            <div className="mx-auto mt-4 grid max-w-2xl grid-cols-1 gap-2.5 text-left sm:grid-cols-2">
              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                <span>Thư mục lưu trữ</span>
                <select
                  aria-label="Chọn thư mục lưu trữ khi tải lên"
                  value={effectiveUploadFolder}
                  onChange={(e) =>
                    setUploadTargetFolder(e.target.value as 'auto_ai' | DocumentFolderId)
                  }
                  className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                >
                  {DOCUMENT_FOLDERS.map((f) => {
                    const allowed = isInvestorDirector || canViewDocumentFolder(user, f.id);
                    return (
                      <option key={f.id} value={f.id} disabled={!allowed}>
                        {f.label} {!allowed ? '(Chưa cấp quyền)' : ''}
                      </option>
                    );
                  })}
                  <option value="auto_ai">Tài liệu AI chung (Phân loại PL02 tự động)</option>
                </select>
              </label>

              <label className="space-y-1 text-xs font-medium text-slate-700 dark:text-slate-300">
                <span>Dự án áp dụng</span>
                <select
                  aria-label="Chọn dự án khi tải lên tài liệu"
                  value={effectiveUploadProj}
                  onChange={(e) => setUploadProjectCode(e.target.value)}
                  className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
                >
                  {visibleProjects.map((p) => (
                    <option key={p.code} value={p.code}>
                      {p.code} – {p.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={classifying}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-[#0b6b63] px-4 py-2 text-sm font-medium text-white hover:bg-[#095952] disabled:opacity-50 dark:bg-[#3fb6a8] dark:text-slate-950"
              >
                <UploadCloud className="h-4 w-4" />
                {classifying
                  ? 'Đang lưu tệp...'
                  : effectiveUploadFolder === 'auto_ai'
                  ? 'Chọn tệp & phân loại AI'
                  : `Tải tệp vào “${DOCUMENT_FOLDER_LABELS[effectiveUploadFolder]}”`}
              </button>

              <button
                type="button"
                disabled={classifying}
                onClick={handleUploadSample}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Tạo tệp mẫu thử nghiệm
              </button>
            </div>

            {statusMsg && (
              <div
                role="status"
                className="mt-4 rounded-lg border border-[#0b6b63]/30 bg-[#e6f1ef]/70 px-4 py-2.5 text-xs font-medium text-[#0b6b63] dark:border-[#3fb6a8]/30 dark:bg-[#17302f]/60 dark:text-[#3fb6a8]"
              >
                {statusMsg}
              </div>
            )}
            {errorMsg && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/50 dark:bg-red-950/30 dark:text-red-300"
              >
                {errorMsg}
              </div>
            )}
          </div>

          {/* Filter bar */}
          <div className="flex flex-wrap items-center gap-3">
            <select
              aria-label="Lọc tài liệu theo dự án"
              value={filterProj}
              onChange={(e) => setFilterProj(e.target.value)}
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-800 sm:w-auto dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200"
            >
              <option value="">Tất cả dự án</option>
              {visibleCodes.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Lọc nhanh tên tệp, thư mục, từ khóa..."
              className="min-h-[40px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-900 sm:min-w-[220px] sm:flex-1 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-100"
            />

            <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
              {filteredDocs.length} tài liệu hiển thị
            </span>
          </div>

          {/* Document list */}
          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#18222b]">
            {filteredDocs.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                {visibleDocuments.length === 0 && !isInvestorDirector
                  ? 'Hiện chưa có thư mục hoặc tài liệu nào được Giám đốc đầu tư cấp quyền xem cho tài khoản của bạn.'
                  : 'Chưa có tài liệu nào khớp bộ lọc trong thư mục này.'}
              </div>
            ) : (
              filteredDocs.map((doc) => {
                const canDownload = canDownloadDocument(user, doc);
                const canDelete =
                  isInvestorDirector ||
                  (doc.uploadedBy === user.name && canEditProject(user, doc.projectCode));
                const folderLabel = doc.folderId
                  ? DOCUMENT_FOLDER_LABELS[doc.folderId]
                  : `BM ${doc.bmCode} – ${doc.docCategory}`;

                return (
                  <div
                    key={doc.id}
                    className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-[#10171d] dark:text-slate-300">
                        <FileText className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                          <span className="font-mono font-semibold text-[#0b6b63] dark:text-[#3fb6a8]">
                            {doc.projectCode}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-[#10171d] dark:text-slate-200">
                            <Folder className="h-3 w-3 text-[#0b6b63] dark:text-[#3fb6a8]" />
                            {folderLabel}
                          </span>
                        </div>
                        <div className="mt-1 break-words text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {doc.fileName}
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                          {doc.summary}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span>Người tải: {doc.uploadedBy}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{formatSize(doc.sizeBytes)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatViDate(doc.createdAt)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
                      {canDownload ? (
                        <button
                          type="button"
                          onClick={() => handleDownloadDoc(doc)}
                          aria-label={`Tải về ${doc.fileName}`}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0b6b63] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                        >
                          <Download className="h-3.5 w-3.5" />
                          Tải về
                        </button>
                      ) : (
                        <span
                          title="Chưa được Giám đốc đầu tư cấp quyền tải về"
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-300"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Chỉ xem · Khóa tải về
                        </span>
                      )}

                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => setDocToDelete(doc)}
                          aria-label={`Xóa tệp ${doc.fileName}`}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:bg-[#10171d] dark:text-red-400 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Xóa
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
      )}

      <ConfirmModal
        open={!!docToDelete}
        destructive
        title={`Xóa tài liệu "${docToDelete?.fileName || ''}"?`}
        description="Tệp tin này sẽ bị xóa vĩnh viễn khỏi thư mục và kho đồng bộ mã hóa."
        confirmLabel="Xóa tệp"
        onCancel={() => setDocToDelete(null)}
        onConfirm={() => {
          if (docToDelete) {
            const res = onDeleteDocument(docToDelete.id);
            if (!res.ok) setErrorMsg(res.error);
          }
          setDocToDelete(null);
        }}
      />
    </div>
  );
};
