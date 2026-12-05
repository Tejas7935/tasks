import { Body, Controller, Delete, Get, Inject, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { SessionGuard, type AuthRequest } from '../guards/session.guard';
import { CommentsService } from '../services/comments.service';
import { commentsSchema, createCommentSchema, editCommentSchema } from '../validators/comments.input';
import { parse } from '../validators/common';

@ApiTags('Discussion')
@Controller('tasks/:taskId')
@UseGuards(SessionGuard)
export class CommentsController {
  constructor(@Inject(CommentsService) private readonly service: CommentsService) {}

  @Get('comments')
  comments(@Req() req: AuthRequest, @Param('taskId') id: string, @Query() raw: unknown) {
    return this.service.comments(req.actor, id, parse(commentsSchema, raw));
  }

  @Post('comments')
  createComment(@Req() req: AuthRequest, @Param('taskId') id: string, @Body() raw: unknown) {
    return this.service.createComment(req.actor, id, parse(createCommentSchema, raw));
  }

  @Patch('comments/:commentId')
  editComment(@Req() req: AuthRequest, @Param('taskId') id: string, @Param('commentId') commentId: string, @Body() raw: unknown) {
    return this.service.editComment(req.actor, id, commentId, parse(editCommentSchema, raw));
  }

  @Delete('comments/:commentId')
  deleteComment(@Req() req: AuthRequest, @Param('taskId') id: string, @Param('commentId') commentId: string) {
    return this.service.deleteComment(req.actor, id, commentId);
  }
}
