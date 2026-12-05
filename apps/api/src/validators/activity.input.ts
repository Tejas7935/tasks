import { z } from 'zod';

const pageInput = z.object({ offset: z.coerce.number().int().min(0).default(0) });
export const timelineSchema = pageInput;
