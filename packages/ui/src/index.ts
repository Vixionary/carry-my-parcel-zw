import { BookingStatus } from '@cmp/types';

export const BRAND_TOKENS = {
  name: 'Carry My Parcel ZW',
  tagline: 'Your Journey. Their Delivery.',
  owner: 'QuvaQa Industries',
  techDivision: 'QuvaQa Technologies',
  colors: {
    emerald: '#0B6E4F',
    emeraldDark: '#074B36',
    emeraldLight: '#E6F4EF',
    savannaGold: '#E09F3E',
    savannaGoldSoft: '#FDF5E6',
    obsidian: '#0F172A',
    slate: '#475569',
    canvas: '#F8FAFC',
    card: '#FFFFFF',
    border: '#E2E8F0',
    success: '#15803D',
    warning: '#B45309',
    danger: '#B91C1C',
    info: '#0369A1',
  },
} as const;

export interface StatusPresentation {
  label: string;
  tone: 'emerald' | 'gold' | 'blue' | 'slate' | 'red';
  description: string;
}

export const BOOKING_STATUS_META: Record<BookingStatus, StatusPresentation> = {
  [BookingStatus.REQUESTED]: {
    label: 'Requested',
    tone: 'blue',
    description: 'Awaiting traveller review and acceptance.',
  },
  [BookingStatus.MATCHED]: {
    label: 'Matched',
    tone: 'blue',
    description: 'Matched with a compatible verified journey.',
  },
  [BookingStatus.ACCEPTED]: {
    label: 'Accepted',
    tone: 'emerald',
    description: 'Traveller accepted parcel and reserved vehicle space.',
  },
  [BookingStatus.PAYMENT_PENDING]: {
    label: 'Payment Pending',
    tone: 'gold',
    description: 'Awaiting payment confirmation from provider.',
  },
  [BookingStatus.PAYMENT_CONFIRMED]: {
    label: 'Paid · Ready for Pickup',
    tone: 'emerald',
    description: 'Payment confirmed. Generate Pickup OTP at handoff.',
  },
  [BookingStatus.PICKUP_CONFIRMED]: {
    label: 'Picked Up (OTP Verified)',
    tone: 'emerald',
    description: 'Traveller confirmed parcel collection via OTP.',
  },
  [BookingStatus.IN_TRANSIT]: {
    label: 'In Transit',
    tone: 'blue',
    description: 'Parcel is on the road toward the destination.',
  },
  [BookingStatus.ARRIVED]: {
    label: 'Arrived at Stop',
    tone: 'gold',
    description: 'Traveller arrived at destination; awaiting Recipient OTP.',
  },
  [BookingStatus.DELIVERED]: {
    label: 'Delivered (OTP Verified)',
    tone: 'emerald',
    description: 'Recipient OTP verified. Completing handover window.',
  },
  [BookingStatus.COMPLETED]: {
    label: 'Completed',
    tone: 'emerald',
    description: 'Delivery completed and traveller earnings posted.',
  },
  [BookingStatus.REJECTED]: {
    label: 'Rejected',
    tone: 'slate',
    description: 'Traveller declined this parcel request.',
  },
  [BookingStatus.CANCELLED]: {
    label: 'Cancelled',
    tone: 'slate',
    description: 'Booking cancelled and capacity released.',
  },
  [BookingStatus.EXPIRED]: {
    label: 'Expired',
    tone: 'slate',
    description: 'Booking request expired before confirmation.',
  },
  [BookingStatus.DELIVERY_FAILED]: {
    label: 'Delivery Attempt Failed',
    tone: 'red',
    description: 'Recipient unavailable; awaiting retry or return.',
  },
  [BookingStatus.DISPUTED]: {
    label: 'Disputed',
    tone: 'red',
    description: 'Under QuvaQa Support investigation; payout paused.',
  },
  [BookingStatus.RETURN_IN_PROGRESS]: {
    label: 'Return In Progress',
    tone: 'gold',
    description: 'Parcel is being returned to the sender.',
  },
  [BookingStatus.REFUND_PENDING]: {
    label: 'Refund Pending',
    tone: 'gold',
    description: 'Refund approved and queued with payment provider.',
  },
  [BookingStatus.REFUNDED]: {
    label: 'Refunded',
    tone: 'slate',
    description: 'Funds refunded to sender.',
  },
};

export function formatMoney(amount: number, currency: 'USD' | 'ZiG' = 'USD'): string {
  const formatted = Number(amount || 0).toFixed(2);
  return currency === 'USD' ? `$${formatted} USD` : `ZiG ${formatted}`;
}
