export type RoleCode = 'E' | 'G' | 'D' | 'I' | 'K';

export type ProjectHealthStatus = 'G' | 'Y' | 'R';

export interface ProjectTask {
  n: string;
  ps: string; // YYYY-MM-DD
  pe: string; // YYYY-MM-DD
  p: number; // 0..100
  ae: string; // YYYY-MM-DD or ""
  detail?: string; // Công việc chi tiết trong hạng mục
  wbs?: string; // Mã WBS (vd: 1.1, 1.2)
  dependsOn?: string[]; // Tên hoặc mã WBS các công việc tiên quyết
}

export interface ProjectContract {
  id: string;
  code: string;
  name: string;
  contractor: string;
  value: number;
  appendixValue?: number; // Giá trị phụ lục điều chỉnh (tỷ)
  paidAmount?: number; // Giá trị đã thanh toán theo hợp đồng (tỷ)
  signedDate?: string;
  status?: 'draft' | 'active' | 'completed' | 'terminated';
}

export interface ProjectLegalItem {
  id: string;
  name: string;
  category: string;
  status: 'pending' | 'in_progress' | 'approved' | 'exempt';
  docNumber?: string;
  issuedDate?: string;
  dueDate?: string; // Thời hạn hoàn thành / hết hiệu lực (YYYY-MM-DD)
  notes?: string;
}

export interface Project {
  code: string;
  name: string;
  investor?: string;
  start: string;
  tmdt: number;
  bud: number;
  hd: number;
  nt: number;
  tt: number;
  fc: number;
  tasks: ProjectTask[];
  contracts?: ProjectContract[];
  legalChecklist?: ProjectLegalItem[];
}

export interface ProjectPermissionSet {
  view: boolean;
  edit: boolean;
  delete: boolean;
}

export type DocumentFolderId =
  | 'hop_dong'
  | 'thanh_toan'
  | 'phap_ly'
  | 'bao_cao_tuan'
  | 'bao_cao_thang';

export interface DocumentFolderPermissionSet {
  view: boolean;
  download: boolean;
}

export interface DocumentFolderMeta {
  id: DocumentFolderId;
  label: string;
  description: string;
}

export const DOCUMENT_FOLDERS: DocumentFolderMeta[] = [
  {
    id: 'hop_dong',
    label: 'Hợp Đồng',
    description: 'Hợp đồng thi công, tư vấn, phụ lục & bảo lãnh hợp đồng',
  },
  {
    id: 'thanh_toan',
    label: 'Thanh toán',
    description: 'Hồ sơ thanh toán, tạm ứng, quyết toán & hóa đơn',
  },
  {
    id: 'phap_ly',
    label: 'Hồ sơ pháp lý',
    description: 'Chấp thuận chủ trương, GPXD, PCCC, ĐTM & quyết định phê duyệt',
  },
  {
    id: 'bao_cao_tuan',
    label: 'Báo cáo tuần',
    description: 'Báo cáo tiến độ, nhân lực, vật tư công trường hàng tuần',
  },
  {
    id: 'bao_cao_thang',
    label: 'Báo cáo tháng',
    description: 'Báo cáo tổng hợp sản lượng, dòng tiền & chất lượng hàng tháng',
  },
];

export const DOCUMENT_FOLDER_LABELS: Record<DocumentFolderId, string> = {
  hop_dong: 'Hợp Đồng',
  thanh_toan: 'Thanh toán',
  phap_ly: 'Hồ sơ pháp lý',
  bao_cao_tuan: 'Báo cáo tuần',
  bao_cao_thang: 'Báo cáo tháng',
};

export const DEFAULT_USER_PASSWORD = '123456@';

export interface AppUser {
  id: number;
  name: string;
  email?: string;
  passwordHash?: string;
  mustChangePassword?: boolean;
  phone?: string;
  department?: string;
  role: RoleCode;
  pj: string[];
  projectPermissions?: Record<string, ProjectPermissionSet>;
  folderPermissions?: Partial<Record<DocumentFolderId, DocumentFolderPermissionSet>>;
}

export interface SignatureEntry {
  n: string;
  d: string;
}

export interface FormAttachment {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string;
  roleCode: RoleCode;
  stepIndex: number; // 0 = Lập, 1..n = cấp phê duyệt
  uploadedAt: string;
  dataUrl?: string;
  blobId?: string;
}

export interface ApprovalNoteEntry {
  stepIndex: number;
  roleCode: RoleCode;
  by: string;
  action: 'ok' | 'back' | 'no' | 're';
  note: string;
  d: string;
}

