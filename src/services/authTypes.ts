export interface AuthUser {
  uid: string;
  phoneNumber: string | null;
  email?: string | null;
  displayName: string | null;
  /** Local development-only marker; never represents a Firebase Admin claim. */
  isAdminDemo?: boolean;
}

export interface OtpConfirmation {
  confirm(code: string): Promise<unknown>;
  resend?(): Promise<void>;
  channel?: 'email';
}

/** Sign-in identifiers accepted by the updated application. Phone numbers remain profile data only. */
export type AuthIdentifierType='email';
