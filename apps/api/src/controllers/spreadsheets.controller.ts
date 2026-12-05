import { Body, Controller, Get, Inject, Post, Query, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { RequireWorkspacePermission, WorkspacePermissionGuard } from '../guards/require-owner';
import { SessionGuard, type AuthRequest } from '../guards/session.guard';
import { SpreadsheetsService } from '../services/spreadsheets.service';
import { parse } from '../validators/common';
import { exportSchema, importSchema } from '../validators/spreadsheets.input';

@ApiTags('Library')
@Controller()
@UseGuards(SessionGuard)
export class SpreadsheetsController {
  constructor(@Inject(SpreadsheetsService) private readonly service: SpreadsheetsService) {}

  @Post('imports/preview')
  @UseGuards(WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_WORKSPACE')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024, files: 1 } }))
  preview(@UploadedFile() file?: { originalname: string; buffer: Buffer }) {
    return this.service.preview(file);
  }

  @Post('imports/execute')
  @UseGuards(WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_WORKSPACE')
  import(@Req() req: AuthRequest, @Body() raw: unknown) {
    return this.service.import(req.actor, parse(importSchema, raw));
  }

  @Get('exports')
  async export(@Req() req: AuthRequest, @Query() query: unknown, @Res() res: Response) {
    const result = await this.service.export(req.actor, parse(exportSchema, query));
    res.setHeader('Cache-Control', 'private, no-store');
    res.attachment('tasks.' + result.format);
    if (result.format === 'csv') res.type('csv').send(result.body);
    else res.end(result.body);
  }
}
