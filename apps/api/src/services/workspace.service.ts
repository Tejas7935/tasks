import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { Database } from '../db/database';
import type { Actor } from '../models/actor';
import { person } from '../models/actor';
import { legacyRoleForPermissions } from '../models/permissions';
import { requireWorkspaceMember } from '../repositories/access.repository';
import { readWorkspace } from '../repositories/workspace.repository';
import { validateUploadedImage } from '../utils/image-validation';
import {
  type addMemberSchema,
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
import { AccountService } from './account.service';

function deriveTeamKey(name: string): string {
  const letters = name.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const base = /^[A-Z]/.test(letters) ? letters.slice(0, 6) : `T${letters.slice(0, 5)}`;
  return base.length >= 2 ? base : `${base}TM`.slice(0, 3);
}

@Injectable()
export class WorkspaceService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(AccountService) private readonly accounts: AccountService,
  ) {}

  async workspace(actor: Actor) {
    return readWorkspace(this.db, actor);
  }

  profile(actor: Actor, body: z.infer<typeof profileSchema>) {
    const data = body;
    return this.db.user.update({
      where: { id: actor.id },
      data,
      select: { ...person, timezone: true, notificationPrefs: true },
    });
  }

  async uploadAvatar(
    actor: Actor,
    file?: { mimetype: string; buffer: Buffer; size: number },
  ) {
    const { mimetype, bytes } = validateUploadedImage(file);
    const avatarUrl = `/api/v1/users/${actor.id}/avatar?v=${Date.now()}`;
    return this.db.user.update({
      where: { id: actor.id },
      data: {
        avatarData: bytes,
        avatarMime: mimetype,
        avatarUrl,
      },
      select: { ...person, timezone: true, notificationPrefs: true },
    });
  }

  async updateBranding(
    actor: Actor,
    body: z.infer<typeof updateWorkspaceBrandingSchema>,
  ) {
    try {
      return await this.db.workspace.update({
        where: { id: actor.workspaceId },
        data: {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.slug !== undefined ? { slug: body.slug } : {}),
          ...(body.publicUrl !== undefined ? { publicUrl: body.publicUrl?.trim() || null } : {}),
          ...(body.brandColor !== undefined ? { brandColor: body.brandColor } : {}),
        },
        select: { id: true, name: true, slug: true, publicUrl: true, brandColor: true, logoUrl: true },
      });
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === 'P2002') {
        throw new ConflictException('This workspace URL slug is already in use.');
      }
      throw err;
    }
  }

  async uploadLogo(
    actor: Actor,
    file?: { mimetype: string; buffer: Buffer; size: number },
  ) {
    const { mimetype, bytes } = validateUploadedImage(file);
    const logoUrl = `/api/v1/auth/branding/logo?v=${Date.now()}`;
    return this.db.workspace.update({
      where: { id: actor.workspaceId },
      data: { logoData: bytes, logoMime: mimetype, logoUrl },
      select: { id: true, name: true, slug: true, publicUrl: true, brandColor: true, logoUrl: true },
    });
  }

  async removeLogo(actor: Actor) {
    return this.db.workspace.update({
      where: { id: actor.workspaceId },
      data: { logoData: null, logoMime: null, logoUrl: null },
      select: { id: true, name: true, slug: true, publicUrl: true, brandColor: true, logoUrl: true },
    });
  }

  async removeAvatar(actor: Actor) {
    return this.db.user.update({
      where: { id: actor.id },
      data: {
        avatarData: null,
        avatarMime: null,
        avatarUrl: null,
      },
      select: { ...person, timezone: true, notificationPrefs: true },
    });
  }

  async userAvatar(actor: Actor, userId: string) {
    const user = await this.db.user.findFirst({
      where: actor.workspaceId
        ? { id: userId, workspaceId: actor.workspaceId }
        : { id: actor.id },
      select: { avatarData: true, avatarMime: true },
    });
    if (!user?.avatarData || !user.avatarMime) {
      throw new NotFoundException('Profile photo not found.');
    }
    return {
      mimeType: user.avatarMime,
      bytes: Buffer.from(user.avatarData),
    };
  }

  invite(actor: Actor, body: z.infer<typeof inviteSchema>) {
    const { email } = body;
    return this.accounts.invite(actor.workspaceId, email);
  }

  invitations(actor: Actor) {
    return this.accounts.listInvitations(actor.workspaceId);
  }

  revokeInvitation(actor: Actor, email: string) {
    return this.accounts.revokeInvitation(actor.workspaceId, email);
  }

  addMember(actor: Actor, body: z.infer<typeof addMemberSchema>) {
    return this.accounts.createMember(actor.workspaceId, body);
  }

  async updateMemberRole(
    actor: Actor,
    userId: string,
    body: z.infer<typeof updateMemberRoleSchema>,
  ) {
    const target = await this.db.user.findFirst({
      where: { id: userId, workspaceId: actor.workspaceId },
      select: { id: true, role: true },
    });
    if (!target) throw new NotFoundException('Workspace member not found.');
    if (target.role === 'OWNER') {
      throw new BadRequestException('Cannot change the Workspace Owner role.');
    }
    return this.db.user.update({
      where: { id: userId },
      data: { role: body.role },
      select: { ...person, role: true },
    });
  }

  async updateWorkspacePermissions(
    actor: Actor,
    body: z.infer<typeof updateWorkspacePermissionsSchema>,
  ) {
    return this.db.workspace.update({
      where: { id: actor.workspaceId },
      data: {
        ...(body.adminPermissions !== undefined ? { adminPermissions: body.adminPermissions } : {}),
        ...(body.memberPermissions !== undefined ? { memberPermissions: body.memberPermissions } : {}),
      },
      select: { id: true, name: true, adminPermissions: true, memberPermissions: true },
    });
  }

  async createProjectRole(actor: Actor, body: z.infer<typeof createProjectRoleSchema>) {
    const permissions = [...new Set(body.permissions)];
    if (!permissions.includes('BROWSE_PROJECT')) permissions.unshift('BROWSE_PROJECT');
    const existingCount = await this.db.projectRoleDefinition.count({
      where: { workspaceId: actor.workspaceId },
    });
    const slug = body.name
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
      .slice(0, 24) || 'ROLE';
    const key = `CUSTOM_${slug}_${Date.now().toString(36).toUpperCase().slice(-4)}`;
    return this.db.projectRoleDefinition.create({
      data: {
        workspaceId: actor.workspaceId,
        key,
        name: body.name,
        description: body.description?.trim() ?? '',
        color: body.color ?? '#3361ff',
        permissions,
        isSystem: false,
        position: existingCount,
      },
    });
  }

  async updateProjectRole(
    actor: Actor,
    id: string,
    body: z.infer<typeof updateProjectRoleSchema>,
  ) {
    const existing = await this.db.projectRoleDefinition.findFirst({
      where: { id, workspaceId: actor.workspaceId },
    });
    if (!existing) throw new NotFoundException('Project role not found.');
    return this.db.$transaction(async tx => {
      let permissions = body.permissions ? [...new Set(body.permissions)] : undefined;
      if (permissions) {
        if (!permissions.includes('BROWSE_PROJECT')) permissions.unshift('BROWSE_PROJECT');
        if (existing.key === 'ADMIN') {
          if (!permissions.includes('MANAGE_PROJECT')) permissions.push('MANAGE_PROJECT');
          if (!permissions.includes('MANAGE_MEMBERS')) permissions.push('MANAGE_MEMBERS');
        }
      }
      const nextLegacyRole = permissions ? legacyRoleForPermissions(permissions) : null;
      const updated = await tx.projectRoleDefinition.update({
        where: { id },
        data: {
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.description !== undefined ? { description: body.description?.trim() ?? '' } : {}),
          ...(body.color !== undefined ? { color: body.color } : {}),
          ...(permissions !== undefined ? { permissions } : {}),
        },
      });
      if (nextLegacyRole !== null) {
        await tx.projectAccess.updateMany({
          where: { roleId: id },
          data: { role: nextLegacyRole },
        });
      }
      return updated;
    });
  }

  async deleteProjectRole(actor: Actor, id: string) {
    const existing = await this.db.projectRoleDefinition.findFirst({
      where: { id, workspaceId: actor.workspaceId },
    });
    if (!existing) throw new NotFoundException('Project role not found.');
    if (existing.isSystem) {
      throw new BadRequestException('Built-in system project roles cannot be deleted.');
    }
    const viewer = await this.db.projectRoleDefinition.findFirst({
      where: { workspaceId: actor.workspaceId, key: 'VIEWER' },
    });
    if (!viewer) throw new BadRequestException('Default Viewer role is missing.');
    return this.db.$transaction(async tx => {
      await tx.projectAccess.updateMany({
        where: { roleId: id },
        data: { roleId: viewer.id, role: legacyRoleForPermissions(viewer.permissions) },
      });
      await tx.projectTeamAccess.updateMany({
        where: { roleId: id },
        data: { roleId: viewer.id },
      });
      await tx.projectRoleDefinition.delete({ where: { id } });
      return { deleted: true };
    });
  }

  async createTeam(actor: Actor, body: z.infer<typeof createTeamSchema>) {
    return this.db.$transaction(async tx => {
      if (body.leadId) await requireWorkspaceMember(tx, actor, body.leadId);
      const uniqueMembers = new Set(body.memberIds ?? []);
      if (body.leadId) uniqueMembers.add(body.leadId);
      for (const userId of uniqueMembers) {
        await requireWorkspaceMember(tx, actor, userId);
      }
      const key = body.key || deriveTeamKey(body.name);
      const existingKey = await tx.team.findFirst({
        where: { workspaceId: actor.workspaceId, key },
        select: { id: true },
      });
      const finalKey = existingKey ? `${key.slice(0, 5)}${Math.floor(10 + Math.random() * 89)}` : key;
      try {
        return await tx.team.create({
          data: {
            workspaceId: actor.workspaceId,
            name: body.name,
            key: finalKey,
            description: body.description?.trim() ?? '',
            color: body.color ?? '#3361ff',
            leadId: body.leadId ?? null,
            members: uniqueMembers.size
              ? { createMany: { data: [...uniqueMembers].map(userId => ({ userId })) } }
              : undefined,
          },
          include: {
            lead: { select: person },
            members: {
              include: { user: { select: { ...person, role: true } } },
              orderBy: { joinedAt: 'asc' },
            },
          },
        });
      } catch (err: unknown) {
        if ((err as { code?: string })?.code === 'P2002') {
          throw new ConflictException('A team with this key already exists.');
        }
        throw err;
      }
    });
  }

  async updateTeam(actor: Actor, id: string, body: z.infer<typeof updateTeamSchema>) {
    return this.db.$transaction(async tx => {
      const existing = await tx.team.findFirst({ where: { id, workspaceId: actor.workspaceId } });
      if (!existing) throw new NotFoundException('Team not found.');
      if (body.leadId) {
        await requireWorkspaceMember(tx, actor, body.leadId);
        await tx.teamMember.upsert({
          where: { teamId_userId: { teamId: id, userId: body.leadId } },
          update: {},
          create: { teamId: id, userId: body.leadId },
        });
      }
      try {
        return await tx.team.update({
          where: { id },
          data: {
            ...(body.name !== undefined ? { name: body.name } : {}),
            ...(body.key !== undefined ? { key: body.key } : {}),
            ...(body.description !== undefined ? { description: body.description?.trim() ?? '' } : {}),
            ...(body.color !== undefined ? { color: body.color } : {}),
            ...(body.leadId !== undefined ? { leadId: body.leadId } : {}),
            ...(body.archived !== undefined ? { archivedAt: body.archived ? new Date() : null } : {}),
          },
          include: {
            lead: { select: person },
            members: {
              include: { user: { select: { ...person, role: true } } },
              orderBy: { joinedAt: 'asc' },
            },
          },
        });
      } catch (err: unknown) {
        if ((err as { code?: string })?.code === 'P2002') {
          throw new ConflictException('A team with this key already exists.');
        }
        throw err;
      }
    });
  }

  async setTeamMembers(actor: Actor, id: string, body: z.infer<typeof setTeamMembersSchema>) {
    return this.db.$transaction(async tx => {
      const team = await tx.team.findFirst({ where: { id, workspaceId: actor.workspaceId } });
      if (!team) throw new NotFoundException('Team not found.');
      const userIds = [...new Set(body.userIds)];
      for (const userId of userIds) {
        await requireWorkspaceMember(tx, actor, userId);
      }
      await tx.teamMember.deleteMany({ where: { teamId: id } });
      if (userIds.length) {
        await tx.teamMember.createMany({
          data: userIds.map(userId => ({ teamId: id, userId })),
        });
      }
      if (team.leadId && !userIds.includes(team.leadId)) {
        await tx.team.update({ where: { id }, data: { leadId: null } });
      }
      return tx.team.findUniqueOrThrow({
        where: { id },
        include: {
          lead: { select: person },
          members: {
            include: { user: { select: { ...person, role: true } } },
            orderBy: { joinedAt: 'asc' },
          },
        },
      });
    });
  }

  async deleteTeam(actor: Actor, id: string) {
    const existing = await this.db.team.findFirst({ where: { id, workspaceId: actor.workspaceId } });
    if (!existing) throw new NotFoundException('Team not found.');
    await this.db.team.delete({ where: { id } });
    return { deleted: true };
  }

  saveFilter(actor: Actor, body: z.infer<typeof saveFilterSchema>) {
    const { name, filters } = body;
    return this.db.savedFilter.create({ data: { name, filters, userId: actor.id } });
  }

  async removeFilter(actor: Actor, id: string) {
    await this.db.savedFilter.deleteMany({ where: { id, userId: actor.id } });
    return { saved: true };
  }
}
