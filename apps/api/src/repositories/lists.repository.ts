import type { Transaction } from '../db/database';

export function lockProjectOrder(db: Transaction, id: string) {
  return db.$executeRaw`SELECT pg_advisory_xact_lock(42003, hashtext(${id}))`;
}

export async function nextTaskPosition(db: Transaction, projectId: string) {
  const last = await db.task.aggregate({ where: { projectId }, _max: { position: true } });
  return (last._max.position ?? 0) + 1;
}

export async function taskIdsInOrder(db: Transaction, projectId: string) {
  const rows = await db.task.findMany({
    where: { projectId },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: { id: true },
  });
  return rows.map(row => row.id);
}

export function saveTaskOrder(db: Transaction, projectId: string, ordered: string[]) {
  return db.$executeRaw`
    UPDATE "Task" t SET "position" = ordered.position::integer
    FROM unnest(${ordered}::text[]) WITH ORDINALITY AS ordered(id, position)
    WHERE t."projectId" = ${projectId} AND t.id = ordered.id AND t."position" <> ordered.position`;
}

export async function allocateIssueKey(db: Transaction, projectId: string) {
  const updated = await db.project.update({
    where: { id: projectId },
    data: { nextIssueNumber: { increment: 1 } },
    select: { key: true, nextIssueNumber: true },
  });
  const issueNumber = updated.nextIssueNumber - 1;
  return { issueNumber, issueKey: `${updated.key}-${issueNumber}` };
}

export async function suggestProjectKey(db: Transaction, workspaceId: string, name: string, requested?: string) {
  const cleanWords = name.trim().replace(/[^A-Za-z0-9\s]/g, '').split(/\s+/).filter(Boolean);
  let base = requested?.toUpperCase() || '';
  if (!base) {
    if (cleanWords.length >= 2) base = cleanWords.map(w => w[0]).join('').slice(0, 5).toUpperCase();
    else base = (cleanWords[0] ?? 'PRJ').slice(0, 4).toUpperCase();
  }
  base = base.replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z]/.test(base)) base = 'P' + base;
  if (base.length < 2) base = (base + 'PRJ').slice(0, 3);
  base = base.slice(0, 6);

  const existing = await db.project.findMany({ where: { workspaceId }, select: { key: true } });
  const used = new Set(existing.map(row => row.key));
  if (!used.has(base)) return base;
  for (let i = 2; i < 1000; i++) {
    const suffix = String(i);
    const candidate = base.slice(0, Math.max(1, 6 - suffix.length)) + suffix;
    if (!used.has(candidate)) return candidate;
  }
  return 'P' + Math.random().toString(36).slice(2, 6).toUpperCase();
}
