import React from 'react';
import { LoginScreen } from '../../screens/LoginScreen';

// Staff use the same authentication provider and login screen as the app.
export function StaffLoginScreen(props: React.ComponentProps<typeof LoginScreen>) {
  return <LoginScreen {...props} forceAudience="staff" />;
}
