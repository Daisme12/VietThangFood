import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import {
  QueryZaloLogsDto,
  QueryZaloSourcesDto,
  UpdateZaloSourceDto,
  UpsertZaloSourceDto,
  ZaloInboundDto,
} from './dto/zalo.dto';
import { ZaloService } from './zalo.service';

@Controller('zalo')
export class ZaloController {
  constructor(private readonly zaloService: ZaloService) {}

  /**
   * Webhook nhận tin nhắn Zalo từ n8n (Text / Ảnh / PDF / Excel).
   * Xác thực qua header `x-zalo-secret`, trả 200 OK tức thì để không bao giờ miss tin.
   */
  @Post('inbound')
  @HttpCode(200)
  async handleInbound(
    @Headers('x-zalo-secret') secret: string | undefined,
    @Body() dto: ZaloInboundDto,
  ) {
    this.zaloService.verifyWebhookSecret(secret);
    return this.zaloService.handleInbound(dto);
  }

  /**
   * Xem/tải file gốc (ảnh/PDF/Excel) đã sao lưu trên server để đối chiếu đơn hàng.
   */
  @Get('files/:month/:fileName')
  async serveBackupFile(
    @Param('month') month: string,
    @Param('fileName') fileName: string,
    @Res() res: Response,
  ) {
    const fullPath = this.zaloService.resolveBackupFilePath(month, fileName);
    return res.sendFile(fullPath);
  }

  @Get('sources')
  async listSources(@Query() query: QueryZaloSourcesDto) {
    return this.zaloService.listSources(query);
  }

  @Post('sources')
  async upsertSource(@Body() dto: UpsertZaloSourceDto) {
    return this.zaloService.upsertSource(dto);
  }

  @Patch('sources/:id')
  async updateSource(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateZaloSourceDto,
  ) {
    return this.zaloService.updateSource(id, dto);
  }

  @Delete('sources/:id')
  async deleteSource(@Param('id', ParseIntPipe) id: number) {
    return this.zaloService.deleteSource(id);
  }

  @Get('logs')
  async listLogs(@Query() query: QueryZaloLogsDto) {
    return this.zaloService.listLogs(query);
  }

  @Patch('logs/read-all')
  async markAllLogsRead(@Body() body?: { status?: string; ids?: string[] }) {
    return this.zaloService.markAllLogsRead(body);
  }

  @Patch('logs/:id/read')
  async markLogRead(
    @Param('id') id: string,
    @Body() body?: { isRead?: boolean },
  ) {
    return this.zaloService.markLogRead(id, body?.isRead ?? true);
  }

  @Delete('logs/:id')
  async deleteLog(@Param('id') id: string) {
    return this.zaloService.deleteLog(id);
  }

  @Delete('logs')
  async deleteLogsBulk(
    @Query('mode') mode?: string,
    @Query('status') status?: string,
  ) {
    return this.zaloService.deleteLogsBulk({ mode, status });
  }
}
