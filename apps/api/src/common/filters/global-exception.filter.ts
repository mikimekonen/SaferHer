import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Request, Response } from 'express';
import { ERROR_CODES } from '@safeher/shared';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { requestId?: string }>();
    const requestId = request.requestId ?? 'req_unknown';

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: string = ERROR_CODES.INTERNAL_ERROR;
    let message = 'An unexpected error occurred';
    let details: Array<{ field?: string; message: string }> | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();

      if (typeof body === 'string') {
        message = body;
      } else if (typeof body === 'object' && body !== null) {
        const record = body as Record<string, unknown>;
        if (typeof record.code === 'string') {
          code = record.code;
        } else if (status === HttpStatus.BAD_REQUEST) {
          code = ERROR_CODES.VALIDATION_ERROR;
        } else if (status === HttpStatus.UNAUTHORIZED) {
          code = ERROR_CODES.UNAUTHORIZED;
        } else if (status === HttpStatus.FORBIDDEN) {
          code = ERROR_CODES.FORBIDDEN;
        } else if (status === HttpStatus.NOT_FOUND) {
          code = ERROR_CODES.NOT_FOUND;
        } else if (status === HttpStatus.TOO_MANY_REQUESTS) {
          code = ERROR_CODES.RATE_LIMITED;
        }

        if (Array.isArray(record.message)) {
          message = 'Validation failed';
          details = record.message.map((item) => ({ message: String(item) }));
        } else if (typeof record.message === 'string') {
          message = record.message;
        }
      }
    } else {
      // Never leak stack traces, database errors, or internal exception messages to clients.
      const safeType = exception instanceof Error ? exception.name : 'UnknownError';
      this.logger.error(`Unhandled server error [${safeType}] requestId=${requestId}`);
    }

    response.status(status).json({
      success: false,
      error: {
        code,
        message,
        ...(details ? { details } : {}),
      },
      requestId,
    });
  }
}
