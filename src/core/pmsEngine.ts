import {
  AIDocument,
  AccessActionType,
  AccessLogEntry,
  AppUser,
  AuditEntityType,
  AuditLogEntry,
  DAY_MS,
  DOCUMENT_FOLDERS,
  DOCUMENT_FOLDER_LABELS,
  DocumentFolderId,
  DocumentFolderPermissionSet,
  FormAttachment,
  FormItem,
  PHASES,
  PL02_CAT,
  PMSState,
  Project,
  ProjectContract,
  ProjectHealthStatus,
  ProjectLegalItem,
  ProjectPermissionSet,
  ProjectTask,
  ROLES,
  RoleCode,
  SiteLog,
  TODAY_DATE,
  TODAY_ISO,
  RiskItem,
  addDays,
  buildDefaultTasksFromStart,
  clamp,
  daysSince,
  formatViDate,
} from './pmsData';
import { isValidEmail, normalizeEmail } from './authEngine';

export interface ProjectHealth {
  plan: number;
  act: number;
  gap: number;
  over: number;
  st: ProjectHealthStatus;
  late: ProjectTask[];
}

export interface SmartAlert {
  id: string;
  severity: 'R' | 'Y' | 'G';
  category: 'budget' | 'schedule' | 'approval' | 'risk';
  projectCode: string;
  title: string;
  message: string;
  targetView: 'proj' | 'forms' | 'risk';
}

export interface SearchResultItem {
  id: string;
  type: 'project' | 'form' | 'log' | 'risk' | 'document';
  typeLabel: string;
  projectCode: string;
  title: string;
  subtitle: string;
  score: number;
  matchReason: string;
  targetView: string;
}

export const HEALTH_LABELS: Record<ProjectHealthStatus, string> = {
  R: 'Đỏ · Cảnh báo cao',
  Y: 'Vàng · Cần lưu ý',
  G: 'Xanh · Đúng tiến độ',
};

export const SHORT_HEALTH_LABELS: Record<ProjectHealthStatus, string> = {
  R: 'Đỏ',
  Y: 'Vàng',
  G: 'Xanh',
};

export function getCurrentUser(state: PMSState): AppUser {
  return state.users.find((u) => u.id === state.me) || state.users[0];
}

export function canRole(user: AppUser, ...roles: RoleCode[]): boolean {
  return roles.includes(user.role);
}

export function normalizeProjectPermissionSet(
  perm: Partial<ProjectPermissionSet>
): ProjectPermissionSet {
  const edit = Boolean(perm.edit);
  const del = Boolean(perm.delete);
  const view = perm.view === false && !edit && !del ? false : Boolean(perm.view || edit || del);
  return {
    view,
    edit: view ? edit : false,
    delete: view ? del : false,
  };
}

export function getDefaultProjectPermissions(
  user: AppUser,
  projectCode: string
): ProjectPermissionSet {
  if (user.role === 'I') {
    return { view: true, edit: true, delete: true };
  }
  if (user.role === 'K') {
    return { view: true, edit: true, delete: false };
  }
  const hasAccess = user.pj.includes(projectCode);
  if (!hasAccess) {
    return { view: false, edit: false, delete: false };
  }
  return {
    view: true,
    edit: true,
    delete: user.role === 'D',
  };
}

export function getUserProjectPermissions(
  user: AppUser,
  projectCode: string
): ProjectPermissionSet {
  const code = projectCode.trim().toUpperCase();
  const explicit = user.projectPermissions?.[code];
  if (explicit) {
    return normalizeProjectPermissionSet(explicit);
  }
  return getDefaultProjectPermissions(user, code);
}

export function canAccessProject(user: AppUser, projectCode: string): boolean {
  return getUserProjectPermissions(user, projectCode).view;
}

export function canEditProject(user: AppUser, projectCode: string): boolean {
  return getUserProjectPermissions(user, projectCode).edit;
}

export function canDeleteProject(user: AppUser, projectCode: string): boolean {
  return getUserProjectPermissions(user, projectCode).delete;
}

export function getVisibleProjects(state: PMSState): Project[] {
  const user = getCurrentUser(state);
  return state.projects.filter((p) => canAccessProject(user, p.code));
}

export function normalizeDocumentFolderPermissionSet(
  perm: Partial<DocumentFolderPermissionSet>
): DocumentFolderPermissionSet {
  const download = Boolean(perm.download);
  const view = perm.view === false && !download ? false : Boolean(perm.view || download);
  return {
    view,
    download: view ? download : false,
  };
}

export function getUserFolderPermissions(
  user: AppUser,
  folderId: DocumentFolderId
): DocumentFolderPermissionSet {
  if (user.role === 'I') {
    return { view: true, download: true };
  }
  const explicit = user.folderPermissions?.[folderId];
  if (explicit) {
    return normalizeDocumentFolderPermissionSet(explicit);
  }
  return { view: false, download: false };
}

export function canViewDocumentFolder(user: AppUser, folderId: DocumentFolderId): boolean {
  return getUserFolderPermissions(user, folderId).view;
}

export function canDownloadDocumentFolder(user: AppUser, folderId: DocumentFolderId): boolean {
  return getUserFolderPermissions(user, folderId).download;
}

export function canViewDocument(user: AppUser, doc: AIDocument): boolean {
  if (!canAccessProject(user, doc.projectCode)) return false;
  if (doc.folderId) {
    return canViewDocumentFolder(user, doc.folderId);
  }
  return true;
}

export function canDownloadDocument(user: AppUser, doc: AIDocument): boolean {
  if (!canViewDocument(user, doc)) return false;
  if (doc.folderId) {
    return canDownloadDocumentFolder(user, doc.folderId);
  }
  return true;
}

export function getVisibleDocuments(state: PMSState): AIDocument[] {
  const user = getCurrentUser(state);
  return state.documents.filter((doc) => canViewDocument(user, doc));
}

/**
 * Ghi nhận nhật ký truy cập hệ thống (Đăng nhập, thất bại, đăng xuất)
 */
export function recordAccessLog(
  state: PMSState,
  entry: Omit<AccessLogEntry, 'id' | 'timestamp'> & { timestamp?: string }
): { state: PMSState; log: AccessLogEntry } {
  const timestamp = entry.timestamp || new Date().toISOString();
  const id = `ACC-${Date.now()}-${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`;
  const log: AccessLogEntry = {
    id,
    ...entry,
    timestamp,
  };
  const prevLogs = state.accessLogs || [];
  const nextLogs = [log, ...prevLogs].slice(0, 1000);
  return {
    state: {
      ...state,
      accessLogs: nextLogs,
    },
    log,
  };
}

/**
 * Ghi nhận nhật ký kiểm toán và thay đổi dữ liệu quan trọng (Audit Trail)
 * Nguyên tắc dữ liệu: Mọi hợp đồng, hồ sơ pháp lý, công việc, chi phí và nghiệm thu
 * phải gắn với mã dự án; mọi thay đổi quan trọng phải có người thực hiện, thời gian và lịch sử.
 */
export function recordAuditLog(
  state: PMSState,
  entry: Omit<AuditLogEntry, 'id' | 'timestamp' | 'performedByName' | 'performedByRole'> & {
    performedByName?: string;
    performedByRole?: RoleCode;
    timestamp?: string;
  }
): { state: PMSState; log: AuditLogEntry } {
  const actor = state.users.find((u) => u.id === entry.performedBy) || getCurrentUser(state);
  const timestamp = entry.timestamp || new Date().toISOString();
  const id = `AUD-${Date.now()}-${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`;
  const log: AuditLogEntry = {
    id,
    projectCode: entry.projectCode,
    entityType: entry.entityType,
    entityId: entry.entityId,
    action: entry.action,
    performedBy: entry.performedBy,
    performedByName: entry.performedByName || actor?.name || 'Hệ thống',
    performedByRole: entry.performedByRole || actor?.role || 'I',
    timestamp,
    description: entry.description,
    details: entry.details,
  };
  const prevLogs = state.auditLogs || [];
  const nextLogs = [log, ...prevLogs].slice(0, 2000);
  return {
    state: {
      ...state,
      auditLogs: nextLogs,
    },
    log,
  };
}

export function setUserFolderPermissionsWithPermission(
  state: PMSState,
  targetUserId: number,
  folderId: DocumentFolderId,
  nextPartial: Partial<DocumentFolderPermissionSet>
):
  | { ok: true; state: PMSState; permissions: DocumentFolderPermissionSet }
  | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  if (!canRole(actor, 'I')) {
    return {
      ok: false,
      error: 'Chỉ Giám đốc đầu tư mới có quyền phân quyền xem và tải về cho thư mục tài liệu.',
    };
  }

  const target = state.users.find((u) => u.id === targetUserId);
  if (!target) {
    return {
      ok: false,
      error: 'Không tìm thấy nhân sự cần phân quyền thư mục.',
    };
  }

  const prev = getUserFolderPermissions(target, folderId);
  let resolved: DocumentFolderPermissionSet;
  if (nextPartial.view === false) {
    resolved = { view: false, download: false };
  } else {
    resolved = normalizeDocumentFolderPermissionSet({
      view: nextPartial.view ?? prev.view,
      download: nextPartial.download ?? prev.download,
    });
  }

  if (target.role === 'I' && (!resolved.view || !resolved.download)) {
    return {
      ok: false,
      error: 'Giám đốc đầu tư luôn có toàn quyền xem và tải về tất cả thư mục tài liệu.',
    };
  }

  const updatedState: PMSState = {
    ...state,
    users: state.users.map((u) =>
      u.id !== targetUserId
        ? u
        : {
            ...u,
            folderPermissions: {
              ...(u.folderPermissions || {}),
              [folderId]: resolved,
            },
          }
    ),
  };

  const auditRes = recordAuditLog(updatedState, {
    entityType: 'permission',
    entityId: targetUserId,
    action: 'permission_change',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Thay đổi quyền thư mục "${DOCUMENT_FOLDER_LABELS[folderId] || folderId}" cho nhân sự ${target.name}: Xem=${resolved.view ? 'Có' : 'Không'}, Tải=${resolved.download ? 'Có' : 'Không'}`,
    details: { targetUserId, folderId, permissions: resolved },
  });

  return {
    ok: true,
    permissions: resolved,
    state: auditRes.state,
  };
}

export function setUserBulkFolderPermissionsWithPermission(
  state: PMSState,
  targetUserId: number,
  folderIds: DocumentFolderId[],
  perm: DocumentFolderPermissionSet
): { ok: true; state: PMSState } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  if (!canRole(actor, 'I')) {
    return {
      ok: false,
      error: 'Chỉ Giám đốc đầu tư mới có quyền phân quyền hàng loạt cho thư mục tài liệu.',
    };
  }

  const target = state.users.find((u) => u.id === targetUserId);
  if (!target) {
    return {
      ok: false,
      error: 'Không tìm thấy nhân sự cần phân quyền thư mục.',
    };
  }

  const normalized = normalizeDocumentFolderPermissionSet(perm);
  if (target.role === 'I' && (!normalized.view || !normalized.download)) {
    return {
      ok: false,
      error: 'Không thể thu hồi quyền xem hoặc tải về của Giám đốc đầu tư.',
    };
  }

  const targetFolders =
    folderIds.length > 0 ? folderIds : DOCUMENT_FOLDERS.map((f) => f.id);

  const updatedState: PMSState = {
    ...state,
    users: state.users.map((u) => {
      if (u.id !== targetUserId) return u;
      const nextFolderPerms: Partial<Record<DocumentFolderId, DocumentFolderPermissionSet>> = {
        ...(u.folderPermissions || {}),
      };
      targetFolders.forEach((fid) => {
        nextFolderPerms[fid] = { ...normalized };
      });
      return {
        ...u,
        folderPermissions: nextFolderPerms,
      };
    }),
  };

  const auditRes = recordAuditLog(updatedState, {
    entityType: 'permission',
    entityId: targetUserId,
    action: 'permission_change',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Áp dụng quyền hàng loạt (${targetFolders.length} thư mục) cho nhân sự ${target.name}: Xem=${normalized.view ? 'Có' : 'Không'}, Tải=${normalized.download ? 'Có' : 'Không'}`,
    details: { targetUserId, folders: targetFolders, permissions: normalized },
  });

  return {
    ok: true,
    state: auditRes.state,
  };
}

export function addDocumentWithPermission(
  state: PMSState,
  doc: AIDocument
): { ok: true; state: PMSState } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  if (!canAccessProject(actor, doc.projectCode)) {
    return {
      ok: false,
      error: `Bạn chưa được phân công quyền truy cập dự án ${doc.projectCode}.`,
    };
  }
  if (doc.folderId && !canRole(actor, 'I') && !canViewDocumentFolder(actor, doc.folderId)) {
    return {
      ok: false,
      error: `Bạn chưa được Giám đốc đầu tư cấp quyền truy cập thư mục ${DOCUMENT_FOLDER_LABELS[doc.folderId]}.`,
    };
  }
  return {
    ok: true,
    state: {
      ...state,
      documents: [doc, ...state.documents],
    },
  };
}

export function deleteDocumentWithPermission(
  state: PMSState,
  docId: string
): { ok: true; state: PMSState; deletedDoc: AIDocument } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const target = state.documents.find((d) => d.id === docId);
  if (!target) {
    return { ok: false, error: 'Không tìm thấy tài liệu cần xóa.' };
  }
  const isDirector = canRole(actor, 'I');
  const isOwnerWithAccess =
    canViewDocument(actor, target) &&
    canEditProject(actor, target.projectCode) &&
    target.uploadedBy === actor.name;
  if (!isDirector && !isOwnerWithAccess) {
    return {
      ok: false,
      error: 'Chỉ Giám đốc đầu tư hoặc người tải lên có quyền sửa mới được xóa tệp này.',
    };
  }
  return {
    ok: true,
    deletedDoc: target,
    state: {
      ...state,
      documents: state.documents.filter((d) => d.id !== docId),
    },
  };
}

export const DEFAULT_INVESTOR_BY_CODE: Record<string, string> = {
  DA001: 'Sở Xây dựng Đà Nẵng',
  DA002: 'Tập đoàn Đầu tư Sông Hàn',
  DA003: 'Công ty Môi trường Đô thị',
  DA004: 'Ban Quản lý Khu công nghiệp',
  DA005: 'Ban Quản lý Khu công nghiệp',
  DA006: 'Sở Giao thông Vận tải Đà Nẵng',
  DA007: 'Tổng công ty Hàng hải Việt Nam',
  DA008: 'Sở Giáo dục & Đào tạo',
  DA009: 'Sở Y tế Đà Nẵng',
  DA010: 'Ban Quản lý Dự án Hạ tầng',
};

