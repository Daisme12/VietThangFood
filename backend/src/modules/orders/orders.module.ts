import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { OrderAiParserService } from './order-ai-parser.service';
import { OrderApprovalService } from './order-approval.service';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';

@Module({
  imports: [InventoryModule],
  controllers: [OrdersController],
  providers: [OrdersService, OrderApprovalService, OrderAiParserService],
  exports: [OrdersService, OrderApprovalService, OrderAiParserService],
})
export class OrdersModule {}