export interface FormItem {
  id: string;
  bm: string;
  pj: string;
  title: string;
  loc: string;
  st: number; // -1 rejected, 0 draft, 1..nS waiting, >nS approved
  amt: number;
  res: string;
  std: string;
  note: string;
  v: number;
  by: string;
  d: string;
  log: string[];
  sg?: Record<string, SignatureEntry>;
  attachments?: FormAttachment[];
  approvalNotes?: ApprovalNoteEntry[];
}

export interface SiteLog {
  id: string;
  pj: string;
  d: string;
  w: string;
  crew: number;
  work: string;
  issue: string;
  ok: boolean;
  attachments?: FormAttachment[];
}

export interface RiskItem {
  id: number;
  pj: string;
  ty: 'Rủi ro' | 'Phát sinh';
  t: string;
  lv: 'Cao' | 'Trung bình' | 'Thấp';
  amt: number;
  ow: string;
  st: string;
}

export interface AIDocument {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  projectCode: string;
  folderId?: DocumentFolderId;
  bmCode: string;
  docCategory: string;
  summary: string;
  tags: string[];
  confidence: number; // 0..100
  classifiedBy: 'gemini-ai' | 'offline-heuristic' | 'manual-folder';
  contentSnippet: string;
  uploadedBy: string;
  createdAt: string;
  dataUrl?: string;
  blobId?: string;
  driveFileId?: string;
}

export type DashboardWidgetId =
  | 'kpis'
  | 'aiAssistant'
  | 'statusChart'
  | 'cashflowChart'
  | 'overdueTasks'
  | 'pendingApprovals'
  | 'portfolioTable'
  | 'smartAlerts';

export interface LayoutPreferences {
  theme: 'system' | 'light' | 'dark';
  density: 'comfortable' | 'compact';
  sidebarCollapsed: boolean;
  widgetOrder: DashboardWidgetId[];
  hiddenWidgets: DashboardWidgetId[];
  notificationsEnabled: boolean;
  notifyOnCriticalOnly: boolean;
  quietHoursEnabled: boolean;
}

export const CURRENT_SEED_VERSION = 5;

export type AccessActionType = 'login_success' | 'login_failed' | 'logout';

export interface AccessLogEntry {
  id: string;
  userId?: number;
  userName?: string;
  userEmail: string;
  role?: RoleCode;
  action: AccessActionType;
  timestamp: string;
  userAgent?: string;
  ipAddress?: string;
  note?: string;
}

export type AuditEntityType =
  | 'user'
  | 'permission'
  | 'project'
  | 'task'
  | 'contract'
  | 'legal'
  | 'form'
  | 'cost'
  | 'site_log'
  | 'risk'
  | 'document';

export interface AuditLogEntry {
  id: string;
  projectCode?: string; // Bắt buộc gắn mã dự án nếu thay đổi liên quan đến dự án
  entityType: AuditEntityType;
  entityId: string | number;
  action: 'create' | 'update' | 'delete' | 'approve' | 'reject' | 'permission_change';
  performedBy: number; // User ID
  performedByName: string; // Tên người thực hiện
  performedByRole: RoleCode;
  timestamp: string;
  description: string;
  details?: Record<string, unknown> | string;
}

export interface PMSState {
  seedVersion?: number;
  me: number;
  revision: number;
  updatedAt: string;
  projects: Project[];
  users: AppUser[];
  forms: FormItem[];
  logs: SiteLog[];
  risks: RiskItem[];
  documents: AIDocument[];
  dismissedAlertIds: string[];
  layout: LayoutPreferences;
  accessLogs?: AccessLogEntry[];
  auditLogs?: AuditLogEntry[];
}

export const TODAY_ISO = '2026-11-16';
export const TODAY_DATE = new Date(TODAY_ISO);
export const DAY_MS = 86_400_000;

export const ROLES: Record<RoleCode, string> = {
  E: 'Kỹ sư hiện trường',
  G: 'Giám sát',
  D: 'Giám đốc dự án',
  I: 'Giám đốc đầu tư',
  K: 'Kế toán',
};

export const PL02_GROUPS = [
  'Thông tin chung',
  'Bàn giao mặt bằng & mốc',
  'Vật liệu & thí nghiệm',
  'Nghiệm thu xây dựng',
  'Chạy thử & hoàn thành',
  'Thay đổi thiết kế',
  '',
  'Hồ sơ hoàn công',
  'Đệ trình phê duyệt',
  'Thanh toán & báo cáo',
];

export interface PL02Category {
  g: number;
  n: string;
  ch: string;
}

