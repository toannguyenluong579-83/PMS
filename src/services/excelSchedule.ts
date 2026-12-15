import { Project, ProjectTask } from '../core/pmsData';
import { getCurrentDateIso } from '../core/pmsEngine';
import {
  ParseScheduleResult,
  exportProjectScheduleWorkbookBuffer,
  parseProjectScheduleWorkbook,
} from '../core/excelScheduleBuilder';

export function exportProjectScheduleToExcel(
  project: Pick<Project, 'code' | 'name' | 'tasks'>
): string {
  const bytes = exportProjectScheduleWorkbookBuffer(project);
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const safeCode = (project.code || 'DU_AN').replace(/[^A-Za-z0-9_-]/g, '_');
  const fileName = `${safeCode}_TienDo_${getCurrentDateIso()}.xlsx`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return fileName;
}

export async function readProjectScheduleFromExcelFile(
  file: File,
  existingTasks: ProjectTask[] = []
): Promise<ParseScheduleResult> {
  const buffer = await file.arrayBuffer();
  return parseProjectScheduleWorkbook(buffer, existingTasks);
}
