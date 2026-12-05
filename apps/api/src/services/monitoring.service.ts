import { randomBytes, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Priority } from '@prisma/client';
import { z } from 'zod';
import { Database, type Transaction } from '../db/database';
import type { Actor } from '../models/actor';
import { requireProject, requireWorkspaceMember } from '../repositories/access.repository';
import { activity } from '../repositories/activity.repository';
import type {
  createMonitoringIntegrationSchema,
  syncSentrySchema,
  updateMonitoringIntegrationSchema,
} from '../validators/monitoring.input';

function sentryApiOrigin(baseUrl?: string | null): string {
  if (!baseUrl) return 'https://sentry.io';
  try {
    return new URL(baseUrl).origin;
  } catch {
    return 'https://sentry.io';
  }
}

function inferSubdomainOrg(baseUrl?: string | null): string | null {
  if (!baseUrl) return null;
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    if (host.endsWith('.sentry.io')) {
      const sub = host.slice(0, -'.sentry.io'.length);
      if (sub && !['www', 'us', 'de', 'eu', 'app', 'docs'].includes(sub)) {
        return sub;
      }
    }
  } catch {
    return null;
  }
  return null;
}

export type ParsedAlert = {
  provider: 'SENTRY' | 'DATADOG' | 'LOGROCKET';
  externalIssueId: string;
  externalShortId: string | null;
  title: string;
  level: 'fatal' | 'error' | 'warning' | 'info';
  environment: string | null;
  releaseVersion: string | null;
  culprit: string | null;
  stackTrace: string;
  occurrenceCount: number;
  affectedUsers: number;
  externalUrl: string | null;
};

function str(val: unknown): string {
  return typeof val === 'string' ? val.trim() : '';
}

function posInt(val: unknown, fallback = 1): number {
  const num = Number(val);
  return Number.isFinite(num) && num >= 1 ? Math.round(num) : fallback;
}

function extractSentryFrames(event: Record<string, unknown>): string {
  const exc = event.exception as { values?: unknown[] } | undefined;
  const values = Array.isArray(exc?.values)
    ? exc.values
    : Array.isArray(event.exception)
      ? (event.exception as unknown[])
      : [];
  const lines: string[] = [];
  for (const item of values) {
    if (!item || typeof item !== 'object') continue;
    const entry = item as Record<string, unknown>;
    const header = [str(entry.type), str(entry.value)].filter(Boolean).join(': ');
    if (header) lines.push(header);
    const st = entry.stacktrace as { frames?: unknown[] } | undefined;
    const frames = Array.isArray(st?.frames) ? st.frames : [];
    for (const f of [...frames].reverse().slice(0, 30)) {
      if (!f || typeof f !== 'object') continue;
      const frame = f as Record<string, unknown>;
      const fn = str(frame.function) || '<anonymous>';
      const file = str(frame.filename) || str(frame.abs_path) || str(frame.module) || '?';
      const lineNo = frame.lineno ? `:${frame.lineno}` : '';
      const colNo = frame.colno ? `:${frame.colno}` : '';
      lines.push(`  at ${fn} (${file}${lineNo}${colNo})`);
    }
  }
  return lines.join('\n');
}

function normalizeLevel(raw: string): ParsedAlert['level'] {
  const lower = raw.toLowerCase();
  if (lower.includes('fatal') || lower.includes('crit') || lower === 'p1') return 'fatal';
  if (lower.includes('warn')) return 'warning';
  if (lower.includes('info')) return 'info';
  return 'error';
}

export function sanitizeIntegration<T extends { apiToken: string | null }>(row: T) {
  const { apiToken, ...rest } = row;
  return {
    ...rest,
    hasApiToken: Boolean(apiToken),
  };
}

@Injectable()
export class MonitoringService {
  constructor(@Inject(Database) private readonly db: Database) {}

