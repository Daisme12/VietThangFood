import { Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { InventoryProductionService } from './inventory-production.service';
import { InventoryPurchaseService } from './inventory-purchase.service';
import { InventoryReportService } from './inventory-report.service';
import { InventoryStocktakeService } from './inventory-stocktake.service';

export {
  InventoryReportRow,
  PurchaseReceiptGroupView,
  PurchaseReceiptLineView,
  StocktakeSheetRow,
} from './inventory.types';

@Injectable()
export class InventoryService {
  private readonly purchaseService: InventoryPurchaseService;
  private readonly productionService: InventoryProductionService;
  private readonly stocktakeService: InventoryStocktakeService;
  private readonly reportService: InventoryReportService;

  constructor(
    prisma: PrismaService,
    @Optional() purchaseService?: InventoryPurchaseService,
    @Optional() productionService?: InventoryProductionService,
    @Optional() stocktakeService?: InventoryStocktakeService,
    @Optional() reportService?: InventoryReportService,
  ) {
    this.purchaseService =
      purchaseService ?? new InventoryPurchaseService(prisma);
    this.productionService =
      productionService ?? new InventoryProductionService(prisma);
    this.stocktakeService =
      stocktakeService ??
      new InventoryStocktakeService(prisma, this.productionService);
    this.reportService = reportService ?? new InventoryReportService(prisma);
  }

  getInventoryCatalogs() {
    return this.reportService.getInventoryCatalogs();
  }

  getPurchaseReceipts(
    ...args: Parameters<InventoryPurchaseService['getPurchaseReceipts']>
  ) {
    return this.purchaseService.getPurchaseReceipts(...args);
  }

  createPurchaseReceipt(
    ...args: Parameters<InventoryPurchaseService['createPurchaseReceipt']>
  ) {
    return this.purchaseService.createPurchaseReceipt(...args);
  }

  updatePurchaseReceipt(
    ...args: Parameters<InventoryPurchaseService['updatePurchaseReceipt']>
  ) {
    return this.purchaseService.updatePurchaseReceipt(...args);
  }

  deletePurchaseReceipt(
    ...args: Parameters<InventoryPurchaseService['deletePurchaseReceipt']>
  ) {
    return this.purchaseService.deletePurchaseReceipt(...args);
  }

  getProductionReceipts(
    ...args: Parameters<InventoryProductionService['getProductionReceipts']>
  ) {
    return this.productionService.getProductionReceipts(...args);
  }

  deleteProductionReceipt(
    ...args: Parameters<InventoryProductionService['deleteProductionReceipt']>
  ) {
    return this.productionService.deleteProductionReceipt(...args);
  }

  updateProductionReceipt(
    ...args: Parameters<InventoryProductionService['updateProductionReceipt']>
  ) {
    return this.productionService.updateProductionReceipt(...args);
  }

  syncAutoProductionReceiptsInRange(
    ...args: Parameters<
      InventoryProductionService['syncAutoProductionReceiptsInRange']
    >
  ) {
    return this.productionService.syncAutoProductionReceiptsInRange(...args);
  }

  syncAutoProductionReceiptForDate(
    ...args: Parameters<
      InventoryProductionService['syncAutoProductionReceiptForDate']
    >
  ) {
    return this.productionService.syncAutoProductionReceiptForDate(...args);
  }

  submitDailyProduction(
    ...args: Parameters<InventoryProductionService['submitDailyProduction']>
  ) {
    return this.productionService.submitDailyProduction(...args);
  }

  getDailyStocktakeSheet(
    ...args: Parameters<InventoryStocktakeService['getDailyStocktakeSheet']>
  ) {
    return this.stocktakeService.getDailyStocktakeSheet(...args);
  }

  submitDailyStocktake(
    ...args: Parameters<InventoryStocktakeService['submitDailyStocktake']>
  ) {
    return this.stocktakeService.submitDailyStocktake(...args);
  }

  getWasteLossHistory(
    ...args: Parameters<InventoryStocktakeService['getWasteLossHistory']>
  ) {
    return this.stocktakeService.getWasteLossHistory(...args);
  }

  recordWasteLoss(
    ...args: Parameters<InventoryStocktakeService['recordWasteLoss']>
  ) {
    return this.stocktakeService.recordWasteLoss(...args);
  }

  getInventoryMovementReport(
    ...args: Parameters<InventoryReportService['getInventoryMovementReport']>
  ) {
    return this.reportService.getInventoryMovementReport(...args);
  }

  reconcileProductStock(
    ...args: Parameters<InventoryReportService['reconcileProductStock']>
  ) {
    return this.reportService.reconcileProductStock(...args);
  }

  getOverview() {
    return this.reportService.getOverview();
  }
}
