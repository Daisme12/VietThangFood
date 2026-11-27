// Re-export từ file style trung tâm duy nhất của hệ thống
export {
  commonSelectSx,
  commonMenuProps,
  commonSearchInputClass,
  commonDarkBannerClass,
} from '../../../styles/commonUiTheme';

import { getSystemToday } from '../../../lib/formatters';

/**
 * Trả về khoảng thời gian TUẦN NÀY (Thứ 2 00:00:00 -> Chủ nhật 23:59:59) theo ngày hệ thống.
 */
export function getThisWeekRange(): { from: Date; to: Date } {
  const now = getSystemToday();
  const day = now.getDay(); // 0 = CN, 1 = T2 ... 6 = T7
  const diffToMonday = day === 0 ? -6 : 1 - day;
  const monday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + diffToMonday,
    0,
    0,
    0,
  );
  const sunday = new Date(
    monday.getFullYear(),
    monday.getMonth(),
    monday.getDate() + 6,
    23,
    59,
    59,
  );
  return { from: monday, to: sunday };
}
