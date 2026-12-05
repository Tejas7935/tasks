import type { Person } from './workspace';

export type FileEntry = { id: string; fileName: string; mimeType: string; size: number; createdAt: string; uploader: Person; commentId: string | null }
export type Comment = { id: string; body: string; mentions: string[]; createdAt: string; editedAt: string | null; author: Person; files: FileEntry[] }
export type ActivityEntry = { id: string; type: string; createdAt: string; actor: Person | null; details: Record<string, unknown> }
export type Page<T> = { items: T[]; next: number | null }
