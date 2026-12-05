import { type CanActivate, type ExecutionContext, ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import type { Request } from 'express';
import type { Account, Actor } from '../models/actor';
import { AccountService } from '../services/account.service';
import { requestToken } from '../utils/session-cookie';

export type AuthRequest = Request & { actor: Actor };
export type AccountRequest = Request & { account: Account };

async function signedInAccount(request: Request, accounts: AccountService) {
  const raw = requestToken(request);
  if (!raw || !/^[a-f0-9]{64}$/.test(raw)) throw new UnauthorizedException('Sign in to continue.');
  const session = await accounts.findSession(raw);
  if (!session || session.expiresAt <= new Date()) throw new UnauthorizedException('Sign in to continue.');
  return session.user;
}

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(AccountService) private readonly accounts: AccountService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthRequest>();
    const account = await signedInAccount(request, this.accounts);
    if (!account.workspaceId) throw new ForbiddenException('Create your workspace before continuing.');
    request.actor = { ...account, workspaceId: account.workspaceId };
    return true;
  }
}

@Injectable()
export class AccountSessionGuard implements CanActivate {
  constructor(@Inject(AccountService) private readonly accounts: AccountService) {}

  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AccountRequest>();
    request.account = await signedInAccount(request, this.accounts);
    return true;
  }
}
