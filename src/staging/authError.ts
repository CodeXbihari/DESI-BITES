/** Convert Supabase/provider failures to actionable, non-sensitive demo UI text. */
export function stagingAuthErrorMessage(error: unknown): string {
  if (!error || typeof error !== 'object') return 'Staging sign-in could not be completed. Try again.';

  const failure = error as { status?: unknown; statusCode?: unknown; name?: unknown; message?: unknown; code?: unknown };
  const status = Number(failure.status ?? failure.statusCode);
  const message = typeof failure.message === 'string' ? failure.message.toLowerCase() : '';
  const code = typeof failure.code === 'string' ? failure.code.toLowerCase() : '';

  if (status === 400 || status === 401 || code === 'invalid_credentials'
    || message.includes('invalid login credentials') || message.includes('invalid_credentials')) {
    return 'That password does not match the selected staging account. Check the account selection and its staging password.';
  }
  if (status === 429 || code.includes('rate')) {
    return 'Staging sign-in is temporarily rate limited. Wait a few minutes, then try once.';
  }
  if (status >= 500 || code.includes('server')) {
    return 'The staging authentication service is temporarily unavailable. Try again later.';
  }
  if (failure.name === 'TypeError' || /network request failed|failed to fetch|networkerror|load failed|enotfound|timeout/.test(message)) {
    return 'Could not reach staging Supabase. Check this device’s internet connection and try again.';
  }
  if (message === 'select an account and enter its password.') {
    return 'Select a staging account and enter its password.';
  }
  return 'Staging sign-in could not be completed. Check the connection and try again.';
}
