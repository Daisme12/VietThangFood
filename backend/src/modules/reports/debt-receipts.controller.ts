import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { resolveActorUserId } from '../../common/utils/resolve-actor.util';
import {
  CreateDebtReceiptInput,
  DebtReceiptsService,
} from './debt-receipts.service';

@Controller('debt-receipts')
export class DebtReceiptsController {
  constructor(
    private readonly debtReceiptsService: DebtReceiptsService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  async list(
    @Query('month') month?: string,
    @Query('customerId') customerId?: string,
    @Query('locationId') locationId?: string,
  ) {
    return this.debtReceiptsService.listReceipts({
      month: month || undefined,
      customerId: customerId ? Number(customerId) : undefined,
      locationId: locationId ? Number(locationId) : undefined,
    });
  }

  @Post()
  async create(
    @Body() body: CreateDebtReceiptInput,
    @Headers('x-user-id') headerUserId?: string,
  ) {
    const userId = await resolveActorUserId(this.prisma, headerUserId);
    return this.debtReceiptsService.createReceipt(body, userId);
  }

  @Delete(':id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    return this.debtReceiptsService.deleteReceipt(id);
  }
}
