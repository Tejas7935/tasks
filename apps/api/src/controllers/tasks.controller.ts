import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { SessionGuard, type AuthRequest } from '../guards/session.guard';
import { TasksService } from '../services/tasks.service';
import { parse } from '../validators/common';
import { archiveTaskInput, bulkTaskInput, createTaskInput, filterInput, myTasksInput, updateTaskInput, watchTaskInput } from '../validators/task.input';
import { createBugFromAlertSchema } from '../validators/monitoring.input';

@Controller('tasks')
@UseGuards(SessionGuard)
export class TasksController {
  constructor(@Inject(TasksService) private readonly tasks: TasksService) {}

  @Get('my')
  myTasks(@Req() request: AuthRequest, @Query() query: unknown) {
    return this.tasks.myTasks(request.actor, parse(myTasksInput, query));
  }

  @Get('my/stats')
  myStats(@Req() request: AuthRequest) {
    return this.tasks.myStats(request.actor);
  }

  @Get('tags')
  tags(@Req() request: AuthRequest) {
    return this.tasks.tags(request.actor);
  }

  @Get()
  query(@Req() request: AuthRequest, @Query() query: unknown) {
    return this.tasks.query(request.actor, parse(filterInput, query));
  }

  @Post()
  create(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.tasks.createTask(request.actor, parse(createTaskInput, body));
  }

  @Post('from-alert')
  createFromAlert(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.tasks.createBugFromAlert(request.actor, parse(createBugFromAlertSchema, body));
  }

  @Post(':id/monitoring/:alertId/resolve')
  resolveMonitoringAlert(
    @Req() request: AuthRequest,
    @Param('id') id: string,
    @Param('alertId') alertId: string,
  ) {
    return this.tasks.syncMonitoringAlert(request.actor, id, alertId);
  }

  @Post('bulk')
  bulk(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.tasks.bulk(request.actor, parse(bulkTaskInput, body));
  }

  @Get(':id')
  detail(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.tasks.detail(request.actor, id);
  }

  @Patch(':id')
  update(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.tasks.updateTask(request.actor, id, parse(updateTaskInput, body));
  }

  @Delete(':id')
  deleteDraft(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.tasks.deleteDraft(request.actor, id);
  }

  @Put(':id/archive')
  archive(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.tasks.archiveTask(request.actor, id, parse(archiveTaskInput, body).archived);
  }

  @Put(':id/dependencies/:blockerId')
  addDependency(@Req() request: AuthRequest, @Param('id') id: string, @Param('blockerId') blockerId: string) {
    return this.tasks.dependency(request.actor, id, blockerId, true);
  }

  @Delete(':id/dependencies/:blockerId')
  removeDependency(@Req() request: AuthRequest, @Param('id') id: string, @Param('blockerId') blockerId: string) {
    return this.tasks.dependency(request.actor, id, blockerId, false);
  }

  @Put(':id/watch')
  watch(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.tasks.watch(request.actor, id, parse(watchTaskInput, body).watching);
  }
}
