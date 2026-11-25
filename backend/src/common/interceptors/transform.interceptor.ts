import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  Optional,
} from '@nestjs/common';
import { Request } from 'express';
import { Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { RealtimeEventsService } from '../../modules/events/realtime-events.service';

export interface StandardApiResponse<T> {
  success: boolean;
  data: T;
  message: string;
  timestamp: string;
}

const MUTATION_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function detectModuleFromPath(url: string): { module: string; label: string } {
  if (url.includes('/orders')) return { module: 'orders', label: 'Đơn hàng / PXK' };
  if (url.includes('/products')) return { module: 'products', label: 'Sản phẩm' };
  if (url.includes('/categories')) return { module: 'categories', label: 'Danh mục' };
  if (url.includes('/materials')) return { module: 'materials', label: 'Nguyên vật liệu' };
  if (url.includes('/suppliers')) return { module: 'suppliers', label: 'Nhà cung cấp' };
  if (url.includes('/customers')) return { module: 'customers', label: 'Khách hàng / Địa điểm' };
  if (url.includes('/recipes')) return { module: 'recipes', label: 'Công thức mẻ nấu' };
  if (url.includes('/inventory')) return { module: 'inventory', label: 'Kho hàng' };
  if (url.includes('/production')) return { module: 'production', label: 'Sản xuất' };
  if (url.includes('/users')) return { module: 'users', label: 'Người dùng' };
  if (url.includes('/settings')) return { module: 'settings', label: 'Cấu hình hệ thống' };
  return { module: 'general', label: 'Dữ liệu hệ thống' };
}

@Injectable()
export class TransformInterceptor<T>
  implements NestInterceptor<T, StandardApiResponse<T> | T>
{
  constructor(
    @Optional() private readonly realtimeEvents?: RealtimeEventsService,
  ) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<StandardApiResponse<T> | T> {
    const req = context.switchToHttp().getRequest<Request>();
    const url = req?.url || '';
    const method = (req?.method || 'GET').toUpperCase();

    // Không gói envelope JSON cho luồng SSE (Server-Sent Events)
    if (url.includes('/events/stream')) {
      return next.handle();
    }

    return next.handle().pipe(
      tap(() => {
        if (this.realtimeEvents && MUTATION_METHODS.has(method) && !url.includes('/auth/')) {
          const { module, label } = detectModuleFromPath(url);
          const senderClientId = req?.headers?.['x-client-id'];
          this.realtimeEvents.emitChange({
            module,
            method,
            path: url,
            senderClientId:
              typeof senderClientId === 'string' ? senderClientId : undefined,
            message: `${label} vừa được cập nhật mới nhất`,
          });
        }
      }),
      map((payload: T) => {
        const customMessage =
          payload !== null &&
          typeof payload === 'object' &&
          'message' in payload &&
          typeof (payload as Record<string, unknown>).message === 'string'
            ? ((payload as Record<string, unknown>).message as string)
            : 'Thao tác thành công';

        return {
          success: true,
          data: payload,
          message: customMessage,
          timestamp: new Date().toISOString(),
        };
      }),
    );
  }
}

