import React from 'react';
import {
  DownloadOutlined,
  LinkOutlined,
  LoadingOutlined,
  PictureOutlined,
} from '@ant-design/icons';

interface SlipPhotoViewerModalProps {
  viewingSlipImage: {
    url: string;
    code: string;
    locationName?: string;
  } | null;
  loading: boolean;
  error: boolean;
  downloading: boolean;
  onLoadDone: () => void;
  onLoadError: () => void;
  onDownload: () => void;
  onClose: () => void;
}

export const SlipPhotoViewerModal: React.FC<SlipPhotoViewerModalProps> = ({
  viewingSlipImage,
  loading,
  error,
  downloading,
  onLoadDone,
  onLoadError,
  onDownload,
  onClose,
}) => {
  if (!viewingSlipImage) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 backdrop-blur-[2px] p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[92vh] bg-white rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0b1329] text-white px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <PictureOutlined className="text-indigo-300 text-base" />
              <h3 className="text-sm font-black uppercase tracking-wide truncate">
                ẢNH PHIẾU GỐC — #{viewingSlipImage.code}
              </h3>
            </div>
            {viewingSlipImage.locationName && (
              <p className="text-xs text-slate-300 mt-0.5 truncate">
                {viewingSlipImage.locationName}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <a
              href={viewingSlipImage.url}
              target="_blank"
              rel="noopener noreferrer"
              className="h-8 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold inline-flex items-center gap-1.5 transition"
              title="Mở link ảnh gốc ở tab mới"
            >
              <LinkOutlined />
              <span>Mở link</span>
            </a>
            <button
              type="button"
              disabled={downloading}
              onClick={onDownload}
              className="h-8 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
            >
              {downloading ? <LoadingOutlined /> : <DownloadOutlined />}
              <span>Tải ảnh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white flex items-center justify-center text-sm font-bold cursor-pointer"
              title="Đóng"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto bg-slate-100 p-4 flex items-center justify-center min-h-[320px] relative">
          {loading && !error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-600">
              <LoadingOutlined className="text-2xl text-indigo-600" />
              <span className="text-xs font-semibold">Đang tải ảnh phiếu từ Cloudinary...</span>
            </div>
          )}
          {error ? (
            <div className="text-center space-y-2 py-10">
              <div className="text-sm font-bold text-rose-600">
                Không tải được ảnh phiếu từ đường dẫn đã lưu.
              </div>
              <a
                href={viewingSlipImage.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 underline"
              >
                <LinkOutlined />
                <span>Thử mở trực tiếp đường dẫn ảnh</span>
              </a>
            </div>
          ) : (
            <img
              src={viewingSlipImage.url}
              alt={`Ảnh phiếu ${viewingSlipImage.code}`}
              onLoad={onLoadDone}
              onError={onLoadError}
              className={`max-w-full max-h-[75vh] object-contain rounded-lg shadow-md bg-white transition-opacity duration-200 ${
                loading ? 'opacity-0' : 'opacity-100'
              }`}
            />
          )}
        </div>
      </div>
    </div>
  );
};
