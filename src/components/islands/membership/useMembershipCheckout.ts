import { useRef, useState } from 'react';
import {
  createMembershipCheckout,
  type CheckoutFailure,
  type CheckoutSelection,
} from '@/lib/membership-checkout';

/** Owned above DialogContent so closing it cannot discard a pending order. */
export function useMembershipCheckout() {
  const [pending, setPending] = useState<CheckoutSelection | null>(null);
  const [error, setError] = useState<CheckoutFailure | null>(null);
  const startRef = useRef<ReturnType<typeof createMembershipCheckout> | null>(null);
  if (startRef.current === null) {
    startRef.current = createMembershipCheckout({
      request: (...args) => fetch(...args),
      navigate: (url) => {
        window.location.href = url;
      },
      onPending: setPending,
      onError: setError,
    });
  }
  return { pending, error, start: startRef.current };
}

export type MembershipCheckout = ReturnType<typeof useMembershipCheckout>;
