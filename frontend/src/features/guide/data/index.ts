import { GuideCategory } from '../types';
import { workflowOverviewGuide } from './workflowOverviewGuide';
import { telegramGuide } from './telegramGuide';
import { customersShipGuide } from './customersShipGuide';
import { ordersKitchenGuide } from './ordersKitchenGuide';
import { dateRecallGuide } from './dateRecallGuide';
import { inventoryProductsGuide } from './inventoryProductsGuide';
import { reportsDebtGuide } from './reportsDebtGuide';
import { systemFaqGuide } from './systemFaqGuide';

export const GUIDE_CATEGORIES: GuideCategory[] = [
  workflowOverviewGuide,
  telegramGuide,
  customersShipGuide,
  ordersKitchenGuide,
  dateRecallGuide,
  inventoryProductsGuide,
  reportsDebtGuide,
  systemFaqGuide,
];
