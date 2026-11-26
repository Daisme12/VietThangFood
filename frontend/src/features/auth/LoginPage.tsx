import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ClockCircleOutlined,
  CloseCircleOutlined,
  LockOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { httpRequest } from '../../lib/httpClient';
import { useAuthStore } from '../../stores/useAuthStore';
import { CurrentUser } from '../../types/common.types';
import { showNotify } from '../../lib/notify';

interface GoogleLoginResponse {
  status: 'active' | 'pending' | 'rejected';
  accessToken?: string;
  message?: string;
  user?: CurrentUser;
}

interface PasswordLoginResponse {
  status?: 'active';
  accessToken: string;
  user: CurrentUser;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: {
          initialize: (config: {
            client_id: string;
            callback: (response: { credential?: string }) => void;
            auto_select?: boolean;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: Record<string, unknown>,
          ) => void;
          disableAutoSelect?: () => void;
        };
      };
    };
  }
}

const GOOGLE_CLIENT_ID = (
  import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ''
).trim();

export const LoginPage: React.FC = () => {
  const navigate = useNavigate();
  const loginSuccess = useAuthStore((s) => s.loginSuccess);
  const googleBtnRef = useRef<HTMLDivElement>(null);

  const [googleReady, setGoogleReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<{
    type: 'pending' | 'rejected';
    message: string;
    user?: CurrentUser;
  } | null>(null);

  // Đăng nhập nội bộ (Username + Password)
  const [showLocalForm, setShowLocalForm] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  const handleGoogleCredential = async (credential: string) => {
    setLoading(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const res = await httpRequest<GoogleLoginResponse>('/auth/google', {
        method: 'POST',
        body: JSON.stringify({ credential }),
      });

      if (res.status === 'active' && res.accessToken && res.user) {
        loginSuccess(res.accessToken, res.user);
        showNotify('success', `Xin chào ${res.user.fullName}!`);
        navigate('/orders/list', { replace: true });
        return;
      }

      if (res.status === 'pending') {
        setStatusNotice({
          type: 'pending',
          message:
            res.message ||
            'Tài khoản của bạn đang chờ Quản trị viên phê duyệt quyền truy cập.',
          user: res.user,
        });
        return;
      }

      if (res.status === 'rejected') {
        setStatusNotice({
          type: 'rejected',
          message:
            res.message ||
            'Tài khoản của bạn đã bị từ chối hoặc vô hiệu hóa. Vui lòng liên hệ Quản trị viên.',
          user: res.user,
        });
        return;
      }

      setErrorMsg('Không thể xác thực tài khoản Google. Vui lòng thử lại.');
    } catch (err: any) {
      setErrorMsg(
        err?.message || 'Đăng nhập Google thất bại. Vui lòng kiểm tra kết nối máy chủ.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;

    let cancelled = false;
    let attempts = 0;

    const tryInitGoogle = () => {
      if (cancelled) return true;
      const gsi = window.google?.accounts?.id;
      if (!gsi || !googleBtnRef.current) return false;

      gsi.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response) => {
          if (response.credential) {
            void handleGoogleCredential(response.credential);
          } else {
            setErrorMsg('Google không trả về mã xác thực. Vui lòng thử lại.');
          }
        },
        auto_select: false,
      });

      googleBtnRef.current.innerHTML = '';
      gsi.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        type: 'standard',
        shape: 'rectangular',
        text: 'signin_with',
        logo_alignment: 'left',
        width: 340,
        locale: 'vi',
      });
      setGoogleReady(true);
      return true;
    };

    if (tryInitGoogle()) return;

    const timer = window.setInterval(() => {
      attempts += 1;
      if (tryInitGoogle() || attempts > 40) {
        window.clearInterval(timer);
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  const handleLocalLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      setErrorMsg('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setStatusNotice(null);
    try {
      const res = await httpRequest<PasswordLoginResponse>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      });

      if (res.accessToken && res.user) {
        loginSuccess(res.accessToken, res.user);
        showNotify('success', `Xin chào ${res.user.fullName}!`);
        navigate('/orders/list', { replace: true });
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Tên đăng nhập hoặc mật khẩu không đúng.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-slate-50 to-amber-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200/80 overflow-hidden">
        {/* Header thương hiệu */}
        <div className="bg-gradient-to-r from-emerald-700 to-emerald-600 px-6 py-7 text-center text-white">
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/95 shadow-md">
            <img src="/logo-leaf.png" alt="VietThangFood" className="h-9 w-9 object-contain" />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight">VIETTHANGFOOD ERP</h1>
          <p className="mt-1 text-xs text-emerald-100 font-medium">
            Hệ thống Quản lý Đơn hàng, Kho &amp; Sản xuất Thực phẩm
          </p>
        </div>

        <div className="p-6 sm:p-7 space-y-5">
          {/* Thông báo Chờ duyệt / Từ chối */}
          {statusNotice && (
            <div
              className={`rounded-xl border p-4 space-y-3 ${
                statusNotice.type === 'pending'
                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                  : 'bg-rose-50 border-rose-300 text-rose-900'
              }`}
            >
              <div className="flex items-start gap-3">
                {statusNotice.type === 'pending' ? (
                  <ClockCircleOutlined className="text-xl text-amber-600 mt-0.5 shrink-0" />
                ) : (
                  <CloseCircleOutlined className="text-xl text-rose-600 mt-0.5 shrink-0" />
                )}
                <div className="space-y-1 flex-1 min-w-0">
                  <p className="font-bold text-sm">
                    {statusNotice.type === 'pending'
                      ? 'Tài khoản đang chờ Admin phê duyệt'
                      : 'Tài khoản không có quyền truy cập'}
                  </p>
                  <p className="text-xs leading-relaxed opacity-90">{statusNotice.message}</p>
                </div>
              </div>

              {statusNotice.user && (
                <div className="flex items-center gap-2.5 rounded-lg bg-white/80 px-3 py-2 border border-black/5">
                  {statusNotice.user.avatarUrl ? (
                    <img
                      src={statusNotice.user.avatarUrl}
                      alt={statusNotice.user.fullName}
                      className="h-8 w-8 rounded-full object-cover shrink-0"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <div className="h-8 w-8 rounded-full bg-slate-200 flex items-center justify-center text-slate-600 shrink-0">
                      <UserOutlined />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 truncate">{statusNotice.user.fullName}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {statusNotice.user.email || statusNotice.user.username}
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Thông báo lỗi */}
          {errorMsg && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-700">
              {errorMsg}
            </div>
          )}

          {/* Đăng nhập Google */}
          <div className="space-y-3">
            <div className="text-center">
              <p className="text-sm font-bold text-slate-800">Đăng nhập nhanh bằng tài khoản Google</p>
              <p className="text-xs text-slate-500 mt-0.5">
                Nhân viên mới đăng nhập lần đầu sẽ tự động gửi yêu cầu tới Admin để cấp quyền
              </p>
            </div>

            <div className="flex flex-col items-center justify-center pt-1">
              {GOOGLE_CLIENT_ID ? (
                <>
                  <div
                    ref={googleBtnRef}
                    className={`min-h-[44px] flex items-center justify-center ${
                      loading ? 'opacity-50 pointer-events-none' : ''
                    }`}
                  />
                  {!googleReady && (
                    <p className="text-[11px] text-slate-400 mt-2">Đang tải nút đăng nhập Google...</p>
                  )}
                </>
              ) : (
                <div className="w-full rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-800 text-center">
                  Chưa cấu hình <code className="font-mono font-bold">VITE_GOOGLE_CLIENT_ID</code> trong file môi trường.
                </div>
              )}
            </div>
          </div>

          {/* Phân cách */}
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs">
              <button
                type="button"
                onClick={() => setShowLocalForm((v) => !v)}
                className="bg-white px-3 text-slate-500 hover:text-emerald-700 font-semibold transition-colors cursor-pointer"
              >
                {showLocalForm ? 'Ẩn đăng nhập tài khoản nội bộ' : 'Hoặc đăng nhập bằng tài khoản nội bộ'}
              </button>
            </div>
          </div>

          {/* Form tài khoản nội bộ */}
          {showLocalForm && (
            <form onSubmit={handleLocalLogin} className="space-y-3.5 pt-1">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Tên đăng nhập</label>
                <div className="relative">
                  <UserOutlined className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Ví dụ: admin"
                    autoComplete="username"
                    className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Mật khẩu</label>
                <div className="relative">
                  <LockOutlined className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu..."
                    autoComplete="current-password"
                    className="w-full rounded-xl border border-slate-300 pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 px-4 py-2.5 text-sm font-bold text-white shadow-sm transition-colors cursor-pointer"
              >
                {loading ? 'Đang đăng nhập...' : 'Đăng nhập hệ thống'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
