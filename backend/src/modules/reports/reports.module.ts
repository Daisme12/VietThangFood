import { Module } from '@nestjs/common';
import { DebtReceiptsController } from './debt-receipts.controller';
import { DebtReceiptsService } from './debt-receipts.service';
import { ExpenseVouchersController } from './expense-vouchers.controller';
import { ExpenseVouchersService } from './expense-vouchers.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  controllers: [ReportsController, DebtReceiptsController, ExpenseVouchersController],
  providers: [ReportsService, DebtReceiptsService, ExpenseVouchersService],
  exports: [ReportsService, DebtReceiptsService, ExpenseVouchersService],
})
export class ReportsModule {}
