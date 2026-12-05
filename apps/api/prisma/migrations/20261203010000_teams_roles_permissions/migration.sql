-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'ADMIN';

-- AlterTable
ALTER TABLE "Workspace"
  ADD COLUMN "adminPermissions" TEXT[] DEFAULT ARRAY['MANAGE_WORKSPACE', 'MANAGE_MEMBERS_TEAMS', 'VIEW_DASHBOARD', 'CREATE_PROJECTS']::TEXT[],
  ADD COLUMN "memberPermissions" TEXT[] DEFAULT ARRAY['CREATE_PROJECTS']::TEXT[];

ALTER TABLE "Task" ADD COLUMN "teamId" TEXT;
ALTER TABLE "ProjectAccess" ADD COLUMN "roleId" TEXT;

-- CreateTable
CREATE TABLE "ProjectRoleDefinition" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "color" TEXT NOT NULL DEFAULT '#3361ff',
    "permissions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isSystem" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProjectRoleDefinition_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Team" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "color" TEXT NOT NULL DEFAULT '#3361ff',
    "leadId" TEXT,
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TeamMember" (
    "teamId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamMember_pkey" PRIMARY KEY ("teamId","userId")
);

CREATE TABLE "ProjectTeamAccess" (
    "projectId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectTeamAccess_pkey" PRIMARY KEY ("projectId","teamId")
);

CREATE TABLE "KnowledgeBaseTeam" (
    "knowledgeBaseId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "KnowledgeBaseTeam_pkey" PRIMARY KEY ("knowledgeBaseId","teamId")
);

-- CreateIndex
CREATE INDEX "ProjectRoleDefinition_workspaceId_position_idx" ON "ProjectRoleDefinition"("workspaceId", "position");
CREATE UNIQUE INDEX "ProjectRoleDefinition_workspaceId_key_key" ON "ProjectRoleDefinition"("workspaceId", "key");
CREATE INDEX "ProjectAccess_roleId_idx" ON "ProjectAccess"("roleId");
CREATE INDEX "Team_workspaceId_archivedAt_idx" ON "Team"("workspaceId", "archivedAt");
CREATE UNIQUE INDEX "Team_workspaceId_key_key" ON "Team"("workspaceId", "key");
CREATE INDEX "TeamMember_userId_idx" ON "TeamMember"("userId");
CREATE INDEX "ProjectTeamAccess_teamId_idx" ON "ProjectTeamAccess"("teamId");
CREATE INDEX "ProjectTeamAccess_roleId_idx" ON "ProjectTeamAccess"("roleId");
CREATE INDEX "KnowledgeBaseTeam_teamId_idx" ON "KnowledgeBaseTeam"("teamId");
CREATE INDEX "Task_teamId_idx" ON "Task"("teamId");

-- AddForeignKey
ALTER TABLE "ProjectRoleDefinition" ADD CONSTRAINT "ProjectRoleDefinition_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectAccess" ADD CONSTRAINT "ProjectAccess_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "ProjectRoleDefinition"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Team" ADD CONSTRAINT "Team_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Team" ADD CONSTRAINT "Team_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectTeamAccess" ADD CONSTRAINT "ProjectTeamAccess_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectTeamAccess" ADD CONSTRAINT "ProjectTeamAccess_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ProjectTeamAccess" ADD CONSTRAINT "ProjectTeamAccess_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "ProjectRoleDefinition"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KnowledgeBaseTeam" ADD CONSTRAINT "KnowledgeBaseTeam_knowledgeBaseId_fkey" FOREIGN KEY ("knowledgeBaseId") REFERENCES "KnowledgeBase"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "KnowledgeBaseTeam" ADD CONSTRAINT "KnowledgeBaseTeam_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Task" ADD CONSTRAINT "Task_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed default Project Roles for existing workspaces
INSERT INTO "ProjectRoleDefinition" ("id", "workspaceId", "name", "key", "description", "color", "permissions", "isSystem", "position")
SELECT
  w."id" || '_role_admin',
  w."id",
  'Project Lead',
  'ADMIN',
  'Full control over project settings, members, sprints, releases, and issues.',
  '#6868b4',
  ARRAY['BROWSE_PROJECT','CREATE_ISSUES','EDIT_ISSUES','TRANSITION_ISSUES','MANAGE_SPRINTS_RELEASES','MANAGE_MEMBERS','MANAGE_PROJECT']::TEXT[],
  true,
  0
FROM "Workspace" w
ON CONFLICT ("workspaceId", "key") DO NOTHING;

INSERT INTO "ProjectRoleDefinition" ("id", "workspaceId", "name", "key", "description", "color", "permissions", "isSystem", "position")
SELECT
  w."id" || '_role_editor',
  w."id",
  'Developer',
  'EDITOR',
  'Create, edit, transition issues, and manage sprints & releases.',
  '#3361ff',
  ARRAY['BROWSE_PROJECT','CREATE_ISSUES','EDIT_ISSUES','TRANSITION_ISSUES','MANAGE_SPRINTS_RELEASES']::TEXT[],
  true,
  1
FROM "Workspace" w
ON CONFLICT ("workspaceId", "key") DO NOTHING;

INSERT INTO "ProjectRoleDefinition" ("id", "workspaceId", "name", "key", "description", "color", "permissions", "isSystem", "position")
SELECT
  w."id" || '_role_contributor',
  w."id",
  'QA / Contributor',
  'CONTRIBUTOR',
  'Report bugs/issues, log work, comment, and transition workflow statuses.',
  '#db8709',
  ARRAY['BROWSE_PROJECT','CREATE_ISSUES','TRANSITION_ISSUES']::TEXT[],
  true,
  2
FROM "Workspace" w
ON CONFLICT ("workspaceId", "key") DO NOTHING;

INSERT INTO "ProjectRoleDefinition" ("id", "workspaceId", "name", "key", "description", "color", "permissions", "isSystem", "position")
SELECT
  w."id" || '_role_viewer',
  w."id",
  'Viewer',
  'VIEWER',
  'Read-only access to project boards, issues, and comments.',
  '#64748b',
  ARRAY['BROWSE_PROJECT']::TEXT[],
  true,
  3
FROM "Workspace" w
ON CONFLICT ("workspaceId", "key") DO NOTHING;

-- Backfill ProjectAccess.roleId from legacy role enum
UPDATE "ProjectAccess" pa
SET "roleId" = pr."id"
FROM "Project" p
JOIN "ProjectRoleDefinition" pr ON pr."workspaceId" = p."workspaceId"
WHERE pa."projectId" = p."id"
  AND pa."roleId" IS NULL
  AND ((pa."role" = 'EDITOR' AND pr."key" = 'EDITOR') OR (pa."role" = 'VIEWER' AND pr."key" = 'VIEWER'));
