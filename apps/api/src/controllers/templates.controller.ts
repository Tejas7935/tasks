import { Body, Controller, Delete, Get, Inject, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { RequireWorkspacePermission, WorkspacePermissionGuard } from '../guards/require-owner';
import { SessionGuard, type AuthRequest } from '../guards/session.guard';
import { TemplatesService } from '../services/templates.service';
import { parse } from '../validators/common';
import { saveSchema, useSchema } from '../validators/templates.input';

@ApiTags('Library')
@Controller()
@UseGuards(SessionGuard, WorkspacePermissionGuard)
@RequireWorkspacePermission('MANAGE_WORKSPACE')
export class TemplatesController {
  constructor(@Inject(TemplatesService) private readonly service: TemplatesService) {}

  @Get('templates')
  templates(@Req() req: AuthRequest) {
    return this.service.templates(req.actor);
  }

  @Post('templates')
  save(@Req() req: AuthRequest, @Body() raw: unknown) {
    return this.service.save(req.actor, parse(saveSchema, raw));
  }

  @Post('templates/:id/use')
  use(@Req() req: AuthRequest, @Param('id') id: string, @Body() raw: unknown) {
    return this.service.use(req.actor, id, parse(useSchema, raw));
  }

  @Delete('templates/:id')
  delete(@Req() req: AuthRequest, @Param('id') id: string) {
    return this.service.delete(req.actor, id);
  }
}
