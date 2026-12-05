import { z } from 'zod';
import { idField, titleField } from './common';

const actionConfigSchema = z.object({
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
  tag: z.string().trim().min(1).max(40).optional(),
  webhookUrl: z
    .string()
    .trim()
    .max(500)
    .refine(val => {
      if (!val) return false;
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    }, 'Enter a valid http:// or https:// webhook URL.')
    .optional(),
});

export const createAutomationSchema = z.object({
  name: titleField,
  projectId: idField.nullable().optional(),
  enabled: z.boolean().default(true),
  triggerType: z.enum(['STATUS_CHANGED', 'TASK_CREATED']),
  triggerStatusId: idField.nullable().optional(),
  actionType: z.enum([
    'ASSIGN_TEAM_LEAD',
    'SET_PRIORITY',
    'ADD_TAG',
    'AUTO_CLOSE_PARENT',
    'WEBHOOK',
  ]),
  actionConfig: actionConfigSchema.default({}),
});

export const updateAutomationSchema = createAutomationSchema.partial();