export function getProjectInvestor(p: Project): string {
  return p.investor?.trim() || DEFAULT_INVESTOR_BY_CODE[p.code] || 'Chủ đầu tư khác';
}

export interface CreateProjectInput {
  code: string;
  name: string;
  investor: string;
  start: string;
  tmdt: number;
  bud: number;
  assignedUserIds?: number[];
  tasks?: ProjectTask[];
}

export interface CreateUserInput {
  name: string;
  email: string;
  role: RoleCode;
  pj: string[];
  phone?: string;
  department?: string;
}

export function isValidIsoDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

export function validateAndNormalizeTasks(
  rawTasks: ProjectTask[]
): { ok: true; tasks: ProjectTask[] } | { ok: false; error: string } {
  if (!Array.isArray(rawTasks) || rawTasks.length === 0) {
    return { ok: false, error: 'Dự án phải có ít nhất 1 hạng mục tiến độ.' };
  }

  const normalized: ProjectTask[] = [];
  for (let i = 0; i < rawTasks.length; i++) {
    const raw = rawTasks[i];
    const n = String(raw?.n || '').trim();
    if (!n) {
      return { ok: false, error: `Hạng mục #${i + 1} chưa có tên.` };
    }
    const ps = String(raw?.ps || '').trim();
    const pe = String(raw?.pe || '').trim();
    if (!isValidIsoDate(ps) || !isValidIsoDate(pe)) {
      return {
        ok: false,
        error: `Ngày bắt đầu/kết thúc của hạng mục "${n}" không hợp lệ (YYYY-MM-DD).`,
      };
    }
    if (pe < ps) {
      return {
        ok: false,
        error: `Ngày kết thúc của "${n}" (${formatViDate(pe)}) không được nhỏ hơn ngày bắt đầu (${formatViDate(ps)}).`,
      };
    }
    const rawPct = Number(raw?.p);
    const p = clamp(Number.isFinite(rawPct) ? Math.round(rawPct) : 0, 0, 100);
    const rawAe = String(raw?.ae || '').trim();
    if (rawAe && !isValidIsoDate(rawAe)) {
      return {
        ok: false,
        error: `Ngày hoàn thành thực tế của "${n}" không hợp lệ (YYYY-MM-DD).`,
      };
    }
    const ae = p === 100 ? rawAe || getCurrentDateIso() : '';
    const detail = String(raw?.detail || '').trim();
    const wbs = raw?.wbs ? String(raw.wbs).trim() : '';
    const dependsOn = Array.isArray(raw?.dependsOn)
      ? raw.dependsOn.map((d) => String(d).trim()).filter(Boolean)
      : undefined;
    normalized.push({
      n,
      ps,
      pe,
      p,
      ae,
      ...(detail ? { detail } : {}),
      ...(wbs ? { wbs } : {}),
      ...(dependsOn && dependsOn.length > 0 ? { dependsOn } : {}),
    });
  }

  return { ok: true, tasks: normalized };
}

export function detectScheduleDependencyConflicts(
  project: Project
): Array<{ taskName: string; taskStart: string; predecessorName: string; predecessorEnd: string }> {
  const byKey = new Map<string, ProjectTask>();
  project.tasks.forEach((t) => {
    byKey.set(t.n.trim().toLowerCase(), t);
    if (t.wbs) byKey.set(t.wbs.trim().toLowerCase(), t);
  });

  const conflicts: Array<{ taskName: string; taskStart: string; predecessorName: string; predecessorEnd: string }> = [];
  project.tasks.forEach((t) => {
    if (!t.dependsOn || t.dependsOn.length === 0) return;
    t.dependsOn.forEach((depKey) => {
      const pred = byKey.get(depKey.trim().toLowerCase());
      if (pred && t.ps < pred.pe) {
        conflicts.push({
          taskName: t.n,
          taskStart: t.ps,
          predecessorName: pred.n,
          predecessorEnd: pred.pe,
        });
      }
    });
  });
  return conflicts;
}

export function canEditProjectSchedule(user: AppUser, projectCode: string): boolean {
  const code = projectCode.trim().toUpperCase();
  const hasExplicitProjectEdit = Boolean(user.projectPermissions?.[code]?.edit);
  return (
    canEditProject(user, code) &&
    (canRole(user, 'D', 'I', 'E') || hasExplicitProjectEdit)
  );
}

export function updateProjectTaskScheduleWithPermission(
  state: PMSState,
  projectCode: string,
  taskIdx: number,
  patch: Partial<Pick<ProjectTask, 'n' | 'ps' | 'pe' | 'p' | 'ae' | 'detail' | 'wbs' | 'dependsOn'>>
): { ok: true; state: PMSState } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const code = projectCode.trim().toUpperCase();
  if (!canEditProjectSchedule(actor, code)) {
    return {
      ok: false,
      error: `Bạn không có quyền chỉnh sửa tiến độ dự án ${code}.`,
    };
  }

  const project = state.projects.find((p) => p.code.toUpperCase() === code);
  if (!project) {
    return { ok: false, error: `Không tìm thấy dự án ${code}.` };
  }
  if (taskIdx < 0 || taskIdx >= project.tasks.length) {
    return { ok: false, error: 'Không tìm thấy hạng mục cần cập nhật.' };
  }

  const prevTask = project.tasks[taskIdx];
  const nextP =
    patch.p !== undefined
      ? clamp(Number.isFinite(Number(patch.p)) ? Math.round(Number(patch.p)) : 0, 0, 100)
      : prevTask.p;

  let nextAe = prevTask.ae;
  if (patch.ae !== undefined) {
    nextAe = patch.ae.trim();
  } else if (patch.p !== undefined) {
    nextAe = nextP === 100 ? prevTask.ae || getCurrentDateIso() : '';
  }

  const candidate: ProjectTask = {
    n: patch.n !== undefined ? patch.n : prevTask.n,
    ps: patch.ps !== undefined ? patch.ps : prevTask.ps,
    pe: patch.pe !== undefined ? patch.pe : prevTask.pe,
    p: nextP,
    ae: nextAe,
    detail: patch.detail !== undefined ? patch.detail : prevTask.detail,
    wbs: patch.wbs !== undefined ? patch.wbs : prevTask.wbs,
    dependsOn: patch.dependsOn !== undefined ? patch.dependsOn : prevTask.dependsOn,
  };

  const check = validateAndNormalizeTasks([candidate]);
  if (!check.ok) return { ok: false, error: check.error };

  const updatedTask = check.tasks[0];
  const nextState: PMSState = {
    ...state,
    projects: state.projects.map((p) =>
      p.code.toUpperCase() !== code
        ? p
        : {
            ...p,
            tasks: p.tasks.map((t, i) => (i === taskIdx ? updatedTask : t)),
          }
    ),
  };

  const auditRes = recordAuditLog(nextState, {
    entityType: 'task',
    entityId: `${code}#${taskIdx}`,
    projectCode: code,
    action: 'update',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Cập nhật tiến độ "${updatedTask.n}" (${code}): ${prevTask.p}% -> ${updatedTask.p}% (${updatedTask.ps} -> ${updatedTask.pe})`,
    details: { taskIdx, before: prevTask, after: updatedTask },
  });

  return {
    ok: true,
    state: auditRes.state,
  };
}

export function addProjectTaskWithPermission(
  state: PMSState,
  projectCode: string,
  task?: Partial<ProjectTask>
): { ok: true; state: PMSState } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const code = projectCode.trim().toUpperCase();
  if (!canEditProjectSchedule(actor, code)) {
    return {
      ok: false,
      error: `Bạn không có quyền thêm hạng mục vào dự án ${code}.`,
    };
  }

  const project = state.projects.find((p) => p.code.toUpperCase() === code);
  if (!project) {
    return { ok: false, error: `Không tìm thấy dự án ${code}.` };
  }

  const defaultPs =
    project.tasks.length > 0
      ? project.tasks[project.tasks.length - 1].pe || project.start || getCurrentDateIso()
      : project.start || getCurrentDateIso();
  const candidate: ProjectTask = {
    n: task?.n?.trim() || `Hạng mục bổ sung ${project.tasks.length + 1}`,
    ps: task?.ps?.trim() || defaultPs,
    pe: task?.pe?.trim() || addDays(task?.ps?.trim() || defaultPs, 30),
    p: task?.p ?? 0,
    ae: task?.ae ?? '',
    detail: task?.detail ?? '',
    ...(task?.wbs ? { wbs: task.wbs } : {}),
    ...(task?.dependsOn ? { dependsOn: task.dependsOn } : {}),
  };

  const check = validateAndNormalizeTasks([...project.tasks, candidate]);
  if (!check.ok) return { ok: false, error: check.error };

  const nextState: PMSState = {
    ...state,
    projects: state.projects.map((p) =>
      p.code.toUpperCase() !== code ? p : { ...p, tasks: check.tasks }
    ),
  };

  const auditRes = recordAuditLog(nextState, {
    entityType: 'task',
    entityId: `${code}#${check.tasks.length - 1}`,
    projectCode: code,
    action: 'create',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Thêm hạng mục công việc "${candidate.n}" vào dự án ${code} (${candidate.ps} -> ${candidate.pe})`,
    details: { task: candidate },
  });

  return {
    ok: true,
    state: auditRes.state,
  };
}

export function removeProjectTaskWithPermission(
  state: PMSState,
  projectCode: string,
  taskIdx: number
): { ok: true; state: PMSState } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const code = projectCode.trim().toUpperCase();
  if (!canEditProjectSchedule(actor, code)) {
    return {
      ok: false,
      error: `Bạn không có quyền xóa hạng mục của dự án ${code}.`,
    };
  }

  const project = state.projects.find((p) => p.code.toUpperCase() === code);
  if (!project) {
    return { ok: false, error: `Không tìm thấy dự án ${code}.` };
  }
  if (project.tasks.length <= 1) {
    return { ok: false, error: 'Dự án phải giữ lại ít nhất 1 hạng mục tiến độ.' };
  }
  if (taskIdx < 0 || taskIdx >= project.tasks.length) {
    return { ok: false, error: 'Không tìm thấy hạng mục cần xóa.' };
  }

  const removed = project.tasks[taskIdx];
  const nextState: PMSState = {
    ...state,
    projects: state.projects.map((p) =>
      p.code.toUpperCase() !== code
        ? p
        : { ...p, tasks: p.tasks.filter((_, idx) => idx !== taskIdx) }
    ),
  };

  const auditRes = recordAuditLog(nextState, {
    entityType: 'task',
    entityId: `${code}#${taskIdx}`,
    projectCode: code,
    action: 'delete',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Xóa hạng mục "${removed.n}" khỏi dự án ${code}`,
    details: { taskIdx, removed },
  });

  return {
    ok: true,
    state: auditRes.state,
  };
}

export function replaceProjectTasksWithPermission(
  state: PMSState,
  projectCode: string,
  tasks: ProjectTask[]
): { ok: true; state: PMSState; tasks: ProjectTask[] } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const code = projectCode.trim().toUpperCase();
  if (!canEditProjectSchedule(actor, code)) {
    return {
      ok: false,
      error: `Bạn không có quyền cập nhật bảng tiến độ cho dự án ${code}.`,
    };
  }

  const project = state.projects.find((p) => p.code.toUpperCase() === code);
  if (!project) {
    return { ok: false, error: `Không tìm thấy dự án ${code}.` };
  }

  const check = validateAndNormalizeTasks(tasks);
  if (!check.ok) return { ok: false, error: check.error };

  const nextState: PMSState = {
    ...state,
    projects: state.projects.map((p) =>
      p.code.toUpperCase() !== code ? p : { ...p, tasks: check.tasks }
    ),
  };

  const auditRes = recordAuditLog(nextState, {
    entityType: 'task',
    entityId: code,
    projectCode: code,
    action: 'update',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Cập nhật toàn bộ bảng tiến độ dự án ${code} (${check.tasks.length} hạng mục)`,
    details: { taskCount: check.tasks.length },
  });

  return {
    ok: true,
    tasks: check.tasks,
    state: auditRes.state,
  };
}

