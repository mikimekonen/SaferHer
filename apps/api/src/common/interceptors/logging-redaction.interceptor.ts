import { CallHandler, ExecutionContext, Injectable, Logger, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { anonymizeIpPrefix } from '../crypto/redaction';

@Injectable()
export class LoggingRedactionInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HttpAccess');

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request & { requestId?: string }>();
    const response = http.getResponse<Response>();

    const headerRequestId = request.headers['x-request-id'];
    const requestId =
      typeof headerRequestId === 'string' && headerRequestId.trim().length > 0
        ? headerRequestId.slice(0, 64)
        : `req_${randomUUID()}`;

    request.requestId = requestId;
    response.setHeader('X-Request-Id', requestId);

    const start = Date.now();
    const ipPrefix = anonymizeIpPrefix(request.ip);

    return next.handle().pipe(
      tap({
        next: () => {
          const durationMs = Date.now() - start;
          this.logger.log(
            `${request.method} ${request.path} status=${response.statusCode} durationMs=${durationMs} ip=${ipPrefix ?? 'unknown'} requestId=${requestId}`,
          );
        },
        error: () => {
          const durationMs = Date.now() - start;
          this.logger.warn(
            `${request.method} ${request.path} failed durationMs=${durationMs} ip=${ipPrefix ?? 'unknown'} requestId=${requestId}`,
          );
        },
      }),
    );
  }
}
