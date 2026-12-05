import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { parse as readCsv } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import { z } from 'zod';
import { Database } from '../db/database';
import type { Actor } from '../models/actor';
import { exportSchema, importSchema } from '../validators/spreadsheets.input';
import { createTaskInput } from '../validators/task.input';
import { TasksService } from './tasks.service';

const headers = ['title', 'description', 'issueType', 'status', 'priority', 'startDate', 'dueDate', 'tags'] as const;
const previewLimit = 500;

export function csvCell(value: string) {
  const safe = /^[\s\u0000-\u001f]*[=+\-@]/.test(value) || /^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}

@Injectable()
export class SpreadsheetsService {
  constructor(@Inject(Database) private readonly db: Database, @Inject(TasksService) private readonly tasks: TasksService) {}

  async preview(file?: { originalname: string; buffer: Buffer }) {
    if (!file) throw new BadRequestException('Choose a CSV or XLSX file.');
    let rows: string[][];
    try {
      if (/\.csv$/i.test(file.originalname)) {
        rows = readCsv(file.buffer, { bom: true, skip_empty_lines: true, relax_column_count: true, to: previewLimit + 2, max_record_size: 64000 });
      } else if (/\.xlsx$/i.test(file.originalname)) {
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(file.buffer as never);
        rows = [];
        workbook.worksheets[0]?.eachRow((row, number) => {
          if (number > previewLimit + 2) return;
          rows.push(Array.from({ length: Math.min(row.cellCount, 50) }, (_, index) => {
            const cell = row.getCell(index + 1);
            return cell.value instanceof Date ? cell.value.toISOString().slice(0, 10) : cell.text;
          }));
        });
      } else {
        throw new Error('unsupported');
      }
    } catch {
      throw new BadRequestException('Choose a valid CSV or XLSX file.');
    }
    if (rows.length < 2 || rows.length > previewLimit + 1) throw new BadRequestException('Include a header and between 1 and 500 issue rows.');
    const columns = rows.shift()!.slice(0, 50);
    const mapping = Object.fromEntries(headers.map(name => [name, columns.findIndex(column => column.replace(/[\s_-]+/g, '').toLowerCase() === name.toLowerCase())]));
    return { columns, rows: rows.map(row => row.slice(0, 50)), mapping };
  }

  async import(actor: Actor, input: z.infer<typeof importSchema>) {
    const statuses = await this.db.workflowStatus.findMany({ where: { workspaceId: actor.workspaceId, archivedAt: null } });
    const errors: { row: number; message: string }[] = [];
    const mapped = input.rows.flatMap((row, index) => {
      const cell = (name: string) => row[input.mapping[name] ?? -1]?.trim() || undefined;
      const status = cell('status');
      const statusId = statuses.find(item => item.nameKey === status?.toLowerCase())?.id;
      if (status && !statusId) {
        errors.push({ row: index + 2, message: `Unknown status “${status}”` });
        return [];
      }
      const rawType = cell('issueType')?.toUpperCase();
      if (rawType && !['EPIC', 'STORY', 'TASK', 'BUG'].includes(rawType)) {
        errors.push({ row: index + 2, message: `Unsupported issue type “${cell('issueType')}”` });
        return [];
      }
      const task = createTaskInput.safeParse({
        title: cell('title'),
        description: cell('description'),
        issueType: rawType,
        statusId,
        priority: cell('priority')?.toUpperCase(),
        startDate: cell('startDate'),
        dueDate: cell('dueDate'),
        tags: cell('tags')?.split(/[;,]/).map(tag => tag.trim()).filter(Boolean),
        projectId: input.projectId,
      });
      if (!task.success || (task.data.startDate && task.data.dueDate && task.data.startDate > task.data.dueDate)) {
        errors.push({ row: index + 2, message: task.success ? 'Due date precedes start date.' : task.error.issues.map(issue => issue.path.join('.') + ' ' + issue.message).join(', ') });
        return [];
      }
      return [task.data];
    });
    if (errors.length || input.validateOnly) return { created: 0, valid: mapped.length, errors };
    await this.db.$transaction(async tx => {
      for (const task of mapped) await this.tasks.create(tx, actor, task, 'task.imported');
    }, { timeout: 60000 });
    return { created: mapped.length, valid: mapped.length, errors };
  }

  async export(actor: Actor, query: z.infer<typeof exportSchema>) {
    const filter = query;
    const rows: string[][] = [];
    for (let offset = 0; ; offset += 100) {
      const page = await this.tasks.query(actor, { ...filter, offset, limit: 100 });
      for (const task of page.items) {
        rows.push([task.title, task.description, task.issueType, task.status.name, task.priority, task.startDate ?? '', task.dueDate ?? '', task.tags.join(';')]);
      }
      if (offset + page.items.length >= page.total || !page.items.length) break;
    }
    if (filter.format === 'csv') {
      const body = [[...headers], ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
      return { format: filter.format, body };
    }
    const book = new ExcelJS.Workbook();
    const sheet = book.addWorksheet('Issues');
    sheet.addRows([[...headers], ...rows]);
    return { format: filter.format, body: Buffer.from(await book.xlsx.writeBuffer()) };
  }
}
