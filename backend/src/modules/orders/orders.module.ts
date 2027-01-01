import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { CloudinaryService } from './cloudinary.service';
import { OrderAiParserService } from './order-ai-parser.service';
import { OrderApprovalService } from './order-approval.service';
import { OrderRolloverService } from './order-rollover.service';
import { OrdersController } from './orders.controller';
import { OrdersService } from './orders.service';
import { PxkSlipScannerService } from './pxk-slip-scanner.service';

@Module({
  imports: [InventoryModule],
  controllers: [OrdersController],
  providers: [
    OrdersService,
    OrderRolloverService,
    OrderApprovalService,
    OrderAiParserService,
    PxkSlipScannerService,
    CloudinaryService,
  ],
  exports: [
    OrdersService,
    OrderRolloverService,
    OrderApprovalService,
    OrderAiParserService,
    PxkSlipScannerService,
    CloudinaryService,
  ],
})
export class OrdersModule {}
