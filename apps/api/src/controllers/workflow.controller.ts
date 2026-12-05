import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequireWorkspacePermission, WorkspacePermissionGuard } from '../guards/require-owner';
import { SessionGuard, type AuthRequest } from '../guards/session.guard';
import { WorkflowService } from '../services/workflow.service';
import { parse } from '../validators/common';
import {
  createStatusSchema,
  createWorkflowSchema,
  defaultStatusSchema,
  orderStatusesSchema,
  transitionInputSchema,
  updateStatusSchema,
  updateTransitionSchema,
  updateWorkflowSchema,
} from '../validators/workflow.input';

@ApiTags('Workspace')
@Controller()
@UseGuards(SessionGuard, WorkspacePermissionGuard)
@RequireWorkspacePermission('MANAGE_WORKSPACE')
export class WorkflowController {
  constructor(@Inject(WorkflowService) private readonly service: WorkflowService) {}

  @Post('workflow/statuses')
  createStatus(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.createStatus(request.actor, parse(createStatusSchema, body));
  }

  @Put('workflow/order')
  orderStatuses(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.orderStatuses(request.actor, parse(orderStatusesSchema, body));
  }

  @Put('workflow/default')
  defaultStatus(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.defaultStatus(request.actor, parse(defaultStatusSchema, body));
  }

  @Get('workflow/statuses/:id/impact')
  impact(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.service.impact(request.actor, id);
  }

  @Patch('workflow/statuses/:id')
  updateStatus(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.updateStatus(request.actor, id, parse(updateStatusSchema, body));
  }

  @Post('workflows')
  createWorkflow(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.createWorkflow(request.actor, parse(createWorkflowSchema, body));
  }

  @Patch('workflows/:id')
  updateWorkflow(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.updateWorkflow(request.actor, id, parse(updateWorkflowSchema, body));
  }

  @Delete('workflows/:id')
  deleteWorkflow(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.service.deleteWorkflow(request.actor, id);
  }

  @Post('workflows/:id/transitions')
  createTransition(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.createTransition(request.actor, id, parse(transitionInputSchema, body));
  }

  @Patch('workflows/transitions/:id')
  updateTransition(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.updateTransition(request.actor, id, parse(updateTransitionSchema, body));
  }

  @Delete('workflows/transitions/:id')
  deleteTransition(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.service.deleteTransition(request.actor, id);
  }
}
