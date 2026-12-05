import { Module } from '@nestjs/common';
import { ActivityController } from '../controllers/activity.controller';
import { AttachmentsController } from '../controllers/attachments.controller';
import { AutomationController } from '../controllers/automation.controller';
import { CommentsController } from '../controllers/comments.controller';
import { IntegrationsController } from '../controllers/integrations.controller';
import { TasksController } from '../controllers/tasks.controller';
import { WorklogController } from '../controllers/worklog.controller';
import { TasksRepository } from '../repositories/tasks.repository';
import { ActivityService } from '../services/activity.service';
import { AttachmentsService } from '../services/attachments.service';
import { AutomationService } from '../services/automation.service';
import { CommentsService } from '../services/comments.service';
import { MonitoringService } from '../services/monitoring.service';
import { Storage } from '../services/storage.service';
import { TasksService } from '../services/tasks.service';
import { WorklogService } from '../services/worklog.service';
import { AuthModule } from './auth.module';

@Module({
  imports: [AuthModule],
  controllers: [TasksController, CommentsController, AttachmentsController, ActivityController, WorklogController, AutomationController, IntegrationsController],
  providers: [TasksService, TasksRepository, CommentsService, AttachmentsService, ActivityService, WorklogService, AutomationService, MonitoringService, Storage],
  exports: [TasksService, Storage, AutomationService, MonitoringService],
})
export class TasksModule {}
