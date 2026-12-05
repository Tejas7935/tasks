import { z } from 'zod';
import { idField } from './common';

const commentInput = z.object({ body: z.string().trim().min(1).max(20000), mentions: z.array(idField).max(30).default([]) });
const pageInput = z.object({ offset: z.coerce.number().int().min(0).default(0) });
export const commentsSchema = pageInput;

export const createCommentSchema = commentInput;

export const editCommentSchema = commentInput;
