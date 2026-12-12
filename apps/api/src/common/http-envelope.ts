import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import crypto from 'node:crypto';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse();
    const request = ctx.getRequest();
    const requestId = request?.headers?.['x-request-id'] || crypto.randomUUID();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_SERVER_ERROR';
    let message = 'An unexpected error occurred.';
    let details: unknown = undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === 'string') {
        message = body;
        code = HttpStatus[status] || 'HTTP_ERROR';
      } else if (typeof body === 'object' && body !== null) {
        const obj = body as Record<string, unknown>;
        message = Array.isArray(obj.message)
          ? obj.message.join('; ')
          : String(obj.message || exception.message);
        code = String(obj.code || obj.error || HttpStatus[status] || 'HTTP_ERROR')
          .toUpperCase()
          .replace(/\s+/g, '_');
        details = obj.details ?? (Array.isArray(obj.message) ? obj.message : undefined);
      }
    } else if (exception instanceof Error) {
      message = process.env.NODE_ENV === 'production' ? 'Internal server error' : exception.message;
    }

    response.status(status).json({
      success: false,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
        requestId,
      },
    });
  }
}

@Injectable()
export class EnvelopeResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest();
    const requestId = req?.headers?.['x-request-id'] || crypto.randomUUID();

    return next.handle().pipe(
      map((payload) => {
        if (payload && typeof payload === 'object' && 'success' in payload) {
          return payload;
        }
        if (payload && typeof payload === 'object' && 'items' in payload && 'meta' in payload) {
          return {
            success: true,
            data: (payload as { items: unknown }).items,
            meta: { ...(payload as { meta: Record<string, unknown> }).meta, requestId },
          };
        }
        return {
          success: true,
          data: payload,
          meta: { requestId },
        };
      }),
    );
  }
}
