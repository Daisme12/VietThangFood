// =============================================================================
// FILE QUẢN LÝ STYLE VÀ GIAO DIỆN CHUNG TOÀN HỆ THỐNG VIETTHANGFOOD
// Tất cả các trang đều import trực tiếp từ file này để đảm bảo 100% đồng bộ giao diện
// =============================================================================

import { SxProps, Theme } from '@mui/material';

/**
 * Style đồng bộ duy nhất cho component Select của Material-UI (MUI)
 * Chuẩn viền slate-200, bo góc 12px, chiều cao 42px, màu chữ slate-900, focus shadow xanh navy
 */
export const commonSelectSx: SxProps<Theme> = {
  height: '42px',
  borderRadius: '12px',
  backgroundColor: '#ffffff',
  fontSize: '13.5px',
  fontWeight: 400,
  color: '#0f172a',
  '& .MuiOutlinedInput-notchedOutline': {
    borderColor: '#e2e8f0',
    borderWidth: '1px',
  },
  '&:hover .MuiOutlinedInput-notchedOutline': {
    borderColor: '#94a3b8',
  },
  '&.Mui-focused .MuiOutlinedInput-notchedOutline': {
    borderColor: '#3553ab',
    borderWidth: '1.5px',
    boxShadow: '0 0 0 3px rgba(53, 83, 171, 0.12)',
  },
  '& .MuiSelect-select': {
    padding: '8px 12px',
    display: 'flex',
    alignItems: 'center',
  },
};

/**
 * Cấu hình Menu Dropdown đồng bộ duy nhất cho MUI Select
 * Đổ bóng mềm, bo góc 14px, chiều cao tối đa 320px, hover & selected chuẩn ERP hiện đại
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const commonMenuProps: any = {
  slotProps: {
    paper: {
      sx: {
        borderRadius: '14px',
        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.05)',
        border: '1px solid #e2e8f0',
        mt: 1,
        maxHeight: 320,
        '& .MuiMenuItem-root': {
          fontSize: '13.5px',
          fontWeight: 400,
          py: 1,
          px: 2,
          '&:hover': {
            backgroundColor: '#f1f5f9',
          },
          '&.Mui-selected': {
            backgroundColor: '#dbe4f9 !important',
            fontWeight: 600,
            color: '#1e3a8a',
          },
        },
      },
    },
  },
};

/**
 * Class Tailwind CSS cho ô input tìm kiếm dài toàn chiều rộng
 */
export const commonSearchInputClass =
  'w-full h-11 pl-11 pr-10 text-[13.5px] font-normal rounded-xl border border-slate-200 bg-white text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none transition shadow-2xs';

/**
 * Class Tailwind CSS cho Card banner điều hành đồng bộ chuẩn Enterprise hiện đại
 */
export const commonDarkBannerClass =
  'bg-white border border-slate-200/90 rounded-2xl px-5 py-3 shadow-2xs flex items-center justify-between gap-4 overflow-x-auto whitespace-nowrap transition-all';
