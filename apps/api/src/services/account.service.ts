import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import type { z } from 'zod';
import { AccountsRepository } from '../repositories/accounts.repository';
import { digest, equal, newToken, passwordHash } from '../utils/account-tokens';
import { sessionMs } from '../utils/session-cookie';
import type { acceptInput, credentials, ownerInput, registerInput, workspaceSetupInput } from '../validators/auth.input';

@Injectable()
export class AccountService {
  constructor(@Inject(AccountsRepository) private readonly repository: AccountsRepository) {}

  findSession(token: string) {
    return this.repository.findSession(digest(token));
  }

  async createSession(userId: string) {
    const token = newToken();
    await this.repository.saveSession(digest(token), userId, new Date(Date.now() + sessionMs));
    return token;
  }

  async endSession(token?: string) {
    if (token) await this.repository.removeSession(digest(token));
    return { signedOut: true };
  }

  async invite(workspaceId: string, email: string) {
    if (await this.repository.emailInUse(email)) throw new ConflictException('This person already has an account.');
    const token = newToken();
    await this.repository.createInvitation(workspaceId, email, digest(token), new Date(Date.now() + 7 * 86400000));
    return { path: '/?invite=' + token };
  }

  listInvitations(workspaceId: string) {
    return this.repository.listInvitations(workspaceId);
  }

  async revokeInvitation(workspaceId: string, email: string) {
    await this.repository.revokeInvitation(workspaceId, email);
    return { removed: true };
  }

  async provisionOwner(input: z.infer<typeof ownerInput>) {
    return this.repository.provisionOwner(input, await passwordHash(input.password));
  }

  createWorkspace(userId: string, input: z.infer<typeof workspaceSetupInput>) {
    return this.repository.createWorkspace(userId, input);
  }

  async login(input: z.infer<typeof credentials>) {
    const user = await this.repository.findForLogin(input.email);
    const checked = await passwordHash(input.password, user?.passwordHash.split(':')[0] ?? '00000000000000000000000000000000');
    if (!user || !equal(checked, user.passwordHash)) throw new UnauthorizedException('Email or password is incorrect.');
    const { passwordHash: _, ...profile } = user;
    return profile;
  }

  authStatus() {
    return this.repository.authStatus();
  }

  publicBranding() {
    return this.repository.publicBranding();
  }

  publicLogo() {
    return this.repository.publicLogo();
  }

  invitationDetails(token: string) {
    return this.repository.invitationDetails(digest(token));
  }

  async register(input: z.infer<typeof registerInput>) {
    return this.repository.registerAccount(input, await passwordHash(input.password));
  }

  async accept(input: z.infer<typeof acceptInput>) {
    return this.repository.acceptInvitation(digest(input.token), input, await passwordHash(input.password));
  }

  async createMember(workspaceId: string, input: { name: string; email: string; password: string; timezone?: string }) {
    if (await this.repository.emailInUse(input.email)) throw new ConflictException('This person already has an account.');
    return this.repository.createMember(workspaceId, input, await passwordHash(input.password));
  }
}
