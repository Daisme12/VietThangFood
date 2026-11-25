import { Controller, Sse } from '@nestjs/common';
import { Observable } from 'rxjs';
import { RealtimeEventsService } from './realtime-events.service';

@Controller('events')
export class RealtimeEventsController {
  constructor(private readonly realtimeEventsService: RealtimeEventsService) {}

  @Sse('stream')
  stream(): Observable<MessageEvent> {
    return this.realtimeEventsService.getStream();
  }
}