  async list(actor: Actor) {
    const rows = await this.db.monitoringIntegration.findMany({
      where: { workspaceId: actor.workspaceId },
      orderBy: [{ createdAt: 'desc' }],
      include: {
        project: { select: { id: true, name: true, key: true, color: true } },
        _count: { select: { alerts: true } },
      },
    });
    return rows.map(sanitizeIntegration);
  }

  async create(actor: Actor, input: z.infer<typeof createMonitoringIntegrationSchema>) {
    await requireProject(this.db, actor, input.projectId, 'MANAGE_PROJECT');
    if (input.defaultAssigneeId) {
      await requireWorkspaceMember(this.db, actor, input.defaultAssigneeId);
    }
    const resolvedOrigin = input.externalBaseUrl?.trim() ? sentryApiOrigin(input.externalBaseUrl) : null;
    const resolvedOrgSlug =
      input.externalOrgSlug?.trim() ||
      (input.provider === 'SENTRY' ? inferSubdomainOrg(input.externalBaseUrl) : null) ||
      null;
    const created = await this.db.monitoringIntegration.create({
      data: {
        workspaceId: actor.workspaceId,
        projectId: input.projectId,
        provider: input.provider,
        name: input.name,
        enabled: input.enabled,
        webhookSecret: randomBytes(24).toString('hex'),
        apiToken: input.apiToken?.trim() || null,
        externalBaseUrl: resolvedOrigin,
        externalOrgSlug: resolvedOrgSlug,
        externalProjectSlug: input.externalProjectSlug?.trim() || null,
        autoCreateBugs: input.autoCreateBugs,
        autoResolveSync: input.autoResolveSync,
        defaultAssigneeId: input.defaultAssigneeId ?? null,
      },
      include: {
        project: { select: { id: true, name: true, key: true, color: true } },
        _count: { select: { alerts: true } },
      },
    });
    return sanitizeIntegration(created);
  }

