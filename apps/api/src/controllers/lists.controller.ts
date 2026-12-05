import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SessionGuard, type AuthRequest } from '../guards/session.guard';
import { ListsService } from '../services/lists.service';
import { parse } from '../validators/common';
import {
  completeSprintSchema,
  createListSchema,
  createReleaseSchema,
  createSprintSchema,
  reorderTasksSchema,
  setBoardColumnsSchema,
  setProjectWorkflowSchema,
  shareSchema,
  shareTeamSchema,
  updateListSchema,
  updateReleaseSchema,
  updateSprintSchema,
} from '../validators/lists.input';

@ApiTags('Workspace')
@Controller('projects')
@UseGuards(SessionGuard)
export class ListsController {
  constructor(@Inject(ListsService) private readonly service: ListsService) {}

  @Post()
  createProject(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.createList(request.actor, parse(createListSchema, body));
  }

  @Patch(':id')
  updateProject(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.updateList(request.actor, id, parse(updateListSchema, body));
  }

  @Put(':id/access/:userId')
  share(@Req() request: AuthRequest, @Param('id') id: string, @Param('userId') userId: string, @Body() body: unknown) {
    return this.service.share(request.actor, id, userId, parse(shareSchema, body));
  }

  @Put(':id/team-access/:teamId')
  shareTeam(@Req() request: AuthRequest, @Param('id') id: string, @Param('teamId') teamId: string, @Body() body: unknown) {
    return this.service.shareTeam(request.actor, id, teamId, parse(shareTeamSchema, body));
  }

  @Put(':id/workflow')
  setWorkflow(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.setWorkflow(request.actor, id, parse(setProjectWorkflowSchema, body));
  }

  @Put(':id/board-columns')
  setBoardColumns(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.setBoardColumns(request.actor, id, parse(setBoardColumnsSchema, body));
  }

  @Put(':id/task-order')
  reorderTasks(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.reorderTasks(request.actor, id, parse(reorderTasksSchema, body));
  }

  @Get(':id/sprints')
  listSprints(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.service.listSprints(request.actor, id);
  }

  @Post(':id/sprints')
  createSprint(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.createSprint(request.actor, id, parse(createSprintSchema, body));
  }

  @Patch(':id/sprints/:sprintId')
  updateSprint(@Req() request: AuthRequest, @Param('id') id: string, @Param('sprintId') sprintId: string, @Body() body: unknown) {
    return this.service.updateSprint(request.actor, id, sprintId, parse(updateSprintSchema, body));
  }

  @Post(':id/sprints/:sprintId/complete')
  completeSprint(@Req() request: AuthRequest, @Param('id') id: string, @Param('sprintId') sprintId: string, @Body() body: unknown) {
    return this.service.completeSprint(request.actor, id, sprintId, parse(completeSprintSchema, body ?? {}));
  }

  @Delete(':id/sprints/:sprintId')
  deleteSprint(@Req() request: AuthRequest, @Param('id') id: string, @Param('sprintId') sprintId: string) {
    return this.service.deleteSprint(request.actor, id, sprintId);
  }

  @Get(':id/releases')
  listReleases(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.service.listReleases(request.actor, id);
  }

  @Post(':id/releases')
  createRelease(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.createRelease(request.actor, id, parse(createReleaseSchema, body));
  }

  @Patch(':id/releases/:releaseId')
  updateRelease(@Req() request: AuthRequest, @Param('id') id: string, @Param('releaseId') releaseId: string, @Body() body: unknown) {
    return this.service.updateRelease(request.actor, id, releaseId, parse(updateReleaseSchema, body));
  }

  @Delete(':id/releases/:releaseId')
  deleteRelease(@Req() request: AuthRequest, @Param('id') id: string, @Param('releaseId') releaseId: string) {
    return this.service.deleteRelease(request.actor, id, releaseId);
  }
}
