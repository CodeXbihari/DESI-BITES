const PAGE_SIZE = 100;
const MAX_LOOKUP_PAGES = 20;

export class ProviderOrderLookupError extends Error {
  constructor(message, status = 503) {
    super(message);
    this.name = 'ProviderOrderLookupError';
    this.status = status;
  }
}

/** Find a receipt in Razorpay's documented time-window order listing. */
export async function findProviderOrderByReceipt({ listOrders, receipt, createdAt, now = Date.now() }) {
  const createdMs = new Date(createdAt).valueOf();
  if (!Number.isFinite(createdMs) || typeof receipt !== 'string' || !receipt) {
    throw new ProviderOrderLookupError('Payment reference cannot be reconciled safely.', 409);
  }

  const from = Math.max(0, Math.floor(createdMs / 1000) - 60);
  const to = Math.floor(now / 1000);
  if (to < from) throw new ProviderOrderLookupError('Payment reference cannot be reconciled safely.', 409);

  for (let page = 0; page < MAX_LOOKUP_PAGES; page += 1) {
    const skip = page * PAGE_SIZE;
    const result = await listOrders({ from, to, count: PAGE_SIZE, skip });
    if (!Array.isArray(result?.items)) {
      throw new ProviderOrderLookupError('Razorpay order history is unavailable. Retry the same quote.');
    }

    const matches = result.items.filter(order => order?.receipt === receipt);
    if (matches.length > 1) {
      throw new ProviderOrderLookupError('Multiple provider orders need review.', 409);
    }
    if (matches.length === 1) return matches[0];
    if (result.items.length < PAGE_SIZE) return null;
  }

  // Never create another provider order when the receipt could be outside the
  // bounded search window. The receipt remains the provider-side idempotency key.
  throw new ProviderOrderLookupError('Existing Razorpay order could not be located safely. Retry later or contact support.');
}
