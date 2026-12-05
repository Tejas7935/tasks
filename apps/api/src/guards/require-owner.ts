import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Database } from '../db/database';
import type { WorkspacePermission } from '../models/permissions';
import { hasWorkspacePermission } from '../repositories/access.repository';
import type { AuthRequest } from './session.guard';

export const WORKSPACE_PERMISSION_KEY = 'workspace_permission';

export const RequireWorkspacePermission = (permission: WorkspacePermission) =>
  SetMetadata(WORKSPACE_PERMISSION_KEY, permission);

@Injectable()
export class WorkspaceOwnerGuard implements CanActivate {
  canActivate(context: ExecutionContext) {
    const { actor } = context.switchToHttp().getRequest<AuthRequest>();
    if (actor.role !== 'OWNER') throw new ForbiddenException('Workspace owner access is required.');
    return true;
  }
}

@Injectable()
export class WorkspacePermissionGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(Database) private readonly db: Database,
  ) {}

  async canActivate(context: ExecutionContext) {
    const { actor } = context.switchToHttp().getRequest<AuthRequest>();
    if (actor.role === 'OWNER') return true;
    const permission =
      this.reflector.getAllAndOverride<WorkspacePermission>(WORKSPACE_PERMISSION_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) ?? 'MANAGE_WORKSPACE';
    if (!(await hasWorkspacePermission(this.db, actor, permission))) {
      throw new ForbiddenException('You do not have workspace permission for this action.');
    }
    return true;
  }
}
