import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Database } from '../db/database';
import { actorFields } from '../models/actor';
import {
  DEFAULT_ADMIN_WORKSPACE_PERMISSIONS,
  DEFAULT_MEMBER_WORKSPACE_PERMISSIONS,
  DEFAULT_PROJECT_ROLES,
} from '../models/permissions';
import { RESERVED_WORKSPACE_SLUGS } from '../validators/auth.input';

function deriveWorkspaceSlug(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 44);
  const candidate = cleaned.length >= 2 ? cleaned : `${cleaned || 'ws'}-site`;
  return RESERVED_WORKSPACE_SLUGS.has(candidate) ? `${candidate}-ws` : candidate;
}

@Injectable()
export class AccountsRepository {
  constructor(@Inject(Database) private readonly db: Database) {}

  findSession(tokenHash: string) {
    return this.db.session.findUnique({ where: { tokenHash }, select: { expiresAt: true, user: { select: actorFields } } });
  }

  saveSession(tokenHash: string, userId: string, expiresAt: Date) {
    return this.db.session.create({ data: { tokenHash, userId, expiresAt } });
  }

  removeSession(tokenHash: string) {
    return this.db.session.deleteMany({ where: { tokenHash } });
  }

  findForLogin(email: string) {
    return this.db.user.findUnique({ where: { email }, select: { ...actorFields, passwordHash: true } });
  }

  async emailInUse(email: string) {
    return !!await this.db.user.findUnique({ where: { email }, select: { id: true } });
  }

  async authStatus() {
    const [workspace, ownerCount] = await Promise.all([
      this.db.workspace.findFirst({ select: { name: true } }),
      this.db.user.count({ where: { role: 'OWNER' } }),
    ]);
    return {
      hasWorkspace: Boolean(workspace),
      workspaceName: workspace?.name ?? null,
      hasOwner: ownerCount > 0,
    };
  }

  async publicBranding() {
    const workspace = await this.db.workspace.findFirst({
      select: { name: true, slug: true, publicUrl: true, brandColor: true, logoUrl: true },
    });
    return workspace ?? { name: null, slug: null, publicUrl: null, brandColor: '#3361ff', logoUrl: null };
  }

  async publicLogo() {
    const workspace = await this.db.workspace.findFirst({
      select: { logoData: true, logoMime: true },
    });
    if (!workspace?.logoData || !workspace.logoMime) {
      throw new NotFoundException('Workspace logo not found.');
    }
    return { mimeType: workspace.logoMime, bytes: Buffer.from(workspace.logoData) };
  }

  async invitationDetails(tokenHash: string) {
    const invite = await this.db.invitation.findUnique({
      where: { tokenHash },
      select: { email: true, expiresAt: true, acceptedAt: true, workspace: { select: { name: true } } },
    });
    if (!invite || invite.acceptedAt || invite.expiresAt <= new Date()) {
      throw new BadRequestException('Invitation is invalid or expired.');
    }
    return { email: invite.email, workspaceName: invite.workspace.name, expiresAt: invite.expiresAt };
  }