export function suggestNextProjectCode(projects: Project[]): string {
  let maxNum = 0;
  for (const p of projects) {
    const m = /^DA(\d+)$/i.exec(p.code.trim());
    if (m) {
      const n = Number(m[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  const nextNum = Math.max(projects.length + 1, maxNum + 1);
  return `DA${String(nextNum).padStart(3, '0')}`;
}

export function createProjectWithPermission(
  state: PMSState,
  input: CreateProjectInput
):
  | { ok: true; state: PMSState; project: Project }
  | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  if (!canRole(actor, 'I')) {
    return {
      ok: false,
      error: 'Chỉ Giám đốc đầu tư mới có quyền tạo dự án mới.',
    };
  }

  const code = input.code.trim().toUpperCase();
  if (!code || !/^[A-Z0-9_-]{2,20}$/.test(code)) {
    return {
      ok: false,
      error: 'Mã dự án không hợp lệ (dùng 2–20 ký tự chữ/số, vd: DA011).',
    };
  }
  if (state.projects.some((p) => p.code.toUpperCase() === code)) {
    return {
      ok: false,
      error: `Mã dự án ${code} đã tồn tại trong hệ thống.`,
    };
  }

  const name = input.name.trim();
  if (!name) {
    return {
      ok: false,
      error: 'Vui lòng nhập tên dự án.',
    };
  }

  const start = input.start.trim() || getCurrentDateIso();
  if (!isValidIsoDate(start)) {
    return {
      ok: false,
      error: 'Ngày bắt đầu không hợp lệ (định dạng YYYY-MM-DD).',
    };
  }

  const tmdt = Number(input.tmdt);
  if (!Number.isFinite(tmdt) || tmdt <= 0) {
    return {
      ok: false,
      error: 'Tổng mức đầu tư phải lớn hơn 0 tỷ.',
    };
  }

  const rawBud = Number(input.bud);
  const bud = Number.isFinite(rawBud) && rawBud > 0 ? rawBud : Math.round(tmdt * 0.7);

  let tasks: ProjectTask[];
  if (input.tasks && input.tasks.length > 0) {
    const checkTasks = validateAndNormalizeTasks(input.tasks);
    if (!checkTasks.ok) {
      return { ok: false, error: checkTasks.error };
    }
    tasks = checkTasks.tasks;
  } else {
    tasks = buildDefaultTasksFromStart(start);
  }

  const project: Project = {
    code,
    name,
    investor: input.investor.trim() || 'Chủ đầu tư khác',
    start,
    tmdt,
    bud,
    hd: 0,
    nt: 0,
    tt: 0,
    fc: tmdt,
    tasks,
    contracts: [],
    legalChecklist: [],
  };

  const assignedSet = new Set(input.assignedUserIds || []);
  const nextUsers = state.users.map((u) => {
    if (!assignedSet.has(u.id) || u.role === 'I' || u.role === 'K') return u;
    const nextPj = u.pj.includes(code) ? u.pj : [...u.pj, code];
    return {
      ...u,
      pj: nextPj,
      projectPermissions: {
        ...(u.projectPermissions || {}),
        [code]: { view: true, edit: true, delete: u.role === 'D' },
      },
    };
  });

  const nextState: PMSState = {
    ...state,
    projects: [...state.projects, project],
    users: nextUsers,
  };

  const auditRes = recordAuditLog(nextState, {
    entityType: 'project',
    entityId: code,
    projectCode: code,
    action: 'create',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Tạo mới dự án ${code} - "${name}" (TMĐT: ${tmdt} tỷ, Ngân sách: ${bud} tỷ)`,
    details: { code, name, investor: project.investor, start, tmdt, bud },
  });

  return {
    ok: true,
    project,
    state: auditRes.state,
  };
}

export function updateProjectInfoWithPermission(
  state: PMSState,
  projectCode: string,
  patch: { name?: string; investor?: string; start?: string }
): { ok: true; state: PMSState; project: Project } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const code = projectCode.trim().toUpperCase();
  if (!canRole(actor, 'I', 'D') || !canEditProject(actor, code)) {
    return {
      ok: false,
      error: `Bạn không có quyền cập nhật thông tin dự án ${code}.`,
    };
  }

  const target = state.projects.find((p) => p.code.toUpperCase() === code);
  if (!target) {
    return { ok: false, error: `Không tìm thấy dự án ${code}.` };
  }

  const nextName = patch.name !== undefined ? patch.name.trim() : target.name;
  if (!nextName) {
    return { ok: false, error: 'Tên dự án không được để trống.' };
  }

  const nextInvestor = patch.investor !== undefined ? patch.investor.trim() || target.investor : target.investor;
  const nextStart = patch.start !== undefined ? patch.start.trim() : target.start;
  if (!isValidIsoDate(nextStart)) {
    return { ok: false, error: 'Ngày bắt đầu dự án không hợp lệ (YYYY-MM-DD).' };
  }

  const updatedProject: Project = {
    ...target,
    name: nextName,
    investor: nextInvestor,
    start: nextStart,
  };

  const nextState: PMSState = {
    ...state,
    projects: state.projects.map((p) => (p.code.toUpperCase() === code ? updatedProject : p)),
  };

  const auditRes = recordAuditLog(nextState, {
    entityType: 'project',
    entityId: code,
    projectCode: code,
    action: 'update',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Cập nhật thông tin dự án ${code}: Tên="${nextName}", CĐT="${nextInvestor}", Bắt đầu=${nextStart}`,
    details: { before: { name: target.name, investor: target.investor, start: target.start }, after: { name: nextName, investor: nextInvestor, start: nextStart } },
  });

  return { ok: true, project: updatedProject, state: auditRes.state };
}

export function createUserWithPermission(
  state: PMSState,
  input: CreateUserInput
):
  | { ok: true; state: PMSState; user: AppUser }
  | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  if (!canRole(actor, 'I')) {
    return {
      ok: false,
      error: 'Chỉ Giám đốc đầu tư mới có quyền tạo nhân sự mới.',
    };
  }

  const name = input.name.trim();
  if (!name) {
    return {
      ok: false,
      error: 'Vui lòng nhập họ tên nhân sự.',
    };
  }

  const cleanEmail = normalizeEmail(input.email || '');
  if (!isValidEmail(cleanEmail)) {
    return {
      ok: false,
      error: 'Vui lòng nhập địa chỉ email hợp lệ để nhân sự đăng nhập phần mềm.',
    };
  }

  const emailTaken = state.users.some(
    (u) => u.email && normalizeEmail(u.email) === cleanEmail
  );
  if (emailTaken) {
    return {
      ok: false,
      error: `Email "${cleanEmail}" đã được gán cho một nhân sự khác trong danh sách.`,
    };
  }

  const nextId = state.users.reduce((max, u) => Math.max(max, u.id), -1) + 1;
  const normalizedProjects =
    input.role === 'I' || input.role === 'K'
      ? []
      : Array.from(
          new Set(
            input.pj
              .map((code) => code.trim().toUpperCase())
              .filter(Boolean)
          )
        );

  const newUser: AppUser = {
    id: nextId,
    name,
    email: cleanEmail,
    mustChangePassword: true,
    ...(input.phone?.trim() ? { phone: input.phone.trim() } : {}),
    ...(input.department?.trim() ? { department: input.department.trim() } : {}),
    role: input.role,
    pj: normalizedProjects,
  };

  const updatedState: PMSState = {
    ...state,
    users: [...state.users, newUser],
  };

  const auditRes = recordAuditLog(updatedState, {
    entityType: 'user',
    entityId: newUser.id,
    action: 'create',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Tạo tài khoản nhân sự mới: ${newUser.name} (${newUser.email}), vai trò: ${ROLES[newUser.role]}`,
    details: { userId: newUser.id, name: newUser.name, role: newUser.role, email: newUser.email, projects: normalizedProjects },
  });

  return {
    ok: true,
    user: newUser,
    state: auditRes.state,
  };
}

export function updateUserProjectsWithPermission(
  state: PMSState,
  targetUserId: number,
  pj: string[]
): { ok: true; state: PMSState } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  if (!canRole(actor, 'I')) {
    return {
      ok: false,
      error: 'Chỉ Giám đốc đầu tư mới có quyền phân công nhân sự vào dự án.',
    };
  }

  const target = state.users.find((u) => u.id === targetUserId);
  if (!target) {
    return {
      ok: false,
      error: 'Không tìm thấy nhân sự cần cập nhật.',
    };
  }

  const normalized =
    target.role === 'I' || target.role === 'K'
      ? []
      : Array.from(new Set(pj.map((c) => c.trim().toUpperCase()).filter(Boolean)));

  return {
    ok: true,
    state: {
      ...state,
      users: state.users.map((u) => {
        if (u.id !== targetUserId) return u;
        if (u.role === 'I' || u.role === 'K') return { ...u, pj: normalized };
        const nextPerms: Record<string, ProjectPermissionSet> = {
          ...(u.projectPermissions || {}),
        };
        Object.keys(nextPerms).forEach((code) => {
          if (!normalized.includes(code)) {
            nextPerms[code] = { view: false, edit: false, delete: false };
          }
        });
        normalized.forEach((code) => {
          if (!nextPerms[code] || !nextPerms[code].view) {
            nextPerms[code] = { view: true, edit: true, delete: u.role === 'D' };
          }
        });
        return { ...u, pj: normalized, projectPermissions: nextPerms };
      }),
    },
  };
}

export function setUserProjectPermissionsWithPermission(
  state: PMSState,
  targetUserId: number,
  projectCode: string,
  nextPartial: Partial<ProjectPermissionSet>
): { ok: true; state: PMSState; permissions: ProjectPermissionSet } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  if (!canRole(actor, 'I')) {
    return {
      ok: false,
      error: 'Chỉ Giám đốc đầu tư mới có quyền cấu hình phân quyền chi tiết.',
    };
  }

  const target = state.users.find((u) => u.id === targetUserId);
  if (!target) {
    return {
      ok: false,
      error: 'Không tìm thấy nhân sự cần phân quyền.',
    };
  }

  const code = projectCode.trim().toUpperCase();
  const prev = getUserProjectPermissions(target, code);

  let resolved: ProjectPermissionSet;
  if (nextPartial.view === false) {
    resolved = { view: false, edit: false, delete: false };
  } else {
    resolved = normalizeProjectPermissionSet({
      view: nextPartial.view ?? prev.view,
      edit: nextPartial.edit ?? prev.edit,
      delete: nextPartial.delete ?? prev.delete,
    });
  }

  if (target.id === actor.id && !resolved.view) {
    return {
      ok: false,
      error: 'Không thể tự thu hồi quyền xem của tài khoản Giám đốc đầu tư đang đăng nhập.',
    };
  }

  const updatedState: PMSState = {
    ...state,
    users: state.users.map((u) => {
      if (u.id !== targetUserId) return u;
      const nextPj =
        u.role === 'I' || u.role === 'K'
          ? u.pj
          : resolved.view
          ? Array.from(new Set([...u.pj, code]))
          : u.pj.filter((c) => c !== code);

      return {
        ...u,
        pj: nextPj,
        projectPermissions: {
          ...(u.projectPermissions || {}),
          [code]: resolved,
        },
      };
    }),
  };

  const auditRes = recordAuditLog(updatedState, {
    projectCode: code,
    entityType: 'permission',
    entityId: targetUserId,
    action: 'permission_change',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Thay đổi quyền dự án ${code} cho nhân sự ${target.name}: Xem=${resolved.view ? 'Có' : 'Không'}, Sửa=${resolved.edit ? 'Có' : 'Không'}, Xóa=${resolved.delete ? 'Có' : 'Không'}`,
    details: { targetUserId, projectCode: code, permissions: resolved },
  });

  return {
    ok: true,
    permissions: resolved,
    state: auditRes.state,
  };
}

export function setUserBulkProjectPermissionsWithPermission(
  state: PMSState,
  targetUserId: number,
  projectCodes: string[],
  perm: ProjectPermissionSet
): { ok: true; state: PMSState } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  if (!canRole(actor, 'I')) {
    return {
      ok: false,
      error: 'Chỉ Giám đốc đầu tư mới có quyền cấu hình phân quyền chi tiết.',
    };
  }

  const target = state.users.find((u) => u.id === targetUserId);
  if (!target) {
    return {
      ok: false,
      error: 'Không tìm thấy nhân sự cần phân quyền.',
    };
  }

  const normalized = normalizeProjectPermissionSet(perm);
  if (target.id === actor.id && !normalized.view) {
    return {
      ok: false,
      error: 'Không thể tự thu hồi toàn bộ quyền xem của tài khoản đang đăng nhập.',
    };
  }

  const normalizedCodes = projectCodes.map((c) => c.trim().toUpperCase()).filter(Boolean);
  const updatedState: PMSState = {
    ...state,
    users: state.users.map((u) => {
      if (u.id !== targetUserId) return u;
      const nextPerms: Record<string, ProjectPermissionSet> = {
        ...(u.projectPermissions || {}),
      };
      normalizedCodes.forEach((code) => {
        nextPerms[code] = { ...normalized };
      });

      const nextPj =
        u.role === 'I' || u.role === 'K'
          ? u.pj
          : normalized.view
          ? Array.from(new Set([...u.pj, ...normalizedCodes]))
          : u.pj.filter((c) => !normalizedCodes.includes(c));

      return {
        ...u,
        pj: nextPj,
        projectPermissions: nextPerms,
      };
    }),
  };

  const auditRes = recordAuditLog(updatedState, {
    entityType: 'permission',
    entityId: targetUserId,
    action: 'permission_change',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Áp dụng quyền hàng loạt (${normalizedCodes.length} dự án) cho nhân sự ${target.name}: Xem=${normalized.view ? 'Có' : 'Không'}, Sửa=${normalized.edit ? 'Có' : 'Không'}, Xóa=${normalized.delete ? 'Có' : 'Không'}`,
    details: { targetUserId, projectCodes: normalizedCodes, permissions: normalized },
  });

  return {
    ok: true,
    state: auditRes.state,
  };
}

export function deleteProjectWithPermission(
  state: PMSState,
  projectCode: string
): { ok: true; state: PMSState; deletedCode: string } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const code = projectCode.trim().toUpperCase();
  if (!canDeleteProject(actor, code) && !canRole(actor, 'I')) {
    return {
      ok: false,
      error: `Bạn không có quyền xóa dự án ${code}.`,
    };
  }

  const targetProject = state.projects.find((p) => p.code === code);
  if (!targetProject) {
    return {
      ok: false,
      error: `Không tìm thấy dự án ${code}.`,
    };
  }

  const nextState: PMSState = {
    ...state,
    projects: state.projects.filter((p) => p.code !== code),
    users: state.users.map((u) => {
      const nextPerms = u.projectPermissions ? { ...u.projectPermissions } : undefined;
      if (nextPerms) delete nextPerms[code];
      return {
        ...u,
        pj: u.pj.filter((c) => c !== code),
        ...(nextPerms ? { projectPermissions: nextPerms } : {}),
      };
    }),
    forms: state.forms.filter((f) => f.pj !== code),
    logs: state.logs.filter((l) => l.pj !== code),
    risks: state.risks.filter((r) => r.pj !== code),
    documents: state.documents.filter((d) => d.projectCode !== code),
  };

  const auditRes = recordAuditLog(nextState, {
    entityType: 'project',
    entityId: code,
    projectCode: code,
    action: 'delete',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Xóa dự án ${code} - "${targetProject.name}" và toàn bộ dữ liệu liên quan`,
    details: { code, name: targetProject.name },
  });

  return {
    ok: true,
    deletedCode: code,
    state: auditRes.state,
  };
}

export function deleteUserWithPermission(
  state: PMSState,
  targetUserId: number
):
  | { ok: true; state: PMSState; deletedUser: AppUser }
  | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  if (!canRole(actor, 'I')) {
    return {
      ok: false,
      error: 'Chỉ Giám đốc đầu tư mới có quyền xóa nhân sự.',
    };
  }

  const target = state.users.find((u) => u.id === targetUserId);
  if (!target) {
    return {
      ok: false,
      error: 'Không tìm thấy nhân sự cần xóa.',
    };
  }

  if (target.id === actor.id) {
    return {
      ok: false,
      error: 'Không thể xóa tài khoản đang sử dụng hiện tại.',
    };
  }

  if (target.role === 'I') {
    const investorDirectors = state.users.filter((u) => u.role === 'I');
    if (investorDirectors.length <= 1) {
      return {
        ok: false,
        error: 'Hệ thống phải có ít nhất một Giám đốc đầu tư.',
      };
    }
  }

  const updatedState: PMSState = {
    ...state,
    users: state.users.filter((u) => u.id !== targetUserId),
  };

  const auditRes = recordAuditLog(updatedState, {
    entityType: 'user',
    entityId: targetUserId,
    action: 'delete',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Xóa tài khoản nhân sự: ${target.name} (${target.email || 'không email'})`,
    details: { targetUserId, name: target.name, email: target.email },
  });

  return {
    ok: true,
    deletedUser: target,
    state: auditRes.state,
  };
}

export function updateUserByAdminWithPermission(
  state: PMSState,
  targetUserId: number,
  patch: {
    name?: string;
    email?: string;
    phone?: string;
    department?: string;
  }
): { ok: true; state: PMSState; user: AppUser } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  if (!canRole(actor, 'I')) {
    return {
      ok: false,
      error: 'Chỉ Giám đốc đầu tư mới có quyền chỉnh sửa thông tin và email nhân sự.',
    };
  }

  const target = state.users.find((u) => u.id === targetUserId);
  if (!target) {
    return { ok: false, error: 'Không tìm thấy nhân sự cần cập nhật.' };
  }

  const nextName = patch.name !== undefined ? patch.name.trim() : target.name;
  if (!nextName) {
    return { ok: false, error: 'Họ tên nhân sự không được để trống.' };
  }

  let nextEmail = target.email;
  if (patch.email !== undefined) {
    const cleanEmail = normalizeEmail(patch.email);
    if (!isValidEmail(cleanEmail)) {
      return { ok: false, error: 'Địa chỉ email không hợp lệ.' };
    }
    const conflict = state.users.some(
      (u) => u.id !== targetUserId && u.email && normalizeEmail(u.email) === cleanEmail
    );
    if (conflict) {
      return { ok: false, error: `Email "${cleanEmail}" đã thuộc về nhân sự khác.` };
    }
    nextEmail = cleanEmail;
  }

  const updatedUser: AppUser = {
    ...target,
    name: nextName,
    email: nextEmail,
    phone: patch.phone !== undefined ? patch.phone.trim() : target.phone,
    department: patch.department !== undefined ? patch.department.trim() : target.department,
  };

  const updatedState: PMSState = {
    ...state,
    users: state.users.map((u) => (u.id === targetUserId ? updatedUser : u)),
  };

  const auditRes = recordAuditLog(updatedState, {
    entityType: 'user',
    entityId: targetUserId,
    action: 'update',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Cập nhật thông tin nhân sự ${target.name}: ${Object.keys(patch).join(', ')}`,
    details: { targetUserId, patch },
  });

  return {
    ok: true,
    user: updatedUser,
    state: auditRes.state,
  };
}

