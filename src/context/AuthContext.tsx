import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { supabaseAuthRuntime } from '../services/supabaseAuthRuntime';
import * as authService from '../services/authService';
import { normalizeEmail, RESEND_COOLDOWN_MS, validateOtp, authErrorMessage } from '../services/authValidation';
import type { AuthUser, AuthIdentifierType, OtpConfirmation } from '../services/authTypes';
import { subscribeNotificationPreferencesChanged } from '../services/notificationCallable';

// Authenticated app sessions are always real Supabase Auth sessions.
const isMockAuthMode = false;
const isCustomerEmulatorMode = false;

interface AuthContextValue {
  user: AuthUser | null;
  isMockAuth: boolean;
  isCustomerEmulator: boolean;
  initializing: boolean;
  setupError: string | null;
  profileError: string | null;
  busy: boolean;
  otpIdentifier: string | null;
  otpIdentifierType: AuthIdentifierType;
  resendAt: number;
  sendOtp: (email: string, displayName?: string, allowSignup?: boolean, audience?: 'customer' | 'staff') => Promise<void>;
  resendOtp: () => Promise<void>;
  verifyOtp: (code: string) => Promise<void>;
  logout: () => Promise<void>;
}
const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [setupError, setSetupError] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const pendingName = useRef('');
  const otpAudience = useRef<'customer' | 'staff'>('customer');
  const authenticatedUid = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [otpIdentifier,setOtpIdentifier]=useState<string|null>(null);
  const otpIdentifierType=useRef<AuthIdentifierType>('email');
  const [resendAt, setResendAt] = useState(0);
  const [notificationVersion, setNotificationVersion] = useState(0);
  const confirmation = useRef<OtpConfirmation | null>(null);
  const lock = useRef(false);
  const cooldown = useRef(0);

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};
    const handleAuthError = (error: unknown) => {
      if (!active) return;
      if (error instanceof RangeError) console.error('[auth-startup] RangeError', error.stack);
      authenticatedUid.current = null;
      setUser(null);
      setSetupError(authErrorMessage(error));
      setInitializing(false);
    };

    const initialization = Promise.resolve().then(() => { supabaseAuthRuntime(); });
    void initialization.then(() => {
      if (!active) return;
      unsubscribe = authService.observeAuth(nextUser => {
        if (!active) return;
        authenticatedUid.current = nextUser?.uid ?? null;
        setUser(nextUser);
        setProfileError(null);
        if (nextUser) pendingName.current = '';
        setSetupError(null);
        setInitializing(false);
        if (nextUser) confirmation.current = null;
      }, handleAuthError);
    }).catch(handleAuthError);

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if(Platform.OS==='web') return;
    let client: ReturnType<typeof supabaseAuthRuntime>['client'];
    try { client=supabaseAuthRuntime().client; } catch { return; }
    const sync=(state: string) => { if(state==='active') client.auth.startAutoRefresh(); else client.auth.stopAutoRefresh(); };
    sync(AppState.currentState ?? 'unknown');
    const listener=AppState.addEventListener('change',sync);
    return () => { listener.remove(); client.auth.stopAutoRefresh(); };
  }, []);

  useEffect(() => subscribeNotificationPreferencesChanged(uid => {
    if (authenticatedUid.current === uid) setNotificationVersion(value => value + 1);
  }), []);
  useEffect(() => {
    if (!user || isMockAuthMode) return;
    let active = true;
    let stop = () => {};
    const service = Platform.OS === 'web' ? import('../services/notifications.web') : import('../services/notifications.native');
    void service.then(module => active ? module.startNotificationsForUser(user.uid) : () => {}).then(cleanup => {
      if (active) stop = cleanup; else cleanup();
    }).catch(() => { /* Notification settings surface reports platform setup errors. */ });
    return () => { active = false; stop(); };
  }, [user?.uid, isMockAuthMode, notificationVersion]);

  async function exclusive(action: () => Promise<void>) {
    if (lock.current) throw new Error('Please wait for the current request to finish.');
    lock.current = true;
    setBusy(true);
    try { await action(); } finally { lock.current = false; setBusy(false); }
  }

  async function sendOtp(value: string, displayName?: string, allowSignup = false, audience: 'customer' | 'staff' = 'customer') {
    const identifier=normalizeEmail(value);
    await exclusive(async () => {
      if (Date.now() < cooldown.current) throw new Error('Please wait before requesting another OTP.');
      const previousName = pendingName.current;
      otpAudience.current = audience;
      otpIdentifierType.current='email';
      if (displayName !== undefined) pendingName.current = displayName.trim().slice(0, 80);
      try {
        confirmation.current = await authService.requestCustomerEmailOtp(identifier,{allowSignup,displayName:pendingName.current});
      } catch (error) { pendingName.current = previousName; throw error; }
      if (authenticatedUid.current) return;
      setOtpIdentifier(identifier);
      cooldown.current = Date.now() + RESEND_COOLDOWN_MS;
      setResendAt(cooldown.current);
      setSetupError(null);
    });
  }

  async function resendOtp() {
    const identifier = otpIdentifier;
    if (!identifier) throw new Error('Please return to the login screen and request a new code.');
    await exclusive(async () => {
      if (Date.now() < cooldown.current) throw new Error('Please wait before requesting another OTP.');
      if (!confirmation.current) throw new Error('Please request a new OTP from the login screen.');
      else if (confirmation.current.resend) await confirmation.current.resend();
      else {
        confirmation.current = await authService.requestCustomerEmailOtp(identifier, { allowSignup: false, displayName: '' });
      }
      cooldown.current = Date.now() + RESEND_COOLDOWN_MS;
      setResendAt(cooldown.current);
    });
  }

  async function verifyOtp(code: string) {
    validateOtp(code);
    await exclusive(async () => {
      if (!confirmation.current) throw new Error('Please request a new OTP from the login screen.');
      await confirmation.current.confirm(code);
      // Only the selected provider's verified observer grants protected access.
    });
  }

  async function logout() {
    await exclusive(async () => {
      try {
        if (user && Platform.OS === 'android') {
          const tracking = await import('../features/location/deliveryLocationService');
          await tracking.stopDeliveryLocationService(user.uid).catch(() => {});
        }
        const notifications = Platform.OS === 'web'
          ? await import('../services/notifications.web')
          : await import('../services/notifications.native');
        await notifications.removeNotificationDevice();
      } catch {
        // Device cleanup can fail while offline. Always clear the auth session.
      }
      await authService.signOutUser();
      confirmation.current = null;
      pendingName.current = '';
      otpAudience.current = 'customer';
      setProfileError(null);
      setOtpIdentifier(null);
      otpIdentifierType.current = 'email';
      cooldown.current = 0;
      setResendAt(0);
    });
  }

  return <AuthContext.Provider value={{ user, isMockAuth: isMockAuthMode, isCustomerEmulator: isCustomerEmulatorMode, initializing, setupError, profileError, busy, otpIdentifier, otpIdentifierType:otpIdentifierType.current, resendAt, sendOtp, resendOtp, verifyOtp, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