const RAW_CAT = `0|0.1|Thông tin chung dự án|D
0|0.2|Tờ bìa hồ sơ|G
1|1.1|Bàn giao mốc giới ngoài hiện trường|GD
1|1.3|Biên bản bàn giao mốc định vị|GD
1|1.5|Biên bản bàn giao mặt bằng|GDI
1|1.6|Biên bản kiểm tra máy móc thiết bị thi công|G
2|2.1|Biên bản lấy mẫu thí nghiệm hiện trường|G
2|2.2|Biên bản giao nhận mẫu thí nghiệm|G
2|2.3.1|Phiếu yêu cầu nghiệm thu vật liệu|G
2|2.3|Biên bản nghiệm thu vật liệu trước khi sử dụng|GD
3|3.1|Checklist (phần thô XD1/XD2, hoàn thiện XD3, M&E, ép cọc)|G
3|3.2.2|Phiếu yêu cầu nghiệm thu công việc xây dựng|G
3|3.2|Biên bản nghiệm thu công việc xây dựng|GD
3|3.3.1|Phiếu yêu cầu nghiệm thu lắp đặt tĩnh thiết bị|G
3|3.3|Biên bản nghiệm thu lắp đặt tĩnh thiết bị|GD
3|3.4.1|Phiếu yêu cầu nghiệm thu bộ phận, giai đoạn thi công|GD
4|4.1.1|Phiếu yêu cầu chạy thử liên động không tải|G
4|4.1|Biên bản nghiệm thu chạy thử không tải|GD
4|4.2.1|Phiếu yêu cầu chạy thử liên động có tải|G
4|4.2|Biên bản nghiệm thu chạy thử có tải|GD
4|4.3.1|Phiếu yêu cầu nghiệm thu hoàn thành hạng mục|G
4|4.3|Biên bản nghiệm thu hoàn thành hạng mục đưa vào sử dụng|GDI
5|5|Bảng kê thay đổi so với thiết kế đã duyệt|GDI
7|7.1|Bìa bản vẽ hoàn công, sơ họa hoàn công|GD
7|7.3|Dấu hoàn công mực xanh|G
7|7.4|Bìa quy trình thi công lắp dựng, shop|GD
8|8.1|Đệ trình phê duyệt vật liệu|GD
8|8.2|Đệ trình bản vẽ triển khai, quy trình kỹ thuật thi công|GD
8|8.3|Đệ trình phê duyệt shop|GD
8|8.4|Đệ trình phê duyệt khác|GD
9|9.1|Đề nghị thanh toán|GDKI
9|9.2|Báo cáo tiến độ tuần|D`;

export const PL02_CAT: Record<string, PL02Category> = {};
RAW_CAT.split('\n').forEach((line) => {
  const [g, c, n, ch] = line.split('|');
  PL02_CAT[c] = { g: Number(g), n, ch };
});

export const PHASES: Array<[string, number, number]> = [
  ['Pháp lý', 0, 90],
  ['Thiết kế', 31, 89],
  ['Đấu thầu', 104, 47],
  ['Thi công móng', 151, 61],
  ['Thi công phần thân', 212, 150],
  ['Nghiệm thu, bàn giao', 350, 30],
];

const SEED_PROJECTS: Array<[string, string, string, number, number, number, number, number, number, number[], number[], string]> = [
  ['DA001', 'Nhà ở xã hội Hòa Xuân', '2026-01-01', 500, 300, 280, 100, 80, 520, [100, 100, 100, 100, 45, 0], [0, 31, 10, 15], 'Sở Xây dựng Đà Nẵng'],
  ['DA002', 'Khu đô thị Sông Hàn', '2026-02-01', 1200, 800, 760, 300, 260, 1190, [100, 100, 100, 100, 50, 0], [0, 5, 0, 3], 'Tập đoàn Đầu tư Sông Hàn'],
  ['DA003', 'Nhà máy xử lý chất thải', '2026-03-01', 350, 220, 200, 150, 140, 330, [100, 100, 100, 100, 85, 0], [0, 0, 0, 0], 'Công ty Môi trường Đô thị'],
  ['DA004', 'Hạ tầng kỹ thuật KCN', '2026-05-01', 180, 120, 110, 40, 30, 175, [100, 100, 60, 10, 0, 0], [10, 20], 'Ban Quản lý Khu công nghiệp'],
  ['DA005', 'Nhà xưởng Khu công nghiệp', '2026-04-01', 260, 170, 160, 90, 85, 250, [100, 100, 100, 100, 60, 0], [0, 0, 0, 0], 'Ban Quản lý Khu công nghiệp'],
  ['DA006', 'Cầu vượt nút giao Ngã Ba Huế', '2026-01-15', 640, 420, 390, 260, 240, 625, [100, 100, 100, 100, 75, 0], [0, 0, 0, 0], 'Sở Giao thông Vận tải Đà Nẵng'],
  ['DA007', 'Trung tâm Logistics Cảng Liên Chiểu', '2026-03-15', 820, 520, 480, 210, 185, 850, [100, 100, 100, 100, 48, 0], [0, 8, 5, 12], 'Tổng công ty Hàng hải Việt Nam'],
  ['DA008', 'Trường THPT Chuyên Lê Quý Đôn (GĐ2)', '2025-10-01', 220, 180, 175, 170, 165, 215, [100, 100, 100, 100, 100, 100], [0, 0, 0, 0, 0, 0], 'Sở Giáo dục & Đào tạo'],
  ['DA009', 'Bệnh viện Đa khoa Khu vực Nam', '2026-06-01', 460, 280, 250, 115, 95, 445, [100, 100, 100, 100, 52, 0], [0, 0, 0, 0], 'Sở Y tế Đà Nẵng'],
  ['DA010', 'Hệ thống thoát nước & kè sông Cẩm Lệ', '2026-07-01', 290, 190, 165, 65, 50, 285, [100, 100, 100, 45, 0, 0], [0, 0, 0], 'Ban Quản lý Dự án Hạ tầng'],
];

