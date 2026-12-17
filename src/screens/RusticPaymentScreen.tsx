import React, { useState } from 'react';
import {
  ActivityIndicator, Image, Modal, Platform, Pressable,
  ScrollView, StyleSheet, Text, View,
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

export function RusticPaymentScreen({ amount, breakdown, busy, recovering, error, onBack, onPay }: {
  amount: number;
  breakdown?: { subtotalPaise: number; discountPaise: number; deliveryFeePaise: number };
  busy: boolean;
  recovering?: boolean;
  error: string | null;
  onBack: () => void;
  onPay: () => void;
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [helpOpen, setHelpOpen] = useState(false);
  const formattedAmount = amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const heroHeight = Math.min(width, 520) * (540 / 941);
  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right', 'bottom']}>
      <StatusBar style="light" />
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent}>
        <View style={styles.page}>
          <View style={[styles.heroContainer, { height: heroHeight }]}>
            <Image source={art.hero} style={styles.hero} resizeMode="cover" />
            <View style={[styles.header, { paddingTop: insets.top + 4 }]}>
              <Pressable accessibilityRole="button" accessibilityLabel="Back to checkout" disabled={busy} onPress={onBack} style={styles.headerAction}>
                <Ionicons name="arrow-back" color={palette.cream} size={26} />
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => setHelpOpen(true)} style={styles.headerAction}>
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
            <Text style={styles.subtitle}>Choose your payment method in Razorpay</Text>
            <View style={styles.amountCard}>
              <View style={styles.amountInner}>
                <View style={styles.amountCopy}>
                  <Text style={styles.amountLabel}>Amount Payable</Text>
                  <Text style={styles.amount} adjustsFontSizeToFit numberOfLines={1}>₹{formattedAmount}</Text>
                </View>
                <Image source={art.wallet} style={styles.wallet} resizeMode="contain" />
              </View>
            </View>
            {breakdown ? <View style={styles.breakdown}>
              <View style={styles.breakdownRow}><Text style={styles.breakdownLabel}>Subtotal</Text><Text style={styles.breakdownValue}>₹{(breakdown.subtotalPaise / 100).toFixed(2)}</Text></View>
              {breakdown.discountPaise > 0 ? <View style={styles.breakdownRow}><Text style={styles.breakdownLabel}>Discount</Text><Text style={styles.breakdownValue}>−₹{(breakdown.discountPaise / 100).toFixed(2)}</Text></View> : null}
              <View style={styles.breakdownRow}><Text style={styles.breakdownLabel}>Delivery</Text><Text style={styles.breakdownValue}>{breakdown.deliveryFeePaise === 0 ? 'FREE' : `₹${(breakdown.deliveryFeePaise / 100).toFixed(2)}`}</Text></View>
              <Text style={styles.breakdownNote}>Final amount calculated by the shop server.</Text>
            </View> : null}

            {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: busy, busy }}
              disabled={busy} style={styles.primary} onPress={onPay}>
              {busy ? <ActivityIndicator color={palette.cream} accessibilityLabel="Checking payment" />
                : <Text style={styles.primaryText}>{recovering ? 'Check or retry payment' : 'Continue to Razorpay'}</Text>}
            </Pressable>

            <View style={styles.sectionHeading}>
              <View style={styles.line} />
              <Text accessibilityRole="header" style={styles.sectionTitle}>Payment methods</Text>
              <View style={styles.line} />
            </View>

            {methods.map(method => (
              <View key={method.id} style={styles.method}>
                <View style={styles.methodIcon}>
                  <Ionicons name={method.icon} size={23} color={palette.maroon} />
                </View>
                <View style={styles.methodCopy}>
                  <Text style={styles.methodTitle}>{method.title}</Text>
                  <Text style={styles.methodSubtitle}>{method.subtitle}</Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      </ScrollView>

      <Modal visible={helpOpen} transparent animationType="slide" onRequestClose={() => setHelpOpen(false)}>
        <View style={styles.overlay}>
          <SafeAreaView edges={['bottom']} style={styles.sheet} accessibilityViewIsModal>
            <View style={styles.sheetContent}>
              <View style={styles.sheetHeader}>
                <Text accessibilityRole="header" style={styles.sectionTitle}>Payment help</Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Close payment help"
                  onPress={() => setHelpOpen(false)} style={styles.close}>
                  <Ionicons name="close" color={palette.brown} size={23} />
                </Pressable>
              </View>
              <Text style={styles.methodSubtitle}>If payment was interrupted, reopen the same quote to check payment before trying again.</Text>
            </View>
          </SafeAreaView>
        </View>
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
  breakdown: { gap: 5, borderRadius: 12, padding: 12, backgroundColor: '#FFF4E0', borderWidth: 1, borderColor: palette.goldCream },
  breakdownRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  breakdownLabel: { color: palette.brown, fontSize: 13 },
  breakdownValue: { color: palette.brown, fontSize: 13, fontWeight: '700' },
  breakdownNote: { color: palette.brown, fontSize: 11, marginTop: 3 },
  wallet: { width: '34%', aspectRatio: 255 / 148, borderRadius: 6 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 5 },
  sectionTitle: { color: palette.brown, textAlign: 'center', fontSize: 17, fontWeight: '800' },
  line: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: palette.brown },
  method: { minHeight: 60, flexDirection: 'row', gap: 9, alignItems: 'center', borderWidth: 1, borderColor: palette.brown, borderRadius: 15, padding: 9, backgroundColor: '#FFF4E0' },
  methodIcon: { width: 37, height: 37, borderRadius: 10, backgroundColor: palette.goldCream, alignItems: 'center', justifyContent: 'center' },
  methodCopy: { flex: 1 },
  methodTitle: { color: palette.brown, fontWeight: '800', fontSize: 16 },
  methodSubtitle: { color: palette.brown, fontSize: 12, lineHeight: 17 },
  overlay: { flex: 1, backgroundColor: 'rgba(45,15,5,0.60)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: { width: '100%', maxWidth: 520, maxHeight: '85%', backgroundColor: palette.cream, borderTopLeftRadius: 22, borderTopRightRadius: 22 },
  sheetContent: { paddingHorizontal: 18, paddingBottom: 20, paddingTop: 9, gap: 9 },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { minWidth: 44, minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  error: { color: palette.maroon, fontWeight: '600' },
  primary: { minHeight: 44, paddingHorizontal: 15, justifyContent: 'center', alignItems: 'center', backgroundColor: palette.maroon, borderRadius: 12 },
  primaryText: { color: palette.cream, fontWeight: '800' },
});
