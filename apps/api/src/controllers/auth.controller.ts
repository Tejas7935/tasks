import { Body, Controller, Get, Inject, Post, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AccountSessionGuard, type AccountRequest } from '../guards/session.guard';
import { AccountService } from '../services/account.service';
import { clearSessionCookie, requestToken, setSessionCookie } from '../utils/session-cookie';
import { acceptInput, credentials, inviteTokenQuery, registerInput, workspaceSetupInput } from '../validators/auth.input';
import { parse } from '../validators/common';

@Controller('auth')
export class AuthController {
  constructor(@Inject(AccountService) private readonly accounts: AccountService) {}

  @Get('status')
  status() {
    return this.accounts.authStatus();
  }

  @Get('branding')
  branding() {
    return this.accounts.publicBranding();
  }

  @Get('branding/logo')
  async brandingLogo(@Res() res: Response) {
    const { mimeType, bytes } = await this.accounts.publicLogo();
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(bytes);
  }

  @Get('invitation')
  invitation(@Query() query: unknown) {
    return this.accounts.invitationDetails(parse(inviteTokenQuery, query).token);
  }

  @Get('session')
  @UseGuards(AccountSessionGuard)
  session(@Req() request: AccountRequest) {
    return request.account;
  }

  @Post('register')
  async register(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
    const user = await this.accounts.register(parse(registerInput, body));
    setSessionCookie(response, await this.accounts.createSession(user.id));
    return user;
  }

  @Post('workspace')
  @UseGuards(AccountSessionGuard)
  createWorkspace(@Req() request: AccountRequest, @Body() body: unknown) {
    return this.accounts.createWorkspace(request.account.id, parse(workspaceSetupInput, body));
  }

  @Post('login')
  async login(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
    const user = await this.accounts.login(parse(credentials, body));
    setSessionCookie(response, await this.accounts.createSession(user.id));
    return user;
  }

  @Post('accept')
  async accept(@Body() body: unknown, @Res({ passthrough: true }) response: Response) {
    const user = await this.accounts.accept(parse(acceptInput, body));
    setSessionCookie(response, await this.accounts.createSession(user.id));
    return user;
  }

  @Post('logout')
  async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    const result = await this.accounts.endSession(requestToken(request));
    clearSessionCookie(response);
    return result;
  }
}
