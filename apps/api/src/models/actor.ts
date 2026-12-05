import type { User } from '@prisma/client';

export type Account = Pick<
  User,
  'id' | 'workspaceId' | 'role' | 'name' | 'email' | 'timezone' | 'avatarUrl'
>;
export type Actor = Account & { workspaceId: string };

export const person = { id: true, name: true, email: true, avatarUrl: true } as const;
export const actorFields = { ...person, workspaceId: true, role: true, timezone: true } as const;
