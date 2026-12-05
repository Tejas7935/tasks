import { Controller, Get, Inject, Param, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SessionGuard, type AuthRequest } from '../guards/session.guard';
import { ActivityService } from '../services/activity.service';
import { timelineSchema } from '../validators/activity.input';
import { parse } from '../validators/common';

@ApiTags('Discussion')
@Controller('tasks/:taskId')
@UseGuards(SessionGuard)
export class ActivityController {
  constructor(@Inject(ActivityService) private readonly service: ActivityService) {}

  @Get('activity')
  timeline(@Req() req: AuthRequest, @Param('taskId') id: string, @Query() raw: unknown) {
    return this.service.timeline(req.actor, id, parse(timelineSchema, raw));
  }
}