export function resetUserPasswordByAdminWithPermission(
  state: PMSState,
  targetUserId: number
): { ok: true; state: PMSState; user: AppUser } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  if (!canRole(actor, 'I')) {
    return {
      ok: false,
      error: 'Chỉ Giám đốc đầu tư mới có quyền đặt lại mật khẩu nhân sự.',
    };
  }

  const target = state.users.find((u) => u.id === targetUserId);
  if (!target) {
    return { ok: false, error: 'Không tìm thấy nhân sự cần đặt lại mật khẩu.' };
  }

  const updated: AppUser = {
    ...target,
    passwordHash: undefined,
    mustChangePassword: true,
  };

  const updatedState: PMSState = {
    ...state,
    users: state.users.map((u) => (u.id === targetUserId ? updated : u)),
  };

  const auditRes = recordAuditLog(updatedState, {
    entityType: 'user',
    entityId: targetUserId,
    action: 'update',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Khôi phục mật khẩu mặc định (123456@) cho nhân sự ${target.name}`,
    details: { targetUserId },
  });

  return {
    ok: true,
    user: updated,
    state: auditRes.state,
  };
}

export function updateOwnProfile(
  state: PMSState,
  userId: number,
  patch: {
    name: string;
    phone?: string;
    department?: string;
  }
): { ok: true; state: PMSState; user: AppUser } | { ok: false; error: string } {
  const target = state.users.find((u) => u.id === userId);
  if (!target) {
    return { ok: false, error: 'Không tìm thấy tài khoản người dùng.' };
  }
  const cleanName = patch.name.trim();
  if (!cleanName) {
    return { ok: false, error: 'Vui lòng nhập họ và tên.' };
  }
  const updated: AppUser = {
    ...target,
    name: cleanName,
    phone: patch.phone?.trim() || '',
    department: patch.department?.trim() || '',
  };
  return {
    ok: true,
    user: updated,
    state: {
      ...state,
      users: state.users.map((u) => (u.id === userId ? updated : u)),
    },
  };
}

export function setUserPasswordHash(
  state: PMSState,
  userId: number,
  passwordHash: string
): { ok: true; state: PMSState } | { ok: false; error: string } {
  const target = state.users.find((u) => u.id === userId);
  if (!target) {
    return { ok: false, error: 'Không tìm thấy tài khoản người dùng.' };
  }
  return {
    ok: true,
    state: {
      ...state,
      users: state.users.map((u) =>
        u.id === userId
          ? { ...u, passwordHash, mustChangePassword: false }
          : u
      ),
    },
  };
}

export type StartPeriodFilter =
  | 'all'
  | 'q1_2026'
  | 'q2_2026'
  | 'h2_2026'
  | 'custom_range';

export type BudgetRangeFilter =
  | 'all'
  | 'under_300'
  | '300_to_500'
  | 'over_500'
  | 'at_risk';

export interface ProjectFilterCriteria {
  query: string;
  startPeriod: StartPeriodFilter;
  startFrom: string;
  startTo: string;
  budgetRange: BudgetRangeFilter;
  investor: string;
}

export const DEFAULT_PROJECT_FILTERS: ProjectFilterCriteria = {
  query: '',
  startPeriod: 'all',
  startFrom: '',
  startTo: '',
  budgetRange: 'all',
  investor: 'all',
};

export function listProjectInvestors(projects: Project[]): string[] {
  const seen = new Set<string>();
  projects.forEach((p) => seen.add(getProjectInvestor(p)));
  return Array.from(seen).sort((a, b) => a.localeCompare(b, 'vi'));
}

export function filterProjects(
  projects: Project[],
  criteria: ProjectFilterCriteria
): Project[] {
  const normQuery = normalizeVietnamese(criteria.query);

  return projects.filter((p) => {
    const investor = getProjectInvestor(p);

    if (normQuery) {
      const hay = normalizeVietnamese(`${p.code} ${p.name} ${investor}`);
      if (!hay.includes(normQuery)) return false;
    }

    if (criteria.investor !== 'all' && investor !== criteria.investor) {
      return false;
    }

    if (criteria.startPeriod === 'q1_2026') {
      if (p.start < '2026-01-01' || p.start > '2026-03-31') return false;
    } else if (criteria.startPeriod === 'q2_2026') {
      if (p.start < '2026-04-01' || p.start > '2026-06-30') return false;
    } else if (criteria.startPeriod === 'h2_2026') {
      if (p.start < '2026-07-01') return false;
    } else if (criteria.startPeriod === 'custom_range') {
      if (criteria.startFrom && p.start < criteria.startFrom) return false;
      if (criteria.startTo && p.start > criteria.startTo) return false;
    }

    if (criteria.budgetRange === 'under_300' && p.tmdt >= 300) {
      return false;
    } else if (
      criteria.budgetRange === '300_to_500' &&
      (p.tmdt < 300 || p.tmdt > 500)
    ) {
      return false;
    } else if (criteria.budgetRange === 'over_500' && p.tmdt <= 500) {
      return false;
    } else if (
      criteria.budgetRange === 'at_risk' &&
      p.fc < 0.97 * p.tmdt
    ) {
      return false;
    }

    return true;
  });
}

export type ProjectSortField = 'default' | 'name' | 'budget' | 'endDate';
export type SortDirection = 'asc' | 'desc';

export interface ProjectSortConfig {
  field: ProjectSortField;
  direction: SortDirection;
}

export const DEFAULT_PROJECT_SORT: ProjectSortConfig = {
  field: 'default',
  direction: 'asc',
};

export function getProjectPlannedEndDate(p: Project): string {
  let maxEnd = '';
  for (const t of p.tasks) {
    if (t.pe && t.pe > maxEnd) {
      maxEnd = t.pe;
    }
  }
  return maxEnd || p.start || '';
}

export function nextProjectSort(
  current: ProjectSortConfig,
  field: Exclude<ProjectSortField, 'default'>
): ProjectSortConfig {
  if (current.field !== field) {
    return { field, direction: 'asc' };
  }
  return {
    field,
    direction: current.direction === 'asc' ? 'desc' : 'asc',
  };
}

export function sortProjects<T extends { p: Project }>(
  items: T[],
  sort: ProjectSortConfig
): T[] {
  if (sort.field === 'default') {
    return [...items];
  }
  const factor = sort.direction === 'asc' ? 1 : -1;
  return [...items].sort((a, b) => {
    let cmp = 0;
    if (sort.field === 'name') {
      cmp = a.p.name.localeCompare(b.p.name, 'vi', { sensitivity: 'base' });
    } else if (sort.field === 'budget') {
      cmp = a.p.tmdt - b.p.tmdt || a.p.fc - b.p.fc;
    } else if (sort.field === 'endDate') {
      cmp = getProjectPlannedEndDate(a.p).localeCompare(
        getProjectPlannedEndDate(b.p)
      );
    }
    if (cmp !== 0) return cmp * factor;
    return a.p.code.localeCompare(b.p.code);
  });
}

export function calcProjectHealth(p: Project, refDate: Date = TODAY_DATE): ProjectHealth {
  let tot = 0;
  let pl = 0;
  let ac = 0;
  p.tasks.forEach((t) => {
    const du = Math.max(1, (new Date(t.pe).getTime() - new Date(t.ps).getTime()) / DAY_MS);
    tot += du;
    pl += du * clamp(daysSince(t.ps, refDate) / du, 0, 1);
    ac += (du * t.p) / 100;
  });
  const plan = tot > 0 ? (pl / tot) * 100 : 0;
  const act = tot > 0 ? (ac / tot) * 100 : 0;
  const gap = plan - act;
  const over = p.fc - p.tmdt;
  const st: ProjectHealthStatus =
    gap > 10 || over > 0 ? 'R' : gap > 4 || p.fc >= 0.97 * p.tmdt ? 'Y' : 'G';
  const late = p.tasks.filter(
    (t) => (t.p < 100 && daysSince(t.pe, refDate) > 0) || (t.p === 100 && t.ae > t.pe)
  );
  return { plan, act, gap, over, st, late };
}

export function getTaskStatus(t: ProjectTask, refDate: Date = TODAY_DATE): string {
  if (t.p === 100) return t.ae > t.pe ? 'Xong chậm' : 'Hoàn thành';
  if (daysSince(t.pe, refDate) > 0) return 'Quá hạn';
  if (daysSince(t.ps, refDate) >= 0) return 'Đang làm';
  return 'Chưa bắt đầu';
}

export type ProjectLifecycleKey = 'in_progress' | 'delayed' | 'attention' | 'completed';

export interface ProjectStatusSlice {
  key: ProjectLifecycleKey;
  name: string;
  value: number;
  percent: number;
  color: string;
  projectCodes: string[];
}

export function getProjectLifecycleStatus(
  p: Project,
  refDate: Date = TODAY_DATE
): ProjectLifecycleKey {
  const allCompleted = p.tasks.length > 0 && p.tasks.every((t) => t.p >= 100);
  if (allCompleted) return 'completed';

  const health = calcProjectHealth(p, refDate);
  const hasIncompleteOverdue = health.late.some((t) => t.p < 100);
  if (health.gap > 4 || hasIncompleteOverdue) return 'delayed';

  if (health.st === 'R' || health.st === 'Y') return 'attention';
  return 'in_progress';
}

export function computeProjectStatusDistribution(
  projects: Project[],
  refDate: Date = TODAY_DATE
): ProjectStatusSlice[] {
  const definitions: Array<{
    key: ProjectLifecycleKey;
    name: string;
    color: string;
  }> = [
    { key: 'in_progress', name: 'Đang thi công', color: '#0b6b63' },
    { key: 'delayed', name: 'Chậm tiến độ', color: '#dc2626' },
    { key: 'attention', name: 'Cảnh báo ngân sách', color: '#d97706' },
    { key: 'completed', name: 'Đã hoàn thành', color: '#10b981' },
  ];

  const buckets: Record<ProjectLifecycleKey, string[]> = {
    in_progress: [],
    delayed: [],
    attention: [],
    completed: [],
  };

  projects.forEach((p) => {
    buckets[getProjectLifecycleStatus(p, refDate)].push(p.code);
  });

  const total = projects.length;
  return definitions.map((def) => {
    const projectCodes = buckets[def.key];
    return {
      key: def.key,
      name: def.name,
      value: projectCodes.length,
      percent: total > 0 ? Math.round((projectCodes.length / total) * 100) : 0,
      color: def.color,
      projectCodes,
    };
  });
}

export interface OverdueTaskItem {
  id: string;
  projectCode: string;
  projectName: string;
  taskIndex: number;
  taskName: string;
  plannedStart: string;
  plannedEnd: string;
  progress: number;
  overdueDays: number;
  severity: 'R' | 'Y';
}

export function getCurrentDateIso(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function detectOverdueTasks(
  projects: Project[],
  currentDateIso: string = getCurrentDateIso()
): OverdueTaskItem[] {
  const refDate = new Date(currentDateIso);
  const overdue: OverdueTaskItem[] = [];

  projects.forEach((p) => {
    p.tasks.forEach((t, taskIndex) => {
      if (t.p >= 100 || !t.pe) return;
      const overdueDays = daysSince(t.pe, refDate);
      if (overdueDays > 0) {
        overdue.push({
          id: `${p.code}-task-${taskIndex}`,
          projectCode: p.code,
          projectName: p.name,
          taskIndex,
          taskName: t.n,
          plannedStart: t.ps,
          plannedEnd: t.pe,
          progress: t.p,
          overdueDays,
          severity: overdueDays > 14 ? 'R' : 'Y',
        });
      }
    });
  });

  return overdue.sort(
    (a, b) => b.overdueDays - a.overdueDays || a.progress - b.progress
  );
}

export interface MonthlyCashflowPoint {
  monthKey: string; // YYYY-MM
  label: string; // e.g. T1/26
  plannedMonthly: number; // Thanh toán dự kiến trong tháng (tỷ)
  actualMonthly: number | null; // Chi phí thực tế trong tháng (tỷ), null sau tháng hiện tại
  plannedCumulative: number; // Thanh toán dự kiến lũy kế (tỷ)
  actualCumulative: number | null; // Chi phí thực tế lũy kế (tỷ), null sau tháng hiện tại
  isCurrentMonth: boolean;
}

export interface CashflowForecastResult {
  series: MonthlyCashflowPoint[];
  totalPlanned: number;
  totalActual: number;
  plannedToDate: number;
  remainingPlanned: number;
  pendingPaymentFormsTotal: number;
  currentMonthKey: string;
}

const PHASE_COST_WEIGHTS = [0.05, 0.08, 0.07, 0.22, 0.43, 0.15];

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function listMonthsBetween(startMonth: string, endMonth: string, maxMonths = 24): string[] {
  const [sy, sm] = startMonth.split('-').map(Number);
  const [ey, em] = endMonth.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return [];
  const res: string[] = [];
  let y = sy;
  let m = sm;
  while ((y < ey || (y === ey && m <= em)) && res.length < maxMonths) {
    res.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return res;
}

function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-');
  return `T${Number(m)}/${y.slice(2)}`;
}

function distributeAcrossDays(
  startIso: string,
  endIso: string,
  amount: number,
  bucket: Map<string, number>,
  clampMaxMonthKey?: string
): void {
  if (amount <= 0 || !startIso) return;
  const startMs = new Date(`${startIso}T00:00:00Z`).getTime();
  const rawEndIso = endIso && endIso >= startIso ? endIso : startIso;
  const endMs = new Date(`${rawEndIso}T00:00:00Z`).getTime();
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return;

  const totalDays = Math.max(1, Math.round((endMs - startMs) / DAY_MS) + 1);
  const perDay = amount / totalDays;
  for (let i = 0; i < totalDays; i++) {
    let mk = new Date(startMs + i * DAY_MS).toISOString().slice(0, 7);
    if (clampMaxMonthKey && mk > clampMaxMonthKey) {
      mk = clampMaxMonthKey;
    }
    bucket.set(mk, (bucket.get(mk) || 0) + perDay);
  }
}

export function computeMonthlyCashflowForecast(
  projects: Project[],
  refDateIso: string = TODAY_ISO,
  forms: FormItem[] = []
): CashflowForecastResult {
  const currentMonthKey = refDateIso.slice(0, 7);
  if (projects.length === 0) {
    return {
      series: [],
      totalPlanned: 0,
      totalActual: 0,
      plannedToDate: 0,
      remainingPlanned: 0,
      pendingPaymentFormsTotal: 0,
      currentMonthKey,
    };
  }

  let minMonth = projects[0].start.slice(0, 7);
  let maxMonth = currentMonthKey;

  projects.forEach((p) => {
    const startM = p.start.slice(0, 7);
    if (startM && startM < minMonth) minMonth = startM;
    p.tasks.forEach((t) => {
      const psM = t.ps.slice(0, 7);
      const peM = t.pe.slice(0, 7);
      if (psM && psM < minMonth) minMonth = psM;
      if (peM && peM > maxMonth) maxMonth = peM;
    });
  });

  if (maxMonth < currentMonthKey) maxMonth = currentMonthKey;
  const months = listMonthsBetween(minMonth, maxMonth, 24);
  const monthSet = new Set(months);

  const plannedMap = new Map<string, number>();
  const actualMap = new Map<string, number>();
  months.forEach((m) => {
    plannedMap.set(m, 0);
    actualMap.set(m, 0);
  });

  let totalPlannedRaw = 0;
  let totalActualRaw = 0;

  projects.forEach((p) => {
    const projectPlanned = p.fc > 0 ? p.fc : p.tmdt;
    const projectActual = Math.max(p.tt, p.nt);
    totalPlannedRaw += projectPlanned;
    totalActualRaw += projectActual;

    const taskCount = p.tasks.length;
    if (taskCount === 0) {
      const m = monthSet.has(p.start.slice(0, 7)) ? p.start.slice(0, 7) : months[0];
      plannedMap.set(m, (plannedMap.get(m) || 0) + projectPlanned);
      const actM = m > currentMonthKey ? currentMonthKey : m;
      actualMap.set(actM, (actualMap.get(actM) || 0) + projectActual);
      return;
    }

    const weights = p.tasks.map((_, idx) =>
      taskCount === PHASE_COST_WEIGHTS.length ? PHASE_COST_WEIGHTS[idx] : 1 / taskCount
    );
    const weightSum = weights.reduce((a, b) => a + b, 0) || 1;

    // Distribute planned forecast across tasks' planned schedule
    p.tasks.forEach((t, idx) => {
      const share = projectPlanned * (weights[idx] / weightSum);
      distributeAcrossDays(t.ps, t.pe, share, plannedMap);
    });

    // Distribute actual costs up to current month weighted by task progress & phase cost weight
    const earnedWeights = p.tasks.map((t, idx) => (weights[idx] / weightSum) * clamp(t.p, 0, 100));
    const earnedSum = earnedWeights.reduce((a, b) => a + b, 0);

    if (earnedSum > 0) {
      p.tasks.forEach((t, idx) => {
        if (earnedWeights[idx] <= 0) return;
        const share = projectActual * (earnedWeights[idx] / earnedSum);
        const startIso = t.ps <= refDateIso ? t.ps : refDateIso;
        const rawEnd = t.ae || (t.pe < refDateIso ? t.pe : refDateIso);
        const endIso = rawEnd < startIso ? startIso : rawEnd > refDateIso ? refDateIso : rawEnd;
        distributeAcrossDays(startIso, endIso, share, actualMap, currentMonthKey);
      });
    } else if (projectActual > 0) {
      const fallbackMonth =
        p.start.slice(0, 7) <= currentMonthKey ? p.start.slice(0, 7) : currentMonthKey;
      const targetMonth = monthSet.has(fallbackMonth) ? fallbackMonth : months[0];
      actualMap.set(targetMonth, (actualMap.get(targetMonth) || 0) + projectActual);
    }
  });

  const projectCodeSet = new Set(projects.map((p) => p.code));
  const pendingPaymentFormsTotal = round1(
    forms
      .filter((f) => projectCodeSet.has(f.pj) && f.bm === '9.1' && isFormWaiting(f))
      .reduce((acc, f) => acc + (f.amt || 0), 0)
  );

  let plannedCum = 0;
  let actualCum = 0;
  let plannedToDateRaw = 0;

  const series: MonthlyCashflowPoint[] = months.map((mk) => {
    const pMonth = plannedMap.get(mk) || 0;
    plannedCum += pMonth;

    const isPastOrCurrent = mk <= currentMonthKey;
    if (isPastOrCurrent) {
      plannedToDateRaw += pMonth;
    }

    const aMonth = isPastOrCurrent ? actualMap.get(mk) || 0 : null;
    if (aMonth !== null) {
      actualCum += aMonth;
    }

    return {
      monthKey: mk,
      label: formatMonthLabel(mk),
      plannedMonthly: round1(pMonth),
      actualMonthly: aMonth === null ? null : round1(aMonth),
      plannedCumulative: round1(plannedCum),
      actualCumulative: aMonth === null ? null : round1(actualCum),
      isCurrentMonth: mk === currentMonthKey,
    };
  });

  const totalPlanned = round1(totalPlannedRaw);
  const totalActual = round1(totalActualRaw);
  const plannedToDate = round1(plannedToDateRaw);
  const remainingPlanned = round1(Math.max(0, totalPlannedRaw - plannedToDateRaw));

  return {
    series,
    totalPlanned,
    totalActual,
    plannedToDate,
    remainingPlanned,
    pendingPaymentFormsTotal,
    currentMonthKey,
  };
}

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;
export const MAX_STORED_DOC_BYTES = 25 * 1024 * 1024;

export function formatAttachmentSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function appendFormAttachments(
  form: FormItem,
  newAttachments: FormAttachment[],
  actor: AppUser,
  dateIso: string = getCurrentDateIso()
): FormItem {
  if (newAttachments.length === 0) return form;
  const existing = form.attachments ? [...form.attachments] : [];
  const names = newAttachments.map((a) => a.fileName).join(', ');
  return {
    ...form,
    attachments: [...existing, ...newAttachments],
    log: [...form.log, `${ROLES[actor.role]}: đính kèm tệp (${names})`],
    d: dateIso,
  };
}

export function removeFormAttachment(form: FormItem, attachmentId: string): FormItem {
  return {
    ...form,
    attachments: (form.attachments || []).filter((a) => a.id !== attachmentId),
  };
}

export function appendLogAttachments(
  log: SiteLog,
  newAttachments: FormAttachment[]
): SiteLog {
  if (newAttachments.length === 0) return log;
  const existing = log.attachments ? [...log.attachments] : [];
  return {
    ...log,
    attachments: [...existing, ...newAttachments],
  };
}

export function removeLogAttachment(log: SiteLog, attachmentId: string): SiteLog {
  return {
    ...log,
    attachments: (log.attachments || []).filter((a) => a.id !== attachmentId),
  };
}

export function getFormChain(form: FormItem): string {
  return PL02_CAT[form.bm]?.ch || 'GD';
}

export function getFormStepCount(form: FormItem): number {
  return getFormChain(form).length;
}

export function isFormWaiting(form: FormItem): boolean {
  const n = getFormStepCount(form);
  return form.st >= 1 && form.st <= n;
}

export function getFormStatusLabel(form: FormItem): string {
  const n = getFormStepCount(form);
  if (form.st < 0) return 'Bị từ chối';
  if (form.st === 0) return 'Nháp';
  if (form.st > n) return 'Đã duyệt';
  const roleChar = getFormChain(form)[form.st - 1] as RoleCode;
  return `Chờ ${ROLES[roleChar] || roleChar}`;
}

export function isFormMyTurn(state: PMSState, form: FormItem): boolean {
  const user = getCurrentUser(state);
  if (!canAccessProject(user, form.pj)) return false;
  if (!canEditProject(user, form.pj)) return false;
  if (form.st === 0 && user.role === 'E') return true;
  if (isFormWaiting(form)) {
    const expectedRole = getFormChain(form)[form.st - 1] as RoleCode;
    return user.role === expectedRole;
  }
  return false;
}

export function advanceFormAction(
  form: FormItem,
  action: 'ok' | 'back' | 'no' | 're',
  actor: AppUser,
  dateIso: string = getCurrentDateIso(),
  noteText: string = ''
): FormItem {
  const cleanNote = noteText.trim();
  const prevNotes = Array.isArray(form.approvalNotes) ? [...form.approvalNotes] : [];
  if (cleanNote) {
    prevNotes.push({
      stepIndex: form.st,
      roleCode: actor.role,
      by: actor.name,
      action,
      note: cleanNote,
      d: dateIso,
    });
  }
  const next: FormItem = {
    ...form,
    note: cleanNote || (action === 're' ? '' : form.note),
    approvalNotes: prevNotes,
    log: [...form.log],
    sg: { ...(form.sg || {}) },
    attachments: form.attachments ? [...form.attachments] : [],
  };
  const chain = getFormChain(form);
  const n = chain.length;
  const pushLog = (msg: string) => {
    const base = `${ROLES[actor.role]} (${actor.name}): ${msg}`;
    next.log.push(cleanNote ? `${base} — Ghi chú: "${cleanNote}"` : base);
    next.d = dateIso;
  };

  if (action === 'ok') {
    if (next.st > 0) {
      const roleKey = chain[next.st - 1];
      next.sg![roleKey] = { n: actor.name, d: dateIso };
    }
    pushLog(next.st === 0 ? 'gửi duyệt' : next.st === n ? 'phê duyệt' : 'xác nhận');
    next.st += 1;
  } else if (action === 'back') {
    pushLog('yêu cầu bổ sung');
    next.st = 0;
    next.sg = {};
  } else if (action === 'no') {
    pushLog('từ chối');
    next.st = -1;
  } else if (action === 're') {
    next.v += 1;
    next.st = 0;
    next.sg = {};
    pushLog('lập lại');
  }
  return next;
}

export function generateSmartAlerts(state: PMSState, refDate: Date = TODAY_DATE): SmartAlert[] {
  const user = getCurrentUser(state);
  const visibleProjects = getVisibleProjects(state);
  const alerts: SmartAlert[] = [];

  visibleProjects.forEach((p) => {
    const c = calcProjectHealth(p, refDate);
    if (c.over > 0) {
      alerts.push({
        id: `budget-over-${p.code}`,
        severity: 'R',
        category: 'budget',
        projectCode: p.code,
        title: `${p.code} vượt tổng mức đầu tư`,
        message: `${p.code}: dự báo hoàn thành ${p.fc} tỷ, vượt tổng mức ${p.tmdt} tỷ (+${c.over} tỷ).`,
        targetView: 'proj',
      });
    } else if (p.tmdt > 0 && p.fc >= 0.97 * p.tmdt) {
      alerts.push({
        id: `budget-near-${p.code}`,
        severity: 'Y',
        category: 'budget',
        projectCode: p.code,
        title: `${p.code} sát trần ngân sách`,
        message: `${p.code}: dự báo ${p.fc}/${p.tmdt} tỷ, đạt ${((p.fc / p.tmdt) * 100).toFixed(1)}% tổng mức đầu tư.`,
        targetView: 'proj',
      });
    }

    c.late.forEach((t, idx) => {
      alerts.push({
        id: `late-${p.code}-${idx}`,
        severity: c.gap > 10 ? 'R' : 'Y',
        category: 'schedule',
        projectCode: p.code,
        title: `${p.code} chậm hạng mục ${t.n}`,
        message: `${p.code}: "${t.n}" ${
          t.p === 100 ? 'hoàn thành chậm' : `quá hạn ${daysSince(t.pe, refDate)} ngày`
        } (hạn ${formatViDate(t.pe)}).`,
        targetView: 'proj',
      });
    });
  });

  state.forms
    .filter((f) => canAccessProject(user, f.pj) && isFormWaiting(f) && daysSince(f.d, refDate) > 3)
    .forEach((f) => {
      alerts.push({
        id: `form-stale-${f.id}`,
        severity: 'Y',
        category: 'approval',
        projectCode: f.pj,
        title: `${f.pj} hồ sơ chờ duyệt quá hạn`,
        message: `${f.pj}: hồ sơ ${f.id} "${f.title}" ${getFormStatusLabel(f).toLowerCase()} đã ${daysSince(
          f.d,
          refDate
        )} ngày.`,
        targetView: 'forms',
      });
    });

  state.risks
    .filter((r) => canAccessProject(user, r.pj) && r.lv === 'Cao' && r.st !== 'Đã xử lý')
    .forEach((r) => {
      alerts.push({
        id: `risk-high-${r.id}`,
        severity: 'R',
        category: 'risk',
        projectCode: r.pj,
        title: `${r.pj} rủi ro mức Cao`,
        message: `${r.pj}: rủi ro cao – ${r.t}.`,
        targetView: 'risk',
      });
    });

  return alerts;
}

export function normalizeVietnamese(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s./-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CONTEXT_SYNONYMS: Record<string, string[]> = {
  tien: ['thanh toan', 'ngan sach', 'du bao', 'tong muc', 'hop dong', 'ty', 'phat sinh', 'giai ngan'],
  ngan: ['tien', 'thanh toan', 'du bao', 'tong muc', 'vuot'],
  cham: ['tre', 'qua han', 'chua xu ly', 'nguy co', 'rui ro', 'giai phong mat bang'],
  thep: ['cot thep', 'd20', 'vat lieu', 'phan than', 'gia thep'],
  thiet: ['may moc', 'dam dui', 'thiet bi', 'lap dat'],
  nghiem: ['bien ban', 'checklist', 'pl02', 'duyet', 'hoan thanh'],
  mua: ['thoi tiet', 'ngung', 'cong truong', 'nhat ky'],
  dat: ['cao do', 'nen duong', 'mat bang', 'mong', 'tuyen'],
};

export function computeContextualSearch(
  state: PMSState,
  query: string,
  extraExpandedTerms: string[] = []
): SearchResultItem[] {
  const normQuery = normalizeVietnamese(query);
  if (!normQuery) return [];

  const tokens = normQuery.split(' ').filter((w) => w.length >= 2);
  const expanded = new Set<string>(tokens);
  tokens.forEach((t) => {
    Object.entries(CONTEXT_SYNONYMS).forEach(([root, syns]) => {
      if (t.includes(root) || syns.some((s) => s.includes(t))) {
        expanded.add(root);
        syns.forEach((s) => s.split(' ').forEach((w) => expanded.add(w)));
      }
    });
  });
  extraExpandedTerms.forEach((term) => {
    normalizeVietnamese(term)
      .split(' ')
      .filter((w) => w.length >= 2)
      .forEach((w) => expanded.add(w));
  });

  const user = getCurrentUser(state);
  const results: SearchResultItem[] = [];

  const scoreText = (haystack: string): { score: number; matched: string[] } => {
    const norm = normalizeVietnamese(haystack);
    let score = 0;
    const matched: string[] = [];
    if (norm.includes(normQuery)) {
      score += 45;
      matched.push(query.trim());
    }
    tokens.forEach((t) => {
      if (norm.includes(t)) {
        score += 18;
        if (!matched.includes(t)) matched.push(t);
      }
    });
    expanded.forEach((syn) => {
      if (!tokens.includes(syn) && norm.includes(syn)) {
        score += 7;
        if (matched.length < 4 && !matched.includes(syn)) matched.push(syn);
      }
    });
    return { score, matched };
  };

  state.projects
    .filter((p) => canAccessProject(user, p.code))
    .forEach((p) => {
      const h = calcProjectHealth(p);
      const blob = `${p.code} ${p.name} tong muc ${p.tmdt} ty du bao ${p.fc} ty ${
        h.over > 0 ? 'vuot tong muc ngan sach' : ''
      } ${p.tasks.map((t) => `${t.n} ${t.detail || ''}`).join(' ')}`;
      const { score, matched } = scoreText(blob);
      if (score > 0) {
        results.push({
          id: `proj-${p.code}`,
          type: 'project',
          typeLabel: 'Dự án',
          projectCode: p.code,
          title: `${p.code} – ${p.name}`,
          subtitle: `Tiến độ ${h.act.toFixed(0)}% · Dự báo ${p.fc}/${p.tmdt} tỷ`,
          score,
          matchReason: `Khớp ngữ cảnh: ${matched.join(', ')}`,
          targetView: `proj:${p.code}`,
        });
      }
    });

  state.forms
    .filter((f) => canAccessProject(user, f.pj))
    .forEach((f) => {
      const cat = PL02_CAT[f.bm]?.n || '';
      const attBlob = (f.attachments || [])
        .map((a) => `${a.fileName} ${a.uploadedBy}`)
        .join(' ');
      const noteBlob = (f.approvalNotes || [])
        .map((entry) => `${entry.by} ${entry.note}`)
        .join(' ');
      const blob = `${f.id} ${f.bm} ${f.pj} ${f.title} ${f.loc} ${f.res} ${cat} ${f.std} ${f.amt} ty ${f.note} ${noteBlob} ${f.log.join(' ')} ${attBlob}`;
      const { score, matched } = scoreText(blob);
      if (score > 0) {
        results.push({
          id: `form-${f.id}`,
          type: 'form',
          typeLabel: 'Hồ sơ PL02',
          projectCode: f.pj,
          title: `${f.id} · ${f.title}`,
          subtitle: `${cat} · ${getFormStatusLabel(f)}`,
          score,
          matchReason: `Khớp ngữ cảnh: ${matched.join(', ')}`,
          targetView: 'forms',
        });
      }
    });

  state.logs
    .filter((l) => canAccessProject(user, l.pj))
    .forEach((l) => {
      const attBlob = (l.attachments || [])
        .map((a) => `${a.fileName} ${a.uploadedBy}`)
        .join(' ');
      const blob = `${l.pj} ${l.d} ${l.w} ${l.work} ${l.issue} nhan luc ${l.crew} ${attBlob}`;
      const { score, matched } = scoreText(blob);
      if (score > 0) {
        results.push({
          id: `log-${l.id}`,
          type: 'log',
          typeLabel: 'Nhật ký',
          projectCode: l.pj,
          title: `${l.pj} · ${formatViDate(l.d)} (${l.w})`,
          subtitle: `${l.work}${l.issue ? ` · Vướng mắc: ${l.issue}` : ''}`,
          score,
          matchReason: `Khớp ngữ cảnh: ${matched.join(', ')}`,
          targetView: 'log',
        });
      }
    });

  state.risks
    .filter((r) => canAccessProject(user, r.pj))
    .forEach((r) => {
      const blob = `${r.pj} ${r.ty} ${r.t} ${r.lv} ${r.ow} ${r.st} ${r.amt} ty`;
      const { score, matched } = scoreText(blob);
      if (score > 0) {
        results.push({
          id: `risk-${r.id}`,
          type: 'risk',
          typeLabel: r.ty,
          projectCode: r.pj,
          title: `${r.pj} · ${r.t}`,
          subtitle: `Mức ${r.lv} · ${r.st}${r.amt ? ` · ${r.amt} tỷ` : ''}`,
          score,
          matchReason: `Khớp ngữ cảnh: ${matched.join(', ')}`,
          targetView: 'risk',
        });
      }
    });

  state.documents
    .filter((d) => canViewDocument(user, d))
    .forEach((d) => {
      const folderLabel = d.folderId ? DOCUMENT_FOLDER_LABELS[d.folderId] : '';
      const blob = `${d.fileName} ${d.projectCode} ${folderLabel} ${d.bmCode} ${d.docCategory} ${d.summary} ${d.tags.join(
        ' '
      )} ${d.contentSnippet}`;
      const { score, matched } = scoreText(blob);
      if (score > 0) {
        results.push({
          id: `doc-${d.id}`,
          type: 'document',
          typeLabel: folderLabel ? `Thư mục · ${folderLabel}` : 'Tài liệu AI',
          projectCode: d.projectCode,
          title: d.fileName,
          subtitle: `${d.bmCode} · ${d.summary}`,
          score: score + 4,
          matchReason: `Khớp tài liệu: ${matched.join(', ')}`,
          targetView: 'docs',
        });
      }
    });

  return results.sort((a, b) => b.score - a.score).slice(0, 20);
}

export function classifyDocumentHeuristic(
  fileName: string,
  contentText: string = '',
  availableProjectCodes: string[] = [
    'DA001',
    'DA002',
    'DA003',
    'DA004',
    'DA005',
    'DA006',
    'DA007',
    'DA008',
    'DA009',
    'DA010',
  ]
): Omit<AIDocument, 'id' | 'mimeType' | 'sizeBytes' | 'uploadedBy' | 'createdAt'> {
  const combined = normalizeVietnamese(`${fileName} ${contentText}`);
  const matchedProj =
    availableProjectCodes.find((code) => combined.includes(code.toLowerCase())) ||
    availableProjectCodes[0] ||
    'DA001';

  let bmCode = '8.4';
  if (combined.includes('thanh toan') || combined.includes('giai ngan') || combined.includes('hoa don')) {
    bmCode = '9.1';
  } else if (combined.includes('tien do') || combined.includes('bao cao tuan')) {
    bmCode = '9.2';
  } else if (combined.includes('thay doi') || combined.includes('dieu chinh') || combined.includes('cao do')) {
    bmCode = '5';
  } else if (combined.includes('nghiem thu') && combined.includes('hoan thanh')) {
    bmCode = '4.3';
  } else if (
    combined.includes('nghiem thu') &&
    (combined.includes('cot thep') || combined.includes('be tong') || combined.includes('cong viec') || combined.includes('san'))
  ) {
    bmCode = '3.2';
  } else if (combined.includes('lay mau') || combined.includes('thi nghiem')) {
    bmCode = '2.1';
  } else if (combined.includes('checklist')) {
    bmCode = '3.1';
  } else if (combined.includes('vat lieu') || combined.includes('thep') || combined.includes('gach')) {
    bmCode = combined.includes('de trinh') ? '8.1' : '2.3';
  } else if (combined.includes('nghiem thu')) {
    bmCode = '3.2';
  } else if (combined.includes('mat bang') || combined.includes('ban giao')) {
    bmCode = '1.5';
  } else if (combined.includes('hoan cong') || combined.includes('ban ve')) {
    bmCode = '7.1';
  }

  const cat = PL02_CAT[bmCode]?.n || PL02_CAT['8.4'].n;
  const tags = [matchedProj, `BM ${bmCode}`];
  if (combined.includes('thep')) tags.push('Cốt thép');
  if (combined.includes('thanh toan')) tags.push('Thanh toán');
  if (combined.includes('nghiem thu')) tags.push('Nghiệm thu');
  if (combined.includes('thiet ke') || combined.includes('thay doi')) tags.push('Thiết kế');

  return {
    fileName,
    projectCode: matchedProj,
    bmCode,
    docCategory: cat,
    summary: `Phân loại ngoại tuyến vào nhóm ${bmCode} (${cat}) thuộc dự án ${matchedProj}.`,
    tags,
    confidence: 78,
    classifiedBy: 'offline-heuristic',
    contentSnippet: contentText.slice(0, 180) || `Tệp ${fileName} (phân loại cục bộ ngoại tuyến)`,
  };
}

export type ProjectFinancialField = 'tmdt' | 'bud' | 'hd' | 'nt' | 'tt' | 'fc';

export function suggestNextFormId(forms: FormItem[], bm: string, pj: string): string {
  const prefix = `${bm}-${pj}-`;
  let maxSeq = 0;
  const existingIds = new Set(forms.map((f) => f.id));
  for (const f of forms) {
    if (!f.id.startsWith(prefix)) continue;
    const rawNum = f.id.slice(prefix.length).split(/[^0-9]/)[0];
    const seqNum = Number(rawNum);
    if (Number.isFinite(seqNum) && seqNum > maxSeq) {
      maxSeq = seqNum;
    }
  }
  let candidate = `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
  let extra = 1;
  while (existingIds.has(candidate)) {
    candidate = `${prefix}${String(maxSeq + 1 + extra).padStart(3, '0')}`;
    extra++;
  }
  return candidate;
}

export function createFormWithPermission(
  state: PMSState,
  input: {
    bm: string;
    pj: string;
    title: string;
    loc: string;
    res: string;
    amt: number;
    std: string;
    note?: string;
    attachments?: FormAttachment[];
    submitImmediately?: boolean;
    dateIso?: string;
  }
): { ok: true; state: PMSState; form: FormItem } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const code = input.pj.trim().toUpperCase();
  if (actor.role !== 'E' || !canEditProject(actor, code)) {
    return {
      ok: false,
      error: `Chỉ Kỹ sư hiện trường có quyền chỉnh sửa ${code} mới được lập hồ sơ.`,
    };
  }
  const title = input.title.trim();
  if (!title) {
    return { ok: false, error: 'Vui lòng nhập nội dung, công việc nghiệm thu.' };
  }
  const cleanAmt = Number(input.amt);
  if (!Number.isFinite(cleanAmt) || cleanAmt < 0) {
    return { ok: false, error: 'Giá trị hồ sơ không hợp lệ.' };
  }

  const dateIso = input.dateIso || getCurrentDateIso();
  const id = suggestNextFormId(state.forms, input.bm, code);
  const cleanNote = (input.note || '').trim();
  const initAtt = (input.attachments || []).map((a) => ({
    ...a,
    uploadedBy: actor.name,
    roleCode: actor.role,
    stepIndex: 0,
  }));

  const draft: FormItem = {
    id,
    bm: input.bm,
    pj: code,
    title,
    loc: input.loc.trim(),
    st: 0,
    amt: cleanAmt,
    res: input.res,
    std: input.std.trim(),
    note: cleanNote,
    v: 1,
    by: actor.name,
    d: dateIso,
    log: [
      cleanNote
        ? `${ROLES[actor.role]} (${actor.name}): tạo nháp — Ghi chú: "${cleanNote}"`
        : `${ROLES[actor.role]} (${actor.name}): tạo nháp`,
    ],
    sg: {},
    attachments: initAtt,
    approvalNotes: cleanNote
      ? [
          {
            stepIndex: 0,
            roleCode: actor.role,
            by: actor.name,
            action: 'ok',
            note: cleanNote,
            d: dateIso,
          },
        ]
      : [],
  };

  const finalForm = input.submitImmediately
    ? advanceFormAction(draft, 'ok', actor, dateIso, cleanNote)
    : draft;

  const nextState: PMSState = {
    ...state,
    forms: [finalForm, ...state.forms],
  };

  const auditRes = recordAuditLog(nextState, {
    entityType: 'form',
    entityId: id,
    projectCode: code,
    action: 'create',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Lập hồ sơ BM ${input.bm} (${id}): "${title}" cho dự án ${code}`,
    details: { formId: id, bm: input.bm, amt: cleanAmt, submitImmediately: !!input.submitImmediately },
  });

  return {
    ok: true,
    form: finalForm,
    state: auditRes.state,
  };
}

export function performFormActionWithPermission(
  state: PMSState,
  formId: string,
  action: 'ok' | 'back' | 'no' | 're',
  noteText: string = '',
  dateIso: string = getCurrentDateIso()
): { ok: true; state: PMSState; form: FormItem } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const form = state.forms.find((f) => f.id === formId);
  if (!form) {
    return { ok: false, error: `Không tìm thấy hồ sơ ${formId}.` };
  }

  const allowed =
    action === 're'
      ? form.st < 0 && actor.role === 'E' && canEditProject(actor, form.pj)
      : isFormMyTurn(state, form);

  if (!allowed) {
    return {
      ok: false,
      error: `Bạn không có quyền hoặc chưa đến lượt xử lý hồ sơ ${formId}.`,
    };
  }

  if ((action === 'back' || action === 'no') && !noteText.trim()) {
    return {
      ok: false,
      error: 'Vui lòng nhập nội dung / lý do khi yêu cầu bổ sung hoặc từ chối.',
    };
  }

  const updated = advanceFormAction(form, action, actor, dateIso, noteText);
  let nextProjects = state.projects;
  const stepCount = getFormStepCount(form);
  if (form.bm === '9.1' && action === 'ok' && updated.st > stepCount && Number(form.amt) > 0) {
    nextProjects = state.projects.map((p) => {
      if (p.code === form.pj) {
        return {
          ...p,
          tt: Number((p.tt + form.amt).toFixed(3)),
        };
      }
      return p;
    });
  }

  const nextState: PMSState = {
    ...state,
    forms: state.forms.map((f) => (f.id === formId ? updated : f)),
    projects: nextProjects,
  };

  const ACTION_LABELS: Record<'ok' | 'back' | 'no' | 're', string> = {
    ok: 'Duyệt',
    back: 'Yêu cầu bổ sung',
    no: 'Từ chối',
    re: 'Nộp lại',
  };

  const auditRes = recordAuditLog(nextState, {
    entityType: 'form',
    entityId: formId,
    projectCode: form.pj,
    action: action === 'ok' ? 'approve' : action === 'no' ? 'reject' : 'update',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `${ACTION_LABELS[action]} hồ sơ ${formId} (BM ${form.bm}) dự án ${form.pj}${noteText.trim() ? `: "${noteText.trim()}"` : ''}`,
    details: { formId, bm: form.bm, action, prevStep: form.st, nextStep: updated.st, amt: form.amt },
  });

  return {
    ok: true,
    form: updated,
    state: auditRes.state,
  };
}

export function attachFormFilesWithPermission(
  state: PMSState,
  formId: string,
  attachments: FormAttachment[],
  dateIso: string = getCurrentDateIso()
): { ok: true; state: PMSState } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const form = state.forms.find((f) => f.id === formId);
  if (!form) return { ok: false, error: `Không tìm thấy hồ sơ ${formId}.` };
  if (!isFormMyTurn(state, form)) {
    return {
      ok: false,
      error: `Bạn chỉ có thể đính kèm tệp khi đến lượt xử lý hồ sơ ${formId}.`,
    };
  }
  const updated = appendFormAttachments(form, attachments, actor, dateIso);
  return {
    ok: true,
    state: {
      ...state,
      forms: state.forms.map((f) => (f.id === formId ? updated : f)),
    },
  };
}

export function removeFormAttachmentWithPermission(
  state: PMSState,
  formId: string,
  attachmentId: string
): { ok: true; state: PMSState; removed?: FormAttachment } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const form = state.forms.find((f) => f.id === formId);
  if (!form) return { ok: false, error: `Không tìm thấy hồ sơ ${formId}.` };
  const target = (form.attachments || []).find((a) => a.id === attachmentId);
  if (!target) return { ok: false, error: 'Không tìm thấy tệp đính kèm.' };

  const canRemoveOwnAtStep =
    isFormMyTurn(state, form) &&
    target.stepIndex === form.st &&
    target.uploadedBy === actor.name;
  if (!canRemoveOwnAtStep && !canRole(actor, 'I')) {
    return {
      ok: false,
      error: 'Bạn chỉ có thể xóa tệp do chính mình tải lên tại bước đang xử lý.',
    };
  }

  const updated = removeFormAttachment(form, attachmentId);
  return {
    ok: true,
    removed: target,
    state: {
      ...state,
      forms: state.forms.map((f) => (f.id === formId ? updated : f)),
    },
  };
}

export function updateProjectFinancialWithPermission(
  state: PMSState,
  projectCode: string,
  field: ProjectFinancialField,
  value: number
): { ok: true; state: PMSState } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const code = projectCode.trim().toUpperCase();
  const hasExplicitProjectEdit = Boolean(actor.projectPermissions?.[code]?.edit);
  if (
    !canEditProject(actor, code) ||
    (!canRole(actor, 'D', 'I', 'K') && !hasExplicitProjectEdit)
  ) {
    return {
      ok: false,
      error: `Bạn không có quyền cập nhật số liệu tài chính của dự án ${code}.`,
    };
  }

  if (!Number.isFinite(value) || value < 0) {
    return { ok: false, error: 'Số liệu tài chính phải là số không âm.' };
  }
  if (field === 'tmdt' && value <= 0) {
    return { ok: false, error: 'Tổng mức đầu tư phải lớn hơn 0 tỷ.' };
  }

  const target = state.projects.find((p) => p.code.toUpperCase() === code);
  if (!target) {
    return { ok: false, error: `Không tìm thấy dự án ${code}.` };
  }

  const oldValue = target[field];
  const nextState: PMSState = {
    ...state,
    projects: state.projects.map((p) =>
      p.code.toUpperCase() === code ? { ...p, [field]: value } : p
    ),
  };

  const FIELD_LABELS: Record<ProjectFinancialField, string> = {
    tmdt: 'Tổng mức đầu tư (TMĐT)',
    bud: 'Ngân sách dự toán',
    hd: 'Giá trị hợp đồng',
    nt: 'Giá trị nghiệm thu',
    tt: 'Giá trị thanh toán',
    fc: 'Dự báo giải ngân (Forecast)',
  };

  const auditRes = recordAuditLog(nextState, {
    entityType: 'cost',
    entityId: code,
    projectCode: code,
    action: 'update',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Cập nhật ${FIELD_LABELS[field]} dự án ${code}: ${oldValue} -> ${value} tỷ`,
    details: { field, oldValue, newValue: value },
  });

  return {
    ok: true,
    state: auditRes.state,
  };
}

