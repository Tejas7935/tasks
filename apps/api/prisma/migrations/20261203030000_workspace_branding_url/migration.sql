ALTER TABLE "Workspace" ADD COLUMN "slug" TEXT;
ALTER TABLE "Workspace" ADD COLUMN "publicUrl" TEXT;
ALTER TABLE "Workspace" ADD COLUMN "brandColor" TEXT NOT NULL DEFAULT '#3361ff';
ALTER TABLE "Workspace" ADD COLUMN "logoUrl" TEXT;
ALTER TABLE "Workspace" ADD COLUMN "logoMime" TEXT;
ALTER TABLE "Workspace" ADD COLUMN "logoData" BYTEA;

UPDATE "Workspace"
SET "slug" = COALESCE(
  NULLIF(
    REGEXP_REPLACE(
      TRIM(BOTH '-' FROM LOWER(REGEXP_REPLACE("name", '[^a-zA-Z0-9]+', '-', 'g'))),
      '^(api|w|browse|projects|knowledge|teams|settings|dashboard|templates|login|signup)$',
      'workspace'
    ),
    ''
  ),
  'workspace'
) || '-' || SUBSTRING("id" FROM 1 FOR 4)
WHERE "slug" IS NULL;

CREATE UNIQUE INDEX "Workspace_slug_key" ON "Workspace"("slug");
