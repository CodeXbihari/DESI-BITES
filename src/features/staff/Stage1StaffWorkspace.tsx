import React, { useEffect, useState } from 'react';
import { Button, ScrollView, Text, View } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { LoginScreen } from '../../screens/LoginScreen';
import { OtpScreen } from '../../screens/OtpScreen';
import { AdminOwnerExperience } from '../admin/AdminOwnerExperience';
import { createAdminApi } from '../admin/adminBackend.native';
import { DeliveryDashboardScreen } from './DeliveryDashboardScreen';
import { StaffProvider, useStaff } from './StaffContext';
import { createStaffApi } from './staffApi.native';

export function Stage1StaffWorkspace({ onExit }: { onExit: () => void }) {
  return <StaffProvider><Workspace onExit={onExit} /></StaffProvider>;
}

function Workspace({ onExit }: { onExit: () => void }) {
  const { user, initializing, logout } = useAuth();
  const { reload } = useStaff();
  const [otp, setOtp] = useState(false);
  const [pendingOtp,setPendingOtp]=useState<string|null>(null);
  const [role, setRole] = useState<'staff' | 'owner' | 'denied' | null>(null);
  const [message, setMessage] = useState('Checking server membership…');
  useEffect(() => {
    let active = true;
    setRole(null);
    if (user && !initializing) {
      void (async () => {
        try {
          await createStaffApi(user.uid).access();
          if (active) { setRole('staff'); await reload(); }
          return;
        } catch { /* Owner access is independently verified by adminManage. */ }
        try {
          await createAdminApi(user.uid).access();
          if (active) setRole('owner');
        } catch (error) {
          if (active) { setRole('denied'); setMessage(error instanceof Error ? error.message : 'This account has no active staff membership.'); }
        }
      })();
    }
    return () => { active = false; };
  }, [user?.uid, initializing, reload]);
  if (initializing) return <View style={{ padding: 24 }}><Text>Checking secure sign-in…</Text></View>;
  if (!user) return otp
    ? <OtpScreen identifier={pendingOtp??undefined} onBack={() => setOtp(false)} />
    : <LoginScreen forceAudience="staff" onNavigateToOtp={(identifier) => {setPendingOtp(identifier);setOtp(true);}} onBackToOnboarding={onExit} />;
  if (role === 'staff') return <DeliveryDashboardScreen onLogout={() => void logout()} />;
  if (role === 'owner') return <AdminOwnerExperience uid={user.uid} onExit={onExit} adminApi={createAdminApi(user.uid)} staffApi={createStaffApi(user.uid)} />;
  if (role === null) return <View style={{ padding: 24, gap: 12 }}><Text>{message}</Text><Button title="Sign out" onPress={() => void logout()} /></View>;
  return <ScrollView contentContainerStyle={{ padding: 24, gap: 12 }}><Text accessibilityRole="header">Staff access unavailable</Text><Text>{message}</Text><Button title="Sign out and try another account" onPress={() => void logout()} /><Button title="Back" onPress={onExit} /></ScrollView>;
}
