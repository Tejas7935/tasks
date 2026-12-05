import { Body, Controller, Get, Inject, Put, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SessionGuard, type AuthRequest } from '../guards/session.guard';
import { NotificationsService } from '../services/notifications.service';
import { parse } from '../validators/common';
import { readSchema } from '../validators/notifications.input';

@ApiTags('Planning')
@Controller()
@UseGuards(SessionGuard)
export class NotificationsController {
  constructor(@Inject(NotificationsService) private readonly service: NotificationsService) {}

  @Get('notifications')
  notifications(@Req() req: AuthRequest) {
    return this.service.notifications(req.actor);
  }

  @Put('notifications/read')
  read(@Req() req: AuthRequest, @Body() raw: unknown) {
    return this.service.read(req.actor, parse(readSchema, raw));
  }
}
