import { z } from 'zod';
import { colorField, idField, issueTypeField, titleField } from './common';

const allIssueTypes = ['EPIC', 'STORY', 'TASK', 'BUG', 'SUBTASK'] as const;
export const statusCategoryField = z.enum(['TODO', 'IN_PROGRESS', 'DONE']);

const statusFields = z.object({
  name: titleField,
  color: colorField,
  category: statusCategoryField.optional(),
  isComplete: z.boolean(),
  allowedTypes: z.array(issueTypeField).min(1).default([...allIssueTypes]),
});

export const createStatusSchema = statusFields.extend({
  workflowId: idField.optional(),
});

export const orderStatusesSchema = z.object({
  ids: z.array(idField).min(1).max(200),
  workflowId: idField.optional(),
});

export const defaultStatusSchema = z.object({
  statusId: idField,
  workflowId: idField.optional(),
});

export const updateStatusSchema = statusFields.partial().extend({
  confirm: z.boolean().optional(),
  replacementId: idField.optional(),
});

export const createWorkflowSchema = z.object({
  name: titleField,
  description: z.string().trim().max(400).optional(),
  preset: z.enum(['SOFTWARE', 'MARKETING', 'OPERATIONS', 'CLONE']).optional(),
  sourceWorkflowId: idField.optional(),
  enforceTransitions: z.boolean().optional(),
});

export const updateWorkflowSchema = z.object({
  name: titleField.optional(),
  description: z.string().trim().max(400).optional(),
  enforceTransitions: z.boolean().optional(),
  defaultStatusId: idField.optional(),
});

export const transitionInputSchema = z.object({
  name: titleField,
  fromStatusId: idField,
  toStatusId: idField,
  allowedRoleKeys: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  requireAssignee: z.boolean().optional(),
  requireDueDate: z.boolean().optional(),
  requireEstimate: z.boolean().optional(),
  requireOpenSubtasksDone: z.boolean().optional(),
  requireBlockersResolved: z.boolean().optional(),
  requireResolution: z.boolean().optional(),
  promptComment: z.boolean().optional(),
});

export const updateTransitionSchema = transitionInputSchema.partial();

export const workflowPresets = {
  SOFTWARE: [
    { name: 'Backlog', color: '#727579', category: 'TODO' as const, isComplete: false, allowedTypes: [...allIssueTypes] },
    { name: 'To Do', color: '#64748b', category: 'TODO' as const, isComplete: false, allowedTypes: [...allIssueTypes] },
    { name: 'In Dev', color: '#3361ff', category: 'IN_PROGRESS' as const, isComplete: false, allowedTypes: [...allIssueTypes] },
    { name: 'Code Review', color: '#6868b4', category: 'IN_PROGRESS' as const, isComplete: false, allowedTypes: ['STORY', 'TASK', 'BUG', 'SUBTASK'] as const },
    { name: 'Ready for QA', color: '#db8709', category: 'IN_PROGRESS' as const, isComplete: false, allowedTypes: ['STORY', 'TASK', 'BUG', 'SUBTASK'] as const },
    { name: 'Completed', color: '#16a34a', category: 'DONE' as const, isComplete: true, allowedTypes: [...allIssueTypes] },
  ],
  MARKETING: [
    { name: 'Ideas', color: '#727579', category: 'TODO' as const, isComplete: false, allowedTypes: [...allIssueTypes] },
    { name: 'Briefing', color: '#64748b', category: 'TODO' as const, isComplete: false, allowedTypes: [...allIssueTypes] },
    { name: 'Drafting', color: '#3361ff', category: 'IN_PROGRESS' as const, isComplete: false, allowedTypes: [...allIssueTypes] },
    { name: 'Legal & Brand Review', color: '#db8709', category: 'IN_PROGRESS' as const, isComplete: false, allowedTypes: [...allIssueTypes] },
    { name: 'Published', color: '#16a34a', category: 'DONE' as const, isComplete: true, allowedTypes: [...allIssueTypes] },
  ],
  OPERATIONS: [
    { name: 'Inbox', color: '#727579', category: 'TODO' as const, isComplete: false, allowedTypes: [...allIssueTypes] },
    { name: 'Triaged', color: '#64748b', category: 'TODO' as const, isComplete: false, allowedTypes: [...allIssueTypes] },
    { name: 'In Progress', color: '#3361ff', category: 'IN_PROGRESS' as const, isComplete: false, allowedTypes: [...allIssueTypes] },
    { name: 'Waiting Approval', color: '#db8709', category: 'IN_PROGRESS' as const, isComplete: false, allowedTypes: [...allIssueTypes] },
    { name: 'Resolved', color: '#16a34a', category: 'DONE' as const, isComplete: true, allowedTypes: [...allIssueTypes] },
  ],
};
