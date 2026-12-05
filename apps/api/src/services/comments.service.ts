import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { z } from 'zod';
import { Database } from '../db/database';
import type { Actor } from '../models/actor';
import { requireTask, requireWorkspaceMember } from '../repositories/access.repository';
import { activity } from '../repositories/activity.repository';
import { listComments } from '../repositories/discussion.repository';
import { commentsSchema, createCommentSchema, editCommentSchema } from '../validators/comments.input';
import { notifyTaskRecipients } from './notifications.service';

@Injectable()
export class CommentsService {
  constructor(@Inject(Database) private readonly db: Database) {}

  async comments(actor: Actor, id: string, raw: z.infer<typeof commentsSchema>) {
    const { offset } = raw;
    await requireTask(this.db, actor, id);
    return listComments(this.db, id, offset);
  }

  async createComment(actor: Actor, id: string, input: z.infer<typeof createCommentSchema>) {
    return this.db.$transaction(async tx => {
      const task = await requireTask(tx, actor, id);
      if (task.archivedAt || task.draft) throw new BadRequestException('Publish or restore the task before commenting.');
      const recipients = [...new Set(input.mentions)].filter(userId => userId !== actor.id);
      for (const userId of recipients) await requireWorkspaceMember(tx, actor, userId);
      const comment = await tx.comment.create({ data: { body: input.body, mentions: recipients, taskId: id, authorId: actor.id } });
      await activity(tx, id, actor.id, 'comment.added', { commentId: comment.id });
      await notifyTaskRecipients(tx, id, recipients, 'mention', `${actor.name} mentioned you in “${task.title}”`);
      const watchers = await tx.taskWatcher.findMany({ where: { taskId: id, userId: { notIn: [actor.id, ...recipients] } } });
      await notifyTaskRecipients(tx, id, watchers.map(watcher => watcher.userId), 'comment', `New comment on “${task.title}”`);
      return comment;
    });
  }

  editComment(actor: Actor, id: string, commentId: string, input: z.infer<typeof editCommentSchema>) {
    return this.db.$transaction(async tx => {
      const task = await requireTask(tx, actor, id);
      if (task.archivedAt) throw new BadRequestException('Restore the task before editing comments.');
      const comment = await tx.comment.findFirst({ where: { id: commentId, taskId: id, deletedAt: null } });
      if (!comment) throw new NotFoundException('Comment unavailable.');
      if (comment.authorId !== actor.id) throw new ForbiddenException('Only the author can edit a comment.');
      const mentions = [...new Set(input.mentions)].filter(userId => userId !== actor.id);
      for (const userId of mentions) await requireWorkspaceMember(tx, actor, userId);
      const updated = await tx.comment.updateMany({ where: { id: commentId, deletedAt: null, editedAt: comment.editedAt }, data: { body: input.body, mentions, editedAt: new Date() } });
      if (!updated.count) throw new ConflictException('The comment changed. Refresh before saving.');
      await tx.commentRevision.create({ data: { commentId, body: comment.body } });
      await activity(tx, id, actor.id, 'comment.edited', { commentId });
      await notifyTaskRecipients(tx, id, mentions.filter(userId => !comment.mentions.includes(userId)), 'mention', `${actor.name} mentioned you in “${task.title}”`);
      return { saved: true };
    });
  }

  deleteComment(actor: Actor, id: string, commentId: string) {
    return this.db.$transaction(async tx => {
      await requireTask(tx, actor, id);
      const changed = await tx.comment.updateMany({
        where: { id: commentId, taskId: id, deletedAt: null, ...(actor.role === 'OWNER' ? {} : { authorId: actor.id }) },
        data: { deletedAt: new Date() },
      });
      if (!changed.count) throw new NotFoundException('Comment unavailable.');
      await tx.attachment.updateMany({ where: { commentId, removedAt: null }, data: { removedAt: new Date(), cleanedAt: null } });
      await activity(tx, id, actor.id, 'comment.deleted', { commentId });
      return { removed: true };
    });
  }
}
