import { z } from 'zod';
import { colorField, dateField, idField, projectKeyField, titleField } from './common';

const projectFields = z.object({
  name: titleField,
  key: projectKeyField,
  description: z.string().max(5000),
  color: colorField,
  pinned: z.boolean(),
});

export const createListSchema = projectFields.partial().required({ name: true }).extend({
  members: z
    .array(
      z.object({
        userId: idField,
        role: z.enum(['VIEWER', 'EDITOR']).optional(),
        roleId: idField.optional(),
      }),
    )
    .max(100)
    .optional(),
  teamAccess: z
    .array(z.object({ teamId: idField, roleId: idField }))
    .max(50)
    .optional(),
});

export const updateListSchema = projectFields.partial().extend({
  archived: z.boolean().optional(),
  position: z.number().int().min(0).max(1000000).optional(),
  swimlaneMode: z.enum(['NONE', 'ASSIGNEE', 'EPIC', 'TEAM', 'PRIORITY']).optional(),
});

export const setProjectWorkflowSchema = z.object({
  workflowId: idField.nullable(),
});

export const setBoardColumnsSchema = z.object({
  columns: z
    .array(
      z.object({
        name: titleField,
        statusIds: z.array(idField).min(1).max(30),
        wipLimit: z.number().int().min(1).max(999).nullable().optional(),
      }),
    )
    .min(1)
    .max(30),
});

export const shareSchema = z.object({
  role: z.enum(['VIEWER', 'EDITOR']).nullable().optional(),
  roleId: idField.nullable().optional(),
});

export const shareTeamSchema = z.object({
  roleId: idField.nullable(),
});

export const reorderTasksSchema = z.object({ taskId: idField, anchorId: idField, direction: z.enum(['before', 'after']) });

export const createSprintSchema = z.object({
  name: titleField,
  goal: z.string().max(2000).optional(),
  startDate: dateField.nullable().optional(),
  endDate: dateField.nullable().optional(),
});

export const updateSprintSchema = createSprintSchema.partial().extend({
  state: z.enum(['PLANNED', 'ACTIVE', 'COMPLETED']).optional(),
});

export const completeSprintSchema = z.object({
  targetSprintId: idField.nullable().optional(),
});

export const createReleaseSchema = z.object({
  name: titleField,
  description: z.string().max(2000).optional(),
  startDate: dateField.nullable().optional(),
  releaseDate: dateField.nullable().optional(),
});

export const updateReleaseSchema = createReleaseSchema.partial().extend({
  status: z.enum(['UNRELEASED', 'RELEASED', 'ARCHIVED']).optional(),
});
