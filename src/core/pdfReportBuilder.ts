import { PMSState, ROLES, formatViDate } from './pmsData';
import {
  SHORT_HEALTH_LABELS,
  calcProjectHealth,
  detectOverdueTasks,
  getCurrentDateIso,
  getCurrentUser,
  getProjectLifecycleStatus,
  getVisibleProjects,
} from './pmsEngine';

const LIFECYCLE_LABELS: Record<ReturnType<typeof getProjectLifecycleStatus>, string> = {
  in_progress: 'Đang thi công',
  delayed: 'Chậm tiến độ',
  attention: 'Cảnh báo ngân sách',
  completed: 'Đã hoàn thành',
};

export interface PdfReportTablePayload {
  title: string;
  subtitle: string;
  fileName: string;
  generatedBy: string;
  generatedDateVi: string;
  summaryItems: Array<{ label: string; value: string }>;
  columns: string[];
  rows: string[][];
  secondarySection?: {
    title: string;
    columns: string[];
    rows: string[][];
  };
}

export function buildProjectsPdfPayload(
  state: PMSState,
  currentDateIso: string = getCurrentDateIso()
): PdfReportTablePayload {
  const user = getCurrentUser(state);
  const projects = getVisibleProjects(state);
  const overdueTasks = detectOverdueTasks(projects, currentDateIso);

  const totalTmdt = projects.reduce((acc, p) => acc + p.tmdt, 0);
  const totalPaid = projects.reduce((acc, p) => acc + p.tt, 0);
  const totalForecast = projects.reduce((acc, p) => acc + p.fc, 0);

  const rows = projects.map((p) => {
    const h = calcProjectHealth(p, new Date(currentDateIso));
    const lifecycle = LIFECYCLE_LABELS[getProjectLifecycleStatus(p, new Date(currentDateIso))];
    return [
      p.code,
      p.name,
      `${SHORT_HEALTH_LABELS[h.st]} · ${lifecycle}`,
      `${h.act.toFixed(0)}% / ${h.plan.toFixed(0)}%`,
      `${p.hd}`,
      `${p.nt}`,
      `${p.tt}`,
      `${p.fc} / ${p.tmdt}`,
      `${h.late.length}`,
    ];
  });

  const secondaryRows = overdueTasks.map((t) => [
    t.projectCode,
    t.taskName,
    `${formatViDate(t.plannedStart)} - ${formatViDate(t.plannedEnd)}`,
    `${t.progress}%`,
    `${t.overdueDays} ngày`,
  ]);

  return {
    title: 'BÁO CÁO DANH SÁCH DỰ ÁN & DÒNG TIỀN ĐẦU TƯ',
    subtitle: 'Hệ thống Quản trị Đầu tư & Dự án (PMS)',
    fileName: `PMS_Danh_Sach_Du_An_${currentDateIso}.pdf`,
    generatedBy: `${user.name} (${ROLES[user.role]})`,
    generatedDateVi: formatViDate(currentDateIso),
    summaryItems: [
      { label: 'Số dự án', value: `${projects.length}` },
      { label: 'Tổng mức đầu tư', value: `${totalTmdt} tỷ` },
      { label: 'Đã thanh toán', value: `${totalPaid} tỷ` },
      { label: 'Tổng dự báo', value: `${totalForecast} tỷ` },
    ],
    columns: [
      'Mã DA',
      'Tên dự án',
      'Trạng thái',
      'Tiến độ (TT/KH)',
      'HĐ (tỷ)',
      'NT (tỷ)',
      'TT (tỷ)',
      'Dự báo/TMĐT',
      'Hạng mục trễ',
    ],
    rows,
    secondarySection:
      secondaryRows.length > 0
        ? {
            title: `Danh sách công việc bị quá hạn tính đến ${formatViDate(currentDateIso)}`,
            columns: ['Mã DA', 'Hạng mục quá hạn', 'Kế hoạch thực hiện', 'Tiến độ', 'Quá hạn'],
            rows: secondaryRows,
          }
        : undefined,
  };
}

export function buildRisksPdfPayload(
  state: PMSState,
  currentDateIso: string = getCurrentDateIso()
): PdfReportTablePayload {
  const user = getCurrentUser(state);
  const visibleProjects = getVisibleProjects(state);
  const projectNameMap = new Map(visibleProjects.map((p) => [p.code, p.name]));
  const visibleRisks = state.risks.filter((r) => projectNameMap.has(r.pj));

  const highCount = visibleRisks.filter((r) => r.lv === 'Cao').length;
  const openCount = visibleRisks.filter((r) => r.st !== 'Đã xử lý').length;
  const totalVariation = visibleRisks.reduce((acc, r) => acc + (r.amt || 0), 0);

  const rows = visibleRisks.map((r, idx) => [
    `${idx + 1}`,
    `${r.pj} – ${projectNameMap.get(r.pj) || ''}`,
    r.ty,
    r.t,
    r.lv,
    r.amt ? `${r.amt} tỷ` : '–',
    r.ow,
    r.st,
  ]);

  return {
    title: 'BÁO CÁO RỦI RO & PHÁT SINH DỰ ÁN',
    subtitle: 'Hệ thống Quản trị Đầu tư & Dự án (PMS)',
    fileName: `PMS_Bao_Cao_Rui_Ro_${currentDateIso}.pdf`,
    generatedBy: `${user.name} (${ROLES[user.role]})`,
    generatedDateVi: formatViDate(currentDateIso),
    summaryItems: [
      { label: 'Tổng mục ghi nhận', value: `${visibleRisks.length}` },
      { label: 'Mức độ Cao', value: `${highCount}` },
      { label: 'Chưa hoàn tất', value: `${openCount}` },
      { label: 'Giá trị phát sinh', value: `${totalVariation} tỷ` },
    ],
    columns: [
      'STT',
      'Dự án',
      'Loại',
      'Nội dung rủi ro / phát sinh',
      'Mức độ',
      'Giá trị',
      'Phụ trách',
      'Trạng thái',
    ],
    rows,
  };
}
