import { z } from 'zod';

export const readSchema = z.object({ id: z.string().optional() });
