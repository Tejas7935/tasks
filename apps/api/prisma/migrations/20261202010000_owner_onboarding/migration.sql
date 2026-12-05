ALTER TABLE "User" ALTER COLUMN "workspaceId" DROP NOT NULL;

ALTER TABLE "User" ADD CONSTRAINT "User_workspace_or_owner_check"
  CHECK ("workspaceId" IS NOT NULL OR "role" = 'OWNER');
