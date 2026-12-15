import React, { useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Download,
  FileDown,
  Filter,
  FolderPlus,
  Paperclip,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  DashboardWidgetId,
  FormAttachment,
  FormItem,
  PL02_CAT,
  PMSState,
  ROLES,
  RoleCode,
  formatViDate,
} from '../core/pmsData';
import {
  BudgetRangeFilter,
  DEFAULT_PROJECT_FILTERS,
  DEFAULT_PROJECT_SORT,
  MonthlyCashflowPoint,
  ProjectFilterCriteria,
  ProjectSortConfig,
  ProjectSortField,
  ProjectStatusSlice,
  SHORT_HEALTH_LABELS,
  StartPeriodFilter,
  calcProjectHealth,
  canRole,
  computeMonthlyCashflowForecast,
  computeProjectStatusDistribution,
  detectOverdueTasks,
  filterProjects,
  formatAttachmentSize,
  generateSmartAlerts,
  getCurrentDateIso,
  getCurrentUser,
  getFormChain,
  getFormStepCount,
  getProjectInvestor,
  getProjectPlannedEndDate,
  getVisibleProjects,
  isFormMyTurn,
  listProjectInvestors,
  nextProjectSort,
  sortProjects,
} from '../core/pmsEngine';
import {
  downloadFormAttachment,
  readFormAttachmentFiles,
} from '../services/fileAttachments';
import { DashboardChatWidget } from './DashboardChatWidget';

interface DashboardViewProps {
  state: PMSState;
  isOnline: boolean;
  onOpenProject: (code: string) => void;
  onFormAction: (formId: string, action: 'ok' | 'back' | 'no' | 're', note?: string) => void;
  onAttachFormFiles?: (formId: string, attachments: FormAttachment[]) => void;
  onRemoveFormAttachment?: (formId: string, attachmentId: string) => void;
  onPrintForm: (form: FormItem) => void;
  onOpenSettings: () => void;
  onOpenCreateProject?: () => void;
  onNavigate: (view: string) => void;
  onNotify?: (msg: string) => void;
}

interface PieTooltipPayloadItem {
  payload?: ProjectStatusSlice;
}

const StatusPieTooltip: React.FC<{
  active?: boolean;
  payload?: PieTooltipPayloadItem[];
}> = ({ active, payload }) => {
  if (!active || !payload || !payload[0]?.payload) return null;
  const slice = payload[0].payload;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100">
      <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
        <span
          className="inline-block h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: slice.color }}
        />
        <span>{slice.name}</span>
      </div>
      <div className="mt-1 font-mono tabular-nums text-slate-600 dark:text-slate-300">
        {slice.value} dự án ({slice.percent}%)
      </div>
      {slice.projectCodes.length > 0 && (
        <div className="mt-1 font-mono text-[11px] text-[#0b6b63] dark:text-[#3fb6a8]">
          {slice.projectCodes.join(', ')}
        </div>
      )}
    </div>
  );
};

interface CashflowTooltipPayloadItem {
  payload?: MonthlyCashflowPoint;
}

