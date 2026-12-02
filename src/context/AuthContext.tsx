import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { normalizeIndianPhone, RESEND_COOLDOWN_MS, validateOtp, authErrorMessage } from '../services/authValidation';
import { isMockAuthEnabled } from '../services/authMode';
import type { AuthUser, OtpConfirmation } from '../services/authTypes';
import { requestMockOtp, verifyMockOtp } from '../services/mockAuthService';
import { customerEmulatorEnabled } from '../config/customerEmulator';
import { otpProviderForAudience } from '../services/authStrategy';
import { isSparkAuthPreviewEnabled } from '../config/supabasePreview';
import { subscribeNotificationPreferencesChanged } from '../services/notificationCallable';

// An explicitly selected customer emulator session must use Firebase Auth
// against that same isolated project on both Web and the Stage 1 Android app.
// In particular, never send customer OTP to production MSG91 from that app.
const isCustomerEmulatorMode = customerEmulatorEnabled()
  && (Platform.OS === 'web' || Platform.OS === 'android');
const isMockAuthMode = !isCustomerEmulatorMode && isMockAuthEnabled(
  Platform.OS,
  process.env.EXPO_PUBLIC_AUTH_MODE,
  __DEV__,
);

interface AuthContextValue {
  user: AuthUser | null;
  isMockAuth: boolean;
  initializing: boolean;
  setupError: string | null;
  profileError: string | null;
  adminPinLoginUid: string | null;
  busy: boolean;
  phoneNumber: string | null;
  resendAt: number;
  sendOtp: (phone: string, displayName?: string, allowSignup?: boolean, audience?: 'customer' | 'staff') => Promise<void>;
  loginDeliveryWithPin: (phone: string, pin: string) => Promise<void>;
  loginOwnerWithPin: (phone: string, pin: string) => Promise<void>;
  clearAdminPinLogin: () => void;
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
  const [adminPinLoginUid, setAdminPinLoginUid] = useState<string | null>(null);
  const pendingName = useRef('');
  const otpAudience = useRef<'customer' | 'staff'>('customer');
  const saveNameAfterFirebaseOtp = useRef(false);
  const authenticatedUid = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [notificationVersion, setNotificationVersion] = useState(0);
  const confirmation = useRef<OtpConfirmation | null>(null);
  const lock = useRef(false);
  const cooldown = useRef(0);

