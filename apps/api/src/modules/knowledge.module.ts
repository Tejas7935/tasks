import { Module } from '@nestjs/common';
import { KnowledgeController } from '../controllers/knowledge.controller';
import { KnowledgeRepository } from '../repositories/knowledge.repository';
import { KnowledgeService } from '../services/knowledge.service';
import { AuthModule } from './auth.module';
import { TasksModule } from './tasks.module';

@Module({
  imports: [AuthModule, TasksModule],
  controllers: [KnowledgeController],
  providers: [KnowledgeService, KnowledgeRepository],
  exports: [KnowledgeService],
})
export class KnowledgeModule {}
