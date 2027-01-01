import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { syncUnpaidOrdersVat } from '../../common/utils/sync-orders-vat.util';
import { resolveActorUserId } from '../../common/utils/resolve-actor.util';
import {
  ApproveOrderParamDto,
  ApproveOrderResultDto,
  BulkApproveGreenYellowDto,
} from './dto/order-approval.dto';
import {
  CancelOrderDto,
  CreateOrderDto,
  DeliverOrderDto,
  QueryOrdersDto,
  UpdateOrderDto,
} from './dto/create-order.dto';
import { ParseAiOrderDto, SaveAiAliasesDto } from './dto/ai-order.dto';
import { ConfirmPxkBatchDto, ScanPxkSlipsDto } from './dto/scan-pxk-slip.dto';
import { OrderAiParserService } from './order-ai-parser.service';
import { OrderApprovalService } from './order-approval.service';
import { OrdersService } from './orders.service';
import { PxkSlipScannerService } from './pxk-slip-scanner.service';

@Controller('orders')
export class OrdersController {
  constructor(
    private readonly orderApprovalService: OrderApprovalService,
    private readonly ordersService: OrdersService,
    private readonly orderAiParserService: OrderAiParserService,
    private readonly pxkSlipScannerService: PxkSlipScannerService,
    private readonly prisma: PrismaService,
  ) {}

  /**
   * Trang 2: Danh sách đơn hàng toàn hệ thống với bộ lọc nâng cao.
   * GET /api/v1/orders
   */
  @Get()
  async listOrders(@Query() query: QueryOrdersDto) {
    return this.ordersService.listOrders(query);
  }

  /**
   * Trang 3: Danh sách đơn chờ duyệt kèm đánh giá nhanh tồn kho Xanh - Vàng - Đỏ.
   * GET /api/v1/orders/pending-approval
   */
  @Get('pending-approval')
  async getPendingOrdersForApproval() {
    return this.orderApprovalService.getPendingOrdersWithStockPreview();
  }

  /**
   * Trang 4: Đơn hôm nay (Đi đơn) gom theo Khách hàng & Địa điểm + Thông tin in phiếu giao hàng.
   * GET /api/v1/orders/today-delivery
   */
  @Get('today-delivery')
  async getTodayOrdersForDelivery(@Query('date') date?: string) {
    return this.ordersService.getTodayOrdersGroupedByCustomerAndLocation(date);
  }

  /**
   * Trang 6: Danh sách đơn đã hủy.
   * GET /api/v1/orders/cancelled
   */
  @Get('cancelled')
  async listCancelledOrders() {
    return this.ordersService.listCancelledOrders();
  }

  /**
   * Đồng bộ lại % VAT cho toàn bộ đơn chưa thu tiền theo data Sản phẩm & Điểm giao hàng hiện tại.
   * POST /api/v1/orders/sync-vat
   */
  @Post('sync-vat')
  async syncUnpaidOrdersVatNow() {
    return syncUnpaidOrdersVat(this.prisma);
  }

  /**
   * Đánh dấu / huỷ đánh dấu "Đã duyệt giao" cho danh sách PGH (không tự tạo PXK).
   * PATCH /api/v1/orders/delivery-approval
   */
  @Patch('delivery-approval')
  async setDeliveryApproval(
    @Body() body: { orderIds?: number[]; approved?: boolean },
  ) {
    return this.ordersService.setDeliveryApproved(
      body?.orderIds ?? [],
      body?.approved !== false,
    );
  }

  /**
   * Chuyển toàn bộ PGH hôm nay chưa có PXK sang ngày mai và tự động ẩn PGH gốc của hôm nay.
   * POST /api/v1/orders/rollover-unfulfilled
   */
  @Post('rollover-unfulfilled')
  async rolloverUnfulfilledPgh(
    @Body()
    body?: {
      sourceDate?: string;
      targetDate?: string;
      qtyOverrides?: Record<string, Record<string, number>>;
      orderIds?: string[];
    },
    @Headers('x-user-id') headerUserId?: string,
  ) {
    const userId = await resolveActorUserId(this.prisma, headerUserId);
    return this.ordersService.rolloverUnfulfilledPghToNextDay(
      userId,
      body?.sourceDate,
      body?.targetDate,
      body?.qtyOverrides,
      body?.orderIds,
    );
  }