  useEffect(() => {
    if (isMockAuthMode) {
      setSetupError(null);
      setInitializing(false);
      return;
    }

    let active = true;
    let unsubscribe = () => {};
    const handleAuthError = (error: unknown) => {
      if (!active) return;
      authenticatedUid.current = null;
      setUser(null);
      setSetupError(authErrorMessage(error));
      setInitializing(false);
    };

    // Defer the platform-specific Firebase adapter so mock mode never
    // initializes Firebase or evaluates the native Firebase adapter.
    void import('../services/nativeAppCheck').then(appCheck => appCheck.initializeNativeAppCheck()).then(() => import('../services/authService')).then(service => {
      if (!active) return;
      unsubscribe = service.observeAuth(nextUser => {
        if (!active) return;
        authenticatedUid.current = nextUser?.uid ?? null;
        setUser(nextUser);
        setAdminPinLoginUid(current => current && current !== nextUser?.uid ? null : current);
        setProfileError(null);
        if (nextUser && pendingName.current && saveNameAfterFirebaseOtp.current) {
          const name = pendingName.current;
          pendingName.current = '';
          saveNameAfterFirebaseOtp.current = false;
          void service.saveDisplayName(name).then(() => {
            setUser(current => current?.uid === nextUser.uid ? { ...current, displayName: name } : current);
          }).catch(() => {
            if (active && authenticatedUid.current === nextUser.uid) setProfileError('You are signed in, but your profile name could not be saved.');
          });
        } else if (nextUser) pendingName.current = '';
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
    const phone = normalizeIndianPhone(value);
    await exclusive(async () => {
      if (Date.now() < cooldown.current) throw new Error('Please wait before requesting another OTP.');
      const previousName = pendingName.current;
      otpAudience.current = audience;
      if (displayName !== undefined) pendingName.current = displayName.trim().slice(0, 80);
      const useSparkAuth = !isCustomerEmulatorMode && isSparkAuthPreviewEnabled();
      const useMsg91 = !isCustomerEmulatorMode && (audience === 'customer' || useSparkAuth);
      saveNameAfterFirebaseOtp.current = !useMsg91 && Boolean(pendingName.current);
      try {
        if (isMockAuthMode) {
          await requestMockOtp(phone);
        } else {
          const service = await import('../services/authService');
          confirmation.current = useMsg91 && (useSparkAuth || otpProviderForAudience(audience) === 'msg91-custom-token')
            ? await service.requestCustomerOtp(phone, { allowSignup, displayName: pendingName.current, audience })
            : await service.requestPhoneOtp(phone);
        }
      } catch (error) { pendingName.current = previousName; throw error; }
      if (authenticatedUid.current) return;
      setPhoneNumber(phone);
      cooldown.current = Date.now() + RESEND_COOLDOWN_MS;
      setResendAt(cooldown.current);
      setSetupError(null);
    });
  }

  async function loginDeliveryWithPin(value: string, pin: string) {
    const phone = normalizeIndianPhone(value);
    if (!/^\d{6}$/.test(pin)) throw new Error('Enter the six-digit delivery PIN.');
    await exclusive(async () => {
      if (isMockAuthMode || isCustomerEmulatorMode || !isSparkAuthPreviewEnabled()) {
        throw new Error('Delivery PIN sign-in is available in the Supabase app build only.');
      }
      const service = await import('../services/staffPinAuth');
      await service.signInDeliveryWithPin(phone, pin);
    });
  }

  async function loginOwnerWithPin(value: string, pin: string) {
    const phone = normalizeIndianPhone(value);
    if (!/^\d{6}$/.test(pin)) throw new Error('Enter the six-digit admin PIN.');
    await exclusive(async () => {
      if (isMockAuthMode || isCustomerEmulatorMode || !isSparkAuthPreviewEnabled()) {
        throw new Error('Admin PIN sign-in is available in the Supabase app build only.');
      }
      const service = await import('../services/staffPinAuth');
      const credential = await service.signInOwnerWithPin(phone, pin);
      setAdminPinLoginUid(credential.user.uid);
    });
  }

  const clearAdminPinLogin = useCallback(() => {
    setAdminPinLoginUid(null);
  }, []);

  async function resendOtp() {
    if (!phoneNumber) throw new Error('Please return to the login screen and request a new code.');
    await exclusive(async () => {
      if (Date.now() < cooldown.current) throw new Error('Please wait before requesting another OTP.');
      if (isMockAuthMode) await requestMockOtp(phoneNumber);
      else if (!confirmation.current) throw new Error('Please request a new OTP from the login screen.');
      else if (confirmation.current.resend) await confirmation.current.resend();
      else {
        const service = await import('../services/authService');
        confirmation.current = await service.requestPhoneOtp(phoneNumber);
      }
      cooldown.current = Date.now() + RESEND_COOLDOWN_MS;
      setResendAt(cooldown.current);
    });
  }

  async function verifyOtp(code: string) {
    validateOtp(code);
    await exclusive(async () => {
      if (isMockAuthMode) {
        const mockUser = await verifyMockOtp(phoneNumber ?? '', code, pendingName.current);
        authenticatedUid.current = mockUser.uid;
        pendingName.current = '';
        setUser(mockUser);
        setSetupError(null);
        return;
      }
      if (!confirmation.current) throw new Error('Please request a new OTP from the login screen.');
      await confirmation.current.confirm(code);
      // Only the Firebase observer grants access to protected routes.
    });
  }

  async function logout() {
    await exclusive(async () => {
      if (isMockAuthMode) {
        authenticatedUid.current = null;
        setUser(null);
      } else {
        try {
          if (user && Platform.OS === 'android') {
            const tracking = await import('../features/location/deliveryLocationService');
            await tracking.stopDeliveryLocationService(user.uid).catch(() => {});
          }
          if (!isCustomerEmulatorMode) {
            const notifications = Platform.OS === 'web'
              ? await import('../services/notifications.web')
              : await import('../services/notifications.native');
            await notifications.removeNotificationDevice();
          }
        } catch {
          // Device cleanup can fail while offline. Always clear the Firebase session.
        }
        const service = await import('../services/authService');
        await service.signOutUser();
      }
      confirmation.current = null;
      setAdminPinLoginUid(null);
      pendingName.current = '';
      saveNameAfterFirebaseOtp.current = false;
      otpAudience.current = 'customer';
      setProfileError(null);
      setPhoneNumber(null);
      cooldown.current = 0;
      setResendAt(0);
    });
  }

  return <AuthContext.Provider value={{ user, isMockAuth: isMockAuthMode, initializing, setupError, profileError, adminPinLoginUid, busy, phoneNumber, resendAt, sendOtp, loginDeliveryWithPin, loginOwnerWithPin, clearAdminPinLogin, resendOtp, verifyOtp, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