export function addLogWithPermission(
  state: PMSState,
  input: {
    pj: string;
    d: string;
    w: string;
    crew: number;
    work: string;
    issue: string;
    attachments?: FormAttachment[];
  }
): { ok: true; state: PMSState; log: SiteLog } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const code = input.pj.trim().toUpperCase();
  if (!canRole(actor, 'E') || !canEditProject(actor, code)) {
    return {
      ok: false,
      error: `Chỉ Kỹ sư hiện trường có quyền chỉnh sửa ${code} mới được ghi nhật ký.`,
    };
  }
  const work = input.work.trim();
  if (!work) {
    return { ok: false, error: 'Vui lòng nhập công việc đã làm trong ngày.' };
  }
  let maxSeq = 0;
  for (const l of state.logs) {
    const num = Number(l.id.replace('LOG-', ''));
    if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
  }
  const log: SiteLog = {
    id: `LOG-${String(maxSeq + 1).padStart(3, '0')}`,
    pj: code,
    d: input.d || getCurrentDateIso(),
    w: input.w,
    crew: Math.max(0, Number(input.crew) || 0),
    work,
    issue: input.issue.trim(),
    ok: false,
    ...(input.attachments && input.attachments.length > 0
      ? { attachments: input.attachments }
      : {}),
  };
  const nextState: PMSState = {
    ...state,
    logs: [log, ...state.logs],
  };
  const auditRes = recordAuditLog(nextState, {
    entityType: 'site_log',
    entityId: log.id,
    projectCode: code,
    action: 'create',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Ghi nhật ký hiện trường ${log.id} dự án ${code} ngày ${log.d}`,
    details: { logId: log.id, work },
  });
  return {
    ok: true,
    log,
    state: auditRes.state,
  };
}

export function confirmLogWithPermission(
  state: PMSState,
  logId: string
): { ok: true; state: PMSState } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const log = state.logs.find((l) => l.id === logId);
  if (!log) return { ok: false, error: `Không tìm thấy nhật ký ${logId}.` };
  if (!canRole(actor, 'G', 'I') || !canEditProject(actor, log.pj)) {
    return {
      ok: false,
      error: `Chỉ Giám sát hoặc Giám đốc đầu tư mới được xác nhận nhật ký dự án ${log.pj}.`,
    };
  }
  const nextState: PMSState = {
    ...state,
    logs: state.logs.map((l) => (l.id === logId ? { ...l, ok: true } : l)),
  };
  const auditRes = recordAuditLog(nextState, {
    entityType: 'site_log',
    entityId: logId,
    projectCode: log.pj,
    action: 'approve',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Xác nhận nhật ký hiện trường ${logId} dự án ${log.pj}`,
    details: { logId },
  });
  return {
    ok: true,
    state: auditRes.state,
  };
}

