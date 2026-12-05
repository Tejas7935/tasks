-- CreateTable
CREATE TABLE "MonitoringIntegration" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "provider" TEXT NOT NULL DEFAULT 'SENTRY',
    "name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "webhookSecret" TEXT NOT NULL,
    "apiToken" TEXT,
    "externalBaseUrl" TEXT,
    "autoCreateBugs" BOOLEAN NOT NULL DEFAULT true,
    "autoResolveSync" BOOLEAN NOT NULL DEFAULT true,
    "defaultAssigneeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MonitoringIntegration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MonitoringAlert" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "integrationId" TEXT,
    "taskId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "externalIssueId" TEXT NOT NULL,
    "externalShortId" TEXT,
    "externalUrl" TEXT,
    "environment" TEXT,
    "releaseVersion" TEXT,
    "level" TEXT NOT NULL DEFAULT 'error',
    "culprit" TEXT,
    "stackTrace" TEXT NOT NULL DEFAULT '',
    "occurrenceCount" INTEGER NOT NULL DEFAULT 1,
    "affectedUsers" INTEGER NOT NULL DEFAULT 1,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "externalStatus" TEXT NOT NULL DEFAULT 'UNRESOLVED',
    "lastSyncedAt" TIMESTAMP(3),
    "syncError" TEXT,

    CONSTRAINT "MonitoringAlert_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "MonitoringIntegration_workspaceId_provider_idx" ON "MonitoringIntegration"("workspaceId", "provider");

-- CreateIndex
CREATE INDEX "MonitoringIntegration_projectId_idx" ON "MonitoringIntegration"("projectId");

-- CreateIndex
CREATE INDEX "MonitoringAlert_taskId_idx" ON "MonitoringAlert"("taskId");

-- CreateIndex
CREATE INDEX "MonitoringAlert_integrationId_idx" ON "MonitoringAlert"("integrationId");

-- CreateIndex
CREATE UNIQUE INDEX "MonitoringAlert_workspaceId_provider_externalIssueId_key" ON "MonitoringAlert"("workspaceId", "provider", "externalIssueId");

-- AddForeignKey
ALTER TABLE "MonitoringIntegration" ADD CONSTRAINT "MonitoringIntegration_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonitoringIntegration" ADD CONSTRAINT "MonitoringIntegration_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonitoringAlert" ADD CONSTRAINT "MonitoringAlert_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonitoringAlert" ADD CONSTRAINT "MonitoringAlert_integrationId_fkey" FOREIGN KEY ("integrationId") REFERENCES "MonitoringIntegration"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MonitoringAlert" ADD CONSTRAINT "MonitoringAlert_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;
