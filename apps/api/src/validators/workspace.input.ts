import { z } from 'zod';
import { PROJECT_PERMISSIONS, WORKSPACE_PERMISSIONS } from '../models/permissions';
import { timezoneIsValid } from '../utils/dates';
import { publicUrlField, workspaceSlugField } from './auth.input';
import { colorField, idField, titleField } from './common';
import { filterInput } from './task.input';

export const profileSchema = z.object({
  name: titleField.optional(),
  timezone: z.string().max(100).refine(timezoneIsValid, 'Enter a valid timezone.').optional(),
  notificationPrefs: z.partialRecord(z.enum(['assigned', 'status', 'comment', 'mention', 'reminder', 'due', 'overdue', 'dependency']), z.boolean()).optional(),
});

export const inviteSchema = z.object({ email: z.email().max(254).transform(value => value.toLowerCase()) });

export const addMemberSchema = z.object({
  name: titleField,
  email: z.email().max(254).transform(value => value.toLowerCase()),
  password: z.string().min(10).max(256),
  timezone: z.string().max(100).refine(timezoneIsValid, 'Enter a valid timezone.').optional(),
});

export const saveFilterSchema = z.object({ name: titleField, filters: filterInput.omit({ offset: true, limit: true }) });

export const updateMemberRoleSchema = z.object({
  role: z.enum(['ADMIN', 'MEMBER']),
});

export const updateWorkspacePermissionsSchema = z.object({
  adminPermissions: z.array(z.enum(WORKSPACE_PERMISSIONS)).optional(),
  memberPermissions: z.array(z.enum(WORKSPACE_PERMISSIONS)).optional(),
});

export const createProjectRoleSchema = z.object({
  name: titleField,
  description: z.string().trim().max(400).optional(),
  color: colorField.optional(),
  permissions: z.array(z.enum(PROJECT_PERMISSIONS)).min(1, 'Select at least one permission.'),
});

export const updateProjectRoleSchema = z.object({
  name: titleField.optional(),
  description: z.string().trim().max(400).nullable().optional(),
  color: colorField.optional(),
  permissions: z.array(z.enum(PROJECT_PERMISSIONS)).min(1, 'Select at least one permission.').optional(),
});

export const teamKeyField = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z][A-Z0-9]{1,7}$/, 'Use 2–8 uppercase letters or digits starting with a letter.');

export const createTeamSchema = z.object({
  name: titleField,
  key: teamKeyField.optional(),
  description: z.string().trim().max(500).optional(),
  color: colorField.optional(),
  leadId: idField.nullable().optional(),
  memberIds: z.array(idField).max(200).optional(),
});

export const updateTeamSchema = z.object({
  name: titleField.optional(),
  key: teamKeyField.optional(),
  description: z.string().trim().max(500).nullable().optional(),
  color: colorField.optional(),
  leadId: idField.nullable().optional(),
  archived: z.boolean().optional(),
});

export const setTeamMembersSchema = z.object({
  userIds: z.array(idField).max(200),
});

export const updateWorkspaceBrandingSchema = z.object({
  name: titleField.optional(),
  slug: workspaceSlugField.optional(),
  publicUrl: publicUrlField.nullable().optional(),
  brandColor: colorField.optional(),
});