export function attachLogFilesWithPermission(
  state: PMSState,
  logId: string,
  attachments: FormAttachment[]
): { ok: true; state: PMSState } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const log = state.logs.find((l) => l.id === logId);
  if (!log) return { ok: false, error: `Không tìm thấy nhật ký ${logId}.` };
  if (!canRole(actor, 'E', 'G', 'D', 'I') || !canEditProject(actor, log.pj)) {
    return { ok: false, error: `Bạn không có quyền đính kèm tệp cho nhật ký ${logId}.` };
  }
  return {
    ok: true,
    state: {
      ...state,
      logs: state.logs.map((l) =>
        l.id === logId ? appendLogAttachments(l, attachments) : l
      ),
    },
  };
}

export function removeLogAttachmentWithPermission(
  state: PMSState,
  logId: string,
  attachmentId: string
): { ok: true; state: PMSState; removed?: FormAttachment } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const log = state.logs.find((l) => l.id === logId);
  if (!log) return { ok: false, error: `Không tìm thấy nhật ký ${logId}.` };
  if (!canRole(actor, 'E', 'G', 'D', 'I') || !canEditProject(actor, log.pj)) {
    return { ok: false, error: `Bạn không có quyền xóa tệp của nhật ký ${logId}.` };
  }
  const removed = (log.attachments || []).find((a) => a.id === attachmentId);
  return {
    ok: true,
    removed,
    state: {
      ...state,
      logs: state.logs.map((l) =>
        l.id === logId ? removeLogAttachment(l, attachmentId) : l
      ),
    },
  };
}

