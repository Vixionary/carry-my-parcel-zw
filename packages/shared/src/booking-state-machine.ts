import { BookingStatus } from '@cmp/types';

export type BookingTransitionActor = 'SENDER' | 'TRAVELLER' | 'ADMIN' | 'SYSTEM';

export interface TransitionRule {
  to: BookingStatus;
  allowedActors: BookingTransitionActor[];
}

/**
 * Authoritative 18-state booking lifecycle graph.
 * Frontend clients MUST NEVER bypass this state machine.
 */
export const BOOKING_STATE_TRANSITIONS: Record<BookingStatus, TransitionRule[]> = {
  [BookingStatus.REQUESTED]: [
    { to: BookingStatus.MATCHED, allowedActors: ['SYSTEM', 'ADMIN'] },
    { to: BookingStatus.ACCEPTED, allowedActors: ['TRAVELLER'] },
    { to: BookingStatus.REJECTED, allowedActors: ['TRAVELLER'] },
    { to: BookingStatus.CANCELLED, allowedActors: ['SENDER', 'ADMIN'] },
    { to: BookingStatus.EXPIRED, allowedActors: ['SYSTEM', 'ADMIN'] },
  ],
  [BookingStatus.MATCHED]: [
    { to: BookingStatus.ACCEPTED, allowedActors: ['TRAVELLER'] },
    { to: BookingStatus.REJECTED, allowedActors: ['TRAVELLER'] },
    { to: BookingStatus.CANCELLED, allowedActors: ['SENDER', 'ADMIN'] },
    { to: BookingStatus.EXPIRED, allowedActors: ['SYSTEM', 'ADMIN'] },
  ],
  [BookingStatus.ACCEPTED]: [
    { to: BookingStatus.PAYMENT_PENDING, allowedActors: ['SENDER', 'SYSTEM'] },
    { to: BookingStatus.CANCELLED, allowedActors: ['SENDER', 'TRAVELLER', 'ADMIN'] },
    { to: BookingStatus.EXPIRED, allowedActors: ['SYSTEM', 'ADMIN'] },
  ],
  [BookingStatus.PAYMENT_PENDING]: [
    { to: BookingStatus.PAYMENT_CONFIRMED, allowedActors: ['SYSTEM', 'ADMIN'] },
    { to: BookingStatus.CANCELLED, allowedActors: ['SENDER', 'ADMIN'] },
    { to: BookingStatus.EXPIRED, allowedActors: ['SYSTEM'] },
  ],
  [BookingStatus.PAYMENT_CONFIRMED]: [
    { to: BookingStatus.PICKUP_CONFIRMED, allowedActors: ['TRAVELLER', 'ADMIN'] },
    { to: BookingStatus.CANCELLED, allowedActors: ['SENDER', 'TRAVELLER', 'ADMIN'] },
    { to: BookingStatus.REFUND_PENDING, allowedActors: ['SYSTEM', 'ADMIN'] },
    { to: BookingStatus.DISPUTED, allowedActors: ['SENDER', 'TRAVELLER', 'ADMIN'] },
  ],
  [BookingStatus.PICKUP_CONFIRMED]: [
    { to: BookingStatus.IN_TRANSIT, allowedActors: ['TRAVELLER', 'SYSTEM', 'ADMIN'] },
    { to: BookingStatus.DISPUTED, allowedActors: ['SENDER', 'TRAVELLER', 'ADMIN'] },
    { to: BookingStatus.RETURN_IN_PROGRESS, allowedActors: ['TRAVELLER', 'ADMIN'] },
  ],
  [BookingStatus.IN_TRANSIT]: [
    { to: BookingStatus.ARRIVED, allowedActors: ['TRAVELLER', 'ADMIN'] },
    { to: BookingStatus.DELIVERY_FAILED, allowedActors: ['TRAVELLER', 'ADMIN'] },
    { to: BookingStatus.DISPUTED, allowedActors: ['SENDER', 'TRAVELLER', 'ADMIN'] },
  ],
  [BookingStatus.ARRIVED]: [
    { to: BookingStatus.DELIVERED, allowedActors: ['TRAVELLER', 'ADMIN'] },
    { to: BookingStatus.DELIVERY_FAILED, allowedActors: ['TRAVELLER', 'ADMIN'] },
    { to: BookingStatus.DISPUTED, allowedActors: ['SENDER', 'TRAVELLER', 'ADMIN'] },
  ],
  [BookingStatus.DELIVERED]: [
    { to: BookingStatus.COMPLETED, allowedActors: ['SENDER', 'SYSTEM', 'ADMIN'] },
    { to: BookingStatus.DISPUTED, allowedActors: ['SENDER', 'ADMIN'] },
  ],
  [BookingStatus.COMPLETED]: [
    { to: BookingStatus.DISPUTED, allowedActors: ['ADMIN'] },
  ],
  [BookingStatus.DELIVERY_FAILED]: [
    { to: BookingStatus.ARRIVED, allowedActors: ['TRAVELLER', 'ADMIN'] },
    { to: BookingStatus.RETURN_IN_PROGRESS, allowedActors: ['TRAVELLER', 'ADMIN'] },
    { to: BookingStatus.DISPUTED, allowedActors: ['SENDER', 'TRAVELLER', 'ADMIN'] },
  ],
  [BookingStatus.RETURN_IN_PROGRESS]: [
    { to: BookingStatus.REFUND_PENDING, allowedActors: ['ADMIN', 'SYSTEM'] },
    { to: BookingStatus.CANCELLED, allowedActors: ['ADMIN'] },
    { to: BookingStatus.DISPUTED, allowedActors: ['SENDER', 'TRAVELLER', 'ADMIN'] },
  ],
  [BookingStatus.DISPUTED]: [
    { to: BookingStatus.COMPLETED, allowedActors: ['ADMIN'] },
    { to: BookingStatus.REFUND_PENDING, allowedActors: ['ADMIN'] },
    { to: BookingStatus.RETURN_IN_PROGRESS, allowedActors: ['ADMIN'] },
  ],
  [BookingStatus.REFUND_PENDING]: [
    { to: BookingStatus.REFUNDED, allowedActors: ['SYSTEM', 'ADMIN'] },
  ],
  [BookingStatus.REJECTED]: [],
  [BookingStatus.CANCELLED]: [
    { to: BookingStatus.REFUND_PENDING, allowedActors: ['SYSTEM', 'ADMIN'] },
  ],
  [BookingStatus.EXPIRED]: [],
  [BookingStatus.REFUNDED]: [],
};

export function canTransitionBookingStatus(
  from: BookingStatus,
  to: BookingStatus,
  actor: BookingTransitionActor,
): { allowed: boolean; reason?: string } {
  if (from === to) {
    return { allowed: false, reason: `Booking is already in status ${from}.` };
  }
  const rules = BOOKING_STATE_TRANSITIONS[from] ?? [];
  const matchingRule = rules.find((r) => r.to === to);
  if (!matchingRule) {
    return {
      allowed: false,
      reason: `Invalid booking status transition from ${from} to ${to}.`,
    };
  }
  if (!matchingRule.allowedActors.includes(actor)) {
    return {
      allowed: false,
      reason: `Actor ${actor} is not permitted to transition booking from ${from} to ${to}.`,
    };
  }
  return { allowed: true };
}
