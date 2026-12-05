import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequireWorkspacePermission, WorkspacePermissionGuard } from '../guards/require-owner';
import { SessionGuard, type AuthRequest } from '../guards/session.guard';
import { MonitoringService } from '../services/monitoring.service';
import { TasksService } from '../services/tasks.service';
import { parse } from '../validators/common';
import {
  createMonitoringIntegrationSchema,
  syncSentrySchema,
  updateMonitoringIntegrationSchema,
} from '../validators/monitoring.input';

@ApiTags('Integrations')
@Controller()
export class IntegrationsController {
  constructor(
    @Inject(MonitoringService) private readonly monitoring: MonitoringService,
    @Inject(TasksService) private readonly tasks: TasksService,
  ) {}

  @Get('integrations/monitoring')
  @UseGuards(SessionGuard, WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_WORKSPACE')
  listMonitoring(@Req() request: AuthRequest) {
    return this.monitoring.list(request.actor);
  }

  @Post('integrations/monitoring')
  @UseGuards(SessionGuard, WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_WORKSPACE')
  createMonitoring(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.monitoring.create(request.actor, parse(createMonitoringIntegrationSchema, body));
  }

  @Patch('integrations/monitoring/:id')
  @UseGuards(SessionGuard, WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_WORKSPACE')
  updateMonitoring(
    @Req() request: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.monitoring.update(request.actor, id, parse(updateMonitoringIntegrationSchema, body));
  }

  @Delete('integrations/monitoring/:id')
  @UseGuards(SessionGuard, WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_WORKSPACE')
  deleteMonitoring(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.monitoring.remove(request.actor, id);
  }

  @Post('integrations/monitoring/:id/test')
  @HttpCode(200)
  @UseGuards(SessionGuard, WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_WORKSPACE')
  testMonitoring(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.tasks.testMonitoringIntegration(request.actor, id);
  }

  @Get('integrations/monitoring/:id/sentry-projects')
  @UseGuards(SessionGuard, WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_WORKSPACE')
  listSentryProjects(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.monitoring.listSentryProjects(request.actor, id);
  }

  @Post('integrations/monitoring/:id/sync')
  @HttpCode(200)
  @UseGuards(SessionGuard, WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_WORKSPACE')
  syncMonitoring(
    @Req() request: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.tasks.syncSentryIntegration(request.actor, id, parse(syncSentrySchema, body ?? {}));
  }

  @Post('webhooks/monitoring/:id/:secret')
  @HttpCode(200)
  receiveMonitoringWebhook(
    @Param('id') id: string,
    @Param('secret') secret: string,
    @Body() body: unknown,
  ) {
    const payload = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
    return this.tasks.ingestMonitoringWebhook(id, secret, payload);
  }
}
