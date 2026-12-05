import { Body, Controller, Delete, Inject, Param, Post, Put, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SessionGuard, type AuthRequest } from '../guards/session.guard';
import { ScheduleService } from '../services/schedule.service';
import { parse } from '../validators/common';
import { recurrenceSchema, reminderSchema } from '../validators/schedule.input';

@ApiTags('Planning')
@Controller()
@UseGuards(SessionGuard)
export class ScheduleController {
  constructor(@Inject(ScheduleService) private readonly service: ScheduleService) {}

  @Post('tasks/:id/reminders')
  reminder(@Req() req: AuthRequest, @Param('id') id: string, @Body() raw: unknown) {
    return this.service.reminder(req.actor, id, parse(reminderSchema, raw));
  }

  @Delete('tasks/:id/reminders/:reminderId')
  removeReminder(@Req() req: AuthRequest, @Param('id') id: string, @Param('reminderId') reminderId: string) {
    return this.service.removeReminder(req.actor, id, reminderId);
  }

  @Delete('tasks/:id/recurrence')
  removeRecurrence(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.service.removeRecurrence(req.actor, id);
  }

  @Put('tasks/:id/recurrence')
  recurrence(@Req() req: AuthRequest, @Param('id') id: string, @Body() raw: unknown) {
    return this.service.recurrence(req.actor, id, parse(recurrenceSchema, raw));
  }
}
