import { z } from 'zod';
import { dateField, idField, issueTypeField, titleField } from './common';

const priority = z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
const csvList = <T extends z.ZodType<string>>(item: T) =>
  z.preprocess(
    val => (Array.isArray(val) ? val : typeof val === 'string' ? val.split(',') : []).map(s => String(s).trim()).filter(Boolean),
    z.array(item),
  );

const fields = z.object({
  title: titleField,
  description: z.string().max(30000).optional(),
  statusId: idField.optional(),
  priority: priority.optional(),
  issueType: issueTypeField.optional(),
  epicId: idField.nullable().optional(),
  parentId: idField.nullable().optional(),
  projectId: idField.optional(),
  linkedProjectIds: z.array(idField).max(50).transform(values => [...new Set(values)]).optional(),
  sprintId: idField.nullable().optional(),
  releaseId: idField.nullable().optional(),
  startDate: dateField.nullable().optional(),
  dueDate: dateField.nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(30).transform(values => [...new Set(values)]).optional(),
  estimatedMinutes: z.number().int().min(0).max(1000000).nullable().optional(),
  actualMinutes: z.number().int().min(0).max(1000000).nullable().optional(),
  creatorId: idField.optional(),
  assigneeId: idField.nullable().optional(),
  teamId: idField.nullable().optional(),
  resolution: z.string().trim().max(60).nullable().optional(),
  draft: z.boolean().optional(),
});

export const createTaskInput = fields.omit({ parentId: true, creatorId: true, resolution: true }).extend({
  parentId: idField.optional(),
  epicId: idField.optional(),
  watcherIds: z.array(idField).max(50).default([]),
});

export const updateTaskInput = fields.partial().extend({
  version: z.number().int().positive(),
  transitionComment: z.string().trim().max(20000).optional(),
});
export type CreateTask = z.infer<typeof createTaskInput>;
export type UpdateTask = z.infer<typeof updateTaskInput>;

export const filterInput = z.object({
  q: z.string().trim().max(200).optional(),
  statusId: idField.optional(),
  statusIds: csvList(idField).optional(),
  priority: priority.optional(),
  priorities: csvList(priority).optional(),
  issueType: issueTypeField.optional(),
  issueTypes: csvList(issueTypeField).optional(),
  tag: z.string().max(40).optional(),
  tags: csvList(z.string().max(40)).optional(),
  projectId: idField.optional(),
  sprintId: idField.optional(),
  releaseId: idField.optional(),
  epicId: idField.optional(),
  assigneeId: idField.optional(),
  teamId: idField.optional(),
  relationship: z.enum(['all', 'assigned', 'created', 'watching']).optional(),
  dueFrom: dateField.optional(),
  dueTo: dateField.optional(),
  startFrom: dateField.optional(),
  startTo: dateField.optional(),
  scope: z.enum(['active', 'mine', 'week', 'completed', 'drafts', 'archive', 'all']).default('active'),
  sort: z.enum(['newest', 'due', 'title', 'manual', 'priority']).default('newest'),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type TaskFilter = z.infer<typeof filterInput>;

export const myTasksInput = z.object({
  q: z.string().trim().max(200).optional(),
  statusIds: csvList(idField).optional(),
  priorities: csvList(priority).optional(),
  issueTypes: csvList(issueTypeField).optional(),
  tags: csvList(z.string().max(40)).optional(),
  projectId: idField.optional(),
  sprintId: idField.optional(),
  releaseId: idField.optional(),
  epicId: idField.optional(),
  teamId: idField.optional(),
  relationship: z.enum(['all', 'assigned', 'created', 'watching']).default('all'),
});
export type MyTasksFilter = z.infer<typeof myTasksInput>;

export const bulkTaskInput = z.object({
  ids: z.array(idField).min(1).max(100),
  archived: z.boolean().optional(),
  statusId: idField.optional(),
  priority: priority.optional(),
  sprintId: idField.nullable().optional(),
  releaseId: idField.nullable().optional(),
}).refine(
  value =>
    value.archived !== undefined ||
    !!value.statusId ||
    !!value.priority ||
    value.sprintId !== undefined ||
    value.releaseId !== undefined,
  'Choose a bulk action.',
);

export type BulkTask = z.infer<typeof bulkTaskInput>;

export const archiveTaskInput = z.object({ archived: z.boolean() });
export const watchTaskInput = z.object({ watching: z.boolean() });

export const worklogInput = z.object({
  loggedOn: dateField.optional(),
  minutes: z.coerce.number().int().min(1).max(1440),
  note: z.string().trim().max(1000).optional(),
});

export const timesheetQueryInput = z.object({
  startDate: dateField.optional(),
  endDate: dateField.optional(),
  projectId: idField.optional(),
  userId: idField.optional(),
});
