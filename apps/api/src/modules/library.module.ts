import { Module } from '@nestjs/common';
import { SpreadsheetsController } from '../controllers/spreadsheets.controller';
import { TemplatesController } from '../controllers/templates.controller';
import { SpreadsheetsService } from '../services/spreadsheets.service';
import { TemplatesService } from '../services/templates.service';
import { AuthModule } from './auth.module';
import { TasksModule } from './tasks.module';

@Module({
  imports: [AuthModule, TasksModule],
  controllers: [TemplatesController, SpreadsheetsController],
  providers: [TemplatesService, SpreadsheetsService],
})
export class LibraryModule {}
