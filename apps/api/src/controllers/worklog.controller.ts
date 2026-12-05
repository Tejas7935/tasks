import { Body, Controller, Delete, Get, Inject, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SessionGuard, type AuthRequest } from '../guards/session.guard';
import { WorklogService } from '../services/worklog.service';
import { parse } from '../validators/common';
import { timesheetQueryInput, worklogInput } from '../validators/task.input';

@ApiTags('Worklogs')
@Controller()
@UseGuards(SessionGuard)
export class WorklogController {
  constructor(@Inject(WorklogService) private readonly service: WorklogService) {}

  @Get('tasks/:id/worklogs')
  list(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.service.list(request.actor, id);
  }

  @Post('tasks/:id/worklogs')
  add(@Req() request: AuthRequest, @Param('id') id: string, @Body() body: unknown) {
    return this.service.add(request.actor, id, parse(worklogInput, body));
  }

  @Delete('tasks/:id/worklogs/:worklogId')
  remove(@Req() request: AuthRequest, @Param('id') id: string, @Param('worklogId') worklogId: string) {
    return this.service.remove(request.actor, id, worklogId);
  }

  @Get('timesheet')
  timesheet(@Req() request: AuthRequest, @Query() query: unknown) {
    return this.service.timesheet(request.actor, parse(timesheetQueryInput, query));
  }
}