const SEED_USERS: Array<[string, RoleCode, string[], string, string]> = [
  ['Nguyễn Hoàng Anh', 'I', [], 'hoanganh@pms.vn', 'Ban Giám đốc Đầu tư'],
  ['Nguyễn Văn A', 'D', ['DA001', 'DA005', 'DA006'], 'vana@pms.vn', 'Ban QLDA Cụm 1'],
  ['Trần Thị B', 'D', ['DA002', 'DA007'], 'thib@pms.vn', 'Ban QLDA Cụm 2'],
  ['Lê Văn C', 'D', ['DA003', 'DA008', 'DA009'], 'vanc@pms.vn', 'Ban QLDA Cụm 3'],
  ['Phạm Thị D', 'D', ['DA004', 'DA010'], 'thid@pms.vn', 'Ban QLDA Hạ tầng'],
  ['Vũ Quang H', 'G', ['DA001', 'DA002', 'DA006', 'DA007'], 'quangh@pms.vn', 'Phòng Tư vấn Giám sát'],
  ['Đặng Thu I', 'G', ['DA003', 'DA004', 'DA005', 'DA008', 'DA009', 'DA010'], 'thui@pms.vn', 'Phòng Tư vấn Giám sát'],
  ['Minh', 'E', ['DA001', 'DA005', 'DA006'], 'minh@pms.vn', 'Tổ Kỹ thuật Hiện trường'],
  ['Hà', 'E', ['DA002', 'DA004', 'DA007', 'DA009'], 'ha@pms.vn', 'Tổ Kỹ thuật Hiện trường'],
  ['Long', 'E', ['DA003', 'DA008', 'DA010'], 'long@pms.vn', 'Tổ Kỹ thuật Hiện trường'],
  ['Bùi Lan K', 'K', [], 'lank@pms.vn', 'Phòng Tài chính Kế toán'],
];

const SEED_FORMS: Array<[string, string, string, string, number, number, string, number]> = [
  ['3.2', 'DA001', 'Nghiệm thu cốt thép sàn tầng 8', 'Tầng 8, trục A–F', 4, 0, 'Đạt', -9],
  ['9.1', 'DA001', 'Thanh toán đợt 3 – thi công phần thân', '', 3, 20, '', -5],
  ['2.3', 'DA001', 'Nghiệm thu thép D20 đợt 12', 'Kho công trường', 2, 0, 'Đạt', -1],
  ['8.1', 'DA002', 'Đệ trình gạch ốp lát khu A', '', 2, 0, '', -6],
  ['4.3.1', 'DA003', 'Yêu cầu nghiệm thu hạng mục bể xử lý', 'Bể số 2', 1, 0, '', -2],
  ['5', 'DA004', 'Thay đổi cao độ nền đường nội bộ', 'Tuyến N2', 1, 1.5, '', -4],
  ['3.1', 'DA005', 'Checklist phần thô XD1 – cột trục 5', 'Nhà xưởng 1', 0, 0, '', 0],
  ['3.2', 'DA004', 'Nghiệm thu móng cống hộp', 'Km0+450', -1, 0, 'Không đạt', -3],
  ['1.5', 'DA002', 'Bàn giao mặt bằng đợt 2', 'Lô B', 4, 0, 'Đạt', -30],
  ['2.1', 'DA003', 'Lấy mẫu bê tông móng M1', '', 4, 0, 'Đạt', -20],
];

export const toIsoDate = (d: Date): string => d.toISOString().slice(0, 10);

export const addDays = (isoStr: string, days: number): string =>
  toIsoDate(new Date(new Date(isoStr).getTime() + days * DAY_MS));

export const daysSince = (isoStr: string, refDate: Date = TODAY_DATE): number =>
  Math.round((refDate.getTime() - new Date(isoStr).getTime()) / DAY_MS);

