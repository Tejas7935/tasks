import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { Database, type Transaction } from '../db/database';
import { person, type Actor } from '../models/actor';
import type { ArticleFilter } from '../validators/knowledge.input';
import { projectScope } from './access.repository';

export function articleScope(actor: Actor): Prisma.ArticleWhereInput {
  return {
    workspaceId: actor.workspaceId,
    ...(actor.role === 'OWNER' ? {} : { OR: [{ draft: false }, { authorId: actor.id }] }),
  };
}

export function knowledgeBaseInclude(actor: Actor) {
  return {
    projects: {
      where: { project: { ...projectScope(actor), archivedAt: null } },
      select: { project: { select: { id: true, name: true, key: true, color: true } } },
    },
    teams: {
      where: { team: { archivedAt: null } },
      select: { team: { select: { id: true, name: true, key: true, color: true } } },
    },
    _count: { select: { articles: { where: { archivedAt: null } } } },
  } satisfies Prisma.KnowledgeBaseInclude;
}

@Injectable()
export class KnowledgeRepository {
  constructor(@Inject(Database) private readonly db: Database) {}

  async suggestKey(db: Transaction, workspaceId: string, name: string, requested?: string) {
    const cleanWords = name.trim().replace(/[^A-Za-z0-9\s]/g, '').split(/\s+/).filter(Boolean);
    let base = requested?.toUpperCase() || '';
    if (!base) {
      base = cleanWords.length >= 2
        ? cleanWords.map(w => w[0]).join('').slice(0, 5).toUpperCase()
        : (cleanWords[0] ?? 'KB').slice(0, 5).toUpperCase();
    }
    base = base.replace(/[^A-Z0-9]/g, '');
    if (!/^[A-Z]/.test(base)) base = 'K' + base;
    if (base.length < 2) base = (base + 'KB').slice(0, 3);
    base = base.slice(0, 8);

    const existing = await db.knowledgeBase.findMany({ where: { workspaceId }, select: { key: true } });
    const used = new Set(existing.map(row => row.key));
    if (!used.has(base)) return base;
    for (let i = 2; i < 1000; i++) {
      const suffix = String(i);
      const candidate = base.slice(0, Math.max(1, 8 - suffix.length)) + suffix;
      if (!used.has(candidate)) return candidate;
    }
    return 'KB' + Math.random().toString(36).slice(2, 6).toUpperCase();
  }

  async allocateArticleKey(db: Transaction, knowledgeBaseId: string) {
    const updated = await db.knowledgeBase.update({
      where: { id: knowledgeBaseId },
      data: { nextArticleNumber: { increment: 1 } },
      select: { key: true, nextArticleNumber: true },
    });
    const articleNumber = updated.nextArticleNumber - 1;
    return { articleNumber, articleKey: `${updated.key}-${articleNumber}` };
  }

  listBases(actor: Actor) {
    return this.db.knowledgeBase.findMany({
      where: { workspaceId: actor.workspaceId, archivedAt: null },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      include: knowledgeBaseInclude(actor),
    });
  }

  async requireBase(db: Transaction, actor: Actor, idOrKey: string) {
    const kb = await db.knowledgeBase.findFirst({
      where: {
        workspaceId: actor.workspaceId,
        OR: [{ id: idOrKey }, { key: idOrKey.toUpperCase() }],
      },
      include: knowledgeBaseInclude(actor),
    });
    if (!kb) throw new NotFoundException('Knowledge Base unavailable.');
    return kb;
  }

  async requireArticle(db: Transaction, actor: Actor, idOrKey: string) {
    const article = await db.article.findFirst({
      where: {
        ...articleScope(actor),
        OR: [{ id: idOrKey }, { articleKey: idOrKey.toUpperCase() }],
      },
      include: {
        knowledgeBase: { select: { id: true, key: true, name: true, color: true, archivedAt: true } },
      },
    });
    if (!article) throw new NotFoundException('Article unavailable.');
    return article;
  }

