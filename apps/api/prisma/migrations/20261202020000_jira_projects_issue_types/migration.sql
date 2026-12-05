-- CreateEnum
CREATE TYPE "IssueType" AS ENUM ('EPIC', 'STORY', 'TASK', 'BUG', 'SUBTASK');

-- Rename Enum and Tables from NamedList -> Project
ALTER TYPE "ListRole" RENAME TO "ProjectRole";
ALTER TABLE "NamedList" RENAME TO "Project";
ALTER TABLE "ListAccess" RENAME TO "ProjectAccess";
ALTER TABLE "ProjectAccess" RENAME COLUMN "listId" TO "projectId";

-- Add key & issue counter onto Project
ALTER TABLE "Project" ADD COLUMN "key" TEXT;
ALTER TABLE "Project" ADD COLUMN "nextIssueNumber" INTEGER NOT NULL DEFAULT 1;

WITH ranked AS (
  SELECT id, "workspaceId",
    COALESCE(NULLIF(UPPER(LEFT(REGEXP_REPLACE(name, '[^A-Za-z0-9]', '', 'g'), 4)), ''), 'PRJ') AS base_key,
    ROW_NUMBER() OVER (
      PARTITION BY "workspaceId", COALESCE(NULLIF(UPPER(LEFT(REGEXP_REPLACE(name, '[^A-Za-z0-9]', '', 'g'), 4)), ''), 'PRJ')
      ORDER BY position ASC, id ASC
    ) AS rn
  FROM "Project"
)
UPDATE "Project" p
SET "key" = CASE WHEN r.rn = 1 THEN r.base_key ELSE LEFT(r.base_key, 4) || r.rn::text END
FROM ranked r
WHERE p.id = r.id;

WITH dups AS (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY "workspaceId", "key" ORDER BY position ASC, id ASC) AS rn
  FROM "Project"
)
UPDATE "Project" p
SET "key" = LEFT(p."key", 3) || d.rn::text
FROM dups d
WHERE p.id = d.id AND d.rn > 1;

ALTER TABLE "Project" ALTER COLUMN "key" SET NOT NULL;
CREATE UNIQUE INDEX "Project_workspaceId_key_key" ON "Project"("workspaceId", "key");

-- Per-IssueType workflow statuses
ALTER TABLE "WorkflowStatus"
  ADD COLUMN "allowedTypes" "IssueType"[] NOT NULL DEFAULT ARRAY['EPIC', 'STORY', 'TASK', 'BUG', 'SUBTASK']::"IssueType"[];

UPDATE "WorkflowStatus"
SET "allowedTypes" = ARRAY['STORY', 'TASK', 'BUG', 'SUBTASK']::"IssueType"[]
WHERE "nameKey" IN ('dev done', 'ready for qa', 'uat');

-- Ensure every workspace with tasks has at least one fallback Project
INSERT INTO "Project" ("id", "workspaceId", "name", "description", "color", "position", "pinned", "key", "nextIssueNumber")
SELECT
  'prj_' || SUBSTR(MD5(w.id || 'general'), 1, 20),
  w.id,
  'General',
  'Default project for workspace issues',
  '#3361ff',
  0,
  false,
  CASE WHEN EXISTS (SELECT 1 FROM "Project" p2 WHERE p2."workspaceId" = w.id AND p2."key" = 'GEN')
    THEN 'GEN' || SUBSTR(UPPER(MD5(w.id)), 1, 2)
    ELSE 'GEN'
  END,
  1
FROM "Workspace" w
WHERE EXISTS (SELECT 1 FROM "Task" t WHERE t."workspaceId" = w.id)
  AND NOT EXISTS (SELECT 1 FROM "Project" p WHERE p."workspaceId" = w.id);

-- Add Jira Issue columns onto Task
ALTER TABLE "Task"
  ADD COLUMN "projectId" TEXT,
  ADD COLUMN "issueNumber" INTEGER,
  ADD COLUMN "issueKey" TEXT,
  ADD COLUMN "issueType" "IssueType" NOT NULL DEFAULT 'TASK',
  ADD COLUMN "epicId" TEXT,
  ADD COLUMN "position" INTEGER NOT NULL DEFAULT 0;

UPDATE "Task" SET "issueType" = 'SUBTASK' WHERE "parentId" IS NOT NULL;

WITH first_membership AS (
  SELECT DISTINCT ON (tm."taskId") tm."taskId", tm."listId", tm."position"
  FROM "TaskMembership" tm
  ORDER BY tm."taskId", tm."position" ASC, tm."listId" ASC
)
UPDATE "Task" t
SET "projectId" = fm."listId",
    "position" = fm."position"
FROM first_membership fm
WHERE t.id = fm."taskId";

UPDATE "Task" t
SET "projectId" = (
  SELECT p.id FROM "Project" p
  WHERE p."workspaceId" = t."workspaceId"
  ORDER BY p."archivedAt" NULLS FIRST, p."position" ASC, p."id" ASC
  LIMIT 1
)
WHERE t."projectId" IS NULL;

WITH numbered AS (
  SELECT t.id, t."projectId", p."key",
    ROW_NUMBER() OVER (PARTITION BY t."projectId" ORDER BY t."createdAt" ASC, t.id ASC) AS seq
  FROM "Task" t
  JOIN "Project" p ON p.id = t."projectId"
)
UPDATE "Task" t
SET "issueNumber" = n.seq,
    "issueKey" = n."key" || '-' || n.seq::text
FROM numbered n
WHERE t.id = n.id;

UPDATE "Project" p
SET "nextIssueNumber" = COALESCE((SELECT MAX(t."issueNumber") + 1 FROM "Task" t WHERE t."projectId" = p.id), 1);

ALTER TABLE "Task"
  ALTER COLUMN "projectId" SET NOT NULL,
  ALTER COLUMN "issueNumber" SET NOT NULL,
  ALTER COLUMN "issueKey" SET NOT NULL;

ALTER TABLE "Task"
  ADD CONSTRAINT "Task_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "Task_epicId_fkey" FOREIGN KEY ("epicId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE UNIQUE INDEX "Task_workspaceId_issueKey_key" ON "Task"("workspaceId", "issueKey");
CREATE INDEX "Task_projectId_archivedAt_position_idx" ON "Task"("projectId", "archivedAt", "position");
CREATE INDEX "Task_epicId_idx" ON "Task"("epicId");

DROP TABLE "TaskMembership";
