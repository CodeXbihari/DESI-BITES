import { applyStagingIdentity } from '../staging/shopContext';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { normalizeEmail, validateOtp } from './authValidation.ts';
import type { AuthUser, OtpConfirmation } from './authTypes';

export interface SupabaseAppUser extends AuthUser {
  /** Application UID retained by the existing orders and shop memberships. */
  authUserId: string;
  authProvider: 'supabase';
}

function authRequestFailure(error: unknown, fallback: string) {
  const code = (error as { code?: unknown } | null)?.code;
  return Object.assign(new Error(fallback), typeof code === 'string' ? { code } : {});
}

export function createSupabaseAuthAdapter(client: SupabaseClient, clearStoredSession: () => Promise<void> = async () => {}) {
  let current: SupabaseAppUser | null = null;
  let revision = 0;
  let signedOut = false;
  let loginAttempt = 0;
  const listeners = new Set<{ next: (user: SupabaseAppUser | null) => void; error: (error: unknown) => void }>();
  let subscription: { unsubscribe(): void } | undefined;

  function emit() { for (const listener of listeners) listener.next(current); }

  async function saveDisplayName(value: string) {
    const user = current;
    if (!user) throw new Error('Sign in before updating your name.');
    const name = value.trim().slice(0, 80);
    const { data: profile, error: profileError } = await client.from('customer_profiles')
      .select('default_address_id').eq('uid', user.uid).maybeSingle();
    if (profileError) throw new Error('Your profile could not be loaded.');
    if (current?.authUserId !== user.authUserId) throw new Error('Sign-in changed.');
    const { error } = await client.rpc('desii_save_profile', {
      new_display_name: name,
      new_default_address_id: profile?.default_address_id ?? null,
    });
    if (error) throw new Error('Your profile name could not be saved.');
    if (current?.authUserId !== user.authUserId) throw new Error('Sign-in changed.');
    current = { ...current, displayName: name };
    emit();
  }

  async function resolveSession(session: Session | null) {
    if (signedOut && session) return;
    const version = ++revision;
    current = null;
    if (!session) { emit(); return; }
    if (!session.user.email || !session.user.email_confirmed_at || session.user.is_anonymous) {
      throw new Error('Verify your email before continuing.');
    }
    try {
      // This trusted RPC maps the Supabase Auth UUID to the app UID used by
      // legacy orders/memberships. It never accepts a client-supplied role.
      const { data, error } = await client.rpc('desii_provision_identity');
      if (error) throw new Error('Your verified account could not be connected. Please retry sign-in.');
      if (version !== revision) return;
      if (!data || typeof data.accountUid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(data.accountUid)) {
        throw new Error('The server returned an invalid account mapping.');
      }
      applyStagingIdentity(data.accountUid);
      const { data: profile } = await client.from('customer_profiles').select('display_name')
        .eq('uid', data.accountUid).maybeSingle();
      if (version !== revision) return;
      current = {
        uid: data.accountUid,
        authUserId: session.user.id,
        authProvider: 'supabase',
        // Existing, operator-mapped phone data remains contact information;
        // it is never used as a Supabase sign-in factor.
        phoneNumber: typeof data.phoneNumber === 'string' ? data.phoneNumber : null,
        email: session.user.email.toLowerCase(),
        displayName: typeof profile?.display_name === 'string' ? profile.display_name
          : typeof data.displayName === 'string' ? data.displayName : null,
      };
      signedOut = false;
      emit();
    } catch (error) {
      if (version !== revision) return;
      current = null;
      for (const listener of listeners) listener.error(error);
      throw error;
    }
  }

  function observe(next: (user: SupabaseAppUser | null) => void, error: (error: unknown) => void) {
    const listener = { next, error };
    listeners.add(listener);
    if (!subscription) {
      subscription = client.auth.onAuthStateChange((event, session) => {
        if (signedOut && session) return;
        if (event === 'TOKEN_REFRESHED' && current?.authUserId === session?.user.id) return;
        const eventRevision = ++revision;
        current = null;
        queueMicrotask(() => { if (eventRevision === revision) void resolveSession(session).catch(() => {}); });
      }).data.subscription;
      void client.auth.getSession().then(({ data, error: failure }) => {
        if (failure) error(new Error('The stored sign-in session could not be restored.'));
        else if (revision === 0) void resolveSession(data.session).catch(() => {});
      }).catch(() => error(new Error('The stored sign-in session could not be restored.')));
    } else next(current);
    return () => {
      listeners.delete(listener);
      if (!listeners.size) { subscription?.unsubscribe(); subscription = undefined; ++revision; current = null; }
    };
  }

  return {
    async connectAuthenticatedSession() {
      const { data, error } = await client.auth.getSession();
      if (error || !data.session) throw new Error('A provider-issued session is required.');
      const verified = await client.auth.getUser();
      if (verified.error || verified.data.user?.id !== data.session.user.id) throw new Error('The provider session could not be verified.');
      signedOut = false;
      client.auth.startAutoRefresh();
      await resolveSession(data.session);
      if (!current) throw new Error('The authenticated identity could not be connected.');
    },
    currentUser: () => current,
    observeAuth: observe,
    saveDisplayName,
    async requestOtp(value: string, options: { allowSignup: boolean; displayName: string }): Promise<OtpConfirmation> {
      const attempt = ++loginAttempt;
      const email = normalizeEmail(value);
      const { error } = await client.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: options.allowSignup,
          ...(options.displayName.trim() ? { data: { display_name: options.displayName.trim().slice(0, 80) } } : {}),
        },
      });
      if (error) throw authRequestFailure(error, 'A verification code could not be requested. Check the email or try again later.');
      return {
        channel: 'email',
        resend: async () => {
          if (attempt !== loginAttempt) throw new Error('Sign-in changed. Request a new code.');
          const result = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });
          if (result.error) throw authRequestFailure(result.error, 'A new verification code could not be sent. Try again later.');
        },
        confirm: async code => {
          validateOtp(code);
          if (attempt !== loginAttempt) throw new Error('Sign-in changed. Request a new code.');
          const { data, error: verifyError } = await client.auth.verifyOtp({ email, token: code, type: 'email' });
          if (attempt !== loginAttempt) {
            await client.auth.signOut({ scope: 'local' });
            await clearStoredSession();
            throw new Error('Sign-in changed. Request a new code.');
          }
          if (verifyError || !data.session) throw new Error('That code is invalid or expired. Request a new code if needed.');
          signedOut = false;
          client.auth.startAutoRefresh();
          await resolveSession(data.session);
          if (current?.authUserId !== data.session.user.id) throw new Error('Sign-in changed. Please retry with the current account.');
          if (options.displayName.trim()) await saveDisplayName(options.displayName);
          return { user: current };
        },
      };
    },
    async accessToken(uid: string) {
      const before = current;
      if (before?.uid !== uid) throw new Error('Sign in again to connect to Supabase.');
      const { data, error } = await client.auth.getSession();
      if (error || current?.uid !== uid || data.session?.user.id !== before.authUserId || !data.session.access_token) {
        throw new Error('Sign-in changed. Sign in again.');
      }
      return data.session.access_token;
    },
    async logout() {
      signedOut = true;
      ++revision;
      ++loginAttempt;
      current = null;
      applyStagingIdentity(null);
      emit();
      client.auth.stopAutoRefresh();
      try { await client.auth.signOut({ scope: 'local' }); }
      finally { await clearStoredSession(); }
    },
  };
}
