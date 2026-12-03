import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { resolveActorUserId } from '../../common/utils/resolve-actor.util';
import {
  CreateExpenseVoucherInput,
  ExpenseVouchersService,
  UpdateExpenseVoucherInput,
} from './expense-vouchers.service';

@Controller('expense-vouchers')
export class ExpenseVouchersController {
  constructor(
    private readonly expenseVouchersService: ExpenseVouchersService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  async list(
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('category') category?: string,
  ) {
    return this.expenseVouchersService.listVouchers({
      fromDate: fromDate || undefined,
      toDate: toDate || undefined,
      category: category || undefined,
    });
  }

  @Post()
  async create(
    @Body() body: CreateExpenseVoucherInput,
    @Headers('x-user-id') headerUserId?: string,
  ) {
    const userId = await resolveActorUserId(this.prisma, headerUserId);
    return this.expenseVouchersService.createVoucher(body, userId);
  }

  @Patch(':id')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: UpdateExpenseVoucherInput,
  ) {
    return this.expenseVouchersService.updateVoucher(id, body);
  }

  @Delete(':id')
  async remove(@Param('id', ParseIntPipe) id: number) {
    return this.expenseVouchersService.deleteVoucher(id);
  }
}
