import { Module } from '@nestjs/common';
import { ListsController } from '../controllers/lists.controller';
import { WorkflowController } from '../controllers/workflow.controller';
import { WorkspaceController } from '../controllers/workspace.controller';
import { ListsService } from '../services/lists.service';
import { WorkflowService } from '../services/workflow.service';
import { WorkspaceService } from '../services/workspace.service';
import { AuthModule } from './auth.module';

@Module({
  imports: [AuthModule],
  controllers: [WorkspaceController, WorkflowController, ListsController],
  providers: [WorkspaceService, WorkflowService, ListsService],
})
export class WorkspaceModule {}
