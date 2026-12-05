import { z } from 'zod';
import { idField, titleField } from './common';

const kbKeyField = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z][A-Z0-9]{1,7}$/, 'Use 2 to 8 letters or numbers starting with a letter.');

export const createKnowledgeBaseInput = z.object({
  name: titleField,
  key: kbKeyField.optional(),
  description: z.string().trim().max(1000).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  projectIds: z.array(idField).max(50).transform(ids => [...new Set(ids)]).optional(),
  teamIds: z.array(idField).max(50).transform(ids => [...new Set(ids)]).optional(),
});

export const updateKnowledgeBaseInput = createKnowledgeBaseInput.partial().extend({
  archived: z.boolean().optional(),
});

export const createArticleInput = z.object({
  knowledgeBaseId: idField,
  parentId: idField.nullable().optional(),
  title: titleField,
  body: z.string().max(100000).default(''),
  tags: z.array(z.string().trim().min(1).max(40)).max(30).transform(v => [...new Set(v)]).default([]),
  draft: z.boolean().default(false),
  linkedTaskIds: z.array(idField).max(50).transform(ids => [...new Set(ids)]).default([]),
});

export const updateArticleInput = z.object({
  version: z.number().int().positive(),
  title: titleField.optional(),
  body: z.string().max(100000).optional(),
  parentId: idField.nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(30).transform(v => [...new Set(v)]).optional(),
  draft: z.boolean().optional(),
  linkedTaskIds: z.array(idField).max(50).transform(ids => [...new Set(ids)]).optional(),
});

export const articleFilterInput = z.object({
  knowledgeBaseId: idField.optional(),
  projectId: idField.optional(),
  teamId: idField.optional(),
  q: z.string().trim().max(200).optional(),
  tag: z.string().trim().max(40).optional(),
  draft: z.enum(['all', 'drafts', 'published']).default('all'),
  scope: z.enum(['active', 'archive']).default('active'),
  offset: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const articleCommentInput = z.object({
  body: z.string().trim().min(1).max(20000),
  mentions: z.array(idField).max(30).default([]),
});

export const archiveArticleInput = z.object({ archived: z.boolean() });

export type CreateKnowledgeBase = z.infer<typeof createKnowledgeBaseInput>;
export type UpdateKnowledgeBase = z.infer<typeof updateKnowledgeBaseInput>;
export type CreateArticle = z.infer<typeof createArticleInput>;
export type UpdateArticle = z.infer<typeof updateArticleInput>;
export type ArticleFilter = z.infer<typeof articleFilterInput>;
