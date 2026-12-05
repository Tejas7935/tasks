import { Module } from '@nestjs/common';
import { HealthController } from './controllers/health.controller';
import { DatabaseModule } from './db/database.module';
import { AuthModule } from './modules/auth.module';
import { KnowledgeModule } from './modules/knowledge.module';
import { LibraryModule } from './modules/library.module';
import { PlanningModule } from './modules/planning.module';
import { TasksModule } from './modules/tasks.module';
import { WorkspaceModule } from './modules/workspace.module';

@Module({
  imports: [DatabaseModule, AuthModule, TasksModule, WorkspaceModule, PlanningModule, LibraryModule, KnowledgeModule],
  controllers: [HealthController],
})
export class AppModule {}
