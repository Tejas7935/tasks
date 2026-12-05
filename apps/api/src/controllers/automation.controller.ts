import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequireWorkspacePermission, WorkspacePermissionGuard } from '../guards/require-owner';
import { SessionGuard, type AuthRequest } from '../guards/session.guard';
import { AutomationService } from '../services/automation.service';
import { createAutomationSchema, updateAutomationSchema } from '../validators/automation.input';
import { parse } from '../validators/common';

@ApiTags('Workspace')
@Controller('automations')
@UseGuards(SessionGuard, WorkspacePermissionGuard)
@RequireWorkspacePermission('MANAGE_WORKSPACE')
export class AutomationController {
  constructor(@Inject(AutomationService) private readonly service: AutomationService) {}

  @Get()
  list(@Req() request: AuthRequest) {
    return this.service.list(request.actor);
  }

  @Post()
  create(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.create(request.actor, parse(createAutomationSchema, body));
  }

  @Patch(':id')
  update(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.update(request.actor, id, parse(updateAutomationSchema, body));
  }

  @Delete(':id')
  remove(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.service.remove(request.actor, id);
  }
}
