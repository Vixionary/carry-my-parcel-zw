import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, from, switchMap } from 'rxjs';
import { MarketplaceStoreService } from '../database/store.service';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Ensures every mutating API request durably commits state changes to PostgreSQL
 * before returning an HTTP response to the client (survives Azure Container Apps restarts).
 * Zero-overhead no-op when running with DATA_STORE=memory in offline tests.
 */
@Injectable()
export class StatePersistenceInterceptor implements NestInterceptor {
  constructor(private readonly store: MarketplaceStoreService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const req = context.switchToHttp().getRequest<{ method?: string }>();
    const method = (req?.method || 'GET').toUpperCase();
    if (!MUTATING_METHODS.has(method)) {
      return next.handle();
    }

    return next.handle().pipe(
      switchMap((result) =>
        from(this.store.persistToDatabase().then(() => result)),
      ),
    );
  }
}
