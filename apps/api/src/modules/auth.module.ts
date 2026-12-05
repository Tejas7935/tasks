import { Module } from '@nestjs/common';
import { AuthController } from '../controllers/auth.controller';
import { AccountSessionGuard, SessionGuard } from '../guards/session.guard';
import { AccountsRepository } from '../repositories/accounts.repository';
import { AccountService } from '../services/account.service';

@Module({
  controllers: [AuthController],
  providers: [AccountsRepository, AccountService, AccountSessionGuard, SessionGuard],
  exports: [AccountService, SessionGuard],
})
export class AuthModule {}
