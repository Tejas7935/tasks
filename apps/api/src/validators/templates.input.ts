import { z } from 'zod';
import { idField, projectKeyField, titleField } from './common';

export const saveSchema = z.object({
  kind: z.enum(['ISSUE', 'PROJECT', 'TASK', 'LIST']),
  sourceId: idField,
  name: titleField,
});

export const useSchema = z.object({
  projectId: idField.optional(),
  name: titleField.optional(),
  key: projectKeyField.optional(),
});
