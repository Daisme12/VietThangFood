import React, { useMemo, useState } from 'react';
import {
  BookOutlined,
  SearchOutlined,
  CloseCircleOutlined,
} from '@ant-design/icons';
import { GUIDE_CATEGORIES } from './data';
import { GuideSidebar } from './components/GuideSidebar';
import { GuideSectionView } from './components/GuideSectionView';

const QUICK_SEARCH_TAGS = [
  'ship up đơn',
  'mapship',
  'telegram',
  'thêm ship',
  'thêm khách',
  'ra đơn',
  'thu hồi date',
  'thu nợ',
  'tổng bếp',
];

export const UserGuidePage: React.FC = () => {
  const [keyword, setKeyword] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeTopicId, setActiveTopicId] = useState<string>(
    GUIDE_CATEGORIES[0].topics[0].id,
  );

  // Lọc danh mục & bài hướng dẫn theo từ khoá tìm kiếm
  const filteredCategories = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    if (!kw) return GUIDE_CATEGORIES;

    return GUIDE_CATEGORIES.map((cat) => {
      const catMatch =
        cat.title.toLowerCase().includes(kw) ||
        cat.description.toLowerCase().includes(kw);

      const matchedTopics = cat.topics.filter((t) => {
        if (catMatch) return true;
        if (t.title.toLowerCase().includes(kw)) return true;
        if (t.summary.toLowerCase().includes(kw)) return true;
        if (t.tags.some((tag) => tag.toLowerCase().includes(kw))) return true;
        if (
          t.steps.some(
            (s) =>
              s.title.toLowerCase().includes(kw) ||
              s.description.toLowerCase().includes(kw) ||
              (s.subSteps || []).some((sub) => sub.toLowerCase().includes(kw)),
          )
        ) {
          return true;
        }
        return false;
      });

      return { ...cat, topics: matchedTopics };
    }).filter((cat) => cat.topics.length > 0);
  }, [keyword]);

  // Xác định bài đang xem hiện tại (tự fallback về bài đầu tiên nếu tìm kiếm đổi danh sách)
  const resolvedSelection = useMemo(() => {
    for (const cat of filteredCategories) {
      const found = cat.topics.find((t) => t.id === activeTopicId);
      if (found) return { category: cat, topic: found };
    }
    const firstCat = filteredCategories[0];
    if (firstCat && firstCat.topics[0]) {
      return { category: firstCat, topic: firstCat.topics[0] };
    }
    return null;
  }, [filteredCategories, activeTopicId]);

  const handleSelectTopic = (_categoryId: string, topicId: string) => {
    setActiveTopicId(topicId);
  };

  return (
    <div className="space-y-4">
      {/* Banner đầu trang đồng bộ phong cách ERP VietThangFood */}
      <div className="bg-[#11192e] text-white rounded-2xl px-5 py-4 shadow-md flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center text-blue-400 text-base">
            <BookOutlined />
          </span>
          <div>
            <div className="text-base font-extrabold uppercase tracking-wide">
              HƯỚNG DẪN SỬ DỤNG HỆ THỐNG
            </div>
            <div className="text-xs text-slate-300">
              Cẩm nang thao tác chuẩn cho Sale, Điều phối, Bếp & Kế toán VietThangFood
            </div>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full bg-slate-800 border border-slate-700 text-[11px] font-bold text-slate-200">
          {GUIDE_CATEGORIES.length} phân hệ •{' '}
          {GUIDE_CATEGORIES.reduce((s, c) => s + c.topics.length, 0)} hướng dẫn chi tiết
        </span>
      </div>

      {/* Thanh tìm kiếm nhanh + từ khoá gợi ý */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-2xs space-y-2.5">
        <div className="relative">
          <SearchOutlined className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 text-sm pointer-events-none" />
          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="Tìm nhanh hướng dẫn: thêm ship, thêm khách, ra đơn, thu hồi date, nhập đơn AI, thu công nợ..."
            className="w-full h-11 pl-10 pr-10 text-xs sm:text-[13px] rounded-xl border border-slate-200 bg-slate-50/60 focus:bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none transition"
          />
          {keyword && (
            <button
              type="button"
              onClick={() => setKeyword('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              title="Xoá từ khoá"
            >
              <CloseCircleOutlined />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-bold text-slate-400 mr-1">
            Tìm nhanh:
          </span>
          {QUICK_SEARCH_TAGS.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setKeyword(tag)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold border transition cursor-pointer ${
                keyword.toLowerCase() === tag.toLowerCase()
                  ? 'bg-blue-600 text-white border-blue-600'
                  : 'bg-slate-50 hover:bg-blue-50 text-slate-600 hover:text-blue-700 border-slate-200'
              }`}
            >
              {tag}
            </button>
          ))}
        </div>
      </div>

      {/* Bố cục 2 cột: Mục lục trái (ẩn/hiện bằng nút burger) + Nội dung hướng dẫn phải */}
      {resolvedSelection ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {sidebarOpen && (
            <div className="lg:col-span-4 xl:col-span-3">
              <GuideSidebar
                categories={filteredCategories}
                activeCategoryId={resolvedSelection.category.id}
                activeTopicId={resolvedSelection.topic.id}
                onSelectTopic={handleSelectTopic}
                onToggleSidebar={() => setSidebarOpen(false)}
              />
            </div>
          )}
          <div
            className={
              sidebarOpen ? 'lg:col-span-8 xl:col-span-9' : 'lg:col-span-12'
            }
          >
            <GuideSectionView
              category={resolvedSelection.category}
              topic={resolvedSelection.topic}
              sidebarOpen={sidebarOpen}
              onShowSidebar={() => setSidebarOpen(true)}
            />
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
          <div className="text-sm font-bold text-slate-700">
            Không tìm thấy hướng dẫn phù hợp với "{keyword}"
          </div>
          <button
            type="button"
            onClick={() => setKeyword('')}
            className="px-4 py-1.5 rounded-full bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold cursor-pointer"
          >
            Xem tất cả hướng dẫn
          </button>
        </div>
      )}
    </div>
  );
};
