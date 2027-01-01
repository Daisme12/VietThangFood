import { Injectable } from '@nestjs/common';
import { TelegramFinanceWorkflow } from './workflows/telegram-finance.workflow';
import { TelegramOrderWorkflow } from './workflows/telegram-order.workflow';
import { TelegramPxkWorkflow } from './workflows/telegram-pxk.workflow';
import { TelegramShipperWorkflow } from './workflows/telegram-shipper.workflow';

export {
  ResolvedShipperInfo,
  TelegramSenderInfo,
  TelegramTransport,
} from './workflows/telegram-workflow.shared';

@Injectable()
export class TelegramWorkflowsService {
  constructor(
    private readonly orderWorkflow: TelegramOrderWorkflow,
    private readonly pxkWorkflow: TelegramPxkWorkflow,
    private readonly financeWorkflow: TelegramFinanceWorkflow,
    private readonly shipperWorkflow: TelegramShipperWorkflow,
  ) {}

  formatAiOrderCardsPreview(
    ...args: Parameters<TelegramOrderWorkflow['formatAiOrderCardsPreview']>
  ) {
    return this.orderWorkflow.formatAiOrderCardsPreview(...args);
  }

  handleAiOrderFromTelegram(
    ...args: Parameters<TelegramOrderWorkflow['handleAiOrderFromTelegram']>
  ) {
    return this.orderWorkflow.handleAiOrderFromTelegram(...args);
  }

  approveAiOrderDraft(
    ...args: Parameters<TelegramOrderWorkflow['approveAiOrderDraft']>
  ) {
    return this.orderWorkflow.approveAiOrderDraft(...args);
  }

  hasAiOrderDraft(draftId: string): boolean {
    return this.orderWorkflow.hasAiOrderDraft(draftId);
  }

  cancelAiOrderDraft(
    ...args: Parameters<TelegramOrderWorkflow['cancelAiOrderDraft']>
  ) {
    return this.orderWorkflow.cancelAiOrderDraft(...args);
  }

  handleAliasCommand(
    ...args: Parameters<TelegramOrderWorkflow['handleAliasCommand']>
  ) {
    return this.orderWorkflow.handleAliasCommand(...args);
  }

  handlePxkScanFromTelegram(
    ...args: Parameters<TelegramPxkWorkflow['handlePxkScanFromTelegram']>
  ) {
    return this.pxkWorkflow.handlePxkScanFromTelegram(...args);
  }

  hasPxkBatchDraft(draftId: string): boolean {
    return this.pxkWorkflow.hasPxkBatchDraft(draftId);
  }

  isPxkConfirmLocked(draftId: string): boolean {
    return this.pxkWorkflow.isPxkConfirmLocked(draftId);
  }

  cancelPxkBatchDraft(
    ...args: Parameters<TelegramPxkWorkflow['cancelPxkBatchDraft']>
  ) {
    return this.pxkWorkflow.cancelPxkBatchDraft(...args);
  }

  confirmPxkBatchDraft(
    ...args: Parameters<TelegramPxkWorkflow['confirmPxkBatchDraft']>
  ) {
    return this.pxkWorkflow.confirmPxkBatchDraft(...args);
  }

  handleDebtReceiptFromTelegram(
    ...args: Parameters<TelegramFinanceWorkflow['handleDebtReceiptFromTelegram']>
  ) {
    return this.financeWorkflow.handleDebtReceiptFromTelegram(...args);
  }

  hasDebtReceiptDraft(draftId: string): boolean {
    return this.financeWorkflow.hasDebtReceiptDraft(draftId);
  }

  isDebtReceiptLocked(draftId: string): boolean {
    return this.financeWorkflow.isDebtReceiptLocked(draftId);
  }

  cancelDebtReceiptDraft(
    ...args: Parameters<TelegramFinanceWorkflow['cancelDebtReceiptDraft']>
  ) {
    return this.financeWorkflow.cancelDebtReceiptDraft(...args);
  }

  confirmDebtReceiptDraft(
    ...args: Parameters<TelegramFinanceWorkflow['confirmDebtReceiptDraft']>
  ) {
    return this.financeWorkflow.confirmDebtReceiptDraft(...args);
  }

  handleExpenseVoucherFromTelegram(
    ...args: Parameters<TelegramFinanceWorkflow['handleExpenseVoucherFromTelegram']>
  ) {
    return this.financeWorkflow.handleExpenseVoucherFromTelegram(...args);
  }

  hasExpenseVoucherDraft(draftId: string): boolean {
    return this.financeWorkflow.hasExpenseVoucherDraft(draftId);
  }

  isExpenseVoucherLocked(draftId: string): boolean {
    return this.financeWorkflow.isExpenseVoucherLocked(draftId);
  }

  cancelExpenseVoucherDraft(
    ...args: Parameters<TelegramFinanceWorkflow['cancelExpenseVoucherDraft']>
  ) {
    return this.financeWorkflow.cancelExpenseVoucherDraft(...args);
  }

  confirmExpenseVoucherDraft(
    ...args: Parameters<TelegramFinanceWorkflow['confirmExpenseVoucherDraft']>
  ) {
    return this.financeWorkflow.confirmExpenseVoucherDraft(...args);
  }

  resolveTelegramSenderShipper(
    ...args: Parameters<TelegramShipperWorkflow['resolveTelegramSenderShipper']>
  ) {
    return this.shipperWorkflow.resolveTelegramSenderShipper(...args);
  }

  handleMapShipCommand(
    ...args: Parameters<TelegramShipperWorkflow['handleMapShipCommand']>
  ) {
    return this.shipperWorkflow.handleMapShipCommand(...args);
  }

  handleListMappedShippers(
    ...args: Parameters<TelegramShipperWorkflow['handleListMappedShippers']>
  ) {
    return this.shipperWorkflow.handleListMappedShippers(...args);
  }

  handleShipperSalaryCommand(
    ...args: Parameters<TelegramShipperWorkflow['handleShipperSalaryCommand']>
  ) {
    return this.shipperWorkflow.handleShipperSalaryCommand(...args);
  }
}