  /**
   * Tính lại tiền ship cho toàn bộ PXK trong tháng theo bảng giá ship hiện tại.
   * POST /api/v1/orders/recalculate-month-shipping-fees
   */
  @Post('recalculate-month-shipping-fees')
  async recalculateMonthShippingFees(
    @Body() body: { year: number; month: number },
  ) {
    return this.ordersService.recalculateMonthShippingFees(
      Number(body?.year),
      Number(body?.month),
    );
  }

  /**
   * Đọc & đối soát hàng loạt ảnh Phiếu Giao Hàng (PGH) bằng AI để chuẩn bị tạo PXK.
   * POST /api/v1/orders/scan-pxk-slips
   */
  @Post('scan-pxk-slips')
  async scanPxkSlips(@Body() dto: ScanPxkSlipsDto) {
    return this.pxkSlipScannerService.scanPxkSlips(dto.images);
  }

  /**
   * Xác nhận tạo hàng loạt PXK từ kết quả đối soát ảnh PGH (kèm SL giao thực tế & SL trả, chống tạo trùng).
   * POST /api/v1/orders/confirm-pxk-batch
   */
  @Post('confirm-pxk-batch')
  async confirmPxkBatch(
    @Body() dto: ConfirmPxkBatchDto,
    @Headers('authorization') authHeader?: string,
  ) {
    const userId = await resolveActorUserId(this.prisma, authHeader);
    return this.ordersService.createPxkBatchWithAdjustments(dto.orders, userId);
  }

  /**
   * Phân tích đơn hàng bằng Gemini 2.5 Flash (Text / Ảnh / Excel) với 3 lớp khóa MySQL.
   * POST /api/v1/orders/parse-ai
   */
  @Post('parse-ai')
  async parseOrderWithAi(@Body() dto: ParseAiOrderDto) {
    return this.orderAiParserService.parseOrdersWithAi(dto);
  }

  /**
   * Lấy danh sách từ điển viết tắt tự học (Lớp 2).
   * GET /api/v1/orders/ai-aliases
   */
  @Get('ai-aliases')
  async getAiAliases() {
    return this.orderAiParserService.getAliasesDetailed();
  }

  /**
   * Lưu bổ sung các từ viết tắt tự học vào MySQL.
   * POST /api/v1/orders/ai-aliases
   */
  @Post('ai-aliases')
  async saveAiAliases(@Body() dto: SaveAiAliasesDto) {
    return this.orderAiParserService.saveAliases(dto.entries);
  }

  /**
   * Xóa 1 từ viết tắt khỏi từ điển tự học.
   * DELETE /api/v1/orders/ai-aliases?kind=product&phrase=...
   */
  @Delete('ai-aliases')
  async deleteAiAlias(
    @Query('kind') kind: 'product' | 'location',
    @Query('phrase') phrase: string,
  ) {
    return this.orderAiParserService.deleteAlias(kind, phrase);
  }

  /**
   * Trang 2: Tạo đơn hàng mới (Sinh mã tự động DH-YYYYMMDD-XXX).
   * POST /api/v1/orders
   */
  @Post()
  async createOrder(
    @Body() dto: CreateOrderDto,
    @Headers('authorization') authHeader?: string,
  ) {
    const userId = await resolveActorUserId(this.prisma, authHeader);
    return this.ordersService.createOrder(dto, userId);
  }

  /**
   * Tạo Phiếu xuất kho (PXK) từ Phiếu giao hàng (PGH) và lưu xuống MySQL.
   * POST /api/v1/orders/:orderId/create-pxk
   */
  @Post(':orderId/create-pxk')
  async createPxkFromOrder(
    @Param() params: ApproveOrderParamDto,
    @Body() body?: { code?: string; preventDuplicate?: boolean },
    @Headers('authorization') authHeader?: string,
  ) {
    const userId = await resolveActorUserId(this.prisma, authHeader);
    return this.ordersService.createPxkFromOrder(
      params.orderId,
      userId,
      body?.code,
      Boolean(body?.preventDuplicate),
    );
  }

