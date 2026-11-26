import { Body, Controller, Delete, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { BulkUpdateSettingsDto } from './dto/settings.dto';
import { SettingsService } from './settings.service';

@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  /**
   * Trang 21: Lấy toàn bộ cấu hình hệ thống.
   * GET /api/v1/settings
   */
  @Get()
  async getAllSettings() {
    return this.settingsService.getAllSettings();
  }

  /**
   * Trang 21: Cập nhật cấu hình hệ thống (ngưỡng 24h/48h, tiền tố mã tự động, thông tin in hóa đơn).
   * PUT /api/v1/settings
   */
  @Put()
  async updateSettings(@Body() dto: BulkUpdateSettingsDto) {
    return this.settingsService.updateSettings(dto);
  }

  /**
   * Lấy danh sách báo cáo lỗi & log cho Admin.
   * GET /api/v1/settings/error-logs
   */
  @Get('error-logs')
  async listErrorLogs() {
    return this.settingsService.listErrorLogs();
  }

  /**
   * Ghi nhận báo lỗi từ người dùng kèm log kỹ thuật tại thời điểm lỗi.
   * POST /api/v1/settings/error-logs
   */
  @Post('error-logs')
  async createErrorLog(
    @Body()
    body: {
      userNote: string;
      userName?: string;
      route?: string;
      userAgent?: string;
      logs?: Array<{
        time: string;
        source: string;
        message: string;
        detail?: string;
      }>;
    },
  ) {
    return this.settingsService.createErrorLog(body);
  }

  /**
   * Đánh dấu báo lỗi đã được Admin xử lý.
   * PATCH /api/v1/settings/error-logs/:id/resolve
   */
  @Patch('error-logs/:id/resolve')
  async resolveErrorLog(@Param('id') id: string) {
    return this.settingsService.resolveErrorLog(id);
  }

  /**
   * Xoá toàn bộ nhật ký lỗi.
   * DELETE /api/v1/settings/error-logs
   */
  @Delete('error-logs')
  async clearErrorLogs() {
    return this.settingsService.clearErrorLogs();
  }

  /**
   * Lấy kế hoạch quy đổi mẻ sản xuất (số mẻ sửa, món ẩn, món thêm) từ MySQL.
   * GET /api/v1/settings/kitchen-batch-plan?dateKey=...
   */
  @Get('kitchen-batch-plan')
  async getKitchenBatchPlan(@Query('dateKey') dateKey = '') {
    return this.settingsService.getKitchenBatchPlan(dateKey);
  }

  /**
   * Lưu kế hoạch quy đổi mẻ sản xuất lên MySQL (đồng bộ đa thiết bị).
   * PUT /api/v1/settings/kitchen-batch-plan
   */
  @Put('kitchen-batch-plan')
  async saveKitchenBatchPlan(
    @Body()
    body: {
      dateKey: string;
      overrides?: Record<string, number>;
      hiddenSkus?: string[];
      addedItems?: any[];
    },
  ) {
    return this.settingsService.saveKitchenBatchPlan(body);
  }

  /**
   * Khôi phục mặc định kế hoạch quy đổi mẻ sản xuất trên MySQL.
   * DELETE /api/v1/settings/kitchen-batch-plan?dateKey=...
   */
  @Delete('kitchen-batch-plan')
  async resetKitchenBatchPlan(@Query('dateKey') dateKey = '') {
    return this.settingsService.resetKitchenBatchPlan(dateKey);
  }
}

