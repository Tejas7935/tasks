-- StatusCategory enum
CREATE TYPE "StatusCategory" AS ENUM ('TODO', 'IN_PROGRESS', 'DONE');

-- Create Workflow table
CREATE TABLE "Workflow" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "defaultStatusId" TEXT,
    "enforceTransitions" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Workflow_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Workflow_workspaceId_isDefault_idx" ON "Workflow"("workspaceId", "isDefault");

ALTER TABLE "Workflow" ADD CONSTRAINT "Workflow_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Alter WorkflowStatus
ALTER TABLE "WorkflowStatus" ADD COLUMN "workflowId" TEXT;
ALTER TABLE "WorkflowStatus" ADD COLUMN "category" "StatusCategory" NOT NULL DEFAULT 'IN_PROGRESS';

-- Alter Project & Task
ALTER TABLE "Project" ADD COLUMN "workflowId" TEXT;
ALTER TABLE "Project" ADD COLUMN "swimlaneMode" TEXT NOT NULL DEFAULT 'NONE';
ALTER TABLE "Task" ADD COLUMN "resolution" TEXT;
ALTER TABLE "Task" ADD COLUMN "inProgressAt" TIMESTAMP(3);

ALTER TABLE "Project" ADD CONSTRAINT "Project_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "Workflow"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed default Workflow per existing Workspace and link existing statuses cleanly
INSERT INTO "Workflow" ("id", "workspaceId", "name", "description", "isDefault", "defaultStatusId", "enforceTransitions")
SELECT
  'wf_' || w."id",
  w."id",
  'Default Workflow',
  'Workspace-wide default workflow pipeline',
  true,
  w."defaultStatusId",
  false
FROM "Workspace" w;

UPDATE "WorkflowStatus" ws
SET
  "workflowId" = 'wf_' || ws."workspaceId",
  "category" = CASE
    WHEN ws."isComplete" = true THEN 'DONE'::"StatusCategory"
    WHEN ws."nameKey" IN ('backlog', 'to do') THEN 'TODO'::"StatusCategory"
    ELSE 'IN_PROGRESS'::"StatusCategory"
  END;

UPDATE "Task" t
SET "inProgressAt" = COALESCE(t."completedAt", t."createdAt")
FROM "WorkflowStatus" ws
WHERE t."statusId" = ws."id"
  AND ws."category" <> 'TODO'::"StatusCategory";

DROP INDEX IF EXISTS "WorkflowStatus_workspaceId_nameKey_key";
CREATE UNIQUE INDEX "WorkflowStatus_workflowId_nameKey_key" ON "WorkflowStatus"("workflowId", "nameKey");
CREATE INDEX "WorkflowStatus_workflowId_archivedAt_position_idx" ON "WorkflowStatus"("workflowId", "archivedAt", "position");
ALTER TABLE "WorkflowStatus" ADD CONSTRAINT "WorkflowStatus_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "Workflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Create WorkflowTransition table
CREATE TABLE "WorkflowTransition" (
    "id" TEXT NOT NULL,
    "workflowId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "fromStatusId" TEXT NOT NULL,
    "toStatusId" TEXT NOT NULL,
    "allowedRoleKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "requireAssignee" BOOLEAN NOT NULL DEFAULT false,
    "requireDueDate" BOOLEAN NOT NULL DEFAULT false,
    "requireEstimate" BOOLEAN NOT NULL DEFAULT false,
    "requireOpenSubtasksDone" BOOLEAN NOT NULL DEFAULT false,
    "requireBlockersResolved" BOOLEAN NOT NULL DEFAULT false,
    "requireResolution" BOOLEAN NOT NULL DEFAULT false,
    "promptComment" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "WorkflowTransition_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WorkflowTransition_workflowId_fromStatusId_toStatusId_key" ON "WorkflowTransition"("workflowId", "fromStatusId", "toStatusId");
CREATE INDEX "WorkflowTransition_workflowId_fromStatusId_idx" ON "WorkflowTransition"("workflowId", "fromStatusId");

ALTER TABLE "WorkflowTransition" ADD CONSTRAINT "WorkflowTransition_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "Workflow"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkflowTransition" ADD CONSTRAINT "WorkflowTransition_fromStatusId_fkey" FOREIGN KEY ("fromStatusId") REFERENCES "WorkflowStatus"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WorkflowTransition" ADD CONSTRAINT "WorkflowTransition_toStatusId_fkey" FOREIGN KEY ("toStatusId") REFERENCES "WorkflowStatus"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Create BoardColumn table
CREATE TABLE "BoardColumn" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "statusIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "wipLimit" INTEGER,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BoardColumn_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BoardColumn_projectId_position_idx" ON "BoardColumn"("projectId", "position");
ALTER TABLE "BoardColumn" ADD CONSTRAINT "BoardColumn_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Create AutomationRule table
CREATE TABLE "AutomationRule" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT,
    "name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "triggerType" TEXT NOT NULL,
    "triggerStatusId" TEXT,
    "actionType" TEXT NOT NULL,
    "actionConfig" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AutomationRule_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AutomationRule_workspaceId_enabled_idx" ON "AutomationRule"("workspaceId", "enabled");
CREATE INDEX "AutomationRule_projectId_enabled_idx" ON "AutomationRule"("projectId", "enabled");

ALTER TABLE "AutomationRule" ADD CONSTRAINT "AutomationRule_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AutomationRule" ADD CONSTRAINT "AutomationRule_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
