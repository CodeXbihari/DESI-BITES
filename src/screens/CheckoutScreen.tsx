import React, { useEffect, useState, useRef } from 'react';
import { useCustomerOrders } from '../context/CustomerOrdersContext';
import { checkoutDraftKey } from '../services/submittedCart';
import type { CheckoutDraft } from '../services/customerOrderSession';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Image,
  ScrollView,
  Alert,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { Ionicons } from '@expo/vector-icons';
import {
  CHECKOUT_THEME,
} from '../data/checkoutData';

import { useApp } from '../context/AppContext';
import { useCustomerAccount } from '../context/CustomerAccountContext';
import { SavedAddresses } from '../components/CustomerAccountUI';
import { hasValidDeliveryAddress } from '../services/customerAccount';
import { canReviewCheckout } from '../services/cart';
import { useCustomerMenu } from '../context/CustomerMenuContext';
import { openRazorpayCheckout } from '../services/razorpayCheckout';
import { supportContactMessage } from '../services/supportContact';
import { RusticPaymentScreen } from './RusticPaymentScreen';
import { validCoordinates, type Coordinates } from '../features/maps/coordinates';

interface CheckoutScreenProps {
  onBack?: () => void;
  onConfirmed?: (orderId: string) => void;
}

export const CheckoutScreen: React.FC<CheckoutScreenProps> = ({ onBack, onConfirmed }) => {
  const {
    cart, cartReady: cartReadyValue = true, updateQuantity, cartSubtotal: subtotal, deliveryFee,
    appliedDiscount: discount, appliedCoupon, applyCoupon, removeCoupon,
    finalTotal: grandTotal, fulfillment, setFulfillment,
    deliveryAddressDraft, cartVersion, cartInstance,
  } = useApp();
  const cartReady = cartReadyValue !== false;
  const account = useCustomerAccount();
  const { deliveryEnabled, shopId } = useCustomerMenu();
  const orders = useCustomerOrders();
  const seenSuccess = useRef(orders.success?.id);
  const [promoCode, setPromoCode] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'razorpay' | 'cash_on_delivery'>('razorpay');
  const [promoError, setPromoError] = useState('');
  const paymentLock = useRef(false);
  const [paymentQuoteId, setPaymentQuoteId] = useState<string | null>(null);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [dropoff, setDropoff] = useState<{ point: Coordinates; addressKey: string; capturedAt: number } | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const automaticQuoteKey = useRef<string | null>(null);
  const address = account.selectedAddress;
  const supabaseCheckoutEnabled = process.env.EXPO_PUBLIC_DESII_BACKEND === 'supabase';
  const addressKey = address ? `${account.uid}:${address.id}:${address.data.updatedAt.seconds}:${address.data.updatedAt.nanoseconds}` : '';
  const destination = supabaseCheckoutEnabled && dropoff?.addressKey === addressKey ? dropoff : null;
  const hasRecoverableAttempt = Boolean(orders.attempt && ['review', 'uncertain'].includes(orders.phase));
  const selectedPaymentMethod = orders.phase === 'uncertain' ? orders.attempt?.draft.paymentMethod ?? 'razorpay' : paymentMethod;
  const isRecoveredCodAttempt = orders.attempt?.draft.paymentMethod === 'cash_on_delivery';
  const cashOnDelivery = orders.paymentRequired && selectedPaymentMethod === 'cash_on_delivery'
    && (isRecoveredCodAttempt || (orders.cashOnDeliveryEnabled && fulfillment === 'delivery'));
  const makeDraft = (deliveryPoint: typeof destination = destination): CheckoutDraft => ({ input: { shopId, items: cart.map(item => ({ menuItemId: item.product.id, quantity: item.quantity })),
    couponCode: orders.paymentRequired ? null : appliedCoupon, ...(fulfillment === 'pickup' ? { fulfillment: 'pickup', addressId: null } : { fulfillment: 'delivery', addressId: account.selectedAddressId ?? '',
      ...(deliveryPoint ? { deliveryDestination: deliveryPoint.point } : {}) }) },
    key: checkoutDraftKey(cart, cartVersion, fulfillment, fulfillment === 'pickup'
      ? null
      : [addressKey, deliveryPoint?.capturedAt], orders.paymentRequired ? null : appliedCoupon, selectedPaymentMethod),
    paymentMethod: selectedPaymentMethod,
    cart: { uid: account.uid ?? '', version: cartVersion, instance: cartInstance,
      items: cart.map(item => ({ productId: item.product.id, quantity: item.quantity })) } });
  const draft = makeDraft();
  const currentAttempt = orders.phase === 'review' && orders.attempt?.draft.key === draft.key ? orders.attempt : null;
  const quotedDiscount = currentAttempt ? currentAttempt.quote.discountPaise / 100 : discount;
  useEffect(() => { orders.updateDraft(draft); }, [draft.key, orders.updateDraft]);
  useEffect(() => { if (orders.success && seenSuccess.current !== orders.success.id) { seenSuccess.current = orders.success.id; onConfirmed?.(orders.success.id); } }, [orders.success, onConfirmed]);
  const ready = cartReady && orders.enabled && !orders.restoring && !['quoting', 'confirming', 'uncertain'].includes(orders.phase)
    && canReviewCheckout(cart, fulfillment, deliveryAddressDraft) && (fulfillment === 'pickup'
      || (deliveryEnabled !== false && hasValidDeliveryAddress(account) && (!supabaseCheckoutEnabled || destination !== null)));
  const items = cart.map(({ product, quantity }) => ({ ...product, quantity }));
  const recoveredQuote = orders.phase === 'uncertain' && (orders.paymentRequired || cashOnDelivery || orders.attempt?.draft.paymentMethod === 'cash_on_delivery') ? orders.attempt?.quote : undefined;
  const canContinue = cartReady && (cashOnDelivery ? ready && orders.phase !== 'uncertain' : ready || Boolean(recoveredQuote)) && !paymentBusy;
  async function continueToPayment() {
    if (!canContinue) return;
    const quote = recoveredQuote ?? currentAttempt?.quote;
    if (!quote) return;
    if (quote.expiresAt.seconds * 1000 <= Date.now()) {
      setPaymentError('This quote expired. Calculate the total again before paying.');
      return;
    }
    setPaymentError(null);
    setPaymentQuoteId(quote.quoteId);
  }
  function selectPaymentMethod(method: 'razorpay' | 'cash_on_delivery') {
    if (orders.phase === 'uncertain') return;
    setPaymentError(null);
    setPaymentQuoteId(null);
    setPaymentMethod(method);
  }
  async function calculateDeliveryQuote() {
    if (!address || !addressKey || locating || orders.phase === 'uncertain') return;
    setLocationError(null);
    setPaymentError(null);
    setLocating(true);
    try {
      const savedPoint = address.data.latitude != null && address.data.longitude != null
        ? { latitude: address.data.latitude, longitude: address.data.longitude } : undefined;
      if (!savedPoint || !validCoordinates(savedPoint)) throw new Error('Confirm the exact delivery pin in your saved address before ordering.');
      const point = savedPoint;
      const deliveryPoint = { point, addressKey, capturedAt: Date.now() };
      const quoteDraft = makeDraft(deliveryPoint);
      setDropoff(deliveryPoint);
      orders.updateDraft(quoteDraft);
      await orders.quote(quoteDraft);
    } catch (cause) {
      setLocationError(cause instanceof Error ? cause.message : 'The selected address could not be located.');
    } finally { setLocating(false); }
  }

  const cartItemsKey = cart.map(item => `${item.product.id}:${item.quantity}`).join('|');
  const autoQuoteKey = `${shopId}:${addressKey}:${cartVersion}:${cartItemsKey}:${fulfillment}`;
  useEffect(() => {
    if (!cartReady || cart.length === 0 || !supabaseCheckoutEnabled || fulfillment !== 'delivery' || deliveryEnabled === false
      || !hasValidDeliveryAddress(account) || locating || hasRecoverableAttempt || orders.phase === 'uncertain') return;
    if (automaticQuoteKey.current === autoQuoteKey) return;
    automaticQuoteKey.current = autoQuoteKey;
    void calculateDeliveryQuote();
  }, [autoQuoteKey, supabaseCheckoutEnabled, fulfillment, deliveryEnabled, account, locating,
    cartReady, cart.length, hasRecoverableAttempt, orders.phase, calculateDeliveryQuote]);

  const handleApplyPromo = () => {
    setPromoError('');
    if (appliedCoupon) removeCoupon();
    else if (applyCoupon(promoCode)) setPromoCode('');
    else setPromoError('Invalid coupon. Try FESTIVE40, SPICE20 or DESIEXPRESS.');
  };

  const startPayment = async () => {
    const attempt = orders.attempt;
    if (!orders.paymentRequired || selectedPaymentMethod === 'cash_on_delivery' || !attempt || paymentLock.current || !['review', 'uncertain'].includes(orders.phase)
      || (orders.phase === 'review' && attempt.draft.key !== draft.key)) return;
    paymentLock.current = true;
    setPaymentBusy(true); setPaymentError(null);
    try {
      const paymentOrder = await orders.createPaymentOrder(attempt.quote.quoteId);
      if (paymentOrder.providerId !== 'razorpay') throw new Error('The configured payment provider is unavailable for this app build.');
      if (paymentOrder.amountPaise !== attempt.quote.totalPaise || paymentOrder.currency !== attempt.quote.currency) {
        throw new Error('The payment amount does not match this quote. Return to checkout and review the total.');
      }
      await orders.preparePayment(attempt.quote.quoteId);
      if (paymentOrder.status !== 'paid') {
        const result = await openRazorpayCheckout(paymentOrder);
        const verification = await orders.verifyPaymentResult({ intentId: paymentOrder.intentId,
          providerPaymentId: result.providerPaymentId, providerSignature: result.providerSignature });
        if (!verification.verified || verification.status !== 'paid') {
          throw new Error(verification.status === 'pending'
            ? 'Razorpay has not confirmed a captured payment yet. Check the payment app and retry this quote.'
            : 'Payment was not captured. You can retry this quote.');
        }
      }
      // The callable still verifies/consumes the trusted paid intent. A client
      // checkout callback never creates an order or declares payment success.
      await orders.confirm();
    } catch (error) {
      setPaymentError(error instanceof Error ? error.message : 'Payment could not be completed. Retry the same quote.');
    } finally {
      paymentLock.current = false;
      setPaymentBusy(false);
    }
  };

  if (paymentQuoteId && orders.paymentRequired && orders.attempt?.quote.quoteId === paymentQuoteId) {
    return <RusticPaymentScreen amount={orders.attempt.quote.totalPaise / 100}
      busy={paymentBusy || orders.phase === 'confirming'}
      recovering={orders.phase === 'uncertain'}
      error={paymentError ?? orders.checkoutError}
      onBack={() => setPaymentQuoteId(null)}
      onPay={() => { void startPayment(); }} />;
  }

  return (
    <View style={styles.container}>
      <StatusBar style="dark" />

      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        bounces={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* ── 1. PARCHMENT HEADER ── */}
        <View style={styles.headerSection}>
          {/* Keep navigation and page title on the same parchment background. */}
          <SafeAreaView edges={['top']} style={styles.topNavOverlay}>
            <View style={styles.topBar}>
              {onBack ? (
                <TouchableOpacity
                  onPress={onBack}
                  style={styles.backButton}
                  activeOpacity={0.7}
                  hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                >
                  <Ionicons name="arrow-back" size={22} color={CHECKOUT_THEME.textDarkBrown} />
                </TouchableOpacity>
              ) : (
                <View style={{ width: 36 }} />
              )}

              {/* Help Button (Single, Top-Right) */}
              <TouchableOpacity
                style={styles.helpButton}
                onPress={() =>
                  Alert.alert(
                    'Help & Support',
                    supportContactMessage()
                  )
                }
                activeOpacity={0.7}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Text style={styles.helpText}>Help</Text>
                <View style={styles.helpIconCircle}>
                  <Text style={styles.helpQuestionMark}>?</Text>
                </View>
              </TouchableOpacity>
            </View>
          </SafeAreaView>

          {/* Center Titles: "आपका ऑर्डर" & "Review your order" */}
          <View style={styles.headerTitleWrap}>
            <Text style={styles.hindiTitle}>आपका ऑर्डर</Text>
            <Text style={styles.englishSubtitle}>Review your order</Text>
          </View>
        </View>

        {/* ── 2. PARCHMENT BODY ── */}
        <View style={styles.parchmentBody}>
          {/* Symmetrical 3-Petal Lotus Bud at Apex */}
          <View style={styles.lotusApexRow}>
            <View style={styles.lotusLeafL} />
            <View style={styles.lotusLeafC} />
            <View style={styles.lotusLeafR} />
          </View>

          {/* Shop card */}
          <View style={styles.restaurantCard}>
            <View style={styles.clocheBadge}>
              <Ionicons name="restaurant" size={20} color="#FFF0D7" />
            </View>
            <View style={styles.restaurantInfo}>
              <Text style={styles.restaurantName}>Desi Bites</Text>
              <View style={styles.restaurantMetaRow}>
              <Text style={styles.timeText}>{cashOnDelivery ? 'Pay cash when your delivery arrives' : orders.paymentRequired ? 'Secure online payment required' : 'Checkout review · no payment collected'}</Text>
              </View>
            </View>
          </View>

          {/* ── ORDER ITEMS LIST ── */}
          <View style={styles.itemsContainer}>
            {items.map((item, index) => (
              <View
                key={item.id}
                style={[
                  styles.itemRow,
                  index < items.length - 1 && styles.itemRowBorder,
                ]}
              >
                {/* Item Thumbnail */}
                <Image
                  source={{ uri: item.image }}
                  style={styles.itemThumb}
                  resizeMode="cover"
                />

                {/* Name & Variant */}
                <View style={styles.itemDetails}>
                  <Text style={styles.itemName} numberOfLines={1}>
                    {item.name}
                  </Text>
                  {item.weight ? <Text style={styles.itemVariant}>{item.weight}</Text> : null}
                </View>

                {/* Quantity Stepper: [ − 1 + ] */}
                <View style={styles.stepperBox}>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => updateQuantity(item.id, item.quantity - 1)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.stepperBtnText}>−</Text>
                  </TouchableOpacity>
                  <Text style={styles.stepperQty}>{item.quantity}</Text>
                  <TouchableOpacity
                    style={styles.stepperBtn}
                    onPress={() => updateQuantity(item.id, item.quantity + 1)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.stepperBtnText}>+</Text>
                  </TouchableOpacity>
                </View>

                {/* Price */}
                <View style={styles.itemPriceWrap}>
                  <Text style={styles.itemPrice} numberOfLines={1}>
                    ₹{((Math.round(item.price * 100) * item.quantity) / 100).toFixed(2)}
                  </Text>
                  {orders.paymentRequired ? <Text style={styles.itemPriceNote}>estimate</Text> : null}
                </View>
              </View>
            ))}

            {items.length === 0 && (
              <Text style={styles.emptyCartText}>
                Your cart is empty. Please add items.
              </Text>
            )}
          </View>

          {/* ── PROMO CODE BAR ── */}
          {!orders.paymentRequired && <View style={styles.promoContainer}>
            <View style={styles.promoInputWrapper}>
              <View style={styles.promoIconPill}>
                <Ionicons name="pricetag" size={13} color="#861C24" />
              </View>
              <TextInput
                style={styles.promoInput}
                placeholder="Promo code"
                placeholderTextColor="#A48978"
                value={appliedCoupon ?? promoCode}
                accessibilityLabel="Coupon code"
                autoCapitalize="characters"
                onChangeText={setPromoCode}
                editable={!appliedCoupon}
              />
            </View>
            <TouchableOpacity
              style={[
                styles.applyPromoBtn,
                appliedCoupon && styles.appliedPromoBtn,
              ]}
              onPress={handleApplyPromo}
              activeOpacity={0.8}
            >
              <Text style={styles.applyPromoBtnText}>
                {appliedCoupon ? 'Remove' : 'Apply'}
              </Text>
            </TouchableOpacity>
          </View>}

          {!orders.paymentRequired && promoError ? <Text accessibilityRole="alert" style={styles.errorText}>{promoError}</Text> : null}

          <View style={styles.billCard}>
            <Text style={styles.totalLabel}>Pickup or Delivery</Text>
            <View style={styles.fulfillmentOptions}>
              {(['pickup', 'delivery'] as const).map(option => (
                <TouchableOpacity
                  key={option}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: fulfillment === option }}
                  onPress={() => { setFulfillment(option); if (option === 'pickup') selectPaymentMethod('razorpay'); }}
                  disabled={orders.phase === 'uncertain' || (option === 'delivery' && deliveryEnabled === false)}
                  style={[styles.fulfillmentOption, fulfillment === option && styles.fulfillmentSelected]}
                >
                  <Text style={styles.billLabel}>{option === 'pickup' ? 'Pickup' : 'Delivery'}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.timeText}>{fulfillment === 'pickup' ? 'Pickup has no delivery charge.' : deliveryEnabled === false
              ? 'Delivery is currently unavailable. Pickup remains available.'
              : supabaseCheckoutEnabled ? 'Delivery is a flat ₹30 for every order. Select a saved address to calculate the final total.'
              : 'Delivery is a flat ₹30 for every order.'}</Text>
          </View>

          {/* Shared estimate */}
          <View style={styles.billCard}>
            <View style={styles.billRow}>
              <Text style={styles.billLabel}>Subtotal</Text>
              <Text style={styles.billValue}>₹{(currentAttempt ? currentAttempt.quote.subtotalPaise / 100 : subtotal).toFixed(2)}</Text>
            </View>
            <View style={styles.billRow}>
              <Text style={styles.billLabel}>Delivery</Text>
              <Text style={styles.billValue}>{fulfillment === 'pickup' ? 'FREE' : currentAttempt
                ? `₹${(currentAttempt.quote.deliveryFeePaise / 100).toFixed(2)}`
                : supabaseCheckoutEnabled ? locating ? 'Calculating…' : locationError ? 'Unavailable' : hasValidDeliveryAddress(account) ? 'Calculating…' : account.selectedAddress ? 'Complete address' : 'Add address'
                : orders.paymentRequired ? 'Calculated at checkout' : `₹${deliveryFee.toFixed(2)}`}</Text>
            </View>
            {quotedDiscount > 0 && (
              <View style={styles.billRow}>
                <Text style={[styles.billLabel, { color: '#2E7D32' }]}>
                  Discount
                </Text>
                <Text style={[styles.billValue, { color: '#2E7D32' }]}>
                  −₹{quotedDiscount.toFixed(2)}
                </Text>
              </View>
            )}

            <View style={styles.billDivider} />

            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>{currentAttempt ? 'Final total' : fulfillment === 'delivery' && supabaseCheckoutEnabled ? 'Delivery total' : 'Estimated total'}</Text>
              <Text style={styles.totalValue}>{currentAttempt
                ? `₹${(currentAttempt.quote.totalPaise / 100).toFixed(2)}`
                : fulfillment === 'delivery' && supabaseCheckoutEnabled ? locating ? 'Calculating…' : locationError ? 'Unavailable' : hasValidDeliveryAddress(account) ? 'Calculating…' : account.selectedAddress ? 'Complete address' : 'Add address'
                : `₹${grandTotal.toFixed(2)}`}</Text>
            </View>
          </View>

          {fulfillment === 'delivery' && (
            <View style={styles.billCard}>
              <Text style={styles.addressTitle}>Delivery address (required)</Text>
              <SavedAddresses />
              {!hasValidDeliveryAddress(account) && <Text style={styles.errorText}>{account.selectedAddress
                ? 'Complete the street address, area, PIN code and contact phone. Set the delivery pin with current location or place search.'
                : 'Add a delivery address to continue. You can save it before filling every detail.'}</Text>}
              {supabaseCheckoutEnabled && locating ? <Text style={styles.timeText}>Calculating delivery and total for this address…</Text> : null}
              {supabaseCheckoutEnabled && hasValidDeliveryAddress(account) ? <>
                <TouchableOpacity accessibilityRole="button" accessibilityState={{ disabled: locating || orders.phase === 'uncertain' || orders.phase === 'quoting' }} disabled={locating || orders.phase === 'uncertain' || orders.phase === 'quoting'} onPress={() => void calculateDeliveryQuote()} style={styles.fulfillmentOption}>
                  <Text style={styles.billLabel}>{locating ? 'Calculating…' : currentAttempt ? 'Refresh total' : 'Retry total calculation'}</Text>
                </TouchableOpacity>
                <Text style={styles.timeText}>Delivery is a flat ₹30 for every order. The final server quote confirms the total for this address.</Text>
                {locationError ? <Text accessibilityRole="alert" style={styles.errorText}>{locationError}</Text> : null}
              </> : null}
            </View>
          )}

          {!orders.paymentRequired ? <Text style={styles.reviewNotice}>
            Estimate only. Pricing and coupons are pending shop-owner confirmation. Request a server quote before confirming an unpaid test order. No payment is collected.
          </Text> : null}
          {!orders.enabled && <Text accessibilityRole="alert" style={styles.errorText}>{orders.error}</Text>}
          {!!orders.checkoutError && <Text accessibilityRole="alert" style={styles.errorText}>{orders.checkoutError}</Text>}
          {!!paymentError && <Text accessibilityRole="alert" style={styles.errorText}>{paymentError}</Text>}
          {paymentBusy && <Text accessibilityLiveRegion="polite">Opening secure payment or verifying the result…</Text>}
          {orders.restoring && <Text>Checking previous submission…</Text>}
          {orders.phase === 'quoting' && <Text>Loading trusted quote…</Text>}
          {orders.phase === 'confirming' && <Text>Confirming order. Please wait…</Text>}
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={orders.paymentRequired && !cashOnDelivery ? (recoveredQuote ? 'Check payment and finish order' : 'Proceed to payment') : cashOnDelivery ? 'Review cash on delivery order' : 'Review checkout'}
            accessibilityState={{ disabled: !canContinue }}
            disabled={!canContinue}
            style={[styles.continueButton, !canContinue && styles.disabledButton]}
            onPress={() => {
              if (orders.paymentRequired && !cashOnDelivery) {
                if (recoveredQuote || currentAttempt) void continueToPayment();
                else if (fulfillment === 'delivery' && supabaseCheckoutEnabled) void calculateDeliveryQuote();
                else void orders.quote(draft);
              } else if (ready) void orders.quote(draft);
            }}
            activeOpacity={0.88}
          >
            <View style={styles.continueButtonInner}>
              <Text style={styles.continueButtonText}>{orders.paymentRequired && !cashOnDelivery
                ? recoveredQuote || currentAttempt ? 'Make Payments' : fulfillment === 'delivery' && supabaseCheckoutEnabled ? 'Calculate delivery & total' : 'Calculate total'
                : cashOnDelivery ? 'Review cash on delivery order' : 'Request trusted quote · no charge'}</Text>
            </View>
          </TouchableOpacity>
          {cashOnDelivery && orders.attempt?.draft.paymentMethod === 'cash_on_delivery' && <View style={styles.billCard}>
            <Text style={styles.addressTitle}>Review cash on delivery order</Text>
            {orders.attempt.quote.items.map(item => <Text key={item.menuItemId}>{item.quantity} × {item.nameSnapshot} · ₹{(item.lineTotalPaise / 100).toFixed(2)}</Text>)}
            {!!orders.attempt.quote.addressSnapshot && <><Text>{orders.attempt.quote.addressSnapshot.addressLine}, {orders.attempt.quote.addressSnapshot.area} {orders.attempt.quote.addressSnapshot.pincode}</Text>{orders.attempt.quote.addressSnapshot.phoneNumber ? <Text>Delivery contact: {orders.attempt.quote.addressSnapshot.phoneNumber}</Text> : null}</>}
            <Text>Subtotal ₹{(orders.attempt.quote.subtotalPaise / 100).toFixed(2)} · Delivery ₹{(orders.attempt.quote.deliveryFeePaise / 100).toFixed(2)}</Text>
            <Text style={styles.totalValue}>Final trusted total: ₹{(orders.attempt.quote.totalPaise / 100).toFixed(2)}</Text>
            <Text>Pay this amount in cash to the delivery agent. The order is not marked paid until collection is confirmed.</Text>
            {orders.phase === 'uncertain' && <Text>This retries the same order submission. Do not place a second order.</Text>}
            {!!orders.checkoutError && <Text accessibilityRole="alert" style={styles.errorText}>{orders.checkoutError}</Text>}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Place cash on delivery order" disabled={!['review', 'uncertain'].includes(orders.phase) || (orders.phase === 'review' && orders.attempt.draft.key !== draft.key)}
              onPress={() => { if (orders.phase === 'uncertain' || (orders.phase === 'review' && orders.attempt?.draft.key === draft.key)) void orders.confirm('cash_on_delivery'); }}>
              <Text>{orders.phase === 'uncertain' ? 'Retry same COD order' : 'Place order · pay cash on delivery'}</Text>
            </TouchableOpacity>
          </View>}
          {!orders.paymentRequired && orders.attempt && <View style={styles.billCard}>
            <Text style={styles.addressTitle}>Review trusted server quote</Text>
            {orders.attempt.quote.items.map(item => <Text key={item.menuItemId}>{item.quantity} × {item.nameSnapshot} · ₹{(item.lineTotalPaise / 100).toFixed(2)}</Text>)}
            <Text>{orders.attempt.quote.fulfillment === 'pickup' ? 'Pickup' : 'Delivery'}</Text>
            {!!orders.attempt.quote.addressSnapshot && <><Text>{orders.attempt.quote.addressSnapshot.addressLine}, {orders.attempt.quote.addressSnapshot.area} {orders.attempt.quote.addressSnapshot.pincode}</Text>{orders.attempt.quote.addressSnapshot.phoneNumber ? <Text>Delivery contact: {orders.attempt.quote.addressSnapshot.phoneNumber}</Text> : null}</>}
            <Text>Subtotal ₹{(orders.attempt.quote.subtotalPaise / 100).toFixed(2)} · Discount ₹{(orders.attempt.quote.discountPaise / 100).toFixed(2)} · Delivery ₹{(orders.attempt.quote.deliveryFeePaise / 100).toFixed(2)}</Text>
            <Text style={styles.totalValue}>Final trusted total: ₹{(orders.attempt.quote.totalPaise / 100).toFixed(2)}</Text>
            <Text>Quote expires: {new Date(orders.attempt.quote.expiresAt.seconds * 1000).toLocaleTimeString()}. Payment will remain Unpaid.</Text>
            {orders.phase === 'uncertain' && <Text>This retries the previously submitted items, even if your current cart changed.</Text>}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Confirm unpaid order" disabled={!['review', 'uncertain'].includes(orders.phase) || (orders.phase === 'review' && orders.attempt.draft.key !== draft.key)}
              onPress={() => { if (orders.phase === 'uncertain' || (orders.phase === 'review' && orders.attempt?.draft.key === draft.key)) void orders.confirm(); }}>
              <Text>{orders.phase === 'uncertain' ? 'Retry same submission' : 'Confirm order · unpaid · no charge'}</Text>
            </TouchableOpacity>
          </View>}
          {orders.success && <View><Text accessibilityLiveRegion="polite">Order {orders.success.id} placed. {orders.success.data.payment.method === 'cash_on_delivery' ? 'Pay the delivery agent in cash when the order arrives.' : `Payment: ${orders.success.data.payment.status}.`} New items added while the order was processing remain in your cart.</Text>
            <TouchableOpacity accessibilityRole="button" onPress={() => onConfirmed?.(orders.success!.id)}><Text>View confirmed order</Text></TouchableOpacity></View>}

          {/* ── BOTTOM DECORATIVE LOTUS DIVIDER ── */}
          <View style={styles.bottomDividerRow}>
            <View style={styles.dividerLine} />
            <View style={styles.bottomLotus}>
              <View style={styles.bLotusL} />
              <View style={styles.bLotusC} />
              <View style={styles.bLotusR} />
            </View>
            <View style={styles.dividerLine} />
          </View>

        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  fulfillmentOptions: { flexDirection: 'row', gap: 12, marginVertical: 12 },
  fulfillmentOption: { flex: 1, padding: 12, borderWidth: 1, borderRadius: 12, borderColor: CHECKOUT_THEME.cardBorder, alignItems: 'center' },
  fulfillmentSelected: { backgroundColor: '#F0D8BB', borderColor: CHECKOUT_THEME.primaryMaroon },
  addressInput: { minHeight: 88, padding: 12, marginTop: 8, borderWidth: 1, borderRadius: 12, borderColor: CHECKOUT_THEME.cardBorder, color: CHECKOUT_THEME.textDarkBrown, backgroundColor: CHECKOUT_THEME.inputBg },
  errorText: { color: '#A02020', marginBottom: 12, marginTop: 6, fontSize: 12 },
  reviewNotice: { color: CHECKOUT_THEME.textMutedBrown, fontSize: 12, marginBottom: 16, lineHeight: 18 },
  disabledButton: { opacity: 0.5 },
  container: {
    flex: 1,
    backgroundColor: CHECKOUT_THEME.parchmentBg,
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 24,
  },

  // ── Header Section ──
  headerSection: {
    width: '100%',
    height: 150,
    backgroundColor: CHECKOUT_THEME.parchmentBg,
    position: 'relative',
  },
  topNavOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 4,
  },
  backButton: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
  },
  helpButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 8,
    gap: 4,
  },
  helpText: {
    color: CHECKOUT_THEME.textDarkBrown,
    fontSize: 13,
    fontWeight: '700',
  },
  helpIconCircle: {
    width: 17,
    height: 17,
    borderRadius: 8.5,
    borderWidth: 1.2,
    borderColor: CHECKOUT_THEME.textDarkBrown,
    justifyContent: 'center',
    alignItems: 'center',
  },
  helpQuestionMark: {
    color: CHECKOUT_THEME.textDarkBrown,
    fontSize: 10,
    fontWeight: '800',
    marginTop: -1,
  },
  headerTitleWrap: {
    position: 'absolute',
    bottom: 14,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  hindiTitle: {
    fontFamily: 'Mukta',
    fontSize: 27,
    fontWeight: '900',
    color: CHECKOUT_THEME.textDarkBrown,
  },
  englishSubtitle: {
    fontSize: 13,
    color: CHECKOUT_THEME.textMutedBrown,
    fontWeight: '500',
    marginTop: 2,
    letterSpacing: 0.3,
  },

  // ── Parchment Body ──
  parchmentBody: {
    flex: 1,
    backgroundColor: CHECKOUT_THEME.parchmentBg,
    marginTop: 0,
    paddingHorizontal: 16,
    paddingTop: 8,
  },

  // Lotus Apex
  lotusApexRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 2,
    marginBottom: 10,
  },
  lotusLeafL: {
    width: 5,
    height: 9,
    backgroundColor: CHECKOUT_THEME.primaryMaroon,
    borderTopLeftRadius: 8,
    borderBottomRightRadius: 8,
    transform: [{ rotate: '-25deg' }],
  },
  lotusLeafC: {
    width: 7,
    height: 13,
    backgroundColor: CHECKOUT_THEME.primaryMaroon,
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
  },
  lotusLeafR: {
    width: 5,
    height: 9,
    backgroundColor: CHECKOUT_THEME.primaryMaroon,
    borderTopRightRadius: 8,
    borderBottomLeftRadius: 8,
    transform: [{ rotate: '25deg' }],
  },

  // Restaurant card
  restaurantCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CHECKOUT_THEME.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: CHECKOUT_THEME.cardBorder,
    padding: 12,
    marginBottom: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#71351E',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.08,
        shadowRadius: 4,
      },
      android: {
        elevation: 2,
      },
    }),
  },
  clocheBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: CHECKOUT_THEME.primaryMaroon,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    borderWidth: 1.5,
    borderColor: '#D6A45B',
  },
  restaurantInfo: {
    flex: 1,
  },
  restaurantName: {
    fontSize: 16,
    fontWeight: '800',
    color: CHECKOUT_THEME.textDarkBrown,
  },
  restaurantMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 3,
  },
  ratingText: {
    fontSize: 12,
    fontWeight: '700',
    color: CHECKOUT_THEME.textDarkBrown,
  },
  metaDivider: {
    fontSize: 12,
    color: '#A48978',
    marginHorizontal: 2,
  },
  timeText: {
    fontSize: 12,
    color: CHECKOUT_THEME.textMutedBrown,
    fontWeight: '500',
  },

  // Items container
  itemsContainer: {
    backgroundColor: CHECKOUT_THEME.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: CHECKOUT_THEME.cardBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 12,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
  },
  itemRowBorder: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(123, 50, 31, 0.12)',
  },
  itemThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
    marginRight: 8,
    backgroundColor: '#F0D8BB',
  },
  itemDetails: {
    flex: 1,
    minWidth: 0,
  },
  itemName: {
    fontSize: 14,
    fontWeight: '800',
    color: CHECKOUT_THEME.textDarkBrown,
  },
  itemVariant: {
    fontSize: 11.5,
    color: CHECKOUT_THEME.textMutedBrown,
    marginTop: 2,
  },
  stepperBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.2,
    borderColor: 'rgba(123, 50, 31, 0.35)',
    borderRadius: 8,
    backgroundColor: '#FFF8EC',
    marginRight: 6,
    overflow: 'hidden',
  },
  stepperBtn: {
    width: 24,
    height: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepperBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: CHECKOUT_THEME.primaryMaroon,
  },
  stepperQty: {
    width: 18,
    textAlign: 'center',
    fontSize: 13,
    fontWeight: '800',
    color: CHECKOUT_THEME.textDarkBrown,
  },
  itemPriceWrap: {
    width: 70,
    flexShrink: 0,
    alignItems: 'flex-end',
  },
  itemPrice: {
    fontSize: 14,
    fontWeight: '800',
    color: CHECKOUT_THEME.textDarkBrown,
    width: '100%',
    textAlign: 'right',
  },
  itemPriceNote: {
    fontSize: 9,
    color: CHECKOUT_THEME.textMutedBrown,
    textAlign: 'right',
  },
  emptyCartText: {
    textAlign: 'center',
    paddingVertical: 20,
    color: CHECKOUT_THEME.textMutedBrown,
    fontSize: 13,
  },

  // Promo container
  promoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  promoInputWrapper: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CHECKOUT_THEME.inputBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(123, 50, 31, 0.35)',
    height: 44,
    paddingHorizontal: 10,
  },
  promoIconPill: {
    marginRight: 8,
  },
  promoInput: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: CHECKOUT_THEME.textDarkBrown,
  },
  applyPromoBtn: {
    backgroundColor: CHECKOUT_THEME.primaryMaroon,
    borderRadius: 12,
    height: 44,
    paddingHorizontal: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  appliedPromoBtn: {
    backgroundColor: '#2E7D32',
  },
  applyPromoBtnText: {
    color: '#FFF0D7',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },

  // Bill card
  billCard: {
    backgroundColor: CHECKOUT_THEME.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: CHECKOUT_THEME.cardBorder,
    padding: 14,
    marginBottom: 12,
  },
  billRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 6,
  },
  billLabel: {
    fontSize: 13,
    color: CHECKOUT_THEME.textDarkBrown,
    fontWeight: '500',
  },
  billValue: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: CHECKOUT_THEME.textDarkBrown,
    textAlign: 'right',
    flexShrink: 1,
  },
  billDivider: {
    height: 1,
    backgroundColor: 'rgba(123, 50, 31, 0.2)',
    marginVertical: 8,
  },
  totalRow: {
    flexDirection: 'column',
    alignItems: 'stretch',
    gap: 4,
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: '900',
    color: CHECKOUT_THEME.textDarkBrown,
  },
  totalValue: {
    fontSize: 20,
    fontWeight: '900',
    color: CHECKOUT_THEME.textDarkBrown,
    flexShrink: 1,
    textAlign: 'right',
  },

  // Address bar
  addressBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: CHECKOUT_THEME.cardBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: CHECKOUT_THEME.cardBorder,
    padding: 12,
    marginBottom: 16,
  },
  addressTextColumn: {
    flex: 1,
  },
  addressTitle: {
    fontSize: 11,
    color: CHECKOUT_THEME.textMutedBrown,
    fontWeight: '600',
  },
  addressDetail: {
    fontSize: 12.5,
    fontWeight: '700',
    color: CHECKOUT_THEME.textDarkBrown,
    marginTop: 1,
  },
  addressActionBtn: {
    borderWidth: 1,
    borderColor: 'rgba(123, 50, 31, 0.4)',
    borderRadius: 16,
    paddingVertical: 5,
    paddingHorizontal: 12,
  },
  addressActionText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: CHECKOUT_THEME.textDarkBrown,
  },

  // Continue button
  continueButton: {
    backgroundColor: CHECKOUT_THEME.primaryMaroon,
    borderRadius: 24,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    ...Platform.select({
      ios: {
        shadowColor: CHECKOUT_THEME.primaryMaroon,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.35,
        shadowRadius: 6,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  continueButtonInner: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  continueButtonText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFF0D7',
    letterSpacing: 0.4,
  },

  // Bottom Lotus divider
  bottomDividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginVertical: 10,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(123, 50, 31, 0.25)',
  },
  bottomLotus: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 1.5,
  },
  bLotusL: {
    width: 4,
    height: 7,
    backgroundColor: CHECKOUT_THEME.primaryMaroon,
    borderTopLeftRadius: 6,
    borderBottomRightRadius: 6,
    transform: [{ rotate: '-25deg' }],
  },
  bLotusC: {
    width: 6,
    height: 10,
    backgroundColor: CHECKOUT_THEME.primaryMaroon,
    borderTopLeftRadius: 5,
    borderTopRightRadius: 5,
  },
  bLotusR: {
    width: 4,
    height: 7,
    backgroundColor: CHECKOUT_THEME.primaryMaroon,
    borderTopRightRadius: 6,
    borderBottomLeftRadius: 6,
    transform: [{ rotate: '25deg' }],
  },

});

