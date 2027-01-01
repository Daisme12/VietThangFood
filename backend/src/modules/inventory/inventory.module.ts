import { Module } from '@nestjs/common';
import { InventoryController } from './inventory.controller';
import { InventoryProductionService } from './inventory-production.service';
import { InventoryPurchaseService } from './inventory-purchase.service';
import { InventoryReportService } from './inventory-report.service';
import { InventoryStocktakeService } from './inventory-stocktake.service';
import { InventoryService } from './inventory.service';

@Module({
  controllers: [InventoryController],
  providers: [
    InventoryService,
    InventoryPurchaseService,
    InventoryProductionService,
    InventoryStocktakeService,
    InventoryReportService,
  ],
  exports: [
    InventoryService,
    InventoryPurchaseService,
    InventoryProductionService,
    InventoryStocktakeService,
    InventoryReportService,
  ],
})
export class InventoryModule {}
