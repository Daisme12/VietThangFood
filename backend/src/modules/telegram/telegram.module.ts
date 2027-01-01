import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module';
import { ReportsModule } from '../reports/reports.module';
import { TelegramAgentService } from './telegram-agent.service';
import { TelegramController } from './telegram.controller';
import { TelegramReportsService } from './telegram-reports.service';
import { TelegramShipService } from './telegram-ship.service';
import { TelegramService } from './telegram.service';
import { TelegramWorkflowsService } from './telegram-workflows.service';
import { TelegramFinanceWorkflow } from './workflows/telegram-finance.workflow';
import { TelegramOrderWorkflow } from './workflows/telegram-order.workflow';
import { TelegramPxkWorkflow } from './workflows/telegram-pxk.workflow';
import { TelegramShipperWorkflow } from './workflows/telegram-shipper.workflow';

@Module({
  imports: [OrdersModule, ReportsModule],
  controllers: [TelegramController],
  providers: [
    TelegramReportsService,
    TelegramAgentService,
    TelegramOrderWorkflow,
    TelegramPxkWorkflow,
    TelegramFinanceWorkflow,
    TelegramShipperWorkflow,
    TelegramWorkflowsService,
    TelegramService,
    TelegramShipService,
  ],
  exports: [
    TelegramService,
    TelegramShipService,
    TelegramAgentService,
    TelegramReportsService,
    TelegramWorkflowsService,
  ],
})
export class TelegramModule {}
