import { getApiBaseUrl, getRealtimeClientId } from './httpClient';

export interface SseDataChangedPayload {
  id: string;
  module: string;
  method: string;
  path: string;
  senderClientId?: string;
  message: string;
  timestamp: string;
}

export function subscribeRealtimeChanges(
  onDataChanged: (payload: SseDataChangedPayload) => void,
): () => void {
  const streamUrl = `${getApiBaseUrl()}/events/stream`;
  let eventSource: EventSource | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let isDisposed = false;

  const connect = () => {
    if (isDisposed) return;
    try {
      eventSource = new EventSource(streamUrl);

      eventSource.addEventListener('data-changed', (evt: MessageEvent) => {
        try {
          const parsed = JSON.parse(evt.data) as SseDataChangedPayload;
          // Bỏ qua thông báo nếu chính tab hiện tại vừa gửi request đó
          if (
            parsed.senderClientId &&
            parsed.senderClientId === getRealtimeClientId()
          ) {
            return;
          }
          onDataChanged(parsed);
        } catch (err) {
          console.error('[realtimeClient] Lỗi parse dữ liệu SSE:', err);
        }
      });

      eventSource.onerror = () => {
        if (eventSource) {
          eventSource.close();
          eventSource = null;
        }
        if (!isDisposed && !reconnectTimer) {
          reconnectTimer = setTimeout(() => {
            reconnectTimer = null;
            connect();
          }, 5000);
        }
      };
    } catch (err) {
      console.error('[realtimeClient] Lỗi khởi tạo kết nối SSE:', err);
    }
  };

  connect();

  return () => {
    isDisposed = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (eventSource) {
      eventSource.close();
      eventSource = null;
    }
  };
}
