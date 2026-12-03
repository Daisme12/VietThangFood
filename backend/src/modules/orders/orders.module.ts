import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { OrderAiParserService } from './order-ai-parser.service';
import { OrderApprovalService } from './order-approval.service';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { PxkSlipScannerService } from './pxk-slip-scanner.service';

@Module({
  imports: [InventoryModule],
  controllers: [OrdersController],
  providers: [
    OrdersService,
    OrderApprovalService,
    OrderAiParserService,
    PxkSlipScannerService,
  ],
  exports: [
    OrdersService,
    OrderApprovalService,
    OrderAiParserService,
    PxkSlipScannerService,
  ],
})
export class OrdersModule {}
