import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Image, KeyboardAvoidingView, Modal, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

const art = {
  hero: require('../../assets/images/rustic-payment/hero.png'),
  wallet: require('../../assets/images/rustic-payment/wallet.jpg'),
};

const palette = {
  maroon: '#800D12', brown: '#4B1809', cream: '#FFF0D6', goldCream: '#FFE1B5',
  gold: '#FFB000', terracotta: '#C46E32', burnt: '#A94C17', hero: '#62290F',
};

const methods = [
  { id: 'upi', title: 'UPI', subtitle: 'Pay using GPay, PhonePe, Paytm and more', icon: 'flash-outline' },
  { id: 'card', title: 'Debit / Credit Card', subtitle: 'Visa, Mastercard, RuPay and more', icon: 'card-outline' },
  { id: 'bank', title: 'Net Banking', subtitle: 'Pay from your bank account', icon: 'business-outline' },
] as const;

const banks = ['State Bank of India (SBI)', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra Bank'];
type Method = (typeof methods)[number]['id'];
type Stage = 'select' | 'processing' | 'success' | 'failed';

export function RusticPaymentScreen({ amount, onBack, onPaymentSuccess }: { amount: number; onBack: () => void; onPaymentSuccess: (paymentMethod: string) => void }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [sheet, setSheet] = useState<Method | 'help' | null>(null);
  const [selection, setSelection] = useState('');
  const [upiId, setUpiId] = useState('');
  const [bankQuery, setBankQuery] = useState('');
  const [error, setError] = useState('');
  const [stage, setStage] = useState<Stage>('select');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (timer.current !== null) clearTimeout(timer.current);
  }, []);

  const formattedAmount = amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const heroWidth = Math.min(width, 520);
  const heroHeight = heroWidth * (540 / 941);
  const matchingBanks = banks.filter(bank => bank.toLowerCase().includes(bankQuery.trim().toLowerCase()));

  function openSheet(next: Method | 'help') {
    setSelection('');
    setUpiId('');
    setBankQuery('');
    setError('');
    setStage('select');
    setSheet(next);
  }

  function closeSheet() {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    setUpiId('');
    setSheet(null);
  }

  function simulate(result: 'success' | 'failed') {
    if (timer.current !== null) return;
    if (!selection) {
      setError('Choose an option to continue.');
      return;
    }
    if (selection === 'Enter a demo UPI ID' && !/^[a-z0-9._-]+@[a-z0-9-]+$/i.test(upiId.trim())) {
      setError('Enter a valid demo UPI ID, such as demo@example.');
      return;
    }
    setError('');
    setStage('processing');
    timer.current = setTimeout(() => {
      timer.current = null;
      setStage(result);
    }, 700);
  }

  function finishPayment() {
    if (stage === 'success') {
      const paymentMethod = methods.find(method => method.id === sheet)?.title ?? 'Demo payment';
      closeSheet();
      onPaymentSuccess(paymentMethod);
      return;
    }
    if (stage === 'failed') {
      setStage('select');
      return;
    }
    closeSheet();
  }

  const choices = sheet === 'upi' ? ['Google Pay', 'PhonePe', 'Paytm', 'Enter a demo UPI ID']
    : sheet === 'card' ? ['Visa', 'Mastercard', 'RuPay'] : matchingBanks;

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <StatusBar style="light" />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <View style={styles.page}>
          <View style={[styles.heroContainer, { height: heroHeight }]}>
            <Image source={art.hero} style={styles.hero} resizeMode="cover" />
            <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
              <Pressable accessibilityRole="button" accessibilityLabel="Back to checkout" onPress={onBack} style={styles.headerAction}>
                <Ionicons name="arrow-back" color={palette.cream} size={26} />
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => openSheet('help')} style={styles.headerAction}>
                <Text style={styles.help}>Help</Text>
                <Ionicons name="help-circle-outline" color={palette.cream} size={22} />
              </Pressable>
            </View>
          </View>
          <View style={styles.body}>
            <View style={styles.heading}>
              <Ionicons name="sparkles" color={palette.burnt} size={20} />
              <Text accessibilityRole="header" style={styles.title}>Make a Payment</Text>
              <Ionicons name="sparkles" color={palette.burnt} size={20} />
            </View>
            <Text style={styles.subtitle}>Choose a payment method to complete your order</Text>
            <View style={styles.amountCard}>
              <View style={styles.amountInner}>
                <View style={styles.amountCopy}>
                  <Text style={styles.amountLabel}>Amount Payable</Text>
                  <Text style={styles.amount} adjustsFontSizeToFit numberOfLines={1}>₹{formattedAmount}</Text>
                </View>
                <Image source={art.wallet} style={styles.wallet} resizeMode="contain" />
              </View>
            </View>

            <View style={styles.sectionHeading}>
              <View style={styles.line} />
              <Text accessibilityRole="header" style={styles.sectionTitle}>Select Payment Method</Text>
              <View style={styles.line} />
            </View>

            {methods.map(method => (
              <Pressable key={method.id} accessibilityRole="button" onPress={() => openSheet(method.id)}
                style={({ pressed }) => [styles.method, (pressed || sheet === method.id) && styles.selected]}>
                <View style={styles.methodIcon}>
                  <Ionicons name={method.icon} size={23} color={palette.maroon} />
                </View>
                <View style={styles.methodCopy}>
                  <Text style={styles.methodTitle}>{method.title}</Text>
                  <Text style={styles.methodSubtitle}>{method.subtitle}</Text>
                </View>
                <Ionicons name="chevron-forward" color={palette.brown} size={19} />
              </Pressable>
            ))}
            <Text style={styles.demo}>Demo · No money charged</Text>
          </View>
        </View>
      </ScrollView>

      <Modal visible={sheet !== null} transparent animationType="slide" onRequestClose={closeSheet}>
        <KeyboardAvoidingView style={styles.overlay} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <SafeAreaView edges={['bottom']} style={styles.sheet} accessibilityViewIsModal>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent}>
              <View style={styles.sheetHeader}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>
                  {sheet === 'help' ? 'Payment help' : methods.find(method => method.id === sheet)?.title}
                </Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Close payment options" onPress={closeSheet} style={styles.close}>
                  <Ionicons name="close" color={palette.brown} size={23} />
                </Pressable>
              </View>
              {sheet === 'help' ? (
                <Text style={styles.methodSubtitle}>This preview uses simulated payments. Return to checkout to review your cart or delivery details.</Text>
              ) : stage === 'select' ? (
                <>
                  <Text style={styles.methodSubtitle}>Demo only. Use sample details.</Text>
                  {sheet === 'bank' && (
                    <TextInput accessibilityLabel="Search banks" placeholder="Search banks" placeholderTextColor={palette.brown}
                      value={bankQuery} onChangeText={setBankQuery} style={styles.input} />
                  )}
                  {choices.map(choice => (
                    <Pressable key={choice} accessibilityRole="radio" accessibilityState={{ checked: selection === choice }}
                      onPress={() => { setSelection(choice); setError(''); }}
                      style={[styles.choice, selection === choice && styles.selected]}>
                      <Text style={styles.methodSubtitle}>{choice}</Text>
                      <Ionicons name={selection === choice ? 'radio-button-on' : 'radio-button-off'} size={19} color={palette.maroon} />
                    </Pressable>
                  ))}
                  {choices.length === 0 && <Text style={styles.methodSubtitle}>No banks match your search.</Text>}
                  {selection === 'Enter a demo UPI ID' && (
                    <TextInput accessibilityLabel="Demo UPI ID" placeholder="demo@example" placeholderTextColor={palette.brown}
                      autoCapitalize="none" autoCorrect={false} maxLength={100} value={upiId}
                      onChangeText={value => { setUpiId(value); setError(''); }} style={styles.input} />
                  )}
                  {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
                  <Pressable accessibilityRole="button" style={styles.primary} onPress={() => simulate('success')}>
                    <Text style={styles.primaryText}>Simulate payment</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" style={styles.secondary} onPress={() => simulate('failed')}>
                    <Text style={styles.secondaryText}>Simulate failure</Text>
                  </Pressable>
                </>
              ) : (
                <View style={styles.status} accessibilityLiveRegion="polite">
                  {stage === 'processing' && <ActivityIndicator color={palette.maroon} />}
                  <Text style={styles.sectionTitle}>
                    {stage === 'processing' ? 'Processing demo payment…' : stage === 'success' ? 'Demo payment complete' : 'Demo payment failed'}
                  </Text>
                  <Text style={styles.methodSubtitle}>{stage === 'success' ? 'No money was charged. Finish to create your demo order and track it.' : 'No money was charged and no order was placed.'}</Text>
                  <Pressable accessibilityRole="button" style={styles.primary}
                    onPress={finishPayment}>
                    <Text style={styles.primaryText}>{stage === 'failed' ? 'Retry' : stage === 'processing' ? 'Cancel' : 'Track demo order'}</Text>
                  </Pressable>
                </View>
              )}
            </ScrollView>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.hero },
  scroll: { backgroundColor: palette.cream },
  scrollContent: { flexGrow: 1, alignItems: 'center' },
  page: { width: '100%', maxWidth: 520, backgroundColor: palette.cream },
  heroContainer: { width: '100%', overflow: 'hidden', backgroundColor: palette.hero, position: 'relative' },
  header: { position: 'absolute', top: 0, left: 0, right: 0, zIndex: 2, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 12, margin: 0 },
  headerAction: { minWidth: 44, minHeight: 44, flexDirection: 'row', gap: 5, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  help: { color: palette.cream, fontSize: 15, fontWeight: '600' },
  hero: { width: '100%', height: '100%', position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, margin: 0, padding: 0, backgroundColor: palette.hero },
  body: { paddingHorizontal: 16, paddingTop: 7, gap: 10 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  title: { flexShrink: 1, textAlign: 'center', color: palette.brown, fontFamily: Platform.OS === 'android' ? 'serif' : 'Georgia', fontSize: 30, fontWeight: '800' },
  subtitle: { textAlign: 'center', color: palette.brown, fontSize: 13 },
  amountCard: { marginTop: 5, padding: 5, borderRadius: 18, borderWidth: 1, borderColor: palette.terracotta, backgroundColor: palette.goldCream },
  amountInner: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: palette.terracotta, borderRadius: 13, padding: 10 },
  amountCopy: { flex: 1, paddingRight: 8 },
  amountLabel: { color: palette.brown, fontWeight: '700', fontSize: 14 },
  amount: { color: palette.maroon, fontWeight: '900', fontSize: 35 },
  wallet: { width: '34%', aspectRatio: 255 / 148, borderRadius: 6 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 5 },
  sectionTitle: { color: palette.brown, textAlign: 'center', fontSize: 17, fontWeight: '800' },
  line: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: palette.brown },
  method: { minHeight: 60, flexDirection: 'row', gap: 9, alignItems: 'center', borderWidth: 1, borderColor: palette.brown, borderRadius: 15, padding: 9, backgroundColor: '#FFF4E0' },
  selected: { borderColor: palette.maroon, backgroundColor: palette.goldCream },
  methodIcon: { width: 37, height: 37, borderRadius: 10, backgroundColor: palette.goldCream, alignItems: 'center', justifyContent: 'center' },
  methodCopy: { flex: 1 },
  methodTitle: { color: palette.brown, fontWeight: '800', fontSize: 16 },
  methodSubtitle: { color: palette.brown, fontSize: 12, lineHeight: 17 },
  demo: { color: palette.brown, textAlign: 'center', fontSize: 12, marginVertical: 5 },
  overlay: { flex: 1, backgroundColor: 'rgba(45,15,5,0.60)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 520, maxHeight: '85%', backgroundColor: palette.cream, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  sheetContent: { paddingHorizontal: 18, paddingBottom: 20, paddingTop: 9, gap: 9 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  choice: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 12, borderWidth: 1, borderColor: palette.terracotta, borderRadius: 12 },
  input: { minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderColor: palette.terracotta, borderRadius: 12, color: palette.brown },
  error: { color: palette.maroon, fontWeight: '600' },
  primary: { minHeight: 44, paddingHorizontal: 15, justifyContent: 'center', alignItems: 'center', backgroundColor: palette.maroon, borderRadius: 12 },
  primaryText: { color: palette.cream, fontWeight: '800' },
  secondary: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  secondaryText: { color: palette.maroon, fontWeight: '700' },
  status: { gap: 12, alignItems: 'center', paddingVertical: 12 },
});