export function addRiskWithPermission(
  state: PMSState,
  input: {
    pj: string;
    ty: RiskItem['ty'];
    t: string;
    lv: RiskItem['lv'];
    amt: number;
  }
): { ok: true; state: PMSState; risk: RiskItem } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const code = input.pj.trim().toUpperCase();
  if (!canEditProject(actor, code)) {
    return { ok: false, error: `Bạn không có quyền thêm rủi ro cho dự án ${code}.` };
  }
  const t = input.t.trim();
  if (!t) {
    return { ok: false, error: 'Vui lòng nhập nội dung rủi ro hoặc phát sinh.' };
  }
  const amt = Number(input.amt) || 0;
  if (!Number.isFinite(amt) || amt < 0) {
    return { ok: false, error: 'Giá trị phát sinh không được âm.' };
  }
  const nextId = state.risks.reduce((max, r) => Math.max(max, r.id), 0) + 1;
  const risk: RiskItem = {
    id: nextId,
    pj: code,
    ty: input.ty,
    t,
    lv: input.lv,
    amt,
    ow: actor.name,
    st: 'Đang theo dõi',
  };
  const nextState: PMSState = {
    ...state,
    risks: [risk, ...state.risks],
  };
  const auditRes = recordAuditLog(nextState, {
    entityType: 'risk',
    entityId: risk.id,
    projectCode: code,
    action: 'create',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Ghi nhận ${input.ty} (${input.lv}) dự án ${code}: "${t}"${amt > 0 ? ` (Phát sinh ${amt} tỷ)` : ''}`,
    details: { riskId: risk.id, ty: input.ty, lv: input.lv, amt },
  });
  return {
    ok: true,
    risk,
    state: auditRes.state,
  };
}

export function resolveRiskWithPermission(
  state: PMSState,
  riskId: number
): { ok: true; state: PMSState } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const target = state.risks.find((r) => r.id === riskId);
  if (!target) return { ok: false, error: 'Không tìm thấy mục rủi ro cần cập nhật.' };
  if (!canRole(actor, 'D', 'I') || !canEditProject(actor, target.pj)) {
    return {
      ok: false,
      error: `Chỉ Giám đốc dự án hoặc Giám đốc đầu tư mới được đóng rủi ro của ${target.pj}.`,
    };
  }
  const nextState: PMSState = {
    ...state,
    risks: state.risks.map((r) =>
      r.id === riskId ? { ...r, st: 'Đã xử lý' } : r
    ),
  };
  const auditRes = recordAuditLog(nextState, {
    entityType: 'risk',
    entityId: riskId,
    projectCode: target.pj,
    action: 'update',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Đóng/xử lý xong rủi ro #${riskId} ("${target.t}") dự án ${target.pj}`,
    details: { riskId },
  });
  return {
    ok: true,
    state: auditRes.state,
  };
}

// ============================================================================
// ĐỢT 4: HỒ SƠ PHÁP LÝ DỰ ÁN (ProjectLegalItem)
// ============================================================================

