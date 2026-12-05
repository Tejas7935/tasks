import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import {
  RequireWorkspacePermission,
  WorkspaceOwnerGuard,
  WorkspacePermissionGuard,
} from '../guards/require-owner';
import { SessionGuard, type AuthRequest } from '../guards/session.guard';
import { WorkspaceService } from '../services/workspace.service';
import { parse } from '../validators/common';
import {
  addMemberSchema,
  createProjectRoleSchema,
  createTeamSchema,
  inviteSchema,
  profileSchema,
  saveFilterSchema,
  setTeamMembersSchema,
  updateMemberRoleSchema,
  updateProjectRoleSchema,
  updateTeamSchema,
  updateWorkspaceBrandingSchema,
  updateWorkspacePermissionsSchema,
} from '../validators/workspace.input';

@Controller()
@UseGuards(SessionGuard)
export class WorkspaceController {
  constructor(@Inject(WorkspaceService) private readonly service: WorkspaceService) {}

  @Get('workspace')
  workspace(@Req() request: AuthRequest) {
    return this.service.workspace(request.actor);
  }

  @Patch('profile')
  profile(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.profile(request.actor, parse(profileSchema, body));
  }

  @Post('profile/avatar')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024, files: 1 } }))
  uploadAvatar(
    @Req() request: AuthRequest,
    @UploadedFile() file?: { mimetype: string; buffer: Buffer; size: number },
  ) {
    return this.service.uploadAvatar(request.actor, file);
  }

  @Delete('profile/avatar')
  removeAvatar(@Req() request: AuthRequest) {
    return this.service.removeAvatar(request.actor);
  }

  @Get('users/:id/avatar')
  async userAvatar(
    @Req() request: AuthRequest,
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const { mimeType, bytes } = await this.service.userAvatar(request.actor, id);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(bytes);
  }

  @Post('invitations')
  @UseGuards(WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_MEMBERS_TEAMS')
  invite(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.invite(request.actor, parse(inviteSchema, body));
  }

  @Get('invitations')
  @UseGuards(WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_MEMBERS_TEAMS')
  invitations(@Req() request: AuthRequest) {
    return this.service.invitations(request.actor);
  }

  @Post('invitations/revoke')
  @UseGuards(WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_MEMBERS_TEAMS')
  revokeInvitation(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.revokeInvitation(request.actor, parse(inviteSchema, body).email);
  }

  @Post('members')
  @UseGuards(WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_MEMBERS_TEAMS')
  addMember(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.addMember(request.actor, parse(addMemberSchema, body));
  }

  @Patch('members/:id/role')
  @UseGuards(WorkspaceOwnerGuard)
  updateMemberRole(
    @Req() request: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.service.updateMemberRole(request.actor, id, parse(updateMemberRoleSchema, body));
  }

  @Patch('workspace/permissions')
  @UseGuards(WorkspaceOwnerGuard)
  updateWorkspacePermissions(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.updateWorkspacePermissions(
      request.actor,
      parse(updateWorkspacePermissionsSchema, body),
    );
  }

  @Patch('workspace/branding')
  @UseGuards(WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_WORKSPACE')
  updateWorkspaceBranding(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.updateBranding(
      request.actor,
      parse(updateWorkspaceBrandingSchema, body),
    );
  }

  @Post('workspace/logo')
  @UseGuards(WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_WORKSPACE')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: 2 * 1024 * 1024, files: 1 } }))
  uploadWorkspaceLogo(
    @Req() request: AuthRequest,
    @UploadedFile() file?: { mimetype: string; buffer: Buffer; size: number },
  ) {
    return this.service.uploadLogo(request.actor, file);
  }

  @Delete('workspace/logo')
  @UseGuards(WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_WORKSPACE')
  removeWorkspaceLogo(@Req() request: AuthRequest) {
    return this.service.removeLogo(request.actor);
  }

  @Post('project-roles')
  @UseGuards(WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_WORKSPACE')
  createProjectRole(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.createProjectRole(request.actor, parse(createProjectRoleSchema, body));
  }

  @Patch('project-roles/:id')
  @UseGuards(WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_WORKSPACE')
  updateProjectRole(
    @Req() request: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.service.updateProjectRole(request.actor, id, parse(updateProjectRoleSchema, body));
  }

  @Delete('project-roles/:id')
  @UseGuards(WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_WORKSPACE')
  deleteProjectRole(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.service.deleteProjectRole(request.actor, id);
  }

  @Post('teams')
  @UseGuards(WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_MEMBERS_TEAMS')
  createTeam(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.createTeam(request.actor, parse(createTeamSchema, body));
  }

  @Patch('teams/:id')
  @UseGuards(WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_MEMBERS_TEAMS')
  updateTeam(
    @Req() request: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.service.updateTeam(request.actor, id, parse(updateTeamSchema, body));
  }

  @Put('teams/:id/members')
  @UseGuards(WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_MEMBERS_TEAMS')
  setTeamMembers(
    @Req() request: AuthRequest,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    return this.service.setTeamMembers(request.actor, id, parse(setTeamMembersSchema, body));
  }

  @Delete('teams/:id')
  @UseGuards(WorkspacePermissionGuard)
  @RequireWorkspacePermission('MANAGE_MEMBERS_TEAMS')
  deleteTeam(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.service.deleteTeam(request.actor, id);
  }

  @Post('filters')
  saveFilter(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.service.saveFilter(request.actor, parse(saveFilterSchema, body));
  }

  @Delete('filters/:id')
  removeFilter(@Req() request: AuthRequest, @Param('id') id: string) {
    return this.service.removeFilter(request.actor, id);
  }
}
