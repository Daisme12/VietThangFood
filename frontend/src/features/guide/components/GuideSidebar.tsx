import React from 'react';
import {
  BookOutlined,
  TeamOutlined,
  ShoppingOutlined,
  RollbackOutlined,
  InboxOutlined,
  BarChartOutlined,
  SettingOutlined,
  RightOutlined,
  SendOutlined,
  MenuOutlined,
} from '@ant-design/icons';
import { GuideCategory } from '../types';

interface GuideSidebarProps {
  categories: GuideCategory[];
  activeCategoryId: string;
  activeTopicId: string;
  onSelectTopic: (categoryId: string, topicId: string) => void;
  onToggleSidebar?: () => void;
}

const getCategoryIcon = (categoryId: string) => {
  switch (categoryId) {
    case 'overview':
      return <BookOutlined />;
    case 'telegram':
      return <SendOutlined />;
    case 'customers-ship':
      return <TeamOutlined />;
    case 'orders-kitchen':
      return <ShoppingOutlined />;
    case 'date-recall':
      return <RollbackOutlined />;
    case 'inventory-products':
      return <InboxOutlined />;
    case 'reports-debt':
      return <BarChartOutlined />;
    case 'system-faq':
      return <SettingOutlined />;
    default:
      return <BookOutlined />;
  }
};

export const GuideSidebar: React.FC<GuideSidebarProps> = ({
  categories,
  activeCategoryId,
  activeTopicId,
  onSelectTopic,
  onToggleSidebar,
}) => {
  return (
    <aside className="space-y-3">
      {/* Thanh chọn nhanh cho màn hình nhỏ */}
      <div className="lg:hidden flex items-center gap-2 overflow-x-auto pb-1">
        {categories.map((cat) => {
          const isActive = cat.id === activeCategoryId;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                const firstTopic = cat.topics[0];
                if (firstTopic) onSelectTopic(cat.id, firstTopic.id);
              }}
              className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer flex items-center gap-1.5 ${
                isActive
                  ? 'bg-[#11192e] text-white border-[#11192e]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <span>{getCategoryIcon(cat.id)}</span>
              <span>{cat.shortTitle}</span>
            </button>
          );
        })}
      </div>

      {/* Mục lục cây cho desktop */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-2xs space-y-2 lg:sticky lg:top-4">
        <div className="px-2 pt-1 pb-2 border-b border-slate-100 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {onToggleSidebar && (
              <button
                type="button"
                onClick={onToggleSidebar}
                title="Ẩn mục lục"
                aria-label="Ẩn mục lục"
                className="w-7 h-7 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-200/70 text-slate-600 hover:text-slate-900 flex items-center justify-center transition cursor-pointer"
              >
                <MenuOutlined className="text-xs" />
              </button>
            )}
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              MỤC LỤC HƯỚNG DẪN
            </span>
          </div>
          <span className="text-[11px] font-bold text-slate-400">
            {categories.reduce((s, c) => s + c.topics.length, 0)} bài
          </span>
        </div>

        <nav className="space-y-1.5 max-h-[70vh] overflow-y-auto pr-0.5">
          {categories.map((cat) => {
            const isCatActive = cat.id === activeCategoryId;
            return (
              <div key={cat.id} className="space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    const firstTopic = cat.topics[0];
                    if (firstTopic) onSelectTopic(cat.id, firstTopic.id);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs font-extrabold flex items-center justify-between gap-2 transition cursor-pointer ${
                    isCatActive
                      ? 'bg-[#11192e] text-white shadow-2xs'
                      : 'text-slate-700 hover:bg-slate-100/80'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className={
                        isCatActive
                          ? 'text-blue-300'
                          : cat.id === 'date-recall'
                            ? 'text-rose-500'
                            : 'text-blue-600'
                      }
                    >
                      {getCategoryIcon(cat.id)}
                    </span>
                    <span className="truncate">{cat.shortTitle}</span>
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                      isCatActive
                        ? 'bg-slate-700 text-slate-100'
                        : cat.id === 'date-recall'
                          ? 'bg-rose-50 text-rose-600 border border-rose-200'
                          : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {cat.badge}
                  </span>
                </button>

                <div className="pl-3 space-y-0.5">
                  {cat.topics.map((topic) => {
                    const isTopicActive = topic.id === activeTopicId;
                    return (
                      <button
                        key={topic.id}
                        type="button"
                        onClick={() => onSelectTopic(cat.id, topic.id)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-[11.5px] flex items-center justify-between gap-2 transition cursor-pointer ${
                          isTopicActive
                            ? 'bg-blue-50 text-blue-700 font-bold border border-blue-200/80'
                            : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 font-medium'
                        }`}
                      >
                        <span className="line-clamp-2">{topic.title}</span>
                        {isTopicActive && (
                          <RightOutlined className="text-[10px] text-blue-500 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>
      </div>
    </aside>
  );
};
