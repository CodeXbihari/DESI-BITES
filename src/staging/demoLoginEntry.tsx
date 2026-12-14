import React, { useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, ActivityIndicator, StyleSheet, Platform } from 'react-native';
import Constants from 'expo-constants';
import { LoginScreen as ProductionLogin } from '../screens/LoginScreen';
import { supabaseAuthRuntime } from '../services/supabaseAuthRuntime';
import { demoAccounts, requireDemoTarget } from './demoPolicy';
import { stagingAuthErrorMessage } from './authError';

export function LoginScreen(props: React.ComponentProps<typeof ProductionLogin>) {
  // Standard staging builds use the same Supabase email OTP flow as production.
  // The password-based demo picker is rendered only by the explicitly selected
  // staging demo-auth build target.
  if (process.env.EXPO_PUBLIC_STAGING_DEMO_AUTH !== '1') {
    return <ProductionLogin {...props} />;
  }

  const [selected, select] = useState<string>('customer1');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function login() {
    if (busy) return;
    setBusy(true); setError('');
    try {
      requireDemoTarget(process.env.EXPO_PUBLIC_DESII_ENVIRONMENT,
        process.env.EXPO_PUBLIC_SUPABASE_URL, process.env.EXPO_PUBLIC_STAGING_DEMO_AUTH);
      if (Platform.OS === 'android' && Constants.expoConfig?.android?.package !== 'com.desi.app.stage1') {
        throw new Error('Use the separate staging Android application.');
      }
      const account = demoAccounts.find(a => a.id === selected);
      if (!account || !password) throw new Error('Select an account and enter its password.');
      const { client, adapter } = supabaseAuthRuntime();
      const result = await client.auth.signInWithPassword({ email: account.email, password });
      if (result.error) throw result.error;
      if (!result.data.session) throw new Error('Supabase returned no authenticated session.');
      await adapter.connectAuthenticatedSession();
      setPassword('');
    } catch (cause) {
      setError(stagingAuthErrorMessage(cause));
    } finally { setBusy(false); }
  }
  return <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
    <Text style={styles.banner}>STAGING — DEMO AUTHENTICATION</Text>
    <Text style={styles.title}>Choose your test account</Text>
    <Text>Real Supabase password authentication. Roles are assigned by the backend. No production access.</Text>
    {demoAccounts.map(account => <TouchableOpacity key={account.id} disabled={busy} accessibilityRole="radio"
      accessibilityState={{ checked: selected === account.id }} testID={`demo-${account.id}`}
      onPress={() => { select(account.id); setPassword(''); setError(''); }} style={[styles.account, selected === account.id && styles.selected]}>
      <Text>{account.label}</Text><Text>{account.email}</Text>
    </TouchableOpacity>)}
    <TextInput accessibilityLabel="Staging account password" testID="demo-password" secureTextEntry
      autoCapitalize="none" autoCorrect={false} editable={!busy} value={password} onChangeText={setPassword}
      placeholder="Enter the securely supplied test password" style={styles.input} />
    {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    <TouchableOpacity accessibilityRole="button" testID="demo-sign-in" disabled={busy || !password} onPress={() => void login()} style={styles.button}>
      {busy ? <ActivityIndicator color="white" /> : <Text style={styles.buttonText}>Sign in to staging</Text>}
    </TouchableOpacity>
  </ScrollView>;
}
const styles = StyleSheet.create({ container: { padding: 24, paddingTop: 54, gap: 12, backgroundColor: '#fff0d6', flexGrow: 1 },
  banner: { padding: 14, backgroundColor: '#8a1d26', color: 'white', fontWeight: 'bold' }, title: { fontSize: 23, fontWeight: 'bold' },
  account: { borderWidth: 1, borderColor: '#80594a', borderRadius: 12, padding: 12 }, selected: { backgroundColor: '#f3d19b', borderWidth: 3 },
  input: { borderWidth: 1, padding: 15, borderRadius: 10, backgroundColor: 'white' }, error: { color: '#8a1d26' },
  button: { backgroundColor: '#8a1d26', padding: 17, borderRadius: 12 }, buttonText: { color: 'white', textAlign: 'center', fontWeight: 'bold' } });
