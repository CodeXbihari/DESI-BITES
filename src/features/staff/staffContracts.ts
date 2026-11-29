export type StaffPaymentStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'refunded';

export function staffPaymentStatusLabel(status: StaffPaymentStatus): string {
  switch (status) {
    case 'paid': return 'Paid';
    case 'pending': return 'Payment pending';
    case 'failed': return 'Payment failed';
    case 'refunded': return 'Refunded';
    case 'unpaid': return 'Unpaid';
  }
}
