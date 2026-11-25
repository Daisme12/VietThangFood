import { Injectable } from '@nestjs/common';
import { Observable, Subject, interval, map, merge } from 'rxjs';

export interface RealtimeChangeEvent {
  id: string;
  module: string;
  method: string;
  path: string;
  senderClientId?: string;
  message: string;
  timestamp: string;
}

@Injectable()
export class RealtimeEventsService {
  private readonly subject = new Subject<RealtimeChangeEvent>();

  emitChange(event: Omit<RealtimeChangeEvent, 'id' | 'timestamp'>): void {
    this.subject.next({
      ...event,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date().toISOString(),
    });
  }

  getStream(): Observable<MessageEvent> {
    const events$ = this.subject.asObservable().pipe(
      map(
        (payload) =>
          ({
            type: 'data-changed',
            data: payload,
          }) as MessageEvent,
      ),
    );

    // Heartbeat mỗi 25s để giữ kết nối SSE không bị timeout qua proxy
    const heartbeat$ = interval(25000).pipe(
      map(
        () =>
          ({
            type: 'heartbeat',
            data: { timestamp: new Date().toISOString() },
          }) as MessageEvent,
      ),
    );

    return merge(events$, heartbeat$);
  }
}
