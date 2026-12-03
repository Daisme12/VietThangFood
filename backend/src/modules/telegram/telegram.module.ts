import { Module } from '@nestjs/common';
import { OrdersModule } from '../orders/orders.module';
import { ReportsModule } from '../reports/reports.module';
import { TelegramAgentService } from './telegram-agent.service';
import { TelegramController } from './telegram.controller';
import { TelegramService } from './telegram.service';

@Module({
  imports: [OrdersModule, ReportsModule],
  controllers: [TelegramController],
  providers: [TelegramService, TelegramAgentService],
  exports: [TelegramService, TelegramAgentService],
})
export class TelegramModule {}