  async update(actor: Actor, id: string, input: z.infer<typeof updateMonitoringIntegrationSchema>) {
    const existing = await this.db.monitoringIntegration.findFirst({
      where: { id, workspaceId: actor.workspaceId },
    });
    if (!existing) throw new NotFoundException('Monitoring integration not found.');
    if (input.projectId) {
      await requireProject(this.db, actor, input.projectId, 'MANAGE_PROJECT');
    }
    if (input.defaultAssigneeId) {
      await requireWorkspaceMember(this.db, actor, input.defaultAssigneeId);
    }
    const updated = await this.db.monitoringIntegration.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.projectId !== undefined ? { projectId: input.projectId } : {}),
        ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
        ...(input.apiToken !== undefined ? { apiToken: input.apiToken?.trim() || null } : {}),
        ...(input.externalBaseUrl !== undefined
          ? { externalBaseUrl: input.externalBaseUrl?.trim() ? sentryApiOrigin(input.externalBaseUrl) : null }
          : {}),
        ...(input.externalOrgSlug !== undefined
          ? { externalOrgSlug: input.externalOrgSlug?.trim() || null }
          : {}),
        ...(input.externalProjectSlug !== undefined
          ? { externalProjectSlug: input.externalProjectSlug?.trim() || null }
          : {}),
        ...(input.autoCreateBugs !== undefined ? { autoCreateBugs: input.autoCreateBugs } : {}),
        ...(input.autoResolveSync !== undefined ? { autoResolveSync: input.autoResolveSync } : {}),
        ...(input.defaultAssigneeId !== undefined ? { defaultAssigneeId: input.defaultAssigneeId } : {}),
        ...(input.rotateSecret ? { webhookSecret: randomBytes(24).toString('hex') } : {}),
      },
      include: {
        project: { select: { id: true, name: true, key: true, color: true } },
        _count: { select: { alerts: true } },
      },
    });
    return sanitizeIntegration(updated);
  }

  async remove(actor: Actor, id: string) {
    const existing = await this.db.monitoringIntegration.findFirst({
      where: { id, workspaceId: actor.workspaceId },
    });
    if (!existing) throw new NotFoundException('Monitoring integration not found.');
    await this.db.monitoringIntegration.delete({ where: { id } });
    return { deleted: true };
  }

  async verifyWebhook(integrationId: string, secret: string) {
    const integration = await this.db.monitoringIntegration.findUnique({
      where: { id: integrationId },
      include: {
        project: { select: { id: true, name: true, key: true, archivedAt: true } },
      },
    });
    if (!integration) throw new NotFoundException('Integration unavailable.');
    if (!integration.enabled) throw new BadRequestException('Integration is currently paused.');
    if (integration.project.archivedAt) {
      throw new BadRequestException('Target project is archived.');
    }

    const a = Buffer.from(secret);
    const b = Buffer.from(integration.webhookSecret);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw new UnauthorizedException('Invalid monitoring webhook secret.');
    }

    const systemUser = await this.db.user.findFirst({
      where: {
        workspaceId: integration.workspaceId,
        ...(integration.defaultAssigneeId ? { id: integration.defaultAssigneeId } : {}),
      },
      orderBy: [{ role: 'asc' }, { id: 'asc' }],
    });
    const fallbackOwner =
      systemUser ??
      (await this.db.user.findFirst({
        where: { workspaceId: integration.workspaceId, role: 'OWNER' },
        orderBy: { id: 'asc' },
      }));
    if (!fallbackOwner) throw new BadRequestException('Workspace has no active users.');

    const actor: Actor = {
      id: fallbackOwner.id,
      workspaceId: integration.workspaceId,
      email: fallbackOwner.email,
      name: fallbackOwner.name,
      role: fallbackOwner.role,
      timezone: fallbackOwner.timezone,
      avatarUrl: fallbackOwner.avatarUrl,
    };

    return { integration, actor };
  }

  parseWebhookPayload(
    providerRaw: string,
    payload: Record<string, unknown>,
    baseUrl?: string | null,
  ): ParsedAlert {
    const provider =
      providerRaw === 'DATADOG' || providerRaw === 'LOGROCKET' ? providerRaw : 'SENTRY';

    const dataObj =
      payload.data && typeof payload.data === 'object' ? (payload.data as Record<string, unknown>) : {};
    const issue =
      (dataObj.issue && typeof dataObj.issue === 'object' ? (dataObj.issue as Record<string, unknown>) : null) ??
      (payload.issue && typeof payload.issue === 'object' ? (payload.issue as Record<string, unknown>) : null) ??
      {};
    const event =
      (dataObj.event && typeof dataObj.event === 'object' ? (dataObj.event as Record<string, unknown>) : null) ??
      (payload.event && typeof payload.event === 'object' ? (payload.event as Record<string, unknown>) : null) ??
      {};

    const tagsArray = Array.isArray(event.tags)
      ? (event.tags as unknown[])
      : Array.isArray(issue.tags)
        ? (issue.tags as unknown[])
        : [];
    const tagMap = new Map<string, string>();
    for (const entry of tagsArray) {
      if (Array.isArray(entry) && entry.length >= 2) {
        tagMap.set(String(entry[0]).toLowerCase(), String(entry[1]));
      } else if (typeof entry === 'string' && entry.includes(':')) {
        const [k, ...rest] = entry.split(':');
        if (k) tagMap.set(k.toLowerCase(), rest.join(':'));
      }
    }

    const externalIssueId =
      str(payload.externalIssueId) ||
      str(issue.id) ||
      str(payload.issueId) ||
      str(payload.id) ||
      str(event.event_id) ||
      `alert-${randomBytes(6).toString('hex')}`;

    const externalShortId =
      str(payload.externalShortId) || str(issue.shortId) || null;

    const rawTitle =
      str(payload.title) ||
      str(issue.title) ||
      str(event.title) ||
      str(payload.message) ||
      'Application Runtime Error';

    const level = normalizeLevel(
      str(payload.level) || str(issue.level) || str(event.level) || str(payload.priority) || 'error',
    );

    const environment =
      str(payload.environment) ||
      str(event.environment) ||
      tagMap.get('environment') ||
      tagMap.get('env') ||
      null;

    const releaseObj = event.release && typeof event.release === 'object' ? (event.release as Record<string, unknown>) : null;
    const issueFirstRelease =
      issue.firstRelease && typeof issue.firstRelease === 'object'
        ? (issue.firstRelease as Record<string, unknown>)
        : null;
    const releaseVersion =
      str(payload.releaseVersion) ||
      str(payload.release) ||
      str(releaseObj?.version) ||
      str(event.release) ||
      str(issueFirstRelease?.version) ||
      tagMap.get('release') ||
      null;

    const culprit =
      str(payload.culprit) || str(issue.culprit) || str(event.culprit) || str(event.transaction) || null;

    const stackTrace =
      str(payload.stackTrace) ||
      str(payload.stacktrace) ||
      extractSentryFrames(event) ||
      str(payload.body) ||
      str(payload.text) ||
      '';

    const occurrenceCount = posInt(
      payload.occurrenceCount ?? issue.count ?? payload.eventCount ?? 1,
      1,
    );
    const affectedUsers = posInt(
      payload.affectedUsers ?? issue.userCount ?? payload.userCount ?? 1,
      1,
    );

    const fallbackUrl =
      provider === 'SENTRY' && baseUrl && /^\d+$/.test(externalIssueId)
        ? `${baseUrl}/issues/${externalIssueId}/`
        : null;
    const externalUrl =
      str(payload.externalUrl) ||
      str(issue.permalink) ||
      str(issue.web_url) ||
      str(event.web_url) ||
      str(payload.url) ||
      str(payload.link) ||
      fallbackUrl ||
      null;

    return {
      provider,
      externalIssueId,
      externalShortId,
      title: rawTitle.slice(0, 180),
      level,
      environment,
      releaseVersion,
      culprit: culprit ? culprit.slice(0, 280) : null,
      stackTrace: stackTrace.slice(0, 35000),
      occurrenceCount,
      affectedUsers,
      externalUrl,
    };
  }

  async resolveProjectReleaseId(db: Transaction, projectId: string, releaseVersion: string | null) {
    if (!releaseVersion) return undefined;
    const clean = releaseVersion.trim();
    const match = await db.release.findFirst({
      where: {
        projectId,
        status: { not: 'ARCHIVED' },
        name: { equals: clean, mode: 'insensitive' },
      },
      select: { id: true },
    });
    return match?.id;
  }

  buildBugFields(
    alert: ParsedAlert,
    projectId: string,
    assigneeId: string | null,
    releaseId?: string,
  ) {
    const providerTitle =
      alert.provider === 'SENTRY' ? 'Sentry' : alert.provider === 'DATADOG' ? 'Datadog' : 'LogRocket';
    const prefix = `[${providerTitle}] `;
    const title = (alert.title.startsWith(prefix) ? alert.title : prefix + alert.title).slice(0, 200);
    const priority: Priority =
      alert.level === 'fatal' ? 'CRITICAL' : alert.level === 'error' ? 'HIGH' : 'MEDIUM';

    const metaLines: string[] = [
      `**Source:** ${providerTitle}${alert.externalShortId ? ` (\`${alert.externalShortId}\`)` : ''}`,
      alert.environment ? `**Environment:** \`${alert.environment}\`` : '',
      alert.releaseVersion ? `**Affected Release:** \`${alert.releaseVersion}\`` : '',
      alert.culprit ? `**Location / Culprit:** \`${alert.culprit}\`` : '',
      `**Frequency:** ${alert.occurrenceCount} ${alert.occurrenceCount === 1 ? 'event' : 'events'} · ${alert.affectedUsers} ${alert.affectedUsers === 1 ? 'user' : 'users'} affected`,
      alert.externalUrl ? `**External Link:** [View in ${providerTitle}](${alert.externalUrl})` : '',
    ].filter(Boolean);

    const description = [
      metaLines.join('  \n'),
      alert.stackTrace ? `\n### Stack Trace\n\`\`\`text\n${alert.stackTrace}\n\`\`\`` : '',
    ]
      .filter(Boolean)
      .join('\n');

    const tags = [
      alert.provider.toLowerCase(),
      ...(alert.environment ? [alert.environment.toLowerCase().slice(0, 32)] : []),
    ];

    return {
      projectId,
      title,
      description,
      issueType: 'BUG' as const,
      priority,
      assigneeId,
      releaseId: releaseId ?? null,
      tags,
    };
  }

  async upsertAlertDeduplicated(
    db: Transaction,
    actor: Actor,
    integrationId: string | null,
    parsed: ParsedAlert,
  ) {
    const existing = await db.monitoringAlert.findUnique({
      where: {
        workspaceId_provider_externalIssueId: {
          workspaceId: actor.workspaceId,
          provider: parsed.provider,
          externalIssueId: parsed.externalIssueId,
        },
      },
      include: { task: { select: { id: true, issueKey: true, archivedAt: true } } },
    });
    if (!existing) return null;

    const nextCount =
      parsed.occurrenceCount > existing.occurrenceCount
        ? parsed.occurrenceCount
        : existing.occurrenceCount + parsed.occurrenceCount;
    const nextUsers = Math.max(existing.affectedUsers, parsed.affectedUsers);

    const updated = await db.monitoringAlert.update({
      where: { id: existing.id },
      data: {
        occurrenceCount: nextCount,
        affectedUsers: nextUsers,
        lastSeenAt: new Date(),
        externalStatus: 'UNRESOLVED',
        ...(parsed.releaseVersion ? { releaseVersion: parsed.releaseVersion } : {}),
        ...(parsed.stackTrace ? { stackTrace: parsed.stackTrace } : {}),
        ...(parsed.culprit ? { culprit: parsed.culprit } : {}),
        ...(parsed.externalUrl ? { externalUrl: parsed.externalUrl } : {}),
        ...(integrationId && !existing.integrationId ? { integrationId } : {}),
      },
    });
    await activity(db, existing.taskId, actor.id, 'monitoring.updated', {
      provider: parsed.provider,
      occurrenceCount: nextCount,
    });
    return { alert: updated, task: existing.task };
  }

  async createAlertRecord(
    db: Transaction,
    workspaceId: string,
    integrationId: string | null,
    taskId: string,
    parsed: ParsedAlert,
  ) {
    return db.monitoringAlert.create({
      data: {
        workspaceId,
        integrationId,
        taskId,
        provider: parsed.provider,
        externalIssueId: parsed.externalIssueId,
        externalShortId: parsed.externalShortId,
        externalUrl: parsed.externalUrl,
        environment: parsed.environment,
        releaseVersion: parsed.releaseVersion,
        level: parsed.level,
        culprit: parsed.culprit,
        stackTrace: parsed.stackTrace,
        occurrenceCount: parsed.occurrenceCount,
        affectedUsers: parsed.affectedUsers,
        externalStatus: 'UNRESOLVED',
      },
    });
  }

  async onTaskStatusChanged(
    db: Transaction,
    actor: Actor,
    taskId: string,
    isComplete: boolean,
  ) {
    const alerts = await db.monitoringAlert.findMany({
      where: { taskId },
      include: { integration: true },
    });
    if (!alerts.length) return;

    const targetStatus = isComplete ? 'RESOLVED' : 'UNRESOLVED';
    for (const alert of alerts) {
      if (alert.externalStatus === targetStatus) continue;
      if (alert.integration && !alert.integration.autoResolveSync) continue;

      let syncError: string | null = null;
      if (
        alert.provider === 'SENTRY' &&
        alert.integration?.apiToken
      ) {
        syncError = await this.pushSentryStatus(
          alert.integration.externalBaseUrl || 'https://sentry.io',
          alert.integration.apiToken,
          alert.externalIssueId,
          isComplete ? 'resolved' : 'unresolved',
        );
      }

      await db.monitoringAlert.update({
        where: { id: alert.id },
        data: {
          externalStatus: targetStatus,
          lastSyncedAt: new Date(),
          syncError,
        },
      });
      await activity(db, taskId, actor.id, isComplete ? 'monitoring.resolved' : 'monitoring.reopened', {
        provider: alert.provider,
        externalIssueId: alert.externalIssueId,
        syncError,
      });
    }
  }

  async manualResolveSync(actor: Actor, taskId: string, alertId: string) {
    return this.db.$transaction(async tx => {
      const alert = await tx.monitoringAlert.findFirst({
        where: { id: alertId, taskId, workspaceId: actor.workspaceId },
        include: { integration: true },
      });
      if (!alert) throw new NotFoundException('Monitoring alert not found on this issue.');

      let syncError: string | null = null;
      if (alert.provider === 'SENTRY' && alert.integration?.apiToken) {
        syncError = await this.pushSentryStatus(
          alert.integration.externalBaseUrl || 'https://sentry.io',
          alert.integration.apiToken,
          alert.externalIssueId,
          'resolved',
        );
      }

      const updated = await tx.monitoringAlert.update({
        where: { id: alert.id },
        data: {
          externalStatus: 'RESOLVED',
          lastSyncedAt: new Date(),
          syncError,
        },
      });
      await activity(tx, taskId, actor.id, 'monitoring.resolved', {
        provider: alert.provider,
        externalIssueId: alert.externalIssueId,
        syncError,
      });
      return updated;
    });
  }

  private async pushSentryStatus(
    baseUrl: string,
    apiToken: string,
    externalIssueId: string,
    status: 'resolved' | 'unresolved',
  ): Promise<string | null> {
    const endpoint = `${sentryApiOrigin(baseUrl)}/api/0/issues/${encodeURIComponent(externalIssueId)}/`;
    try {
      const response = await fetch(endpoint, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status }),
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) {
        return `Sentry returned HTTP ${response.status}`;
      }
      return null;
    } catch (error) {
      return error instanceof Error ? error.message : 'Unable to reach Sentry API';
    }
  }

  private async fetchSentryJson<T>(url: string, apiToken: string, timeoutMs = 8000): Promise<T> {
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { Authorization: `Bearer ${apiToken}` },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      throw new BadRequestException(error instanceof Error ? error.message : 'Unable to reach Sentry API.');
    }
    if (response.status === 401 || response.status === 403) {
      throw new BadRequestException('Sentry authentication failed. Check your Auth Token and scopes (org:read, project:read, event:read).');
    }
    if (response.status === 404) {
      throw new BadRequestException('Sentry organization or project was not found.');
    }
    if (!response.ok) {
      throw new BadRequestException(`Sentry API returned HTTP ${response.status}.`);
    }
    return response.json() as Promise<T>;
  }

  async listSentryProjects(actor: Actor, integrationId: string) {
    const integration = await this.db.monitoringIntegration.findFirst({
      where: { id: integrationId, workspaceId: actor.workspaceId },
    });
    if (!integration) throw new NotFoundException('Monitoring integration not found.');
    if (integration.provider !== 'SENTRY') {
      throw new BadRequestException('Project discovery is only supported for Sentry integrations.');
    }
    if (!integration.apiToken) {
      throw new BadRequestException('Add a Sentry Auth Token to this integration first.');
    }

    const origin = sentryApiOrigin(integration.externalBaseUrl);
    const preferredOrg = integration.externalOrgSlug || inferSubdomainOrg(integration.externalBaseUrl);
    const raw = await this.fetchSentryJson<unknown[]>(`${origin}/api/0/projects/`, integration.apiToken);
    const projects = (Array.isArray(raw) ? raw : [])
      .map(entry => {
        if (!entry || typeof entry !== 'object') return null;
        const row = entry as Record<string, unknown>;
        const orgObj = row.organization && typeof row.organization === 'object'
          ? (row.organization as Record<string, unknown>)
          : null;
        const slug = str(row.slug);
        const name = str(row.name) || slug;
        const org = str(orgObj?.slug);
        return slug && org ? { slug, name, org } : null;
      })
      .filter((p): p is { slug: string; name: string; org: string } => Boolean(p));

    const filtered = preferredOrg
      ? projects.filter(p => p.org.toLowerCase() === preferredOrg.toLowerCase())
      : projects;

    return {
      orgSlug: preferredOrg || filtered[0]?.org || projects[0]?.org || null,
      projects: filtered.length ? filtered : projects,
    };
  }

  async fetchSentryIssuesForSync(
    actor: Actor,
    integrationId: string,
    opts: z.infer<typeof syncSentrySchema>,
  ) {
    const integration = await this.db.monitoringIntegration.findFirst({
      where: { id: integrationId, workspaceId: actor.workspaceId },
      include: { project: { select: { id: true, name: true, key: true, archivedAt: true } } },
    });
    if (!integration) throw new NotFoundException('Monitoring integration not found.');
    if (integration.provider !== 'SENTRY') {
      throw new BadRequestException('Direct API issue sync is currently supported for Sentry integrations.');
    }
    if (!integration.enabled) throw new BadRequestException('Integration is currently paused.');
    if (integration.project.archivedAt) throw new BadRequestException('Target project is archived.');
    if (!integration.apiToken) {
      throw new BadRequestException('Add a Sentry Auth Token to this integration before syncing.');
    }

    const origin = sentryApiOrigin(integration.externalBaseUrl);
    const configuredOrg = integration.externalOrgSlug || inferSubdomainOrg(integration.externalBaseUrl);
    const explicitSlugs = opts.projectSlugs?.length
      ? opts.projectSlugs
      : (integration.externalProjectSlug || '')
          .split(',')
          .map(s => s.trim())
          .filter(Boolean);

    let targets: { org: string; slug: string }[] = [];
    if (explicitSlugs.length && configuredOrg) {
      targets = explicitSlugs.map(slug => ({ org: configuredOrg, slug }));
    } else {
      const discovered = await this.listSentryProjects(actor, integrationId);
      const matching = explicitSlugs.length
        ? discovered.projects.filter(p => explicitSlugs.includes(p.slug))
        : discovered.projects;
      targets = matching.map(p => ({ org: p.org, slug: p.slug }));
    }

    if (!targets.length) {
      throw new BadRequestException('No Sentry projects matched. Check your Sentry Organization / Project slug or Auth Token permissions.');
    }

    const parsedAlerts: ParsedAlert[] = [];
    const scannedProjects: string[] = [];
    const queryString =
      opts.timeWindow && opts.timeWindow !== 'all' && !/\b(lastSeen|age):/i.test(opts.query)
        ? `${opts.query} lastSeen:-${opts.timeWindow}`
        : opts.query;

    for (const target of targets) {
      const baseListUrl =
        `${origin}/api/0/projects/${encodeURIComponent(target.org)}/${encodeURIComponent(target.slug)}/issues/` +
        `?query=${encodeURIComponent(queryString)}&statsPeriod=&limit=${Math.min(100, opts.limit)}`;
      let nextUrl = baseListUrl;
      let prevCursor = '';
      const issues: Record<string, unknown>[] = [];
      let pages = 0;

      while (nextUrl && issues.length < opts.limit && pages < 10) {
        pages++;
        let pageRes: Response;
        try {
          pageRes = await fetch(nextUrl, {
            headers: { Authorization: `Bearer ${integration.apiToken}` },
            signal: AbortSignal.timeout(10000),
          });
        } catch (error) {
          throw new BadRequestException(error instanceof Error ? error.message : 'Unable to reach Sentry API.');
        }
        if (pageRes.status === 401 || pageRes.status === 403) {
          throw new BadRequestException('Sentry authentication failed. Check your Auth Token and scopes (org:read, project:read, event:read).');
        }
        if (pageRes.status === 404) {
          throw new BadRequestException(`Sentry project "${target.org}/${target.slug}" was not found.`);
        }
        if (!pageRes.ok) {
          throw new BadRequestException(`Sentry API returned HTTP ${pageRes.status}.`);
        }

        const pageData = (await pageRes.json()) as unknown;
        if (Array.isArray(pageData)) {
          for (const item of pageData) {
            if (item && typeof item === 'object' && issues.length < opts.limit) {
              issues.push(item as Record<string, unknown>);
            }
          }
        }

        const linkHeader = pageRes.headers.get('link') || '';
        const nextSeg = linkHeader
          .split(',')
          .map(s => s.trim())
          .find(s => s.includes('rel="next"') && s.includes('results="true"'));
        let nextCursor = nextSeg?.match(/cursor="([^"]+)"/)?.[1] || '';
        if (!nextCursor && nextSeg) {
          const candidateUrl = nextSeg.match(/<([^>]+)>/)?.[1] || '';
          if (candidateUrl) {
            try {
              nextCursor = new URL(candidateUrl).searchParams.get('cursor') || '';
            } catch {
              nextCursor = '';
            }
          }
        }
        if (nextCursor && nextCursor !== prevCursor) {
          prevCursor = nextCursor;
          nextUrl = `${baseListUrl}&cursor=${encodeURIComponent(nextCursor)}`;
        } else {
          nextUrl = '';
        }
      }

      scannedProjects.push(`${target.org}/${target.slug}`);

      const issueIds = issues.map(i => str(i.id)).filter(Boolean);
      const existingWithTrace = issueIds.length
        ? new Set(
            (
              await this.db.monitoringAlert.findMany({
                where: {
                  workspaceId: actor.workspaceId,
                  provider: 'SENTRY',
                  externalIssueId: { in: issueIds },
                  stackTrace: { not: '' },
                },
                select: { externalIssueId: true },
              })
            ).map(r => r.externalIssueId),
          )
        : new Set<string>();

      for (let i = 0; i < issues.length; i += 12) {
        const chunk = issues.slice(i, i + 12);
        const enriched = await Promise.all(
          chunk.map(async issueObj => {
            const issueId = str(issueObj.id);
            let latestEvent: Record<string, unknown> = {};
            if (issueId && !existingWithTrace.has(issueId)) {
              try {
                const evRes = await fetch(
                  `${origin}/api/0/issues/${encodeURIComponent(issueId)}/events/latest/`,
                  {
                    headers: { Authorization: `Bearer ${integration.apiToken}` },
                    signal: AbortSignal.timeout(3000),
                  },
                );
                if (evRes.ok) {
                  latestEvent = (await evRes.json()) as Record<string, unknown>;
                }
              } catch {
                // Non-fatal: still import the issue summary when latest event is unavailable
              }
            }
            const parsed = this.parseWebhookPayload(
              'SENTRY',
              { issue: issueObj, event: latestEvent },
              origin,
            );
            if (!parsed.environment) parsed.environment = target.slug;
            return parsed;
          }),
        );
        for (const parsed of enriched) {
          if (parsed) parsedAlerts.push(parsed);
        }
      }
    }

    return { integration, parsedAlerts, scannedProjects };
  }

  async markIntegrationSynced(integrationId: string) {
    await this.db.monitoringIntegration.update({
      where: { id: integrationId },
      data: { lastSyncedAt: new Date() },
    });
  }
}
