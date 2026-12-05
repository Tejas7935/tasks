import { Module } from '@nestjs/common';
import { DashboardController } from '../controllers/dashboard.controller';
import { NotificationsController } from '../controllers/notifications.controller';
import { ScheduleController } from '../controllers/schedule.controller';
import { Scheduler } from '../jobs/scheduler';
import { DashboardService } from '../services/dashboard.service';
import { NotificationsService } from '../services/notifications.service';
import { ScheduleService } from '../services/schedule.service';
import { AuthModule } from './auth.module';
import { TasksModule } from './tasks.module';

@Module({
  imports: [AuthModule, TasksModule],
  controllers: [ScheduleController, NotificationsController, DashboardController],
  providers: [ScheduleService, NotificationsService, DashboardService, Scheduler],
})
export class PlanningModule {}
