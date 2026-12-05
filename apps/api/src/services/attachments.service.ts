import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Database } from '../db/database';
import type { Actor } from '../models/actor';
import { requireTask } from '../repositories/access.repository';
import { activity } from '../repositories/activity.repository';
import { listAttachments, lockAttachment } from '../repositories/discussion.repository';
import { reserveSchema } from '../validators/attachments.input';
import { Storage } from './storage.service';

const previews = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

@Injectable()
export class AttachmentsService {
  constructor(@Inject(Database) private readonly db: Database, @Inject(Storage) private readonly storage: Storage) {}

  async files(actor: Actor, id: string) {
    await requireTask(this.db, actor, id);
    return listAttachments(this.db, id);
  }

  async reserve(actor: Actor, id: string, raw: z.infer<typeof reserveSchema>) {
    const { commentId, ...data } = raw;
    const task = await requireTask(this.db, actor, id, !commentId);
    if (task.archivedAt) throw new BadRequestException('Restore the task before uploading files.');
    if (commentId && !await this.db.comment.count({ where: { id: commentId, taskId: id, authorId: actor.id, deletedAt: null } })) {
      throw new NotFoundException('Comment unavailable.');
    }
    const objectKey = randomUUID();
    const url = await this.storage.upload(objectKey, data.mimeType, data.size);
    const attachment = await this.db.attachment.create({ data: { ...data, objectKey, commentId, taskId: id, uploaderId: actor.id } });
    return { id: attachment.id, url };
  }

  async finish(actor: Actor, id: string, fileId: string) {
    const task = await requireTask(this.db, actor, id);
    if (task.archivedAt) throw new BadRequestException('Restore the task before uploading files.');
    const where = { id: fileId, taskId: id, uploaderId: actor.id, removedAt: null };
    return this.db.$transaction(async tx => {
      await lockAttachment(tx, fileId);
      const file = await tx.attachment.findFirst({ where });
      if (!file) throw new NotFoundException('File unavailable.');
      if (!file.readyAt) {
        if (file.createdAt.getTime() + 3600000 < Date.now()) throw new ConflictException('Upload expired. Choose the file again.');
        await requireTask(tx, actor, id, !file.commentId);
        await this.storage.finalize(file.objectKey, file.mimeType, file.size);
        await tx.attachment.update({ where: { id: fileId }, data: { readyAt: new Date() } });
        await activity(tx, id, actor.id, 'file.added', { fileId, ...(file.commentId ? {} : { fileName: file.fileName }) });
      }
      return { ready: true };
    }, { timeout: 20000 });
  }

  async download(actor: Actor, id: string, fileId: string, preview: string) {
    await requireTask(this.db, actor, id);
    const file = await this.db.attachment.findFirst({ where: { id: fileId, taskId: id, readyAt: { not: null }, removedAt: null } });
    if (!file) throw new NotFoundException('File unavailable.');
    return this.storage.download(file.objectKey, file.fileName, preview === 'true' && previews.has(file.mimeType));
  }

  async remove(actor: Actor, id: string, fileId: string) {
    return this.db.$transaction(async tx => {
      await requireTask(tx, actor, id);
      const where = { id: fileId, taskId: id, removedAt: null, ...(actor.role === 'OWNER' ? {} : { uploaderId: actor.id }) };
      const file = await tx.attachment.findFirst({ where });
      if (!file) throw new NotFoundException('File unavailable.');
      const changed = await tx.attachment.updateMany({ where, data: { removedAt: new Date(), cleanedAt: null } });
      if (changed.count && file.readyAt) await activity(tx, id, actor.id, 'file.removed', { fileId, ...(file.commentId ? {} : { fileName: file.fileName }) });
      return { removed: true };
    });
  }
}