  async kbTree(actor: Actor, idOrKey: string) {
    const base = await this.requireBase(this.db, actor, idOrKey);
    const articles = await this.db.article.findMany({
      where: {
        knowledgeBaseId: base.id,
        archivedAt: null,
        ...articleScope(actor),
      },
      orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        knowledgeBaseId: true,
        parentId: true,
        articleNumber: true,
        articleKey: true,
        title: true,
        tags: true,
        draft: true,
        version: true,
        updatedAt: true,
        author: { select: person },
        lastEditor: { select: person },
        _count: {
          select: {
            children: { where: { archivedAt: null } },
            comments: { where: { deletedAt: null } },
            files: { where: { readyAt: { not: null }, removedAt: null } },
            linkedTasks: true,
          },
        },
      },
    });
    return { base, articles };
  }

  async queryArticles(actor: Actor, filter: ArticleFilter) {
    const search = filter.q ? { contains: filter.q, mode: 'insensitive' as const } : undefined;
    const where: Prisma.ArticleWhereInput = {
      AND: [
        articleScope(actor),
        { knowledgeBase: { archivedAt: null } },
        { archivedAt: filter.scope === 'archive' ? { not: null } : null },
        ...(filter.knowledgeBaseId ? [{ knowledgeBaseId: filter.knowledgeBaseId }] : []),
        ...(filter.projectId
          ? [{
              OR: [
                { knowledgeBase: { projects: { some: { projectId: filter.projectId } } } },
                { linkedTasks: { some: { task: { projectId: filter.projectId } } } },
              ],
            }]
          : []),
        ...(filter.teamId
          ? [{
              OR: [
                { knowledgeBase: { teams: { some: { teamId: filter.teamId } } } },
                { linkedTasks: { some: { task: { teamId: filter.teamId } } } },
              ],
            }]
          : []),
        ...(filter.draft === 'drafts' ? [{ draft: true }] : filter.draft === 'published' ? [{ draft: false }] : []),
        ...(filter.tag ? [{ tags: { has: filter.tag } }] : []),
        ...(search
          ? [{
              OR: [
                { articleKey: search },
                { title: search },
                { body: search },
                { tags: { has: filter.q! } },
              ],
            }]
          : []),
      ],
    };

    const [items, total] = await Promise.all([
      this.db.article.findMany({
        where,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: filter.offset,
        take: filter.limit,
        select: {
          id: true,
          knowledgeBaseId: true,
          knowledgeBase: { select: { id: true, key: true, name: true, color: true } },
          parentId: true,
          articleNumber: true,
          articleKey: true,
          title: true,
          tags: true,
          draft: true,
          version: true,
          updatedAt: true,
          author: { select: person },
          lastEditor: { select: person },
          _count: {
            select: {
              children: { where: { archivedAt: null } },
              comments: { where: { deletedAt: null } },
              files: { where: { readyAt: { not: null }, removedAt: null } },
              linkedTasks: true,
            },
          },
        },
      }),
      this.db.article.count({ where }),
    ]);

    return { items, total };
  }

  async articleDetail(actor: Actor, idOrKey: string) {
    const found = await this.requireArticle(this.db, actor, idOrKey);
    const detail = await this.db.article.findUniqueOrThrow({
      where: { id: found.id },
      include: {
        knowledgeBase: {
          include: knowledgeBaseInclude(actor),
        },
        author: { select: person },
        lastEditor: { select: person },
        parent: { select: { id: true, articleKey: true, title: true } },
        children: {
          where: { archivedAt: null, ...articleScope(actor) },
          orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
          select: { id: true, articleKey: true, title: true, draft: true, updatedAt: true },
        },
        revisions: {
          orderBy: { version: 'desc' },
          take: 30,
          include: { editor: { select: person } },
        },
        comments: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' },
          include: { author: { select: person } },
        },
        files: {
          where: { readyAt: { not: null }, removedAt: null },
          orderBy: { createdAt: 'desc' },
          select: { id: true, fileName: true, mimeType: true, size: true, createdAt: true, uploader: { select: person } },
        },
        linkedTasks: {
          orderBy: { createdAt: 'asc' },
          select: {
            task: {
              select: {
                id: true,
                issueKey: true,
                issueType: true,
                title: true,
                status: { select: { id: true, name: true, color: true, isComplete: true } },
                project: { select: { id: true, key: true, name: true, color: true } },
              },
            },
          },
        },
      },
    });
    return detail;
  }

  async articleWouldCycle(db: Transaction, articleId: string, candidateParentId: string) {
    const [cycle] = await db.$queryRaw<{ found: boolean }[]>`
      WITH RECURSIVE ancestors(id) AS (
        SELECT ${candidateParentId}::text
        UNION ALL
        SELECT a."parentId" FROM "Article" a JOIN ancestors anc ON anc.id = a.id WHERE a."parentId" IS NOT NULL
      )
      SELECT EXISTS (SELECT 1 FROM ancestors WHERE id = ${articleId}) AS "found"`;
    return cycle?.found ?? false;
  }
}
