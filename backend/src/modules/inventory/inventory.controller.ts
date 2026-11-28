import { Body, Controller, Delete, Get, Headers, Post, Put, Query } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { resolveActorUserId } from '../../common/utils/resolve-actor.util';
import {
  CreatePurchaseReceiptDto,
  InventoryReportQueryDto,
  PurchaseFilterQueryDto,
  RecordWasteLossDto,
  SubmitDailyStocktakeDto,
} from './dto/inventory.dto';
import { InventoryService } from './inventory.service';

@Controller('inventory')
export class InventoryController {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Danh mục Nhà cung cấp, Nguyên vật liệu, Thành phẩm dùng cho các bộ lọc & popup Kho
   */
  @Get('catalogs')
  async getCatalogs() {
    return this.inventoryService.getInventoryCatalogs();
  }

  /**
   * Tổng quan tồn kho tức thời
   */
  @Get('overview')
  async getOverview() {
    return this.inventoryService.getOverview();
  }

  // ==========================================================================
  // TRANG 11: DANH SÁCH HÀNG NHẬP & TẠO PHIẾU NHẬP (purchase_items)
  // ==========================================================================

  @Get('purchases')
  async getPurchaseReceipts(@Query() query: PurchaseFilterQueryDto) {
    return this.inventoryService.getPurchaseReceipts(query);
  }

  @Post('purchases')
  async createPurchaseReceipt(
    @Body() dto: CreatePurchaseReceiptDto,
    @Headers('authorization') authHeader?: string,
  ) {
    const userId = await resolveActorUserId(this.prisma, authHeader);
    return this.inventoryService.createPurchaseReceipt(dto, userId);
  }

  @Put('purchases')
  async updatePurchaseReceipt(
    @Query('code') code: string,
    @Body() dto: CreatePurchaseReceiptDto,
    @Headers('authorization') authHeader?: string,
  ) {
    const userId = await resolveActorUserId(this.prisma, authHeader);
    return this.inventoryService.updatePurchaseReceipt(code, dto, userId);
  }

  @Delete('purchases')
  async deletePurchaseReceipt(@Query('code') code: string) {
    return this.inventoryService.deletePurchaseReceipt(code);
  }

  // ==========================================================================
  // TRANG 12: KIỂM KÊ CUỐI NGÀY (stock_movements: adjustment)
  // ==========================================================================

  @Get('stocktake-sheet')
  async getDailyStocktakeSheet(@Query('date') date?: string) {
    return this.inventoryService.getDailyStocktakeSheet(date);
  }

  @Post('stocktake')
  async submitDailyStocktake(
    @Body() dto: SubmitDailyStocktakeDto,
    @Headers('authorization') authHeader?: string,
  ) {
    const userId = await resolveActorUserId(this.prisma, authHeader);
    return this.inventoryService.submitDailyStocktake(dto, userId);
  }

  @Get('production-receipts')
  async getProductionReceipts(
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('keyword') keyword?: string,
  ) {
    return this.inventoryService.getProductionReceipts({
      fromDate,
      toDate,
      keyword,
    });
  }

  @Put('production-receipts')
  async updateProductionReceipt(
    @Query('code') code: string,
    @Body()
    body: {
      productionDate?: string;
      note?: string;
      items: Array<{ productId: number; qty: string | number; note?: string }>;
    },
    @Headers('authorization') authHeader?: string,
  ) {
    const userId = await resolveActorUserId(this.prisma, authHeader);
    return this.inventoryService.updateProductionReceipt(code, body, userId);
  }

  @Delete('production-receipts')
  async deleteProductionReceipt(@Query('code') code: string) {
    return this.inventoryService.deleteProductionReceipt(code);
  }

  @Post('production-receipts/sync-pxk')
  async syncProductionReceiptsFromPxk(
    @Body() body: { fromDate?: string; toDate?: string },
    @Headers('authorization') authHeader?: string,
  ) {
    const userId = await resolveActorUserId(this.prisma, authHeader);
    return this.inventoryService.syncAutoProductionReceiptsInRange(
      body?.fromDate,
      body?.toDate,
      userId,
    );
  }

  @Post('daily-production')
  async submitDailyProduction(
    @Body()
    body: {
      receiptCode?: string;
      productionDate: string;
      note?: string;
      items: Array<{ productId: number; qty: string | number; note?: string }>;
    },
    @Headers('authorization') authHeader?: string,
  ) {
    const userId = await resolveActorUserId(this.prisma, authHeader);
    return this.inventoryService.submitDailyProduction(body, userId);
  }

  // ==========================================================================
  // TRANG 13: HỦY VÀ HAO HỤT (stock_movements: waste_loss)
  // ==========================================================================

  @Get('waste-loss')
  async getWasteLossHistory(
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ) {
    return this.inventoryService.getWasteLossHistory(fromDate, toDate);
  }

  @Post('waste-loss')
  async recordWasteLoss(
    @Body() dto: RecordWasteLossDto,
    @Headers('authorization') authHeader?: string,
  ) {
    const userId = await resolveActorUserId(this.prisma, authHeader);
    return this.inventoryService.recordWasteLoss(dto, userId);
  }

  @Post('reconcile-product-stock')
  async reconcileProductStock(
    @Body()
    body: {
      targetType?: 'product' | 'material';
      productId?: number;
      materialId?: number;
      wasteQty?: number;
      targetStock: number;
      onlyNegative?: boolean;
      note?: string;
      movementDate?: string;
    },
    @Headers('authorization') authHeader?: string,
  ) {
    const userId = await resolveActorUserId(this.prisma, authHeader);
    return this.inventoryService.reconcileProductStock(body, userId);
  }

  // ==========================================================================
  // TRANG 14: BÁO CÁO TỒN KHO (stock_movements report)
  // ==========================================================================

  @Get('report')
  async getInventoryReport(@Query() query: InventoryReportQueryDto) {
    return this.inventoryService.getInventoryMovementReport(query);
  }
}
