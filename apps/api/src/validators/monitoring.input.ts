import { z } from 'zod';
import { idField, titleField } from './common';

export const monitoringProviderField = z.enum(['SENTRY', 'DATADOG', 'LOGROCKET']);

export const optionalHttpUrlField = z
  .string()
  .trim()
  .max(500)
  .refine(val => {
    if (!val) return true;
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Enter a valid http:// or https:// URL.');

export const createMonitoringIntegrationSchema = z.object({
  provider: monitoringProviderField.default('SENTRY'),
  name: titleField,
  projectId: idField,
  enabled: z.boolean().default(true),
  apiToken: z.string().trim().max(500).nullable().optional(),
  externalBaseUrl: optionalHttpUrlField.nullable().optional(),
  externalOrgSlug: z.string().trim().max(120).nullable().optional(),
  externalProjectSlug: z.string().trim().max(500).nullable().optional(),
  autoCreateBugs: z.boolean().default(true),
  autoResolveSync: z.boolean().default(true),
  defaultAssigneeId: idField.nullable().optional(),
});

export const updateMonitoringIntegrationSchema = z.object({
  name: titleField.optional(),
  projectId: idField.optional(),
  enabled: z.boolean().optional(),
  apiToken: z.string().trim().max(500).nullable().optional(),
  externalBaseUrl: optionalHttpUrlField.nullable().optional(),
  externalOrgSlug: z.string().trim().max(120).nullable().optional(),
  externalProjectSlug: z.string().trim().max(500).nullable().optional(),
  autoCreateBugs: z.boolean().optional(),
  autoResolveSync: z.boolean().optional(),
  defaultAssigneeId: idField.nullable().optional(),
  rotateSecret: z.boolean().optional(),
});

export const createBugFromAlertSchema = z.object({
  projectId: idField,
  integrationId: idField.nullable().optional(),
  provider: monitoringProviderField.default('SENTRY'),
  title: titleField,
  externalIssueId: z.string().trim().min(1).max(200).optional(),
  externalShortId: z.string().trim().max(80).nullable().optional(),
  externalUrl: optionalHttpUrlField.nullable().optional(),
  environment: z.string().trim().max(80).nullable().optional(),
  releaseVersion: z.string().trim().max(120).nullable().optional(),
  level: z.enum(['fatal', 'error', 'warning', 'info']).default('error'),
  culprit: z.string().trim().max(300).nullable().optional(),
  stackTrace: z.string().max(40000).default(''),
  occurrenceCount: z.number().int().min(1).max(100000000).default(1),
  affectedUsers: z.number().int().min(1).max(100000000).default(1),
  assigneeId: idField.nullable().optional(),
});

export const syncSentrySchema = z.object({
  query: z.string().trim().min(1).max(200).default('is:unresolved'),
  timeWindow: z.enum(['all', '24h', '7d', '14d', '30d']).default('all'),
  limit: z.coerce.number().int().min(1).max(500).default(100),
  projectSlugs: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
});
