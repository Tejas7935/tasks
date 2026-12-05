import { Controller, Get, Inject, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { RequireWorkspacePermission, WorkspacePermissionGuard } from '../guards/require-owner';
import { SessionGuard, type AuthRequest } from '../guards/session.guard';
import { DashboardService } from '../services/dashboard.service';
import { idField, parse } from '../validators/common';

const dashboardQuery = z.object({
  projectId: idField.optional(),
  days: z.coerce.number().int().min(7).max(30).default(14),
});

@ApiTags('Planning')
@Controller()
@UseGuards(SessionGuard, WorkspacePermissionGuard)
@RequireWorkspacePermission('VIEW_DASHBOARD')
export class DashboardController {
  constructor(@Inject(DashboardService) private readonly service: DashboardService) {}

  @Get('dashboard')
  dashboard(@Req() req: AuthRequest, @Query() raw: unknown) {
    const query = parse(dashboardQuery, raw);
    return this.service.dashboard(req.actor, query.projectId, query.days);
  }
}