  /**
   * Tải ảnh phiếu giao hàng / PXK lên Cloudinary và gắn URL vào phiếu.
   * POST /api/v1/orders/:orderId/slip-image
   */
  @Post(':orderId/slip-image')
  async uploadOrderSlipImage(
    @Param() params: ApproveOrderParamDto,
    @Body() body: { imageBase64: string; mimeType?: string },
  ) {
    return this.ordersService.uploadOrderSlipImage(
      params.orderId,
      body?.imageBase64,
      body?.mimeType,
    );
  }

  /**
   * Trang 2: Cập nhật đơn hàng (Đơn Đã giao cấm sửa).
   * PATCH /api/v1/orders/:orderId
   */
  @Patch(':orderId')
  async updateOrder(
    @Param() params: ApproveOrderParamDto,
    @Body() dto: UpdateOrderDto,
  ) {
    return this.ordersService.updateOrder(params.orderId, dto);
  }

  /**
   * Ẩn đơn hàng (soft-delete: cập nhật is_hidden = 1 trong MySQL để không mất dữ liệu).
   * PATCH /api/v1/orders/:orderId/hide
   */
  @Patch(':orderId/hide')
  async hideOrder(@Param() params: ApproveOrderParamDto) {
    return this.ordersService.setOrderHidden(params.orderId, true);
  }

  /**
   * Cập nhật trạng thái thanh toán công nợ (Đã thu / Chưa thu) cho đơn hàng.
   * PATCH /api/v1/orders/:orderId/paid
   */
  @Patch(':orderId/paid')
  async setOrderPaid(
    @Param() params: ApproveOrderParamDto,
    @Body() body: { isPaid: boolean },
  ) {
    return this.ordersService.setOrderPaid(
      params.orderId,
      Boolean(body?.isPaid),
    );
  }

  /**
   * Trang 2 & Trang 6: Hủy đơn hàng (Bắt buộc có lý do hủy cancelReason).
   * POST /api/v1/orders/:orderId/cancel
   */
  @Post(':orderId/cancel')
  async cancelOrder(
    @Param() params: ApproveOrderParamDto,
    @Body() dto: CancelOrderDto,
  ) {
    return this.ordersService.cancelOrder(params.orderId, dto);
  }

  /**
   * Trang 6: Khôi phục đơn đã hủy về trạng thái Nháp (draft).
   * POST /api/v1/orders/:orderId/restore-draft
   */
  @Post(':orderId/restore-draft')
  async restoreCancelledOrderToDraft(@Param() params: ApproveOrderParamDto) {
    return this.ordersService.restoreCancelledOrderToDraft(params.orderId);
  }

  /**
   * Trang 3: Duyệt đơn lẻ theo thuật toán Xanh - Vàng - Đỏ.
   * POST /api/v1/orders/:orderId/approve
   */
  @Post(':orderId/approve')
  async approveOrder(
    @Param() params: ApproveOrderParamDto,
    @Headers('authorization') authHeader?: string,
  ): Promise<ApproveOrderResultDto> {
    const userId = await resolveActorUserId(this.prisma, authHeader);
    return this.orderApprovalService.approveOrder(params.orderId, userId);
  }

  /**
   * Trang 3: Duyệt hàng loạt đơn Xanh & Vàng (Ưu tiên đơn hạn 24h/48h trước, sau đó theo created_at ASC).
   * POST /api/v1/orders/approve-bulk-green-yellow
   */
  @Post('approve-bulk-green-yellow')
  async approveBulkGreenAndYellow(
    @Body() body: BulkApproveGreenYellowDto,
    @Headers('authorization') authHeader?: string,
  ) {
    const userId = await resolveActorUserId(this.prisma, authHeader);
    return this.orderApprovalService.approveAllGreenAndYellowOrders(
      userId,
      body.orderIds,
    );
  }

  /**
   * Trang 5: Xác nhận Phiếu xuất kho (Giao hàng) & xử lý Giao bù.
   * POST /api/v1/orders/:orderId/deliver
   */
  @Post(':orderId/deliver')
  async deliverOrder(
    @Param() params: ApproveOrderParamDto,
    @Body() dto: DeliverOrderDto,
    @Headers('authorization') authHeader?: string,
  ) {
    const userId = await resolveActorUserId(this.prisma, authHeader);
    return this.ordersService.deliverOrder(params.orderId, dto, userId);
  }
}
