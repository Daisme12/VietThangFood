import React from 'react';
import { notification } from 'antd';
import {
  CheckCircleFilled,
  ExclamationCircleFilled,
  CloseCircleFilled,
  InfoCircleFilled,
} from '@ant-design/icons';
import type { NotificationInstance } from 'antd/es/notification/interface';

export type NotifyType = 'success' | 'warning' | 'error' | 'info';

let globalNotifyApi: NotificationInstance | null = null;

export function bindGlobalNotifyApi(api: NotificationInstance): void {
  globalNotifyApi = api;
}

const ICON_COMPONENTS: Record<
  NotifyType,
  { comp: React.ComponentType<{ className?: string }>; cls: string }
> = {
  success: {
    comp: CheckCircleFilled,
    cls: 'text-emerald-500 text-[14px] shrink-0 flex items-center',
  },
  warning: {
    comp: ExclamationCircleFilled,
    cls: 'text-amber-500 text-[14px] shrink-0 flex items-center',
  },
  error: {
    comp: CloseCircleFilled,
    cls: 'text-rose-500 text-[14px] shrink-0 flex items-center',
  },
  info: {
    comp: InfoCircleFilled,
    cls: 'text-blue-500 text-[14px] shrink-0 flex items-center',
  },
};

export function showNotify(type: NotifyType, text: string): void {
  const iconInfo = ICON_COMPONENTS[type];
  const contentNode = React.createElement(
    'div',
    {
      className:
        'flex items-center gap-2 max-w-[340px] text-[12px] font-semibold text-slate-800 leading-snug',
    },
    React.createElement(iconInfo.comp, { className: iconInfo.cls }),
    React.createElement('span', { className: 'leading-snug' }, text)
  );

  const config = {
    key: `vt-toast-${type}-${text}`,
    title: contentNode,
    description: undefined,
    placement: 'topRight' as const,
    duration: 3,
    closeIcon: null,
    className: 'vt-compact-toast',
    style: {
      padding: '9px 16px',
      borderRadius: '10px',
      width: 'fit-content',
    },
  };

  if (globalNotifyApi) {
    globalNotifyApi.open(config);
  } else {
    notification.open(config);
  }
}
