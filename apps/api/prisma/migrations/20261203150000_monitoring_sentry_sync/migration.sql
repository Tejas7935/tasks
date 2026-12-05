-- AlterTable
ALTER TABLE "MonitoringIntegration"
ADD COLUMN "externalOrgSlug" TEXT,
ADD COLUMN "externalProjectSlug" TEXT,
ADD COLUMN "lastSyncedAt" TIMESTAMP(3);
