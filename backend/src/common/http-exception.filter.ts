import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import crypto from 'node:crypto';
import type { Response } from 'express';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const requestId = `req_${crypto.randomUUID().slice(0, 10)}`;

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const body = exception.getResponse();
      const normalized =
        typeof body === 'object' && body !== null ? (body as Record<string, any>) : {};

      return res.status(status).json({
        error: {
          code: normalized.code || `HTTP_${status}`,
          message: normalized.message || exception.message,
          details: normalized.details || [],
          requestId,
        },
      });
    }

    return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: exception instanceof Error ? exception.message : 'Unexpected server error',
        details: [],
        requestId,
      },
    });
  }
}
