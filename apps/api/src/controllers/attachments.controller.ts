import { Body, Controller, Delete, Get, Inject, Param, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { SessionGuard, type AuthRequest } from '../guards/session.guard';
import { AttachmentsService } from '../services/attachments.service';
import { reserveSchema } from '../validators/attachments.input';
import { parse } from '../validators/common';

@ApiTags('Discussion')
@Controller('tasks/:taskId')
@UseGuards(SessionGuard)
export class AttachmentsController {
  constructor(@Inject(AttachmentsService) private readonly service: AttachmentsService) {}

  @Get('files')
  files(@Req() req: AuthRequest, @Param('taskId') id: string) {
    return this.service.files(req.actor, id);
  }

  @Post('files')
  reserve(@Req() req: AuthRequest, @Param('taskId') id: string, @Body() raw: unknown) {
    return this.service.reserve(req.actor, id, parse(reserveSchema, raw));
  }

  @Post('files/:fileId/finalize')
  finish(@Req() req: AuthRequest, @Param('taskId') id: string, @Param('fileId') fileId: string) {
    return this.service.finish(req.actor, id, fileId);
  }

  @Get('files/:fileId/download')
  async download(@Req() req: AuthRequest, @Param('taskId') id: string, @Param('fileId') fileId: string, @Query('preview') preview: string, @Res() res: Response) {
    const location = await this.service.download(req.actor, id, fileId, preview);
    res.setHeader('Cache-Control', 'private, no-store');
    res.redirect(location);
  }

  @Delete('files/:fileId')
  remove(@Req() req: AuthRequest, @Param('taskId') id: string, @Param('fileId') fileId: string) {
    return this.service.remove(req.actor, id, fileId);
  }
}
