import { Module } from '@nestjs/common';
import { DebtReceiptsController } from './debt-receipts.controller';
import { DebtReceiptsService } from './debt-receipts.service';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  controllers: [ReportsController, DebtReceiptsController],
  providers: [ReportsService, DebtReceiptsService],
  exports: [ReportsService, DebtReceiptsService],
})
export class ReportsModule {}
