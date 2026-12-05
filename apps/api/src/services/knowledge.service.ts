import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Database, type Transaction } from '../db/database';
import type { Actor } from '../models/actor';
import { requireProject, requireTask } from '../repositories/access.repository';
import { KnowledgeRepository } from '../repositories/knowledge.repository';
import type {
  ArticleFilter,
  CreateArticle,
  CreateKnowledgeBase,
  UpdateArticle,
  UpdateKnowledgeBase,
} from '../validators/knowledge.input';
import type { reserveSchema } from '../validators/attachments.input';
import type { z } from 'zod';
import { Storage } from './storage.service';

const imagePreviews = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

@Injectable()
export class KnowledgeService {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(KnowledgeRepository) private readonly repository: KnowledgeRepository,
    @Inject(Storage) private readonly storage: Storage,
  ) {}

  listBases(actor: Actor) {
    return this.repository.listBases(actor);
  }

  kbTree(actor: Actor, idOrKey: string) {
    return this.repository.kbTree(actor, idOrKey);
  }

  queryArticles(actor: Actor, filter: ArticleFilter) {
    return this.repository.queryArticles(actor, filter);
  }

  articleDetail(actor: Actor, idOrKey: string) {
    return this.repository.articleDetail(actor, idOrKey);
  }

  private async validateProjectIds(db: Transaction, actor: Actor, projectIds: string[]) {
    const unique = [...new Set(projectIds)];
    for (const pid of unique) {
      const proj = await requireProject(db, actor, pid, false);
      if (proj.archivedAt) throw new BadRequestException('Cannot link to an archived project.');
    }
    return unique;
  }

  private async validateTeamIds(db: Transaction, actor: Actor, teamIds: string[]) {
    const unique = [...new Set(teamIds)];
    for (const tid of unique) {
      const team = await db.team.findFirst({
        where: { id: tid, workspaceId: actor.workspaceId, archivedAt: null },
        select: { id: true },
      });
      if (!team) throw new BadRequestException('Choose an active team.');
    }
    return unique;
  }

  private async validateTaskIds(db: Transaction, actor: Actor, taskIds: string[]) {
    const unique = [...new Set(taskIds)];
    for (const tid of unique) {
      await requireTask(db, actor, tid, false);
    }
    return unique;
  }

  createBase(actor: Actor, input: CreateKnowledgeBase) {
    return this.db.$transaction(async tx => {
      const key = await this.repository.suggestKey(tx, actor.workspaceId, input.name, input.key);
      const validProjects = await this.validateProjectIds(tx, actor, input.projectIds ?? []);
      const validTeams = await this.validateTeamIds(tx, actor, input.teamIds ?? []);
      const last = await tx.knowledgeBase.aggregate({ where: { workspaceId: actor.workspaceId }, _max: { position: true } });
      return tx.knowledgeBase.create({
        data: {
          workspaceId: actor.workspaceId,
          name: input.name,
          key,
          description: input.description ?? '',
          color: input.color ?? '#6868b4',
          position: (last._max.position ?? 0) + 1,
          projects: validProjects.length ? { createMany: { data: validProjects.map(projectId => ({ projectId })) } } : undefined,
          teams: validTeams.length ? { createMany: { data: validTeams.map(teamId => ({ teamId })) } } : undefined,
        },
      });
    });
  }

  updateBase(actor: Actor, idOrKey: string, input: UpdateKnowledgeBase) {
    return this.db.$transaction(async tx => {
      const kb = await this.repository.requireBase(tx, actor, idOrKey);
      let nextKey = kb.key;
      if (input.key && input.key !== kb.key) {
        nextKey = await this.repository.suggestKey(tx, actor.workspaceId, input.name ?? kb.name, input.key);
      }
      if (input.projectIds !== undefined) {
        const validProjects = await this.validateProjectIds(tx, actor, input.projectIds);
        await tx.knowledgeBaseProject.deleteMany({
          where: { knowledgeBaseId: kb.id, ...(validProjects.length ? { projectId: { notIn: validProjects } } : {}) },
        });
        if (validProjects.length) {
          await tx.knowledgeBaseProject.createMany({
            data: validProjects.map(projectId => ({ knowledgeBaseId: kb.id, projectId })),
            skipDuplicates: true,
          });
        }
      }
      if (input.teamIds !== undefined) {
        const validTeams = await this.validateTeamIds(tx, actor, input.teamIds);
        await tx.knowledgeBaseTeam.deleteMany({
          where: { knowledgeBaseId: kb.id, ...(validTeams.length ? { teamId: { notIn: validTeams } } : {}) },
        });
        if (validTeams.length) {
          await tx.knowledgeBaseTeam.createMany({
            data: validTeams.map(teamId => ({ knowledgeBaseId: kb.id, teamId })),
            skipDuplicates: true,
          });
        }
      }
      return tx.knowledgeBase.update({
        where: { id: kb.id },
        data: {
          name: input.name,
          key: nextKey,
          description: input.description,
          color: input.color,
          archivedAt: input.archived === undefined ? undefined : input.archived ? new Date() : null,
        },
      });
    });
  }

  createArticle(actor: Actor, input: CreateArticle) {
    return this.db.$transaction(async tx => {
      const kb = await this.repository.requireBase(tx, actor, input.knowledgeBaseId);
      if (kb.archivedAt) throw new BadRequestException('Restore the Knowledge Base before adding articles.');

      if (input.parentId) {
        const parent = await this.repository.requireArticle(tx, actor, input.parentId);
        if (parent.knowledgeBaseId !== kb.id) throw new BadRequestException('Parent article must belong to the same Knowledge Base.');
        if (parent.archivedAt) throw new BadRequestException('Restore the parent article first.');
      }

      const validTaskIds = await this.validateTaskIds(tx, actor, input.linkedTaskIds);
      const { articleNumber, articleKey } = await this.repository.allocateArticleKey(tx, kb.id);
      const last = await tx.article.aggregate({ where: { knowledgeBaseId: kb.id, parentId: input.parentId ?? null }, _max: { position: true } });

      const article = await tx.article.create({
        data: {
          workspaceId: actor.workspaceId,
          knowledgeBaseId: kb.id,
          parentId: input.parentId ?? null,
          articleNumber,
          articleKey,
          authorId: actor.id,
          lastEditorId: actor.id,
          title: input.title,
          body: input.body,
          tags: input.tags,
          draft: input.draft,
          position: (last._max.position ?? 0) + 1,
          linkedTasks: validTaskIds.length ? { createMany: { data: validTaskIds.map(taskId => ({ taskId })) } } : undefined,
          revisions: {
            create: {
              editorId: actor.id,
              version: 1,
              title: input.title,
              body: input.body,
            },
          },
        },
      });
      return article;
    });
  }

  async updateArticle(actor: Actor, idOrKey: string, input: UpdateArticle) {
    await this.db.$transaction(async tx => {
      const current = await this.repository.requireArticle(tx, actor, idOrKey);
      if (current.archivedAt) throw new BadRequestException('Restore the article before editing.');
      if (input.version !== current.version) throw new ConflictException('The article changed. Refresh before saving.');

      if (input.parentId !== undefined && input.parentId !== null) {
        if (input.parentId === current.id) throw new BadRequestException('An article cannot be its own parent.');
        const parent = await this.repository.requireArticle(tx, actor, input.parentId);
        if (parent.knowledgeBaseId !== current.knowledgeBaseId) {
          throw new BadRequestException('Parent article must belong to the same Knowledge Base.');
        }
        if (parent.archivedAt) throw new BadRequestException('Restore the parent article first.');
        if (await this.repository.articleWouldCycle(tx, current.id, parent.id)) {
          throw new BadRequestException('This parent selection would create a hierarchy cycle.');
        }
      }

      if (input.linkedTaskIds !== undefined) {
        const validTasks = await this.validateTaskIds(tx, actor, input.linkedTaskIds);
        await tx.articleTaskLink.deleteMany({
          where: { articleId: current.id, ...(validTasks.length ? { taskId: { notIn: validTasks } } : {}) },
        });
        if (validTasks.length) {
          await tx.articleTaskLink.createMany({
            data: validTasks.map(taskId => ({ articleId: current.id, taskId })),
            skipDuplicates: true,
          });
        }
      }

      const nextTitle = input.title ?? current.title;
      const nextBody = input.body ?? current.body;
      const contentChanged = nextTitle !== current.title || nextBody !== current.body;

      const updated = await tx.article.updateMany({
        where: { id: current.id, version: input.version },
        data: {
          title: input.title,
          body: input.body,
          parentId: input.parentId,
          tags: input.tags,
          draft: input.draft,
          lastEditorId: actor.id,
          version: { increment: 1 },
        },
      });
      if (!updated.count) throw new ConflictException('The article changed. Refresh before saving.');

      if (contentChanged) {
        await tx.articleRevision.create({
          data: {
            articleId: current.id,
            editorId: actor.id,
            version: input.version + 1,
            title: nextTitle,
            body: nextBody,
          },
        });
      }
    });
    return this.repository.articleDetail(actor, idOrKey);
  }

  async restoreRevision(actor: Actor, idOrKey: string, revisionId: string) {
    await this.db.$transaction(async tx => {
      const current = await this.repository.requireArticle(tx, actor, idOrKey);
      if (current.archivedAt) throw new BadRequestException('Restore the article before restoring a version.');
      const rev = await tx.articleRevision.findFirst({ where: { id: revisionId, articleId: current.id } });
      if (!rev) throw new NotFoundException('Revision unavailable.');

      const nextVersion = current.version + 1;
      await tx.article.update({
        where: { id: current.id },
        data: { title: rev.title, body: rev.body, lastEditorId: actor.id, version: nextVersion },
      });
      await tx.articleRevision.create({
        data: { articleId: current.id, editorId: actor.id, version: nextVersion, title: rev.title, body: rev.body },
      });
    });
    return this.repository.articleDetail(actor, idOrKey);
  }

  async archiveArticle(actor: Actor, idOrKey: string, archived: boolean) {
    return this.db.$transaction(async tx => {
      const article = await this.repository.requireArticle(tx, actor, idOrKey);
      await tx.article.update({
        where: { id: article.id },
        data: { archivedAt: archived ? new Date() : null, version: { increment: 1 } },
      });
      return { archived };
    });
  }

  async deleteDraft(actor: Actor, idOrKey: string) {
    return this.db.$transaction(async tx => {
      const article = await this.repository.requireArticle(tx, actor, idOrKey);
      if (!article.draft) throw new BadRequestException('Only draft articles can be discarded.');
      await tx.article.delete({ where: { id: article.id } });
      return { deleted: true };
    });
  }

  async addComment(actor: Actor, idOrKey: string, body: string, mentions: string[]) {
    return this.db.$transaction(async tx => {
      const article = await this.repository.requireArticle(tx, actor, idOrKey);
      if (article.archivedAt) throw new BadRequestException('Restore the article before commenting.');
      return tx.articleComment.create({
        data: { articleId: article.id, authorId: actor.id, body, mentions },
      });
    });
  }

  async editComment(actor: Actor, idOrKey: string, commentId: string, body: string, mentions: string[]) {
    return this.db.$transaction(async tx => {
      const article = await this.repository.requireArticle(tx, actor, idOrKey);
      const comment = await tx.articleComment.findFirst({ where: { id: commentId, articleId: article.id, deletedAt: null } });
      if (!comment || comment.authorId !== actor.id) throw new NotFoundException('Comment unavailable.');
      return tx.articleComment.update({
        where: { id: comment.id },
        data: { body, mentions, editedAt: new Date() },
      });
    });
  }

  async deleteComment(actor: Actor, idOrKey: string, commentId: string) {
    return this.db.$transaction(async tx => {
      const article = await this.repository.requireArticle(tx, actor, idOrKey);
      const comment = await tx.articleComment.findFirst({
        where: { id: commentId, articleId: article.id, deletedAt: null, ...(actor.role === 'OWNER' ? {} : { authorId: actor.id }) },
      });
      if (!comment) throw new NotFoundException('Comment unavailable.');
      await tx.articleComment.update({ where: { id: comment.id }, data: { deletedAt: new Date() } });
      return { deleted: true };
    });
  }

  async reserveFile(actor: Actor, idOrKey: string, data: z.infer<typeof reserveSchema>) {
    const article = await this.repository.requireArticle(this.db, actor, idOrKey);
    if (article.archivedAt) throw new BadRequestException('Restore the article before attaching files.');
    const objectKey = randomUUID();
    const url = await this.storage.upload(objectKey, data.mimeType, data.size);
    const attachment = await this.db.articleAttachment.create({
      data: { articleId: article.id, uploaderId: actor.id, objectKey, fileName: data.fileName, mimeType: data.mimeType, size: data.size },
    });
    return { id: attachment.id, url };
  }

  async finishFile(actor: Actor, idOrKey: string, fileId: string) {
    const article = await this.repository.requireArticle(this.db, actor, idOrKey);
    const file = await this.db.articleAttachment.findFirst({
      where: { id: fileId, articleId: article.id, uploaderId: actor.id, removedAt: null },
    });
    if (!file) throw new NotFoundException('File unavailable.');
    if (!file.readyAt) {
      await this.storage.finalize(file.objectKey, file.mimeType, file.size);
      await this.db.articleAttachment.update({ where: { id: file.id }, data: { readyAt: new Date() } });
    }
    return { ready: true };
  }

  async downloadFile(actor: Actor, idOrKey: string, fileId: string, preview: string) {
    const article = await this.repository.requireArticle(this.db, actor, idOrKey);
    const file = await this.db.articleAttachment.findFirst({
      where: { id: fileId, articleId: article.id, readyAt: { not: null }, removedAt: null },
    });
    if (!file) throw new NotFoundException('File unavailable.');
    return this.storage.download(file.objectKey, file.fileName, preview === 'true' && imagePreviews.has(file.mimeType));
  }

  async removeFile(actor: Actor, idOrKey: string, fileId: string) {
    const article = await this.repository.requireArticle(this.db, actor, idOrKey);
    const file = await this.db.articleAttachment.findFirst({
      where: { id: fileId, articleId: article.id, removedAt: null, ...(actor.role === 'OWNER' ? {} : { uploaderId: actor.id }) },
    });
    if (!file) throw new NotFoundException('File unavailable.');
    await this.db.articleAttachment.update({ where: { id: file.id }, data: { removedAt: new Date() } });
    return { removed: true };
  }

  async linkTask(actor: Actor, idOrKey: string, taskIdOrKey: string, linked: boolean) {
    return this.db.$transaction(async tx => {
      const article = await this.repository.requireArticle(tx, actor, idOrKey);
      const task = await requireTask(tx, actor, taskIdOrKey, false);
      if (linked) {
        await tx.articleTaskLink.createMany({ data: { articleId: article.id, taskId: task.id }, skipDuplicates: true });
      } else {
        await tx.articleTaskLink.deleteMany({ where: { articleId: article.id, taskId: task.id } });
      }
      return { linked };
    });
  }
}
