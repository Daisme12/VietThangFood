import React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRightOutlined,
  BulbOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  InfoCircleOutlined,
  MenuOutlined,
} from '@ant-design/icons';
import { GuideCategory, GuideTopic } from '../types';
import { SlipExamplesComparison } from './SlipExamplesComparison';

interface GuideSectionViewProps {
  category: GuideCategory;
  topic: GuideTopic;
  sidebarOpen?: boolean;
  onShowSidebar?: () => void;
}

export const GuideSectionView: React.FC<GuideSectionViewProps> = ({
  category,
  topic,
  sidebarOpen = true,
  onShowSidebar,
}) => {
  const navigate = useNavigate();

  return (
    <article className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
      {/* Đầu bài hướng dẫn */}
      <div className="px-5 py-4 sm:px-6 sm:py-5 border-b border-slate-200 bg-gradient-to-r from-slate-50/90 to-blue-50/40 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {!sidebarOpen && onShowSidebar && (
            <button
              type="button"
              onClick={onShowSidebar}
              className="px-2.5 py-1 rounded-lg bg-[#11192e] hover:bg-slate-800 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
              title="Hiện cột mục lục bên trái"
            >
              <MenuOutlined className="text-xs" />
              <span>Hiện mục lục</span>
            </button>
          )}
          <span className="px-2.5 py-0.5 rounded-full bg-blue-100 text-blue-800 text-[10px] font-extrabold uppercase tracking-wide">
            {category.title}
          </span>
          {category.id === 'date-recall' && (
            <span className="px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 text-[10px] font-extrabold uppercase">
              Lưu ý nghiệp vụ chuẩn
            </span>
          )}
        </div>

        <h2 className="text-base sm:text-lg font-black text-slate-900 leading-snug">
          {topic.title}
        </h2>
        <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
          {topic.summary}
        </p>

        {/* Nút đi thẳng tới các trang chức năng */}
        {topic.quickLinks && topic.quickLinks.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {topic.quickLinks.map((link) => (
              <button
                key={link.to}
                type="button"
                onClick={() => navigate(link.to)}
                className="px-3 py-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-bold inline-flex items-center gap-1.5 transition cursor-pointer shadow-2xs"
              >
                <span>{link.label}</span>
                <ArrowRightOutlined className="text-[10px]" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Thân bài hướng dẫn */}
      <div className="p-5 sm:p-6 space-y-5">
        {/* Sơ đồ luồng quy trình (nếu có) */}
        {topic.flowChain && topic.flowChain.length > 0 && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2.5">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              SƠ ĐỒ LUỒNG THAO TÁC
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {topic.flowChain.map((node, idx) => (
                <React.Fragment key={node}>
                  <span className="px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-bold text-slate-800 shadow-2xs">
                    {node}
                  </span>
                  {idx < topic.flowChain!.length - 1 && (
                    <ArrowRightOutlined className="text-slate-400 text-xs" />
                  )}
                </React.Fragment>
              ))}
            </div>
          </div>
        )}

        {/* Hình ảnh minh hoạ đơn mẫu Đúng / Sai (nếu có) */}
        {topic.visualExample === 'date-recall-slips' && (
          <SlipExamplesComparison />
        )}

        {/* Danh sách các bước thực hiện */}
        <div className="space-y-3.5">
          {topic.steps.map((step, idx) => (
            <div
              key={step.title}
              className="rounded-xl border border-slate-200/90 bg-white p-4 hover:border-blue-200 transition"
            >
              <div className="flex items-start gap-3">
                <span className="w-6 h-6 rounded-full bg-[#11192e] text-white text-xs font-black flex items-center justify-center shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <div className="flex-1 min-w-0 space-y-2">
                  <h3 className="text-xs sm:text-[13.5px] font-extrabold text-slate-900">
                    {step.title}
                  </h3>
                  <p className="text-xs sm:text-[13px] text-slate-600 leading-relaxed">
                    {step.description}
                  </p>

                  {step.subSteps && step.subSteps.length > 0 && (
                    <ul className="space-y-1.5 pt-0.5">
                      {step.subSteps.map((sub) => (
                        <li
                          key={sub}
                          className="flex items-start gap-2 text-xs sm:text-[12.5px] text-slate-700 leading-relaxed"
                        >
                          <CheckCircleOutlined className="text-emerald-600 text-xs mt-1 shrink-0" />
                          <span>{sub}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  {step.note && (
                    <div className="rounded-lg bg-blue-50/70 border border-blue-100 px-3 py-2 text-[11.5px] text-blue-900 font-medium">
                      <strong className="font-bold">Ghi chú: </strong>
                      {step.note}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Hộp lưu ý / Mẹo nhanh */}
        {topic.callouts && topic.callouts.length > 0 && (
          <div className="space-y-2.5">
            {topic.callouts.map((c) => {
              const styles =
                c.type === 'warning'
                  ? {
                      wrap: 'bg-amber-50/80 border-amber-200 text-amber-950',
                      icon: <ExclamationCircleOutlined className="text-amber-600 text-base mt-0.5 shrink-0" />,
                      title: 'text-amber-900',
                    }
                  : c.type === 'tip'
                    ? {
                        wrap: 'bg-emerald-50/80 border-emerald-200 text-emerald-950',
                        icon: <BulbOutlined className="text-emerald-600 text-base mt-0.5 shrink-0" />,
                        title: 'text-emerald-900',
                      }
                    : {
                        wrap: 'bg-blue-50/80 border-blue-200 text-blue-950',
                        icon: <InfoCircleOutlined className="text-blue-600 text-base mt-0.5 shrink-0" />,
                        title: 'text-blue-900',
                      };

              return (
                <div
                  key={c.title}
                  className={`rounded-xl border px-4 py-3 flex items-start gap-3 ${styles.wrap}`}
                >
                  {styles.icon}
                  <div className="space-y-0.5 text-xs sm:text-[12.5px] leading-relaxed">
                    <div className={`font-extrabold ${styles.title}`}>{c.title}</div>
                    <div>{c.content}</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </article>
  );
};
