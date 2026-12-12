import { Body, Controller, Post, Query } from '@nestjs/common';
import { TelegramService } from './telegram.service';

@Controller('telegram')
export class TelegramController {
  constructor(private readonly telegramService: TelegramService) {}

  /**
   * Gửi thử tin nhắn mẫu + báo cáo tổng hợp về nhóm Telegram đã cấu hình.
   * POST /api/v1/telegram/test
   */
  @Post('test')
  async sendTest(@Query('date') date?: string) {
    return this.telegramService.sendTestMessage(date);
  }

  /**
   * Nhận thông tin liên hệ từ trang Showcase công khai và chuyển tiếp về Telegram.
   * POST /api/v1/telegram/contact-inquiry
   */
  @Post('contact-inquiry')
  async sendContactInquiry(
    @Body()
    body: {
      name?: string;
      phone?: string;
      email?: string;
      topic?: string;
      message?: string;
    },
  ) {
    return this.telegramService.sendShowcaseContactInquiry(body);
  }
}
