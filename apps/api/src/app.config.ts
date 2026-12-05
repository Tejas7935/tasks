import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { DatabaseErrors } from './filters/database-errors.filter';
import { requestPolicy } from './middleware/request-policy';

const operationGroups: Record<string, string> = {
  WorkflowController: 'WorkspaceController',
  ListsController: 'WorkspaceController',
  CommentsController: 'DiscussionController',
  AttachmentsController: 'DiscussionController',
  ActivityController: 'DiscussionController',
  ScheduleController: 'PlanningController',
  NotificationsController: 'PlanningController',
  DashboardController: 'PlanningController',
  TemplatesController: 'LibraryController',
  SpreadsheetsController: 'LibraryController',
};

export function configure(app: INestApplication) {
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new DatabaseErrors());
  app.use(requestPolicy);
  const config = new DocumentBuilder().setTitle('Task Workspace API').setVersion('1.0').addCookieAuth('tasks_session').build();
  const document = SwaggerModule.createDocument(app, config, {
    operationIdFactory: (controller, method) => (operationGroups[controller] ?? controller) + '_' + method,
  });
  SwaggerModule.setup('api/docs', app, document);
}
