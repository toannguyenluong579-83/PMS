import React from 'react';
import { Printer, X } from 'lucide-react';
import {
  FormItem,
  PL02_CAT,
  Project,
  ROLES,
  RoleCode,
  formatViDate,
} from '../core/pmsData';
import { formatAttachmentSize, getCurrentDateIso, getFormChain } from '../core/pmsEngine';

interface PrintModalProps {
  form: FormItem | null;
  project?: Project;
  onClose: () => void;
}

export const PrintModal: React.FC<PrintModalProps> = ({ form, project, onClose }) => {
  React.useEffect(() => {
    if (!form) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [form, onClose]);

  if (!form) return null;

  const chain = getFormChain(form).split('') as RoleCode[];
  const sg = form.sg || {};

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="print-only-sheet fixed inset-0 z-50 overflow-auto bg-white p-4 text-black"
      role="dialog"
      aria-modal="true"
      aria-label={`Biên bản ${form.id}`}
    >
      <div className="no-print mx-auto mb-4 flex max-w-3xl flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
        <span className="text-sm font-medium text-slate-700">
          Xem trước bản in · {form.id}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#0b6b63] px-4 py-2 text-sm font-medium text-white hover:bg-[#095952]"
          >
            <Printer className="h-4 w-4" />
            In / Lưu PDF
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100"
          >
            <X className="h-4 w-4" />
            Đóng
          </button>
        </div>
      </div>

      <div
        className="mx-auto max-w-[780px] text-[14px] leading-relaxed text-black"
        style={{ fontFamily: '"Times New Roman", Times, serif' }}
      >
        <div className="text-center font-bold">
          <div>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
          <div>Độc lập – Tự do – Hạnh phúc</div>
        </div>

        <h2 className="mt-5 mb-1 text-center text-[18px] font-bold uppercase">
          {PL02_CAT[form.bm]?.n || form.title}
        </h2>
        <div className="mb-4 text-center text-sm">
          Mã hồ sơ: {form.id} · Biểu mẫu {form.bm} · Phiên bản {form.v}
        </div>

        <table className="mb-4 w-full border-collapse">
          <tbody>
            <tr>
              <td className="w-[30%] border border-neutral-500 px-2.5 py-1.5 font-semibold">
                Dự án
              </td>
              <td className="border border-neutral-500 px-2.5 py-1.5">
                {form.pj} – {project?.name || ''}
              </td>
            </tr>
            <tr>
              <td className="border border-neutral-500 px-2.5 py-1.5 font-semibold">
                Vị trí / hạng mục
              </td>
              <td className="border border-neutral-500 px-2.5 py-1.5">{form.loc || '\u00A0'}</td>
            </tr>
            <tr>
              <td className="border border-neutral-500 px-2.5 py-1.5 font-semibold">
                Nội dung nghiệm thu
              </td>
              <td className="border border-neutral-500 px-2.5 py-1.5">{form.title}</td>
            </tr>
            <tr>
              <td className="border border-neutral-500 px-2.5 py-1.5 font-semibold">
                Tiêu chuẩn áp dụng
              </td>
              <td className="border border-neutral-500 px-2.5 py-1.5">{form.std || '\u00A0'}</td>
            </tr>
            <tr>
              <td className="border border-neutral-500 px-2.5 py-1.5 font-semibold">
                Giá trị (tỷ đồng)
              </td>
              <td className="border border-neutral-500 px-2.5 py-1.5">
                {form.amt ? `${form.amt}` : '\u00A0'}
              </td>
            </tr>
            <tr>
              <td className="border border-neutral-500 px-2.5 py-1.5 font-semibold">
                Kết luận
              </td>
              <td className="border border-neutral-500 px-2.5 py-1.5">{form.res || '\u00A0'}</td>
            </tr>
            <tr>
              <td className="border border-neutral-500 px-2.5 py-1.5 font-semibold">
                Ghi chú / ý kiến
              </td>
              <td className="border border-neutral-500 px-2.5 py-1.5">{form.note || '\u00A0'}</td>
            </tr>
          </tbody>
        </table>

        {form.approvalNotes && form.approvalNotes.length > 0 && (
          <div className="mb-4">
            <div className="mb-1.5 font-bold">
              Ý kiến & ghi chú các cấp phê duyệt ({form.approvalNotes.length})
            </div>
            <ul className="list-disc pl-6 text-sm">
              {form.approvalNotes.map((entry, idx) => (
                <li key={idx}>
                  {ROLES[entry.roleCode]} ({entry.by}) – {formatViDate(entry.d)}: {entry.note}
                </li>
              ))}
            </ul>
          </div>
        )}

        {form.attachments && form.attachments.length > 0 && (
          <div className="mb-4">
            <div className="mb-1.5 font-bold">
              Tài liệu đính kèm ({form.attachments.length})
            </div>
            <ul className="list-disc pl-6 text-sm">
              {form.attachments.map((att) => (
                <li key={att.id}>
                  {att.fileName} ({formatAttachmentSize(att.sizeBytes)} · {ROLES[att.roleCode]}:{' '}
                  {att.uploadedBy} · {formatViDate(att.uploadedAt)})
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mb-2 font-bold">Quá trình phê duyệt</div>
        <ul className="mb-5 list-disc pl-6">
          {form.log.length > 0 ? (
            form.log.map((entry, idx) => <li key={idx}>{entry}</li>)
          ) : (
            <li>Đã phê duyệt đầy đủ các cấp.</li>
          )}
        </ul>

        <table className="mb-4 w-full border-collapse">
          <tbody>
            <tr>
              <td className="p-2 text-center align-top">
                <div className="font-bold">Người lập</div>
                <div className="italic">(Ký, ghi rõ họ tên)</div>
                <div className="h-14" />
                <div>{form.by}</div>
              </td>
              {chain.map((roleKey) => (
                <td key={roleKey} className="p-2 text-center align-top">
                  <div className="font-bold">{ROLES[roleKey]}</div>
                  <div className="italic">(Ký, ghi rõ họ tên)</div>
                  <div className="h-14" />
                  <div>{sg[roleKey]?.n || ''}</div>
                  <div className="text-xs text-neutral-600">
                    {sg[roleKey]?.d ? formatViDate(sg[roleKey].d) : ''}
                  </div>
                </td>
              ))}
            </tr>
          </tbody>
        </table>

        <div className="text-xs text-neutral-600">
          In từ hệ thống PMS ngày {formatViDate(getCurrentDateIso())}. Biên bản chỉ có giá trị sau khi ký theo
          quy định.
        </div>
      </div>
    </div>
  );
};
