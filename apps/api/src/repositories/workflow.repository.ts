import type { Transaction } from '../db/database';
import type { Actor } from '../models/actor';

type StatusChange = { id: string; name: string; isComplete: boolean };

export function lockWorkflow(db: Transaction, shared = false) {
  return shared ? db.$executeRaw`SELECT pg_advisory_xact_lock_shared(42002)` : db.$executeRaw`SELECT pg_advisory_xact_lock(42002)`;
}

export async function migrateStatusTasks(db: Transaction, actor: Actor, status: StatusChange, next: StatusChange) {
  const details = JSON.stringify({ from: status.name, to: next.name, complete: next.isComplete });
  await db.$executeRaw`
    WITH changed AS (
      UPDATE "Task" SET "statusId" = ${next.id}, "completedAt" = CASE WHEN ${next.isComplete} THEN COALESCE("completedAt", NOW()) ELSE NULL END,
      "updatedAt" = NOW(), "version" = "version" + 1 WHERE "workspaceId" = ${actor.workspaceId} AND "statusId" = ${status.id}
      RETURNING "id"
    )
    INSERT INTO "Activity" ("id", "taskId", "actorId", "type", "details")
    SELECT gen_random_uuid()::text, "id", ${actor.id}, 'workflow.updated', ${details}::jsonb FROM changed
    UNION ALL
    SELECT gen_random_uuid()::text, "id", ${actor.id}, 'task.completed', '{}'::jsonb FROM changed WHERE ${next.isComplete && !status.isComplete}`;
}
