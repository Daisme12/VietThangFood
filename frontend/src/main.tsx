import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import { App } from './app/App';

// Tự động tải lại trang 1 lần khi trình duyệt giữ tab cũ qua đợt deploy mới (file chunk hash cũ bị 404)
const CHUNK_RELOAD_KEY = 'vietthang_chunk_reload_at';
function reloadOnceOnStaleChunk() {
  try {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
    if (Date.now() - last < 15_000) return;
    sessionStorage.setItem(CHUNK_RELOAD_KEY, String(Date.now()));
  } catch {
    // ignore storage errors
  }
  window.location.reload();
}

const isChunkLoadError = (msg: string) =>
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Loading chunk \d+ failed/i.test(
    msg,
  );

window.addEventListener('vite:preloadError', () => {
  // Không gọi event.preventDefault() vì Vite sẽ resolve dynamic import thành `undefined`
  // thay vì reject, dễ gây lỗi `Cannot read properties of undefined` trước khi kịp reload.
  reloadOnceOnStaleChunk();
});

window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  const msg = typeof reason === 'string' ? reason : String(reason?.message || '');
  if (isChunkLoadError(msg)) {
    event.preventDefault();
    reloadOnceOnStaleChunk();
  }
});

const rootElement = document.getElementById('root');
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