const CashflowAreaTooltip: React.FC<{
  active?: boolean;
  payload?: CashflowTooltipPayloadItem[];
  mode: 'monthly' | 'cumulative';
}> = ({ active, payload, mode }) => {
  if (!active || !payload || !payload[0]?.payload) return null;
  const pt = payload[0].payload;
  const plannedVal = mode === 'monthly' ? pt.plannedMonthly : pt.plannedCumulative;
  const actualVal = mode === 'monthly' ? pt.actualMonthly : pt.actualCumulative;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100">
      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
        {pt.label}
        {pt.isCurrentMonth && (
          <span className="ml-1.5 font-sans font-normal text-[#0b6b63] dark:text-[#3fb6a8]">
            (Hiện tại)
          </span>
        )}
      </div>
      <div className="mt-1.5 space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className="h-2 w-2 rounded-full bg-[#0b6b63] dark:bg-[#3fb6a8]" />
            Thanh toán dự kiến
          </span>
          <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {plannedVal} tỷ
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span className="h-2 w-2 rounded-full bg-amber-600 dark:bg-amber-400" />
            Chi phí thực tế
          </span>
          <span className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
            {actualVal === null ? 'Chưa phát sinh' : `${actualVal} tỷ`}
          </span>
        </div>
      </div>
    </div>
  );
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  state,
  isOnline,
  onOpenProject,
  onFormAction,
  onAttachFormFiles,
  onRemoveFormAttachment,
  onPrintForm,
  onOpenSettings,
  onOpenCreateProject,
  onNavigate,
  onNotify,
}) => {
  const [selectedStatusKey, setSelectedStatusKey] = useState<string | null>(null);
  const [cashflowMode, setCashflowMode] = useState<'monthly' | 'cumulative'>('monthly');
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [filters, setFilters] = useState<ProjectFilterCriteria>(DEFAULT_PROJECT_FILTERS);
  const [sortConfig, setSortConfig] = useState<ProjectSortConfig>(DEFAULT_PROJECT_SORT);
  const [actionNotes, setActionNotes] = useState<Record<string, string>>({});
  const [noteErrors, setNoteErrors] = useState<Record<string, string>>({});
  const user = getCurrentUser(state);

  const handleActionNoteChange = (formId: string, value: string) => {
    setActionNotes((prev) => ({ ...prev, [formId]: value }));
    if (value.trim() && noteErrors[formId]) {
      setNoteErrors((prev) => {
        const next = { ...prev };
        delete next[formId];
        return next;
      });
    }
  };

  const submitFormDecision = (formId: string, action: 'ok' | 'back' | 'no' | 're') => {
    const rawNote = (actionNotes[formId] || '').trim();
    if ((action === 'back' || action === 'no') && !rawNote) {
      setNoteErrors((prev) => ({
        ...prev,
        [formId]: 'Vui lòng nhập nội dung / lý do khi yêu cầu bổ sung hoặc từ chối.',
      }));
      return;
    }
    setNoteErrors((prev) => {
      if (!prev[formId]) return prev;
      const next = { ...prev };
      delete next[formId];
      return next;
    });
    onFormAction(formId, action, rawNote);
    setActionNotes((prev) => {
      if (!(formId in prev)) return prev;
      const next = { ...prev };
      delete next[formId];
      return next;
    });
  };

  const handleExportPdf = async (kind: 'projects' | 'risks') => {
    setExportMenuOpen(false);
    setExportingPdf(true);
    try {
      const { exportProjectsReportPdf, exportRisksReportPdf } = await import(
        '../services/pdfExport'
      );
      const fileName =
        kind === 'projects'
          ? await exportProjectsReportPdf(state)
          : await exportRisksReportPdf(state);
      onNotify?.(`Đã xuất báo cáo PDF: ${fileName}`);
    } catch {
      onNotify?.('Không thể xuất file PDF. Vui lòng thử lại.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleQuickAttachFiles = async (form: FormItem, files: FileList | null) => {
    if (!files || files.length === 0 || !onAttachFormFiles) return;
    const { attachments, rejectedNames, quotaError } = await readFormAttachmentFiles({
      files,
      actor: user,
      stepIndex: form.st,
    });
    if (attachments.length > 0) {
      onAttachFormFiles(form.id, attachments);
    }
    if (quotaError) {
      onNotify?.(quotaError);
    } else if (rejectedNames.length > 0) {
      onNotify?.(
        `Tệp vượt giới hạn 10 MB không được đính kèm: ${rejectedNames.join(', ')}`
      );
    }
  };

  const allVisibleProjects = getVisibleProjects(state);
  const availableInvestors = listProjectInvestors(allVisibleProjects);
  const filteredProjects = filterProjects(allVisibleProjects, filters);
  const hasActiveFilters =
    filters.query.trim() !== '' ||
    filters.startPeriod !== 'all' ||
    filters.budgetRange !== 'all' ||
    filters.investor !== 'all';

  const visibleProjects = filteredProjects;
  const computed = sortProjects(
    visibleProjects.map((p) => ({
      p,
      c: calcProjectHealth(p),
      endDate: getProjectPlannedEndDate(p),
    })),
    sortConfig
  );
  const statusSlices = computeProjectStatusDistribution(visibleProjects);
  const activeStatusSlices = statusSlices.filter((s) => s.value > 0);
  const currentDateIso = getCurrentDateIso();
  const cashflow = computeMonthlyCashflowForecast(
    visibleProjects,
    currentDateIso,
    state.forms
  );
  const overdueTasks = detectOverdueTasks(visibleProjects, currentDateIso);
  const sum = (k: 'tmdt' | 'tt') => visibleProjects.reduce((acc, p) => acc + p[k], 0);
  const visibleForms = state.forms.filter((f) =>
    visibleProjects.some((p) => p.code === f.pj)
  );
  const myQueue = visibleForms.filter((f) => isFormMyTurn(state, f));
  const alerts = generateSmartAlerts(state).filter((al) =>
    visibleProjects.some((p) => p.code === al.projectCode)
  );
  const maxCash = Math.max(...visibleProjects.map((p) => Math.max(p.tmdt, p.fc)), 1);
  const isCompact = state.layout.density === 'compact';

  const orderedWidgets: DashboardWidgetId[] = [...state.layout.widgetOrder];
  if (!orderedWidgets.includes('aiAssistant')) {
    const kpiIdx = orderedWidgets.indexOf('kpis');
    orderedWidgets.splice(kpiIdx >= 0 ? kpiIdx + 1 : 0, 0, 'aiAssistant');
  }
  if (!orderedWidgets.includes('statusChart')) {
    const aiIdx = orderedWidgets.indexOf('aiAssistant');
    const kpiIdx = orderedWidgets.indexOf('kpis');
    const insertIdx = aiIdx >= 0 ? aiIdx + 1 : kpiIdx >= 0 ? kpiIdx + 1 : 0;
    orderedWidgets.splice(insertIdx, 0, 'statusChart');
  }
  if (!orderedWidgets.includes('cashflowChart')) {
    const chartIdx = orderedWidgets.indexOf('statusChart');
    orderedWidgets.splice(chartIdx >= 0 ? chartIdx + 1 : 0, 0, 'cashflowChart');
  }
  if (!orderedWidgets.includes('overdueTasks')) {
    const cfIdx = orderedWidgets.indexOf('cashflowChart');
    orderedWidgets.splice(cfIdx >= 0 ? cfIdx + 1 : 0, 0, 'overdueTasks');
  }
  ([
    'kpis',
    'aiAssistant',
    'statusChart',
    'cashflowChart',
    'overdueTasks',
    'pendingApprovals',
    'portfolioTable',
    'smartAlerts',
  ] as DashboardWidgetId[]).forEach((id) => {
    if (!orderedWidgets.includes(id)) orderedWidgets.push(id);
  });

  const renderWidget = (widgetId: DashboardWidgetId) => {
    if (state.layout.hiddenWidgets.includes(widgetId)) return null;

    if (widgetId === 'aiAssistant') {
      return <DashboardChatWidget key="aiAssistant" state={state} isOnline={isOnline} />;
    }

    if (widgetId === 'kpis') {
      const kpiItems = [
        { label: 'Dự án đang theo dõi', val: `${visibleProjects.length}` },
        { label: 'Tổng mức đầu tư', val: `${sum('tmdt')} tỷ` },
        { label: 'Đã thanh toán', val: `${sum('tt')} tỷ` },
        {
          label: 'Dự án chậm tiến độ',
          val: `${computed.filter((x) => x.c.gap > 4).length}`,
          warn: computed.some((x) => x.c.gap > 4),
        },
        {
          label: 'Dự án vượt tổng mức',
          val: `${computed.filter((x) => x.c.over > 0).length}`,
          danger: computed.some((x) => x.c.over > 0),
        },
        { label: 'Hồ sơ chờ bạn xử lý', val: `${myQueue.length}` },
      ];

      return (
        <section key="kpis" aria-label="Chỉ số tổng hợp">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {kpiItems.map((item) => (
              <div
                key={item.label}
                className={`rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#18222b] ${
                  isCompact ? 'p-3' : 'p-4'
                }`}
              >
                <div
                  className={`font-mono text-xl font-bold tabular-nums sm:text-2xl ${
                    item.danger
                      ? 'text-red-600 dark:text-red-400'
                      : item.warn
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {item.val}
                </div>
                <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {item.label}
                </div>
              </div>
            ))}
          </div>
        </section>
      );
    }

    if (widgetId === 'statusChart') {
      const projectMap = new Map(visibleProjects.map((p) => [p.code, p]));
      return (
        <section key="statusChart" aria-label="Biểu đồ phân bố trạng thái dự án">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Phân bố trạng thái dự án
            </h3>
            <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              {visibleProjects.length} dự án thuộc phạm vi theo dõi
            </span>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]">
            {visibleProjects.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Chưa có dự án nào được phân quyền cho tài khoản này.
              </div>
            ) : (
              <div className="grid grid-cols-1 items-center gap-6 md:grid-cols-12">
                <div className="relative h-56 w-full md:col-span-5">
                  <ResponsiveContainer width="100%" height={224} minWidth={200}>
                    <PieChart>
                      <Pie
                        data={activeStatusSlices}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius={56}
                        outerRadius={84}
                        paddingAngle={activeStatusSlices.length > 1 ? 3 : 0}
                        isAnimationActive={false}
                        onClick={(_, index) => {
                          const clicked = activeStatusSlices[index];
                          if (!clicked) return;
                          setSelectedStatusKey((prev) =>
                            prev === clicked.key ? null : clicked.key
                          );
                        }}
                      >
                        {activeStatusSlices.map((slice) => {
                          const dimmed =
                            selectedStatusKey !== null && selectedStatusKey !== slice.key;
                          return (
                            <Cell
                              key={slice.key}
                              fill={slice.color}
                              fillOpacity={dimmed ? 0.3 : 1}
                              className="cursor-pointer stroke-white outline-none transition-opacity dark:stroke-[#18222b]"
                              strokeWidth={2}
                            />
                          );
                        })}
                      </Pie>
                      <Tooltip content={<StatusPieTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {visibleProjects.length}
                    </span>
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Dự án
                    </span>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 md:col-span-7 dark:divide-slate-800">
                  {statusSlices.map((slice) => {
                    const isSelected = selectedStatusKey === slice.key;
                    const isDimmed = selectedStatusKey !== null && !isSelected;
                    return (
                      <div
                        key={slice.key}
                        className={`flex flex-col justify-between gap-2 transition-opacity sm:flex-row sm:items-center ${
                          isCompact ? 'py-2' : 'py-2.5'
                        } ${isDimmed ? 'opacity-50' : 'opacity-100'}`}
                      >
                        <button
                          type="button"
                          onClick={() =>
                            slice.value > 0 &&
                            setSelectedStatusKey((prev) =>
                              prev === slice.key ? null : slice.key
                            )
                          }
                          disabled={slice.value === 0}
                          className="flex min-h-[36px] items-center gap-2.5 text-left disabled:cursor-default"
                        >
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: slice.color }}
                          />
                          <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                            {slice.name}
                          </span>
                        </button>

                        <div className="flex flex-wrap items-center justify-between gap-3 pl-5 sm:justify-end sm:pl-0">
                          {slice.projectCodes.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5">
                              {slice.projectCodes.map((code) => (
                                <button
                                  key={code}
                                  type="button"
                                  onClick={() => onOpenProject(code)}
                                  title={projectMap.get(code)?.name || code}
                                  className="min-h-[28px] rounded border border-slate-200 bg-slate-50 px-2 py-0.5 font-mono text-xs font-semibold text-[#0b6b63] transition hover:border-[#0b6b63] hover:bg-[#e6f1ef] dark:border-slate-700 dark:bg-[#10171d] dark:text-[#3fb6a8] dark:hover:border-[#3fb6a8] dark:hover:bg-slate-800"
                                >
                                  {code}
                                </button>
                              ))}
                            </div>
                          )}
                          <div className="min-w-[82px] text-right font-mono text-xs tabular-nums text-slate-600 dark:text-slate-300">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">
                              {slice.value}
                            </span>{' '}
                            dự án · {slice.percent}%
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      );
    }

    if (widgetId === 'cashflowChart') {
      const plannedKey =
        cashflowMode === 'monthly' ? 'plannedMonthly' : 'plannedCumulative';
      const actualKey =
        cashflowMode === 'monthly' ? 'actualMonthly' : 'actualCumulative';
      const currentPoint = cashflow.series.find((pt) => pt.isCurrentMonth);

      return (
        <section key="cashflowChart" aria-label="Biểu đồ dự báo dòng tiền theo tháng">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Dự báo dòng tiền theo tháng
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Đối chiếu thanh toán dự kiến theo tiến độ hạng mục và chi phí thực tế của danh mục dự án
              </p>
            </div>

            <div className="flex items-center gap-1 rounded-lg bg-slate-200/70 p-1 dark:bg-[#10171d]">
              <button
                type="button"
                onClick={() => setCashflowMode('monthly')}
                className={`min-h-[32px] rounded-md px-3 py-1 text-xs font-medium transition ${
                  cashflowMode === 'monthly'
                    ? 'bg-white text-[#0b6b63] shadow-xs dark:bg-[#18222b] dark:text-[#3fb6a8]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Theo tháng
              </button>
              <button
                type="button"
                onClick={() => setCashflowMode('cumulative')}
                className={`min-h-[32px] rounded-md px-3 py-1 text-xs font-medium transition ${
                  cashflowMode === 'cumulative'
                    ? 'bg-white text-[#0b6b63] shadow-xs dark:bg-[#18222b] dark:text-[#3fb6a8]'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Lũy kế
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]">
            {cashflow.series.length === 0 ? (
              <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                Không có dữ liệu dự án để lập dự báo dòng tiền.
              </div>
            ) : (
              <>
                <div className="mb-4 grid grid-cols-1 gap-3 border-b border-slate-100 pb-3 sm:grid-cols-3 dark:border-slate-800">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Tổng thanh toán dự kiến
                    </div>
                    <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#0b6b63] dark:text-[#3fb6a8]">
                      {cashflow.totalPlanned} tỷ
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Còn lại sau T{Number(cashflow.currentMonthKey.slice(5))}:{' '}
                      <span className="font-mono font-medium tabular-nums">
                        {cashflow.remainingPlanned} tỷ
                      </span>
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Dự kiến đến hiện tại ({currentPoint?.label || cashflow.currentMonthKey})
                    </div>
                    <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {cashflow.plannedToDate} tỷ
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {cashflow.pendingPaymentFormsTotal > 0
                        ? `Đang trình duyệt thanh toán: ${cashflow.pendingPaymentFormsTotal} tỷ`
                        : 'Không có hồ sơ 9.1 chờ duyệt'}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      Chi phí thực tế đã ghi nhận
                    </div>
                    <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">
                      {cashflow.totalActual} tỷ
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Đạt{' '}
                      <span className="font-mono font-medium tabular-nums">
                        {cashflow.plannedToDate > 0
                          ? `${Math.round(
                              (cashflow.totalActual / cashflow.plannedToDate) * 100
                            )}%`
                          : '0%'}
                      </span>{' '}
                      so với kế hoạch đến hiện tại
                    </div>
                  </div>
                </div>

                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height={256} minWidth={240}>
                    <AreaChart
                      data={cashflow.series}
                      margin={{ top: 8, right: 12, left: 0, bottom: 0 }}
                    >
                      <defs>
                        <linearGradient id="cashflowPlannedGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#0b6b63" stopOpacity={0.28} />
                          <stop offset="95%" stopColor="#0b6b63" stopOpacity={0.02} />
                        </linearGradient>
                        <linearGradient id="cashflowActualGrad" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#d97706" stopOpacity={0.32} />
                          <stop offset="95%" stopColor="#d97706" stopOpacity={0.03} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                        stroke="#94a3b8"
                        strokeOpacity={0.25}
                      />
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                        minTickGap={16}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#64748b' }}
                        axisLine={false}
                        tickLine={false}
                        width={48}
                        tickFormatter={(v) => `${v}`}
                      />
                      <Tooltip content={<CashflowAreaTooltip mode={cashflowMode} />} />
                      {currentPoint && (
                        <ReferenceLine
                          x={currentPoint.label}
                          stroke="#64748b"
                          strokeDasharray="4 4"
                          strokeOpacity={0.7}
                        />
                      )}
                      <Area
                        type="monotone"
                        dataKey={plannedKey}
                        name="Thanh toán dự kiến"
                        stroke="#0b6b63"
                        strokeWidth={2}
                        fill="url(#cashflowPlannedGrad)"
                        isAnimationActive={false}
                      />
                      <Area
                        type="monotone"
                        dataKey={actualKey}
                        name="Chi phí thực tế"
                        stroke="#d97706"
                        strokeWidth={2}
                        fill="url(#cashflowActualGrad)"
                        connectNulls={false}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#0b6b63] dark:bg-[#3fb6a8]" />
                      Thanh toán dự kiến (tỷ đồng)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-full bg-amber-600 dark:bg-amber-400" />
                      Chi phí thực tế (tỷ đồng)
                    </span>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums">
                    Mốc đối chiếu: {currentPoint?.label || cashflow.currentMonthKey}
                  </span>
                </div>
              </>
            )}
          </div>
        </section>
      );
    }

    if (widgetId === 'overdueTasks') {
      return (
        <section key="overdueTasks" aria-label="Công việc bị quá hạn">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
              <span>Công việc bị quá hạn ({overdueTasks.length})</span>
            </h3>
            <span className="inline-flex items-center gap-1.5 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
              <CalendarClock className="h-3.5 w-3.5" />
              Đối chiếu ngày hiện tại: {formatViDate(currentDateIso)}
            </span>
          </div>

          {overdueTasks.length === 0 ? (
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600 dark:border-slate-800 dark:bg-[#18222b] dark:text-slate-300">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span>
                Không có nhiệm vụ nào bị quá hạn so với ngày kết thúc dự kiến tính đến{' '}
                <span className="font-mono font-medium tabular-nums">
                  {formatViDate(currentDateIso)}
                </span>
                .
              </span>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#18222b]">
              {overdueTasks.map((task) => {
                const isCritical = task.severity === 'R';
                return (
                  <div
                    key={task.id}
                    className={`flex flex-col justify-between gap-3 sm:flex-row sm:items-center ${
                      isCompact ? 'px-4 py-2.5' : 'px-4 py-3.5'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-semibold text-[#0b6b63] dark:text-[#3fb6a8]">
                          {task.projectCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{task.projectName}</span>
                      </div>

                      <div className="mt-0.5 flex flex-wrap items-center gap-2">
                        {isCritical ? (
                          <AlertCircle className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                        ) : (
                          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        )}
                        <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {task.taskName}
                        </span>
                        <span
                          className={`font-mono text-xs font-semibold tabular-nums ${
                            isCritical
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-amber-600 dark:text-amber-400'
                          }`}
                        >
                          Quá hạn {task.overdueDays} ngày
                        </span>
                      </div>

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono tabular-nums">
                          Dự kiến: {formatViDate(task.plannedStart)} →{' '}
                          <strong className="text-slate-800 dark:text-slate-200">
                            {formatViDate(task.plannedEnd)}
                          </strong>
                        </span>
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                            <div
                              className={`h-full rounded-full ${
                                isCritical
                                  ? 'bg-red-500 dark:bg-red-400'
                                  : 'bg-amber-500 dark:bg-amber-400'
                              }`}
                              style={{ width: `${Math.min(100, task.progress)}%` }}
                            />
                          </div>
                          <span className="font-mono tabular-nums">
                            {task.progress}% hoàn thành
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onOpenProject(task.projectCode)}
                      className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      Cập nhật tiến độ
                      <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      );
    }

    if (widgetId === 'pendingApprovals') {
      if (myQueue.length === 0) return null;
      return (
        <section key="pendingApprovals" aria-label="Việc cần bạn xử lý">
          <div className="mb-2.5 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Việc cần bạn xử lý ({myQueue.length})
            </h3>
            <button
              type="button"
              onClick={() => onNavigate('forms')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#0b6b63] hover:underline dark:text-[#3fb6a8]"
            >
              Xem tất cả hồ sơ
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white dark:divide-slate-800 dark:border-slate-800 dark:bg-[#18222b]">
            {myQueue.slice(0, 6).map((f) => {
              const chain = getFormChain(f);
              const n = getFormStepCount(f);
              return (
                <div
                  key={f.id}
                  className={`flex flex-col justify-between gap-3 ${
                    isCompact ? 'px-4 py-2.5' : 'px-4 py-3.5'
                  }`}
                >
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                          {f.pj}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{f.bm}</span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{PL02_CAT[f.bm]?.n}</span>
                      </div>
                      <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {f.title}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                        <span
                          className={`rounded px-1.5 py-0.5 font-medium ${
                            f.st > 0
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                          }`}
                        >
                          Lập
                        </span>
                        {chain.split('').map((ch, idx) => {
                          const done = f.st > idx + 1;
                          const current = f.st === idx + 1;
                          return (
                            <React.Fragment key={`${f.id}-${idx}`}>
                              <span className="text-slate-400" aria-hidden="true">
                                →
                              </span>
                              <span
                                className={`rounded px-1.5 py-0.5 font-medium ${
                                  done
                                    ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                    : current
                                    ? 'bg-amber-50 font-semibold text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                                    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                                }`}
                              >
                                {ROLES[ch as RoleCode]}
                              </span>
                            </React.Fragment>
                          );
                        })}
                      </div>
                      {f.note && (
                        <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50/80 px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-300">
                          <span className="font-semibold">Ghi chú gần nhất: </span>
                          <span className="break-words">{f.note}</span>
                        </div>
                      )}
                      {f.attachments && f.attachments.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {f.attachments.map((att) => {
                            const canRemove =
                              onRemoveFormAttachment &&
                              att.stepIndex === f.st &&
                              att.uploadedBy === user.name;
                            return (
                              <div
                                key={att.id}
                                className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-slate-700 dark:bg-[#10171d]"
                              >
                                <Paperclip className="h-3 w-3 shrink-0 text-[#0b6b63] dark:text-[#3fb6a8]" />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!(await downloadFormAttachment(att))) {
                                      onNotify?.(
                                        'Không thể tải tệp (thiếu dữ liệu gốc hoặc chưa có bản đệm ngoại tuyến).'
                                      );
                                    }
                                  }}
                                  aria-label={`Tải xuống ${att.fileName}`}
                                  className="inline-flex min-w-0 items-center gap-1 truncate font-medium text-[#0b6b63] hover:underline dark:text-[#3fb6a8]"
                                >
                                  <span className="max-w-[160px] truncate">
                                    {att.fileName}
                                  </span>
                                  <Download className="h-2.5 w-2.5 shrink-0" />
                                </button>
                                <span className="font-mono text-slate-500 dark:text-slate-400">
                                  {formatAttachmentSize(att.sizeBytes)}
                                </span>
                                {canRemove && (
                                  <button
                                    type="button"
                                    onClick={() => onRemoveFormAttachment(f.id, att.id)}
                                    aria-label={`Xóa tệp ${att.fileName} khỏi ${f.id}`}
                                    className="rounded p-0.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="w-full shrink-0 space-y-2 sm:w-80">
                      {f.st > n ? (
                        <button
                          type="button"
                          onClick={() => onPrintForm(f)}
                          className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          In biên bản
                        </button>
                      ) : (
                        <>
                          <textarea
                            rows={2}
                            value={actionNotes[f.id] || ''}
                            onChange={(e) => handleActionNoteChange(f.id, e.target.value)}
                            aria-label={`Ghi chú xử lý hồ sơ ${f.id}`}
                            placeholder="Ghi chú nội dung phê duyệt, yêu cầu bổ sung hoặc lý do từ chối..."
                            className="w-full min-w-0 rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 text-xs text-slate-900 focus:border-[#0b6b63] focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
                          />
                          {noteErrors[f.id] && (
                            <p role="alert" className="text-[11px] font-medium text-red-600 dark:text-red-400">
                              {noteErrors[f.id]}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                            {onAttachFormFiles && (
                              <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800">
                                <Paperclip className="h-3.5 w-3.5 text-[#0b6b63] dark:text-[#3fb6a8]" />
                                <span>Đính kèm tệp</span>
                                <input
                                  type="file"
                                  multiple
                                  aria-label={`Đính kèm tệp cho hồ sơ ${f.id}`}
                                  className="sr-only"
                                  onChange={(e) => {
                                    handleQuickAttachFiles(f, e.target.files);
                                    e.target.value = '';
                                  }}
                                />
                              </label>
                            )}
                            <button
                              type="button"
                              onClick={() => submitFormDecision(f.id, 'ok')}
                              className="min-h-[38px] rounded-lg bg-[#0b6b63] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950"
                            >
                              {f.st === 0 ? 'Gửi duyệt' : f.st === n ? 'Phê duyệt' : 'Xác nhận'}
                            </button>
                            {f.st > 0 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => submitFormDecision(f.id, 'back')}
                                  className="min-h-[38px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                  Bổ sung
                                </button>
                                <button
                                  type="button"
                                  onClick={() => submitFormDecision(f.id, 'no')}
                                  className="min-h-[38px] rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                                >
                                  Từ chối
                                </button>
                              </>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      );
    }

    if (widgetId === 'portfolioTable') {
      const handleSortField = (field: Exclude<ProjectSortField, 'default'>) => {
        setSortConfig((prev) => nextProjectSort(prev, field));
      };

      const renderSortIcon = (field: Exclude<ProjectSortField, 'default'>) => {
        if (sortConfig.field !== field) {
          return <ArrowUpDown className="h-3.5 w-3.5 opacity-55" />;
        }
        return sortConfig.direction === 'asc' ? (
          <ArrowUp className="h-3.5 w-3.5 text-[#0b6b63] dark:text-[#3fb6a8]" />
        ) : (
          <ArrowDown className="h-3.5 w-3.5 text-[#0b6b63] dark:text-[#3fb6a8]" />
        );
      };

      const getAriaSort = (
        field: Exclude<ProjectSortField, 'default'>
      ): 'ascending' | 'descending' | 'none' => {
        if (sortConfig.field !== field) return 'none';
        return sortConfig.direction === 'asc' ? 'ascending' : 'descending';
      };

      const sortOptions: Array<{
        field: Exclude<ProjectSortField, 'default'>;
        label: string;
      }> = [
        { field: 'name', label: 'Tên dự án' },
        { field: 'budget', label: 'Ngân sách' },
        { field: 'endDate', label: 'Ngày kết thúc' },
      ];

      return (
        <section key="portfolioTable" aria-label="Danh mục dự án và dòng tiền">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Tiến độ & Dòng tiền đầu tư
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Hợp đồng · Nghiệm thu · Thanh toán (vạch = dự báo)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Sắp xếp bảng dự án"
                className="flex flex-wrap items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-[#18222b]"
              >
                <span className="px-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Sắp xếp:
                </span>
                {sortOptions.map((opt) => {
                  const active = sortConfig.field === opt.field;
                  return (
                    <button
                      key={opt.field}
                      type="button"
                      onClick={() => handleSortField(opt.field)}
                      aria-pressed={active}
                      aria-label={`Sắp xếp theo ${opt.label}`}
                      className={`inline-flex min-h-[28px] items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition ${
                        active
                          ? 'bg-[#0b6b63] text-white dark:bg-[#3fb6a8] dark:text-slate-950'
                          : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span>{opt.label}</span>
                      {active ? (
                        sortConfig.direction === 'asc' ? (
                          <ArrowUp className="h-3 w-3" />
                        ) : (
                          <ArrowDown className="h-3 w-3" />
                        )
                      ) : (
                        <ArrowUpDown className="h-3 w-3 opacity-50" />
                      )}
                    </button>
                  );
                })}
                {sortConfig.field !== 'default' && (
                  <button
                    type="button"
                    onClick={() => setSortConfig(DEFAULT_PROJECT_SORT)}
                    aria-label="Đặt lại thứ tự mặc định"
                    className="inline-flex min-h-[28px] items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-500 transition hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Mặc định
                  </button>
                )}
              </div>

              <button
                type="button"
                disabled={exportingPdf}
                onClick={() => handleExportPdf('projects')}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <FileDown className="h-3.5 w-3.5 text-[#0b6b63] dark:text-[#3fb6a8]" />
                Xuất PDF dự án
              </button>
            </div>
          </div>

          <div className="space-y-3 md:hidden">
            {computed.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-[#18222b] dark:text-slate-400">
                <div>Không có dự án nào phù hợp với bộ lọc hiện tại.</div>
                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={() => setFilters(DEFAULT_PROJECT_FILTERS)}
                    className="mt-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0b6b63] hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-[#3fb6a8] dark:hover:bg-slate-800"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Xóa bộ lọc
                  </button>
                )}
              </div>
            ) : (
              computed.map(({ p, c, endDate }) => (
                <div
                  key={`${p.code}-mobile`}
                  className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#18222b]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenProject(p.code)}
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="font-mono text-xs font-semibold text-[#0b6b63] dark:text-[#3fb6a8]">
                        {p.code}
                      </div>
                      <div className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {p.name}
                      </div>
                      <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {getProjectInvestor(p)} · KH {formatViDate(p.start)}
                      </div>
                    </button>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1 text-xs font-semibold ${
                        c.st === 'R'
                          ? 'text-red-600 dark:text-red-400'
                          : c.st === 'Y'
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {c.st === 'R' ? (
                        <AlertCircle className="h-3.5 w-3.5" />
                      ) : c.st === 'Y' ? (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      {SHORT_HEALTH_LABELS[c.st]}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 border-t border-slate-100 pt-2.5 text-xs dark:border-slate-800">
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Tiến độ thực tế / KH
                      </div>
                      <div className="relative mt-1 h-2 w-full rounded-full bg-slate-200 dark:bg-slate-700">
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-[#0b6b63] dark:bg-[#3fb6a8]"
                          style={{ width: `${Math.min(100, c.act)}%` }}
                        />
                        <div
                          className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-slate-900 dark:bg-white"
                          style={{ left: `${Math.min(100, c.plan)}%` }}
                        />
                      </div>
                      <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-700 dark:text-slate-300">
                        {c.act.toFixed(0)}% / {c.plan.toFixed(0)}%
                      </div>
                    </div>

                    <div className="text-right">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        Hạn bàn giao
                      </div>
                      <div className="mt-1 font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                        {formatViDate(endDate)}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
                    <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                      HĐ {p.hd} · NT {p.nt} · TT {p.tt} tỷ
                    </span>
                    <span className="font-mono text-xs tabular-nums text-slate-800 dark:text-slate-200">
                      <strong className={c.over > 0 ? 'text-red-600 dark:text-red-400' : ''}>
                        {p.fc}
                      </strong>{' '}
                      / {p.tmdt} tỷ
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="hidden overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#18222b] md:block">
            <table className="project-list-table w-full min-w-[820px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="whitespace-nowrap px-4 py-3 font-medium" aria-sort={getAriaSort('name')}>
                    <button
                      type="button"
                      onClick={() => handleSortField('name')}
                      aria-label="Sắp xếp cột Tên dự án"
                      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded px-1 py-0.5 transition hover:text-slate-900 dark:hover:text-slate-100 ${
                        sortConfig.field === 'name'
                          ? 'font-semibold text-[#0b6b63] dark:text-[#3fb6a8]'
                          : ''
                      }`}
                    >
                      <span>Tên dự án</span>
                      {renderSortIcon('name')}
                    </button>
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium">Tình trạng</th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium">Tiến độ thực tế / kế hoạch</th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium" aria-sort={getAriaSort('endDate')}>
                    <button
                      type="button"
                      onClick={() => handleSortField('endDate')}
                      aria-label="Sắp xếp cột Ngày kết thúc"
                      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded px-1 py-0.5 transition hover:text-slate-900 dark:hover:text-slate-100 ${
                        sortConfig.field === 'endDate'
                          ? 'font-semibold text-[#0b6b63] dark:text-[#3fb6a8]'
                          : ''
                      }`}
                    >
                      <span>Ngày kết thúc</span>
                      {renderSortIcon('endDate')}
                    </button>
                  </th>
                  <th className="whitespace-nowrap px-4 py-3 font-medium">Dòng tiền (tỷ)</th>
                  <th
                    className="whitespace-nowrap px-4 py-3 text-right font-medium"
                    aria-sort={getAriaSort('budget')}
                  >
                    <button
                      type="button"
                      onClick={() => handleSortField('budget')}
                      aria-label="Sắp xếp cột Ngân sách"
                      className={`inline-flex items-center justify-end gap-1.5 whitespace-nowrap rounded px-1 py-0.5 transition hover:text-slate-900 dark:hover:text-slate-100 ${
                        sortConfig.field === 'budget'
                          ? 'font-semibold text-[#0b6b63] dark:text-[#3fb6a8]'
                          : ''
                      }`}
                    >
                      <span>Ngân sách (Dự báo / TMĐT)</span>
                      {renderSortIcon('budget')}
                    </button>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {computed.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                      <div>Không có dự án nào phù hợp với bộ lọc hiện tại.</div>
                      {hasActiveFilters && (
                        <button
                          type="button"
                          onClick={() => setFilters(DEFAULT_PROJECT_FILTERS)}
                          className="mt-2 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#0b6b63] hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-[#3fb6a8] dark:hover:bg-slate-800"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Xóa bộ lọc
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  computed.map(({ p, c, endDate }) => (
                    <tr
                      key={p.code}
                      className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td className={isCompact ? 'px-4 py-2.5' : 'px-4 py-3.5'}>
                        <button
                          type="button"
                          onClick={() => onOpenProject(p.code)}
                          className="group text-left"
                        >
                          <div>
                            <span className="font-mono font-semibold text-[#0b6b63] group-hover:underline dark:text-[#3fb6a8]">
                              {p.code}
                            </span>
                            <span className="ml-2 font-medium text-slate-900 dark:text-slate-100">
                              {p.name}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                            {getProjectInvestor(p)} · Bắt đầu{' '}
                            <span className="font-mono tabular-nums">
                              {formatViDate(p.start)}
                            </span>
                          </div>
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                            c.st === 'R'
                              ? 'text-red-600 dark:text-red-400'
                              : c.st === 'Y'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {c.st === 'R' ? (
                            <AlertCircle className="h-3.5 w-3.5" />
                          ) : c.st === 'Y' ? (
                            <AlertTriangle className="h-3.5 w-3.5" />
                          ) : (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                          {SHORT_HEALTH_LABELS[c.st]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="relative h-2 w-32 rounded-full bg-slate-200 dark:bg-slate-700">
                          <div
                            className="absolute inset-y-0 left-0 rounded-full bg-[#0b6b63] dark:bg-[#3fb6a8]"
                            style={{ width: `${Math.min(100, c.act)}%` }}
                          />
                          <div
                            className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-slate-900 dark:bg-white"
                            style={{ left: `${Math.min(100, c.plan)}%` }}
                            title={`Kế hoạch ${c.plan.toFixed(0)}%`}
                          />
                        </div>
                        <div className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          {c.act.toFixed(0)}% / {c.plan.toFixed(0)}%
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs tabular-nums text-slate-700 dark:text-slate-300">
                        {formatViDate(endDate)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="relative h-2 w-36 rounded-full bg-slate-200 dark:bg-slate-700">
                          <div
                            className="absolute inset-y-0 left-0 rounded-full bg-[#0b6b63]/35 dark:bg-[#3fb6a8]/35"
                            style={{ width: `${(p.hd / maxCash) * 100}%` }}
                          />
                          <div
                            className="absolute inset-y-0 left-0 rounded-full bg-[#0b6b63]/65 dark:bg-[#3fb6a8]/65"
                            style={{ width: `${(p.nt / maxCash) * 100}%` }}
                          />
                          <div
                            className="absolute inset-y-0 left-0 rounded-full bg-[#0b6b63] dark:bg-[#3fb6a8]"
                            style={{ width: `${(p.tt / maxCash) * 100}%` }}
                          />
                          <div
                            className="absolute -top-0.5 -bottom-0.5 w-0.5 bg-slate-900 dark:bg-white"
                            style={{ left: `${Math.min(100, (p.fc / maxCash) * 100)}%` }}
                          />
                        </div>
                        <div className="mt-1 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                          {p.hd} · {p.nt} · {p.tt} tỷ
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        <span className={c.over > 0 ? 'font-semibold text-red-600 dark:text-red-400' : ''}>
                          {p.fc}
                        </span>{' '}
                        / {p.tmdt} tỷ
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
            Xanh: đúng tiến độ, trong ngân sách · Vàng: chậm trên 4 điểm % hoặc dự báo ≥97% tổng mức · Đỏ: chậm trên 10 điểm % hoặc vượt tổng mức.
          </p>
        </section>
      );
    }

    if (widgetId === 'smartAlerts') {
      return (
        <section key="smartAlerts" aria-label="Cảnh báo tự động">
          <h3 className="mb-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Cảnh báo tự động ({alerts.length})
          </h3>
          {alerts.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500 dark:border-slate-800 dark:bg-[#18222b] dark:text-slate-400">
              Không có cảnh báo nào tại thời điểm hiện tại.
            </div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              {alerts.map((al) => (
                <button
                  key={al.id}
                  type="button"
                  onClick={() =>
                    al.targetView === 'proj'
                      ? onOpenProject(al.projectCode)
                      : onNavigate(al.targetView)
                  }
                  className={`flex items-start gap-3 rounded-xl border p-3 text-left transition hover:shadow-xs ${
                    al.severity === 'R'
                      ? 'border-red-200 bg-red-50/60 dark:border-red-900/60 dark:bg-red-950/25'
                      : 'border-amber-200 bg-amber-50/60 dark:border-amber-900/60 dark:bg-amber-950/20'
                  }`}
                >
                  {al.severity === 'R' ? (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {al.severity === 'R' ? 'Khẩn cấp' : 'Lưu ý'} · {al.projectCode}
                    </div>
                    <div className="mt-0.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                      {al.message}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      );
    }

    return null;
  };

  return (
    <div className="dashboard-view space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 sm:text-2xl">
            Tổng quan đầu tư
          </h1>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Theo dõi đồng bộ tiến độ, giải ngân dòng tiền, hồ sơ PL02 và rủi ro dự án
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canRole(user, 'I') && onOpenCreateProject && (
            <button
              type="button"
              onClick={onOpenCreateProject}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-[#0b6b63] px-3.5 py-2 text-xs font-medium text-white transition hover:bg-[#095952] dark:bg-[#3fb6a8] dark:text-slate-950 dark:hover:bg-[#35a195]"
            >
              <FolderPlus className="h-3.5 w-3.5" />
              Tạo dự án mới
            </button>
          )}
          <div className="relative">
            <button
              type="button"
              disabled={exportingPdf}
              onClick={() => setExportMenuOpen((v) => !v)}
              aria-expanded={exportMenuOpen}
              aria-haspopup="menu"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileDown className="h-3.5 w-3.5 text-[#0b6b63] dark:text-[#3fb6a8]" />
              {exportingPdf ? 'Đang xuất PDF...' : 'Xuất PDF'}
            </button>
            {exportMenuOpen && (
              <div
                role="menu"
                aria-label="Chọn báo cáo PDF"
                className="absolute right-0 z-20 mt-1.5 w-56 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-slate-700 dark:bg-[#18222b]"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleExportPdf('projects')}
                  className="flex min-h-[38px] w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <FileDown className="h-3.5 w-3.5 text-[#0b6b63] dark:text-[#3fb6a8]" />
                  <span>Danh sách dự án (.pdf)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => handleExportPdf('risks')}
                  className="flex min-h-[38px] w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-slate-800 hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  <FileDown className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Báo cáo rủi ro & phát sinh (.pdf)</span>
                </button>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-[#18222b] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Tùy chỉnh bố cục
          </button>
        </div>
      </div>

      {/* Portfolio Filter Bar */}
      <section
        aria-label="Bộ lọc danh mục dự án"
        className="rounded-xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-[#18222b]"
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <Filter className="h-3.5 w-3.5 text-[#0b6b63] dark:text-[#3fb6a8]" />
            <span>Lọc danh mục dự án</span>
            <span className="font-mono font-normal tabular-nums text-slate-500 dark:text-slate-400">
              ({filteredProjects.length}/{allVisibleProjects.length})
            </span>
          </div>

          <div className="grid flex-1 grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={filters.query}
                onChange={(e) => setFilters((prev) => ({ ...prev, query: e.target.value }))}
                placeholder="Tìm mã, tên dự án..."
                aria-label="Tìm nhanh dự án trong bảng điều khiển"
                className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#0b6b63] focus:outline-none dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100 dark:focus:border-[#3fb6a8]"
              />
            </div>

            <select
              aria-label="Lọc theo thời gian bắt đầu"
              value={filters.startPeriod}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  startPeriod: e.target.value as StartPeriodFilter,
                }))
              }
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            >
              <option value="all">Thời gian bắt đầu: Tất cả</option>
              <option value="q1_2026">Bắt đầu Quý I/2026 (T1 – T3)</option>
              <option value="q2_2026">Bắt đầu Quý II/2026 (T4 – T6)</option>
              <option value="h2_2026">Từ Quý III/2026 trở đi</option>
              <option value="custom_range">Khoảng ngày tùy chỉnh...</option>
            </select>

            <select
              aria-label="Lọc theo ngân sách"
              value={filters.budgetRange}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  budgetRange: e.target.value as BudgetRangeFilter,
                }))
              }
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            >
              <option value="all">Ngân sách (TMĐT): Tất cả</option>
              <option value="under_300">Quy mô dưới 300 tỷ</option>
              <option value="300_to_500">Quy mô 300 – 500 tỷ</option>
              <option value="over_500">Quy mô trên 500 tỷ</option>
              <option value="at_risk">Sát hoặc vượt tổng mức (≥97%)</option>
            </select>

            <select
              aria-label="Lọc theo chủ đầu tư"
              value={filters.investor}
              onChange={(e) => setFilters((prev) => ({ ...prev, investor: e.target.value }))}
              className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
            >
              <option value="all">Chủ đầu tư: Tất cả</option>
              {availableInvestors.map((inv) => (
                <option key={inv} value={inv}>
                  {inv}
                </option>
              ))}
            </select>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_PROJECT_FILTERS)}
              className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Đặt lại
            </button>
          )}
        </div>

        {filters.startPeriod === 'custom_range' && (
          <div className="mt-3 flex flex-col gap-3 border-t border-slate-100 pt-3 sm:flex-row sm:flex-wrap sm:items-center dark:border-slate-800">
            <label className="flex w-full min-w-0 flex-col gap-1 text-xs text-slate-600 sm:w-auto sm:flex-row sm:items-center sm:gap-2 dark:text-slate-300">
              <span>Từ ngày:</span>
              <input
                type="date"
                aria-label="Ngày bắt đầu từ"
                value={filters.startFrom}
                onChange={(e) => setFilters((prev) => ({ ...prev, startFrom: e.target.value }))}
                className="min-h-[36px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 sm:w-auto dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
              />
            </label>
            <label className="flex w-full min-w-0 flex-col gap-1 text-xs text-slate-600 sm:w-auto sm:flex-row sm:items-center sm:gap-2 dark:text-slate-300">
              <span>Đến ngày:</span>
              <input
                type="date"
                aria-label="Ngày bắt đầu đến"
                value={filters.startTo}
                onChange={(e) => setFilters((prev) => ({ ...prev, startTo: e.target.value }))}
                className="min-h-[36px] w-full min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-900 sm:w-auto dark:border-slate-700 dark:bg-[#10171d] dark:text-slate-100"
              />
            </label>
          </div>
        )}
      </section>

      {orderedWidgets.map((wId) => renderWidget(wId))}
    </div>
  );
};
