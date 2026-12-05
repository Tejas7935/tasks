import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { SessionGuard, type AuthRequest } from '../guards/session.guard';
import { KnowledgeService } from '../services/knowledge.service';
import { reserveSchema } from '../validators/attachments.input';
import { parse } from '../validators/common';
import {
  archiveArticleInput,
  articleCommentInput,
  articleFilterInput,
  createArticleInput,
  createKnowledgeBaseInput,
  updateArticleInput,
  updateKnowledgeBaseInput,
} from '../validators/knowledge.input';

@Controller('knowledge')
@UseGuards(SessionGuard)
export class KnowledgeController {
  constructor(@Inject(KnowledgeService) private readonly service: KnowledgeService) {}

  @Get('bases')
  listBases(@Req() req: AuthRequest) {
    return this.service.listBases(req.actor);
  }

  @Post('bases')
  createBase(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.service.createBase(req.actor, parse(createKnowledgeBaseInput, body));
  }

  @Get('bases/:idOrKey')
  kbTree(@Req() req: AuthRequest, @Param('idOrKey') idOrKey: string) {
    return this.service.kbTree(req.actor, idOrKey);
  }

  @Patch('bases/:idOrKey')
  updateBase(@Req() req: AuthRequest, @Param('idOrKey') idOrKey: string, @Body() body: unknown) {
    return this.service.updateBase(req.actor, idOrKey, parse(updateKnowledgeBaseInput, body));
  }

  @Get('articles')
  queryArticles(@Req() req: AuthRequest, @Query() query: unknown) {
    return this.service.queryArticles(req.actor, parse(articleFilterInput, query));
  }

  @Post('articles')
  createArticle(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.service.createArticle(req.actor, parse(createArticleInput, body));
  }

  @Get('articles/:idOrKey')
  detail(@Req() req: AuthRequest, @Param('idOrKey') idOrKey: string) {
    return this.service.articleDetail(req.actor, idOrKey);
  }

  @Patch('articles/:idOrKey')
  updateArticle(@Req() req: AuthRequest, @Param('idOrKey') idOrKey: string, @Body() body: unknown) {
    return this.service.updateArticle(req.actor, idOrKey, parse(updateArticleInput, body));
  }

  @Delete('articles/:idOrKey')
  deleteDraft(@Req() req: AuthRequest, @Param('idOrKey') idOrKey: string) {
    return this.service.deleteDraft(req.actor, idOrKey);
  }

  @Put('articles/:idOrKey/archive')
  archiveArticle(@Req() req: AuthRequest, @Param('idOrKey') idOrKey: string, @Body() body: unknown) {
    return this.service.archiveArticle(req.actor, idOrKey, parse(archiveArticleInput, body).archived);
  }

  @Post('articles/:idOrKey/revisions/:revisionId/restore')
  restoreRevision(@Req() req: AuthRequest, @Param('idOrKey') idOrKey: string, @Param('revisionId') revisionId: string) {
    return this.service.restoreRevision(req.actor, idOrKey, revisionId);
  }

  @Post('articles/:idOrKey/comments')
  addComment(@Req() req: AuthRequest, @Param('idOrKey') idOrKey: string, @Body() body: unknown) {
    const parsed = parse(articleCommentInput, body);
    return this.service.addComment(req.actor, idOrKey, parsed.body, parsed.mentions);
  }

  @Patch('articles/:idOrKey/comments/:commentId')
  editComment(
    @Req() req: AuthRequest,
    @Param('idOrKey') idOrKey: string,
    @Param('commentId') commentId: string,
    @Body() body: unknown,
  ) {
    const parsed = parse(articleCommentInput, body);
    return this.service.editComment(req.actor, idOrKey, commentId, parsed.body, parsed.mentions);
  }

  @Delete('articles/:idOrKey/comments/:commentId')
  deleteComment(@Req() req: AuthRequest, @Param('idOrKey') idOrKey: string, @Param('commentId') commentId: string) {
    return this.service.deleteComment(req.actor, idOrKey, commentId);
  }

  @Post('articles/:idOrKey/files')
  reserveFile(@Req() req: AuthRequest, @Param('idOrKey') idOrKey: string, @Body() body: unknown) {
    return this.service.reserveFile(req.actor, idOrKey, parse(reserveSchema, body));
  }

  @Post('articles/:idOrKey/files/:fileId/finalize')
  finishFile(@Req() req: AuthRequest, @Param('idOrKey') idOrKey: string, @Param('fileId') fileId: string) {
    return this.service.finishFile(req.actor, idOrKey, fileId);
  }

  @Get('articles/:idOrKey/files/:fileId/download')
  async downloadFile(
    @Req() req: AuthRequest,
    @Param('idOrKey') idOrKey: string,
    @Param('fileId') fileId: string,
    @Query('preview') preview: string,
    @Res() res: Response,
  ) {
    const location = await this.service.downloadFile(req.actor, idOrKey, fileId, preview);
    res.setHeader('Cache-Control', 'private, no-store');
    res.redirect(location);
  }

  @Delete('articles/:idOrKey/files/:fileId')
  removeFile(@Req() req: AuthRequest, @Param('idOrKey') idOrKey: string, @Param('fileId') fileId: string) {
    return this.service.removeFile(req.actor, idOrKey, fileId);
  }

  @Put('articles/:idOrKey/tasks/:taskId')
  linkTask(@Req() req: AuthRequest, @Param('idOrKey') idOrKey: string, @Param('taskId') taskId: string) {
    return this.service.linkTask(req.actor, idOrKey, taskId, true);
  }

  @Delete('articles/:idOrKey/tasks/:taskId')
  unlinkTask(@Req() req: AuthRequest, @Param('idOrKey') idOrKey: string, @Param('taskId') taskId: string) {
    return this.service.linkTask(req.actor, idOrKey, taskId, false);
  }
}
