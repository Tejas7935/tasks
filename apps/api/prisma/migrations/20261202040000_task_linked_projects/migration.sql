-- CreateTable
CREATE TABLE "TaskProjectLink" (
    "taskId" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskProjectLink_pkey" PRIMARY KEY ("taskId","projectId")
);

-- CreateIndex
CREATE INDEX "TaskProjectLink_projectId_idx" ON "TaskProjectLink"("projectId");

-- AddForeignKey
ALTER TABLE "TaskProjectLink" ADD CONSTRAINT "TaskProjectLink_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskProjectLink" ADD CONSTRAINT "TaskProjectLink_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