export const formatViDate = (isoStr: string): string =>
  isoStr ? isoStr.split('-').reverse().join('/') : '–';

export const formatViDateTime = (isoStr?: string): string => {
  if (!isoStr) return '–';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const hours = String(d.getHours()).padStart(2, '0');
  const minutes = String(d.getMinutes()).padStart(2, '0');
  const seconds = String(d.getSeconds()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}:${seconds}`;
};

export const clamp = (val: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, val));

export const DEFAULT_LAYOUT_PREFS: LayoutPreferences = {
  theme: 'system',
  density: 'comfortable',
  sidebarCollapsed: false,
  widgetOrder: [
    'kpis',
    'aiAssistant',
    'statusChart',
    'cashflowChart',
    'overdueTasks',
    'pendingApprovals',
    'portfolioTable',
    'smartAlerts',
  ],
  hiddenWidgets: [],
  notificationsEnabled: true,
  notifyOnCriticalOnly: false,
  quietHoursEnabled: false,
};

export function buildDefaultTasksFromStart(startIso: string = TODAY_ISO): ProjectTask[] {
  const validStart =
    /^\d{4}-\d{2}-\d{2}$/.test(startIso) && !Number.isNaN(new Date(startIso).getTime())
      ? startIso
      : TODAY_ISO;
  return PHASES.map((phase) => {
    const ps = addDays(validStart, phase[1]);
    const pe = addDays(ps, phase[2]);
    return {
      n: phase[0],
      ps,
      pe,
      p: 0,
      ae: '',
      detail: '',
    };
  });
}

function buildSeedProjects(): Project[] {
  return SEED_PROJECTS.map((p) => ({
    code: p[0],
    name: p[1],
    investor: p[11],
    start: p[2],
    tmdt: p[3],
    bud: p[4],
    hd: p[5],
    nt: p[6],
    tt: p[7],
    fc: p[8],
    tasks: PHASES.map((phase, idx) => {
      const ps = addDays(p[2], phase[1]);
      const pe = addDays(ps, phase[2]);
      const pr = p[9][idx];
      return {
        n: phase[0],
        ps,
        pe,
        p: pr,
        ae: pr === 100 ? addDays(pe, p[10][idx] || 0) : '',
      };
    }),
    contracts: [],
    legalChecklist: [],
  }));
}

const SEED_LOG_ATTACHMENT_001: FormAttachment = {
  id: 'ATT-LOG-001',
  fileName: 'Bien_ban_hien_truong_san_tang9_DA001.txt',
  mimeType: 'text/plain',
  sizeBytes: 215,
  uploadedBy: 'Minh',
  roleCode: 'E',
  stepIndex: 0,
  uploadedAt: '2026-11-15',
  dataUrl:
    'data:text/plain;charset=utf-8,' +
    encodeURIComponent(
      'NHAT KY THI CONG NGAY 15/11/2026 - DA001\nHang muc: Do be tong san tang 9, lap cop pha tang 10\nNhan luc: 68 cong nhan\nNguoi lap: Minh'
    ),
};

const makeTextDataUrl = (content: string) =>
  'data:text/plain;charset=utf-8,' + encodeURIComponent(content);

function buildSeedFolderDocuments(): AIDocument[] {
  return [
    {
      id: 'DOC-002',
      fileName: 'DeNghi_ThanhToan_Dot3_DA001.txt',
      mimeType: 'text/plain',
      sizeBytes: 342,
      projectCode: 'DA001',
      folderId: 'thanh_toan',
      bmCode: '9.1',
      docCategory: 'Thanh toán',
      summary:
        'Hồ sơ đề nghị thanh toán khối lượng hoàn thành đợt 3 phần thân trị giá 20 tỷ đồng kèm bảng xác nhận khối lượng.',
      tags: ['DA001', 'Thanh toán', '20 tỷ', 'Phần thân'],
      confidence: 96,
      classifiedBy: 'manual-folder',
      contentSnippet:
        'Tổng giá trị đề nghị giải ngân đợt 3: 20.000.000.000 VNĐ cho hạng mục thi công phần thân.',
      uploadedBy: 'Bùi Lan K',
      createdAt: '2026-11-11',
      dataUrl: makeTextDataUrl(
        'HO SO DE NGHI THANH TOAN DOT 3 - DA001\nDu an: Nha o xa hoi Hoa Xuan\nGia tri de nghi: 20 ty VND\nTrang thai: Cho Ke toan kiem tra'
      ),
    },
    {
      id: 'DOC-004',
      fileName: 'HopDong_ThiCongXayLap_DA001_So12.txt',
      mimeType: 'text/plain',
      sizeBytes: 390,
      projectCode: 'DA001',
      folderId: 'hop_dong',
      bmCode: '0.1',
      docCategory: 'Hợp Đồng',
      summary:
        'Hợp đồng tổng thầu thi công xây lắp gói XL-01 phần thân dự án Nhà ở xã hội Hòa Xuân, giá trị ký kết 280 tỷ đồng.',
      tags: ['DA001', 'Hợp Đồng', 'XL-01', '280 tỷ'],
      confidence: 100,
      classifiedBy: 'manual-folder',
      contentSnippet:
        'Hợp đồng số 12/2026/HĐTC-DA001 ngày 10/01/2026, thời gian thực hiện 360 ngày.',
      uploadedBy: 'Nguyễn Hoàng Anh',
      createdAt: '2026-11-10',
      dataUrl: makeTextDataUrl(
        'HOP DONG THI CONG XAY LAP SO 12/2026/HDTC-DA001\nDu an: Nha o xa hoi Hoa Xuan (DA001)\nGia tri hop dong: 280 ty VND\nNguoi ky: Giam doc dau tu'
      ),
    },
    {
      id: 'DOC-005',
      fileName: 'GiayPhepXayDung_DA001_So45_SXD.txt',
      mimeType: 'text/plain',
      sizeBytes: 360,
      projectCode: 'DA001',
      folderId: 'phap_ly',
      bmCode: '0.1',
      docCategory: 'Hồ sơ pháp lý',
      summary:
        'Giấy phép xây dựng số 45/GPXD-SXD do Sở Xây dựng Đà Nẵng cấp kèm thẩm duyệt PCCC và báo cáo ĐTM.',
      tags: ['DA001', 'Pháp lý', 'GPXD', 'PCCC'],
      confidence: 100,
      classifiedBy: 'manual-folder',
      contentSnippet:
        'Giấy phép xây dựng công trình cấp I, quy mô 18 tầng nổi + 2 tầng hầm.',
      uploadedBy: 'Nguyễn Hoàng Anh',
      createdAt: '2026-11-08',
      dataUrl: makeTextDataUrl(
        'GIAY PHEP XAY DUNG SO 45/GPXD-SXD\nDu an: Nha o xa hoi Hoa Xuan (DA001)\nCo quan cap: So Xay dung Da Nang\nTinh trang: Da phe duyet day du'
      ),
    },
    {
      id: 'DOC-006',
      fileName: 'BaoCao_TienDo_Tuan46_DA001.txt',
      mimeType: 'text/plain',
      sizeBytes: 330,
      projectCode: 'DA001',
      folderId: 'bao_cao_tuan',
      bmCode: '9.2',
      docCategory: 'Báo cáo tuần',
      summary:
        'Báo cáo tiến độ tuần 46: hoàn thành đổ bê tông dầm sàn tầng 9, triển khai cốt thép cột tầng 10, nhân lực bình quân 68 người/ngày.',
      tags: ['DA001', 'Báo cáo tuần', 'Tuần 46'],
      confidence: 100,
      classifiedBy: 'manual-folder',
      contentSnippet:
        'Tuần 46 đạt 102% kế hoạch tuần; kiến nghị bổ sung máy đầm dùi.',
      uploadedBy: 'Nguyễn Văn A',
      createdAt: '2026-11-15',
      dataUrl: makeTextDataUrl(
        'BAO CAO TIEN DO TUAN 46 - DA001\nKhoi luong thuc hien: Do be tong san tang 9, cop pha tang 10\nNhan luc: 68 cong nhan/ngay'
      ),
    },
    {
      id: 'DOC-007',
      fileName: 'BaoCao_TongHop_Thang11_2026_DA001.txt',
      mimeType: 'text/plain',
      sizeBytes: 350,
      projectCode: 'DA001',
      folderId: 'bao_cao_thang',
      bmCode: '9.2',
      docCategory: 'Báo cáo tháng',
      summary:
        'Báo cáo tổng hợp tháng 11/2026: lũy kế nghiệm thu 100 tỷ, thanh toán 80 tỷ, kiểm soát biến động giá thép phần thân.',
      tags: ['DA001', 'Báo cáo tháng', 'Tháng 11/2026'],
      confidence: 100,
      classifiedBy: 'manual-folder',
      contentSnippet:
        'Tổng kết sản lượng tháng 11/2026 đạt 45% phần thân, giải ngân lũy kế 80 tỷ.',
      uploadedBy: 'Nguyễn Hoàng Anh',
      createdAt: '2026-11-16',
      dataUrl: makeTextDataUrl(
        'BAO CAO TONG HOP THANG 11/2026 - DA001\nLuy ke nghiem thu: 100 ty\nLuy ke thanh toan: 80 ty\nDanh gia: Can theo doi gia thep'
      ),
    },
  ];
}

export function migratePMSState(raw: PMSState): { state: PMSState; migrated: boolean } {
  if ((raw.seedVersion ?? 1) >= CURRENT_SEED_VERSION) {
    return { state: raw, migrated: false };
  }

  const seedProjects = buildSeedProjects();
  const seedByCode = new Map(seedProjects.map((p) => [p.code, p]));
  const existingCodes = new Set(raw.projects.map((p) => p.code));

  const updatedExisting = raw.projects.map((p) => {
    const seedMatch = seedByCode.get(p.code);
    let nextProj: Project = {
      ...p,
      contracts: p.contracts || [],
      legalChecklist: p.legalChecklist || [],
    };
    if (seedMatch && !p.investor) {
      nextProj.investor = seedMatch.investor;
    }
    return nextProj;
  });

  const missingSeedProjects = seedProjects.filter((p) => !existingCodes.has(p.code));
  const newSeedCodes = new Set(missingSeedProjects.map((p) => p.code));

  const seedUsersById = new Map(SEED_USERS.map((u, i) => [i, u]));
  const updatedUsers = raw.users.map((u) => {
    const seedTuple = seedUsersById.get(u.id);
    let nextUser = u;
    if (seedTuple && !u.email && u.name === seedTuple[0]) {
      nextUser = {
        ...nextUser,
        email: seedTuple[3],
        department: nextUser.department || seedTuple[4],
      };
    }
    if (!seedTuple || u.role === 'I' || u.role === 'K') return nextUser;
    const additions = seedTuple[2].filter((code) => newSeedCodes.has(code) && !nextUser.pj.includes(code));
    if (additions.length === 0) return nextUser;
    return { ...nextUser, pj: [...nextUser.pj, ...additions] };
  });

  const updatedLogs = (raw.logs || []).map((l) => {
    if (l.id === 'LOG-001' && (!l.attachments || l.attachments.length === 0)) {
      return { ...l, attachments: [SEED_LOG_ATTACHMENT_001] };
    }
    return l.attachments ? l : { ...l, attachments: [] };
  });

  const updatedForms = (raw.forms || []).map((f) =>
    f.attachments ? f : { ...f, attachments: [] }
  );

  const rawLayout = raw.layout || DEFAULT_LAYOUT_PREFS;
  const hiddenSet = new Set(rawLayout.hiddenWidgets || []);
  const nextOrder = [...(rawLayout.widgetOrder || DEFAULT_LAYOUT_PREFS.widgetOrder)];
  DEFAULT_LAYOUT_PREFS.widgetOrder.forEach((wid) => {
    if (!nextOrder.includes(wid) && !hiddenSet.has(wid)) {
      nextOrder.push(wid);
    }
  });

  const existingDocIds = new Set((raw.documents || []).map((d) => d.id));
  const seedFolderDocs = buildSeedFolderDocuments();
  const updatedExistingDocs = (raw.documents || []).map((d) => {
    if (d.id === 'DOC-002' && !d.folderId) {
      return {
        ...d,
        folderId: 'thanh_toan' as DocumentFolderId,
        dataUrl: d.dataUrl || seedFolderDocs.find((s) => s.id === 'DOC-002')?.dataUrl,
      };
    }
    return d;
  });
  const missingFolderDocs = seedFolderDocs.filter(
    (sd) => sd.id !== 'DOC-002' && !existingDocIds.has(sd.id)
  );

  return {
    migrated: true,
    state: {
      ...raw,
      seedVersion: CURRENT_SEED_VERSION,
      projects: [...updatedExisting, ...missingSeedProjects],
      users: updatedUsers,
      logs: updatedLogs,
      forms: updatedForms,
      documents: [...updatedExistingDocs, ...missingFolderDocs],
      layout: {
        ...DEFAULT_LAYOUT_PREFS,
        ...rawLayout,
        widgetOrder: nextOrder,
        hiddenWidgets: rawLayout.hiddenWidgets || [],
      },
      accessLogs: raw.accessLogs || [],
      auditLogs: raw.auditLogs || [],
    },
  };
}

export function createSeedState(): PMSState {
  const projects: Project[] = buildSeedProjects();

  const forms: FormItem[] = SEED_FORMS.map((f, idx) => ({
    id: `${f[0]}-${f[1]}-${String(idx + 1).padStart(3, '0')}`,
    bm: f[0],
    pj: f[1],
    title: f[2],
    loc: f[3],
    st: f[4],
    amt: f[5],
    res: f[6],
    std: '',
    note: '',
    v: 1,
    by: 'Minh',
    d: addDays(TODAY_ISO, f[7]),
    log: [],
    attachments:
      f[0] === '9.1' && f[1] === 'DA001'
        ? [
            {
              id: 'ATT-SEED-001',
              fileName: 'Bang_xac_nhan_khoi_luong_dot3_DA001.txt',
              mimeType: 'text/plain',
              sizeBytes: 248,
              uploadedBy: 'Minh',
              roleCode: 'E',
              stepIndex: 0,
              uploadedAt: addDays(TODAY_ISO, f[7]),
              dataUrl:
                'data:text/plain;charset=utf-8,' +
                encodeURIComponent(
                  'BANG XAC NHAN KHOI LUONG THANH TOAN DOT 3 - DA001\nHang muc: Thi cong phan than\nGia tri de nghi: 20 ty VND\nNguoi lap: Minh (Ky su hien truong)'
                ),
            },
          ]
        : [],
  }));

  const documents: AIDocument[] = [
    {
      id: 'DOC-001',
      fileName: 'BB_NghiemThu_ThepSan_Tang8_DA001.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 2_480_000,
      projectCode: 'DA001',
      bmCode: '3.2',
      docCategory: PL02_CAT['3.2'].n,
      summary: 'Biên bản nghiệm thu cốt thép sàn tầng 8 trục A–F dự án Nhà ở xã hội Hòa Xuân, kết quả đạt yêu cầu TCVN 4453:1995.',
      tags: ['DA001', 'Nghiệm thu', 'Cốt thép', 'Tầng 8'],
      confidence: 96,
      classifiedBy: 'gemini-ai',
      contentSnippet: 'Kiểm tra chủng loại thép D20, khoảng cách đai, chiều dày lớp bảo vệ sàn tầng 8 trục A-F.',
      uploadedBy: 'Minh',
      createdAt: '2026-11-12',
    },
    {
      id: 'DOC-003',
      fileName: 'ThayDoi_CaoDoNen_TuyenN2_DA004.docx',
      mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      sizeBytes: 1_120_000,
      projectCode: 'DA004',
      bmCode: '5',
      docCategory: PL02_CAT['5'].n,
      summary: 'Bảng kê điều chỉnh cao độ nền đường tuyến N2 phát sinh 1.5 tỷ đồng do địa chất yếu cục bộ.',
      tags: ['DA004', 'Phát sinh', 'Thiết kế', 'Tuyến N2'],
      confidence: 92,
      classifiedBy: 'gemini-ai',
      contentSnippet: 'Điều chỉnh cao độ nền đường nội bộ tuyến N2 Km0+120 đến Km0+380, dự toán bổ sung 1.5 tỷ.',
      uploadedBy: 'Hà',
      createdAt: '2026-11-12',
    },
    ...buildSeedFolderDocuments(),
  ];

  return {
    seedVersion: CURRENT_SEED_VERSION,
    me: 7,
    revision: 1,
    updatedAt: new Date('2026-11-16T08:00:00Z').toISOString(),
    projects,
    users: SEED_USERS.map((u, i) => ({
      id: i,
      name: u[0],
      role: u[1],
      pj: u[2],
      email: u[3],
      department: u[4],
      mustChangePassword: false,
    })),
    forms,
    logs: [
      {
        id: 'LOG-001',
        pj: 'DA001',
        d: '2026-11-15',
        w: 'Nắng',
        crew: 68,
        work: 'Đổ bê tông sàn tầng 9, lắp cốp pha tầng 10.',
        issue: 'Thiếu 1 máy đầm dùi.',
        ok: true,
        attachments: [SEED_LOG_ATTACHMENT_001],
      },
      {
        id: 'LOG-002',
        pj: 'DA003',
        d: '2026-11-15',
        w: 'Mưa',
        crew: 41,
        work: 'Lắp đặt đường ống bể số 2.',
        issue: '',
        ok: false,
        attachments: [],
      },
    ],
    risks: [
      {
        id: 1,
        pj: 'DA001',
        ty: 'Rủi ro',
        t: 'Giá thép tăng, vượt dự toán phần thân',
        lv: 'Cao',
        amt: 0,
        ow: 'Nguyễn Văn A',
        st: 'Đang xử lý',
      },
      {
        id: 2,
        pj: 'DA004',
        ty: 'Rủi ro',
        t: 'Chậm giải phóng mặt bằng',
        lv: 'Cao',
        amt: 0,
        ow: 'Phạm Thị D',
        st: 'Chưa xử lý',
      },
      {
        id: 3,
        pj: 'DA004',
        ty: 'Phát sinh',
        t: 'Thay đổi cao độ nền tuyến N2',
        lv: 'Trung bình',
        amt: 1.5,
        ow: 'Phạm Thị D',
        st: 'Chưa xử lý',
      },
    ],
    documents,
    dismissedAlertIds: [],
    layout: { ...DEFAULT_LAYOUT_PREFS },
    accessLogs: [],
    auditLogs: [],
  };
}