export function addProjectLegalItemWithPermission(
  state: PMSState,
  projectCode: string,
  input: Omit<ProjectLegalItem, 'id'>
): { ok: true; state: PMSState; item: ProjectLegalItem } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const code = projectCode.trim().toUpperCase();
  if (!canRole(actor, 'I', 'D', 'E') || !canEditProject(actor, code)) {
    return {
      ok: false,
      error: `Bạn không có quyền thêm hồ sơ pháp lý cho dự án ${code}.`,
    };
  }
  const project = state.projects.find((p) => p.code.toUpperCase() === code);
  if (!project) {
    return { ok: false, error: `Không tìm thấy dự án ${code}.` };
  }
  const name = input.name.trim();
  const category = input.category.trim();
  if (!name || !category) {
    return { ok: false, error: 'Vui lòng nhập đầy đủ tên hồ sơ và nhóm pháp lý.' };
  }
  if (input.issuedDate && !isValidIsoDate(input.issuedDate)) {
    return { ok: false, error: 'Ngày ban hành hồ sơ pháp lý không hợp lệ (YYYY-MM-DD).' };
  }
  if (input.dueDate && !isValidIsoDate(input.dueDate)) {
    return { ok: false, error: 'Thời hạn hoàn thành hồ sơ pháp lý không hợp lệ (YYYY-MM-DD).' };
  }

  const item: ProjectLegalItem = {
    id: `LEG-${code}-${Date.now()}-${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`,
    name,
    category,
    status: input.status || 'pending',
    ...(input.docNumber?.trim() ? { docNumber: input.docNumber.trim() } : {}),
    ...(input.issuedDate?.trim() ? { issuedDate: input.issuedDate.trim() } : {}),
    ...(input.dueDate?.trim() ? { dueDate: input.dueDate.trim() } : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
  };

  const nextState: PMSState = {
    ...state,
    projects: state.projects.map((p) =>
      p.code.toUpperCase() !== code
        ? p
        : { ...p, legalChecklist: [...(p.legalChecklist || []), item] }
    ),
  };

  const auditRes = recordAuditLog(nextState, {
    entityType: 'legal',
    entityId: item.id,
    projectCode: code,
    action: 'create',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Thêm hồ sơ pháp lý "${item.name}" (${item.category}) cho dự án ${code}`,
    details: { item },
  });

  return { ok: true, item, state: auditRes.state };
}

export function updateProjectLegalItemWithPermission(
  state: PMSState,
  projectCode: string,
  legalId: string,
  patch: Partial<Omit<ProjectLegalItem, 'id'>>
): { ok: true; state: PMSState; item: ProjectLegalItem } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const code = projectCode.trim().toUpperCase();
  if (!canRole(actor, 'I', 'D', 'E') || !canEditProject(actor, code)) {
    return {
      ok: false,
      error: `Bạn không có quyền cập nhật hồ sơ pháp lý cho dự án ${code}.`,
    };
  }
  const project = state.projects.find((p) => p.code.toUpperCase() === code);
  if (!project) return { ok: false, error: `Không tìm thấy dự án ${code}.` };
  const existing = (project.legalChecklist || []).find((l) => l.id === legalId);
  if (!existing) return { ok: false, error: `Không tìm thấy hồ sơ pháp lý ${legalId}.` };

  if (patch.issuedDate && !isValidIsoDate(patch.issuedDate)) {
    return { ok: false, error: 'Ngày ban hành không hợp lệ (YYYY-MM-DD).' };
  }
  if (patch.dueDate && !isValidIsoDate(patch.dueDate)) {
    return { ok: false, error: 'Thời hạn không hợp lệ (YYYY-MM-DD).' };
  }

  const updated: ProjectLegalItem = {
    ...existing,
    ...patch,
    name: patch.name !== undefined ? patch.name.trim() || existing.name : existing.name,
    category: patch.category !== undefined ? patch.category.trim() || existing.category : existing.category,
  };

  const nextState: PMSState = {
    ...state,
    projects: state.projects.map((p) =>
      p.code.toUpperCase() !== code
        ? p
        : {
            ...p,
            legalChecklist: (p.legalChecklist || []).map((l) => (l.id === legalId ? updated : l)),
          }
    ),
  };

  const auditRes = recordAuditLog(nextState, {
    entityType: 'legal',
    entityId: legalId,
    projectCode: code,
    action: 'update',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Cập nhật hồ sơ pháp lý "${updated.name}" (${code}): trạng thái ${existing.status} -> ${updated.status}`,
    details: { before: existing, after: updated },
  });

  return { ok: true, item: updated, state: auditRes.state };
}

export function deleteProjectLegalItemWithPermission(
  state: PMSState,
  projectCode: string,
  legalId: string
): { ok: true; state: PMSState } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const code = projectCode.trim().toUpperCase();
  if (!canRole(actor, 'I', 'D') || !canEditProject(actor, code)) {
    return {
      ok: false,
      error: `Chỉ Giám đốc dự án hoặc Giám đốc đầu tư mới được xóa hồ sơ pháp lý của ${code}.`,
    };
  }
  const project = state.projects.find((p) => p.code.toUpperCase() === code);
  if (!project) return { ok: false, error: `Không tìm thấy dự án ${code}.` };
  const existing = (project.legalChecklist || []).find((l) => l.id === legalId);
  if (!existing) return { ok: false, error: `Không tìm thấy hồ sơ pháp lý ${legalId}.` };

  const nextState: PMSState = {
    ...state,
    projects: state.projects.map((p) =>
      p.code.toUpperCase() !== code
        ? p
        : {
            ...p,
            legalChecklist: (p.legalChecklist || []).filter((l) => l.id !== legalId),
          }
    ),
  };

  const auditRes = recordAuditLog(nextState, {
    entityType: 'legal',
    entityId: legalId,
    projectCode: code,
    action: 'delete',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Xóa hồ sơ pháp lý "${existing.name}" khỏi dự án ${code}`,
    details: { deleted: existing },
  });

  return { ok: true, state: auditRes.state };
}

export function detectOverdueLegalItems(
  projects: Project[],
  refDateIso: string = getCurrentDateIso()
): Array<{ projectCode: string; projectName: string; item: ProjectLegalItem; daysOverdue: number }> {
  const overdue: Array<{ projectCode: string; projectName: string; item: ProjectLegalItem; daysOverdue: number }> = [];
  projects.forEach((p) => {
    (p.legalChecklist || []).forEach((item) => {
      if (item.status === 'approved' || item.status === 'exempt') return;
      if (!item.dueDate || !isValidIsoDate(item.dueDate)) return;
      if (item.dueDate < refDateIso) {
        const diff = Math.max(
          1,
          Math.round(
            (new Date(`${refDateIso}T00:00:00Z`).getTime() -
              new Date(`${item.dueDate}T00:00:00Z`).getTime()) /
              DAY_MS
          )
        );
        overdue.push({ projectCode: p.code, projectName: p.name, item, daysOverdue: diff });
      }
    });
  });
  return overdue;
}

// ============================================================================
// ĐỢT 7: HỢP ĐỒNG DỰ ÁN (ProjectContract)
// ============================================================================

export function calcProjectContractsTotal(contracts: ProjectContract[] = []): {
  totalOriginal: number;
  totalAppendix: number;
  totalValue: number;
  totalPaid: number;
} {
  let totalOriginal = 0;
  let totalAppendix = 0;
  let totalPaid = 0;
  contracts.forEach((c) => {
    if (c.status === 'terminated') return;
    totalOriginal += Number(c.value) || 0;
    totalAppendix += Number(c.appendixValue) || 0;
    totalPaid += Number(c.paidAmount) || 0;
  });
  return {
    totalOriginal: Number(totalOriginal.toFixed(3)),
    totalAppendix: Number(totalAppendix.toFixed(3)),
    totalValue: Number((totalOriginal + totalAppendix).toFixed(3)),
    totalPaid: Number(totalPaid.toFixed(3)),
  };
}

export function addProjectContractWithPermission(
  state: PMSState,
  projectCode: string,
  input: Omit<ProjectContract, 'id'>,
  syncProjectHd: boolean = true
): { ok: true; state: PMSState; contract: ProjectContract } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const code = projectCode.trim().toUpperCase();
  if (!canRole(actor, 'I', 'D', 'K') || !canEditProject(actor, code)) {
    return {
      ok: false,
      error: `Bạn không có quyền thêm hợp đồng cho dự án ${code}.`,
    };
  }
  const project = state.projects.find((p) => p.code.toUpperCase() === code);
  if (!project) return { ok: false, error: `Không tìm thấy dự án ${code}.` };

  const contractCode = input.code.trim();
  const name = input.name.trim();
  const contractor = input.contractor.trim();
  if (!contractCode || !name || !contractor) {
    return { ok: false, error: 'Vui lòng nhập đầy đủ số hợp đồng, tên gói thầu và nhà thầu.' };
  }
  if ((project.contracts || []).some((c) => c.code.toLowerCase() === contractCode.toLowerCase())) {
    return { ok: false, error: `Số hợp đồng "${contractCode}" đã tồn tại trong dự án ${code}.` };
  }
  const value = Number(input.value);
  const appendixValue = Number(input.appendixValue || 0);
  const paidAmount = Number(input.paidAmount || 0);
  if (!Number.isFinite(value) || value < 0 || !Number.isFinite(appendixValue) || paidAmount < 0) {
    return { ok: false, error: 'Giá trị hợp đồng / thanh toán không hợp lệ.' };
  }
  if (input.signedDate && !isValidIsoDate(input.signedDate)) {
    return { ok: false, error: 'Ngày ký hợp đồng không hợp lệ (YYYY-MM-DD).' };
  }

  const contract: ProjectContract = {
    id: `HD-${code}-${Date.now()}-${Math.floor(Math.random() * 1000).toString().padStart(3, '0')}`,
    code: contractCode,
    name,
    contractor,
    value,
    ...(appendixValue !== 0 ? { appendixValue } : {}),
    ...(paidAmount > 0 ? { paidAmount } : {}),
    ...(input.signedDate?.trim() ? { signedDate: input.signedDate.trim() } : {}),
    status: input.status || 'active',
  };

  const nextContracts = [...(project.contracts || []), contract];
  const totals = calcProjectContractsTotal(nextContracts);

  const nextState: PMSState = {
    ...state,
    projects: state.projects.map((p) =>
      p.code.toUpperCase() !== code
        ? p
        : {
            ...p,
            contracts: nextContracts,
            ...(syncProjectHd ? { hd: totals.totalValue } : {}),
          }
    ),
  };

  const auditRes = recordAuditLog(nextState, {
    entityType: 'contract',
    entityId: contract.id,
    projectCode: code,
    action: 'create',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Thêm hợp đồng ${contract.code} ("${contract.name}" - Nhà thầu: ${contract.contractor}, Giá trị: ${value} tỷ) cho dự án ${code}`,
    details: { contract },
  });

  return { ok: true, contract, state: auditRes.state };
}

export function updateProjectContractWithPermission(
  state: PMSState,
  projectCode: string,
  contractId: string,
  patch: Partial<Omit<ProjectContract, 'id'>>,
  syncProjectHd: boolean = true
): { ok: true; state: PMSState; contract: ProjectContract } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const code = projectCode.trim().toUpperCase();
  if (!canRole(actor, 'I', 'D', 'K') || !canEditProject(actor, code)) {
    return {
      ok: false,
      error: `Bạn không có quyền cập nhật hợp đồng dự án ${code}.`,
    };
  }
  const project = state.projects.find((p) => p.code.toUpperCase() === code);
  if (!project) return { ok: false, error: `Không tìm thấy dự án ${code}.` };
  const existing = (project.contracts || []).find((c) => c.id === contractId);
  if (!existing) return { ok: false, error: `Không tìm thấy hợp đồng ${contractId}.` };

  const nextValue = patch.value !== undefined ? Number(patch.value) : existing.value;
  const nextAppendix = patch.appendixValue !== undefined ? Number(patch.appendixValue) : (existing.appendixValue || 0);
  const nextPaid = patch.paidAmount !== undefined ? Number(patch.paidAmount) : (existing.paidAmount || 0);
  if (!Number.isFinite(nextValue) || nextValue < 0 || !Number.isFinite(nextAppendix) || !Number.isFinite(nextPaid) || nextPaid < 0) {
    return { ok: false, error: 'Giá trị hợp đồng / phụ lục / thanh toán không hợp lệ.' };
  }

  const updated: ProjectContract = {
    ...existing,
    ...patch,
    value: nextValue,
    appendixValue: nextAppendix,
    paidAmount: nextPaid,
  };

  const nextContracts = (project.contracts || []).map((c) => (c.id === contractId ? updated : c));
  const totals = calcProjectContractsTotal(nextContracts);

  const nextState: PMSState = {
    ...state,
    projects: state.projects.map((p) =>
      p.code.toUpperCase() !== code
        ? p
        : {
            ...p,
            contracts: nextContracts,
            ...(syncProjectHd ? { hd: totals.totalValue } : {}),
          }
    ),
  };

  const auditRes = recordAuditLog(nextState, {
    entityType: 'contract',
    entityId: contractId,
    projectCode: code,
    action: 'update',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Cập nhật hợp đồng ${updated.code} (${code}): Giá trị=${updated.value} tỷ, Phụ lục=${nextAppendix} tỷ, Đã TT=${nextPaid} tỷ`,
    details: { before: existing, after: updated },
  });

  return { ok: true, contract: updated, state: auditRes.state };
}

export function deleteProjectContractWithPermission(
  state: PMSState,
  projectCode: string,
  contractId: string,
  syncProjectHd: boolean = true
): { ok: true; state: PMSState } | { ok: false; error: string } {
  const actor = getCurrentUser(state);
  const code = projectCode.trim().toUpperCase();
  if (!canRole(actor, 'I', 'D') || !canEditProject(actor, code)) {
    return {
      ok: false,
      error: `Chỉ Giám đốc dự án hoặc Giám đốc đầu tư mới được xóa hợp đồng của ${code}.`,
    };
  }
  const project = state.projects.find((p) => p.code.toUpperCase() === code);
  if (!project) return { ok: false, error: `Không tìm thấy dự án ${code}.` };
  const existing = (project.contracts || []).find((c) => c.id === contractId);
  if (!existing) return { ok: false, error: `Không tìm thấy hợp đồng ${contractId}.` };

  const nextContracts = (project.contracts || []).filter((c) => c.id !== contractId);
  const totals = calcProjectContractsTotal(nextContracts);

  const nextState: PMSState = {
    ...state,
    projects: state.projects.map((p) =>
      p.code.toUpperCase() !== code
        ? p
        : {
            ...p,
            contracts: nextContracts,
            ...(syncProjectHd ? { hd: totals.totalValue } : {}),
          }
    ),
  };

  const auditRes = recordAuditLog(nextState, {
    entityType: 'contract',
    entityId: contractId,
    projectCode: code,
    action: 'delete',
    performedBy: actor.id,
    performedByName: actor.name,
    performedByRole: actor.role,
    description: `Xóa hợp đồng ${existing.code} ("${existing.name}") khỏi dự án ${code}`,
    details: { deleted: existing },
  });

  return { ok: true, state: auditRes.state };
}
