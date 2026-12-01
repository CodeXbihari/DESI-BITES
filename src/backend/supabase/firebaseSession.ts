export interface FirebaseTokenUser {
  uid: string;
  phoneNumber?: string | null;
  getIdTokenResult(forceRefresh?: boolean): Promise<{ token: string; claims: Record<string, unknown> }>;
}

export function createFirebaseAccessToken(uid: string, currentUser: () => FirebaseTokenUser | null) {
  let refresh: Promise<{ token: string; claims: Record<string, unknown> }> | undefined;
  return async (): Promise<string> => {
    const user = currentUser();
    if (user?.uid !== uid) throw new Error('Sign in again to connect to Supabase.');
    let result = await user.getIdTokenResult();
    if (currentUser()?.uid !== uid) throw new Error('Firebase sign-in changed.');
    if (result.claims.role !== 'authenticated') {
      // Firebase normally renews expired ID tokens itself. Force refresh only
      // when the Auth provisioning change is missing from the cached token.
      refresh ??= user.getIdTokenResult(true).finally(() => { refresh = undefined; });
      result = await refresh;
    }
    if (currentUser()?.uid !== uid) throw new Error('Firebase sign-in changed.');
    if (!result.token || result.claims.role !== 'authenticated') {
      throw new Error('This Firebase account is not ready for Supabase access.');
    }
    return result.token;
  };
}
