type FunctionError = { message?: unknown; context?: unknown };

function safeMessage(value: unknown): string | null {
  if (typeof value !== 'string' || value.length < 1 || value.length > 200) return null;
  if (/(?:secret|password|token|credential|authorization|private.?key)\s*[:=]/i.test(value)) return null;
  return value;
}

/** Extracts only the Edge Function's curated message, never raw provider errors. */
export async function paymentFunctionErrorMessage(error: unknown): Promise<string> {
  const failure = error && typeof error === 'object' ? error as FunctionError : {};
  const context = failure.context && typeof failure.context === 'object'
    ? failure.context as { status?: unknown; json?: () => Promise<unknown>; text?: () => Promise<string> }
    : null;
  const status = typeof context?.status === 'number' ? context.status : null;

  if (context?.json) {
    try {
      const body = await context.json();
      const message = body && typeof body === 'object'
        ? safeMessage((body as Record<string, unknown>).message) : null;
      if (message) return message;
    } catch { /* Non-JSON or already-consumed response; use a safe status fallback. */ }
  }
  if (context?.text) {
    try {
      const body = await context.text();
      try {
        const message = safeMessage((JSON.parse(body) as Record<string, unknown>).message);
        if (message) return message;
      } catch { /* Do not surface arbitrary response text. */ }
    } catch { /* Use the status fallback below. */ }
  }

  if (status === 401) return 'Your session could not be verified. Sign in again and retry payment.';
  if (status === 404) return 'The payment service is unavailable. Contact the shop and try again later.';
  if (status !== null && status >= 500) return 'The payment service could not prepare this payment. Retry the same order in a moment.';
  return safeMessage(failure.message) ?? 'Payment could not be started. Retry the same order.';
}
