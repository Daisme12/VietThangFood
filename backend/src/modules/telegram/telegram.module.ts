import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module';
import { ReportsModule } from '../reports/reports.module';
import { TelegramAgentService } from './telegram-agent.service';
import { TelegramController } from './telegram.controller';
import { TelegramReportsService } from './telegram-reports.service';
import { TelegramService } from './telegram.service';
import { TelegramWorkflowsService } from './telegram-workflows.service';

@Module({
  imports: [OrdersModule, ReportsModule],
  controllers: [TelegramController],
  providers: [
    TelegramReportsService,
    TelegramAgentService,
    TelegramWorkflowsService,
    TelegramService,
  ],
  exports: [
    TelegramService,
    TelegramAgentService,
    TelegramReportsService,
    TelegramWorkflowsService,
  ],
})
export class TelegramModule {}
