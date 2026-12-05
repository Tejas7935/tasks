import { z } from 'zod';
import { timezoneIsValid } from '../utils/dates';
import { colorField, titleField } from './common';

export const RESERVED_WORKSPACE_SLUGS = new Set([
  'api',
  'w',
  'browse',
  'projects',
  'knowledge',
  'teams',
  'profile',
  'settings',
  'dashboard',
  'templates',
  'timesheet',
  'week',
  'your-work',
  'completed',
  'drafts',
  'archive',
  'search',
  'login',
  'signup',
]);

export const workspaceSlugField = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,46}[a-z0-9])?$/, 'Use 2–48 lowercase letters, numbers, or hyphens.')
  .refine(value => value.length >= 2, 'Use at least 2 characters for the URL slug.')
  .refine(value => !RESERVED_WORKSPACE_SLUGS.has(value), 'This URL slug is reserved.');

export const publicUrlField = z
  .string()
  .trim()
  .max(255)
  .transform(v => v.replace(/\/+$/, ''))
  .refine(v => {
    if (!v) return true;
    try {
      const parsed = new URL(v);
      return (parsed.protocol === 'http:' || parsed.protocol === 'https:') && parsed.pathname === '/' && !parsed.search && !parsed.hash;
    } catch {
      return false;
    }
  }, 'Enter a valid base URL like https://tasks.company.com (without paths).');

export const credentials = z.object({ email: z.email().max(254).transform(email => email.toLowerCase()), password: z.string().min(10).max(256) });
const timezone = z.string().max(100).refine(timezoneIsValid).optional();

export const ownerInput = credentials.extend({ name: titleField });
export const registerInput = credentials.extend({ name: titleField, timezone });
export const workspaceSetupInput = z.object({
  name: titleField,
  slug: workspaceSlugField.optional(),
  brandColor: colorField.optional(),
  timezone,
  projectName: titleField.optional(),
  projectKey: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{1,5}$/)
    .optional(),
  projectColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
});
export const inviteTokenQuery = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/) });
export const acceptInput = z.object({ token: z.string().regex(/^[a-f0-9]{64}$/), name: titleField, password: credentials.shape.password, timezone });