  registerAccount(input: { name: string; email: string; timezone?: string }, hash: string) {
    return this.db.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(42000)`;
      if (await tx.user.findUnique({ where: { email: input.email }, select: { id: true } })) {
        throw new ConflictException('An account with this email already exists. Try signing in instead.');
      }
      const [workspace, ownerCount] = await Promise.all([
        tx.workspace.findFirst({ select: { id: true } }),
        tx.user.count({ where: { role: 'OWNER' } }),
      ]);
      if (!workspace && ownerCount > 0) {
        throw new ConflictException('Workspace setup is pending by the administrator.');
      }
      const role = !workspace && ownerCount === 0 ? 'OWNER' : 'MEMBER';
      return tx.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash: hash,
          role,
          workspaceId: workspace?.id ?? null,
          timezone: input.timezone ?? 'UTC',
        },
        select: actorFields,
      });
    });
  }

  createInvitation(workspaceId: string, email: string, tokenHash: string, expiresAt: Date) {
    return this.db.invitation.create({ data: { workspaceId, email, tokenHash, expiresAt } });
  }

  listInvitations(workspaceId: string) {
    return this.db.invitation.findMany({
      where: { workspaceId, acceptedAt: null, expiresAt: { gt: new Date() } },
      select: { email: true, expiresAt: true },
      orderBy: { expiresAt: 'desc' },
    });
  }

  revokeInvitation(workspaceId: string, email: string) {
    return this.db.invitation.deleteMany({
      where: { workspaceId, email: email.toLowerCase(), acceptedAt: null },
    });
  }

  provisionOwner(input: { name: string; email: string }, hash: string) {
    return this.db.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(42000)`;
      if (await tx.workspace.count() || await tx.user.count({ where: { role: 'OWNER' } })) {
        throw new ConflictException('An owner account is already configured.');
      }
      return tx.user.create({ data: { name: input.name, email: input.email, passwordHash: hash, role: 'OWNER' }, select: actorFields });
    });
  }

  createWorkspace(
    userId: string,
    input: {
      name: string;
      slug?: string;
      brandColor?: string;
      timezone?: string;
      projectName?: string;
      projectKey?: string;
      projectColor?: string;
    },
  ) {
    return this.db.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(42000)`;
      const owner = await tx.user.findFirst({ where: { id: userId, role: 'OWNER' }, select: { workspaceId: true } });
      if (!owner) throw new ForbiddenException('Only the owner can create the workspace.');
      if (owner.workspaceId || await tx.workspace.count()) throw new ConflictException('A workspace already exists.');
      const slug = input.slug || deriveWorkspaceSlug(input.name);
      const workspace = await tx.workspace.create({
        data: {
          name: input.name,
          slug,
          brandColor: input.brandColor || '#3361ff',
          adminPermissions: [...DEFAULT_ADMIN_WORKSPACE_PERMISSIONS],
          memberPermissions: [...DEFAULT_MEMBER_WORKSPACE_PERMISSIONS],
        },
      });
      await tx.projectRoleDefinition.createMany({
        data: DEFAULT_PROJECT_ROLES.map(role => ({
          workspaceId: workspace.id,
          key: role.key,
          name: role.name,
          description: role.description,
          color: role.color,
          permissions: role.permissions,
          isSystem: role.isSystem,
          position: role.position,
        })),
      });
      const defaultWorkflow = await tx.workflow.create({
        data: {
          workspaceId: workspace.id,
          name: 'Default Workflow',
          description: 'Workspace-wide default workflow pipeline',
          isDefault: true,
          enforceTransitions: false,
        },
      });
      const defaultStatuses = [
        { name: 'Backlog', nameKey: 'backlog', color: '#727579', position: 0, category: 'TODO' as const, allowedTypes: ['EPIC', 'STORY', 'TASK', 'BUG', 'SUBTASK'] as const },
        { name: 'To Do', nameKey: 'to do', color: '#64748b', position: 1, category: 'TODO' as const, allowedTypes: ['EPIC', 'STORY', 'TASK', 'BUG', 'SUBTASK'] as const },
        { name: 'In Dev', nameKey: 'in dev', color: '#3361ff', position: 2, category: 'IN_PROGRESS' as const, allowedTypes: ['EPIC', 'STORY', 'TASK', 'BUG', 'SUBTASK'] as const },
        { name: 'Dev Done', nameKey: 'dev done', color: '#6868b4', position: 3, category: 'IN_PROGRESS' as const, allowedTypes: ['STORY', 'TASK', 'BUG', 'SUBTASK'] as const },
        { name: 'Ready for QA', nameKey: 'ready for qa', color: '#db8709', position: 4, category: 'IN_PROGRESS' as const, allowedTypes: ['STORY', 'TASK', 'BUG', 'SUBTASK'] as const },
        { name: 'UAT', nameKey: 'uat', color: '#d89f62', position: 5, category: 'IN_PROGRESS' as const, allowedTypes: ['STORY', 'TASK', 'BUG', 'SUBTASK'] as const },
        { name: 'Completed', nameKey: 'completed', color: '#16a34a', position: 6, category: 'DONE' as const, isComplete: true, allowedTypes: ['EPIC', 'STORY', 'TASK', 'BUG', 'SUBTASK'] as const },
      ];
      const statuses = await Promise.all(
        defaultStatuses.map(status => tx.workflowStatus.create({
          data: {
            name: status.name,
            nameKey: status.nameKey,
            color: status.color,
            position: status.position,
            category: status.category,
            isComplete: status.isComplete ?? false,
            allowedTypes: [...status.allowedTypes],
            workspaceId: workspace.id,
            workflowId: defaultWorkflow.id,
          },
        })),
      );
      const firstProject = await tx.project.create({
        data: {
          workspaceId: workspace.id,
          name: input.projectName?.trim() || 'General',
          key: input.projectKey?.trim().toUpperCase() || 'GEN',
          description: 'Default workspace project for issues',
          color: input.projectColor || '#3361ff',
          position: 0,
        },
      });
      await tx.workflow.update({ where: { id: defaultWorkflow.id }, data: { defaultStatusId: statuses[0]!.id } });
      await tx.workspace.update({ where: { id: workspace.id }, data: { defaultStatusId: statuses[0]!.id } });
      await tx.user.update({ where: { id: userId }, data: { workspaceId: workspace.id, timezone: input.timezone } });
      return {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
        brandColor: workspace.brandColor,
        projectId: firstProject.id,
        projectKey: firstProject.key,
      };
    });
  }

  acceptInvitation(tokenHash: string, input: { name: string; timezone?: string }, hash: string) {
    return this.db.$transaction(async tx => {
      const invite = await tx.invitation.findUnique({ where: { tokenHash } });
      if (!invite) throw new BadRequestException('Invitation is invalid or expired.');
      const claimed = await tx.invitation.updateMany({ where: { tokenHash, acceptedAt: null, expiresAt: { gt: new Date() } }, data: { acceptedAt: new Date() } });
      if (!claimed.count) throw new BadRequestException('Invitation is invalid or expired.');
      return tx.user.create({ data: { email: invite.email, name: input.name, workspaceId: invite.workspaceId, passwordHash: hash, timezone: input.timezone }, select: actorFields });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted });
  }

  createMember(workspaceId: string, input: { name: string; email: string; timezone?: string }, hash: string) {
    return this.db.user.create({
      data: { name: input.name, email: input.email, workspaceId, passwordHash: hash, role: 'MEMBER', timezone: input.timezone ?? 'UTC' },
      select: actorFields,
    });
  }
}
