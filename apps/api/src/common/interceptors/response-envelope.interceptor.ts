import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { Request } from 'express';

export interface PaginatedPayload<T> {
  items: T;
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

function isPaginatedPayload(val: unknown): val is PaginatedPayload<unknown> {
  return (
    typeof val === 'object' &&
    val !== null &&
    'items' in val &&
    'meta' in val &&
    typeof (val as Record<string, unknown>).meta === 'object'
  );
}

@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request & { requestId?: string }>();
    const requestId = request.requestId ?? 'req_unknown';

    return next.handle().pipe(
      map((data) => {
        if (
          typeof data === 'object' &&
          data !== null &&
          'success' in data &&
          'requestId' in data
        ) {
          return data;
        }

        if (isPaginatedPayload(data)) {
          return {
            success: true,
            data: data.items,
            meta: data.meta,
            requestId,
          };
        }

        return {
          success: true,
          data: data ?? null,
          requestId,
        };
      }),
    );
  }
}
