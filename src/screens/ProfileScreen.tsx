import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal, Platform, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../context/AuthContext';
import { useApp } from '../context/AppContext';
import { useCustomerAccount } from '../context/CustomerAccountContext';
import { useCustomerOrders } from '../context/CustomerOrdersContext';
import { CustomerProfileEditor, SavedAddresses } from '../components/CustomerAccountUI';
import { colors } from '../theme/colors';
import { homeTheme } from '../theme/homeTheme';
import { customerEmulatorEnabled } from '../config/customerEmulator';
import { NotificationSettings } from '../components/NotificationSettings';
import { SUPPORT_EMAIL, SUPPORT_PHONE } from '../services/supportContact';

interface ProfileScreenProps {
  onLogout?: () => void;
  onAdminOpen?: () => void;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  onLogout,
  onAdminOpen,
}) => {
  const { user, profileError, isMockAuth } = useAuth();
  const { favorites } = useApp();
  const orders = useCustomerOrders();
  const account = useCustomerAccount();
  const addresses = account.addresses;
  const [showAddresses, setShowAddresses] = useState(false);
  const [showSupport, setShowSupport] = useState(false);
  const [supportError, setSupportError] = useState('');
  const [ownerUid, setOwnerUid] = useState<string | null>(null);
  const displayName = account.profile?.data.displayName || user?.displayName;
  const uid = user?.uid;
  const emulator = customerEmulatorEnabled();

  useEffect(() => {
    if (!onAdminOpen || !uid || isMockAuth || !orders.enabled || emulator) return;
    let current = true;
    const admin = Platform.OS === 'web' ? import('../features/admin/adminBackend.web') : import('../features/admin/adminBackend.native');
    void admin.then(({ createAdminApi }) => createAdminApi(uid).access()).then(access => {
      if (current && access.uid === uid && access.role === 'owner') setOwnerUid(uid);
    }).catch(() => { if (current) setOwnerUid(null); });
    return () => { current = false; };
  }, [!!onAdminOpen, uid, isMockAuth, orders.enabled, emulator]);

  return (
    <View style={styles.container}>
      {/* Profile Header */}
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{displayName?.slice(0, 2).toUpperCase() || 'DB'}</Text>
        </View>
        <View style={styles.profileInfo}>
          <Text style={styles.userName}>{displayName || 'Desi Bites Customer'}</Text>
          <Text style={styles.userPhone}>{user?.email ?? user?.phoneNumber}</Text>
        </View>
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {profileError ? <Text accessibilityRole="alert" style={{ color: colors.danger, padding: 16 }}>{profileError}</Text> : null}
        <CustomerProfileEditor />
        {/* Wallet / Desi Cash Quick Bar */}
        {!orders.enabled && __DEV__ && <View style={styles.walletBar}>
          <View style={styles.walletLeft}>
            <Ionicons name="wallet-outline" size={24} color={homeTheme.primary} />
            <View>
              <Text style={styles.walletTitle}>Desi Cash Balance</Text>
              <Text style={styles.walletAmount}>₹150.00</Text>
            </View>
          </View>
          <TouchableOpacity style={styles.addCashBtn}>
            <Text style={styles.addCashText}>Top Up</Text>
          </TouchableOpacity>
        </View>}

        {/* Quick Stats Grid */}
        <View style={styles.statsGrid}>
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{orders.enabled && (orders.loading || orders.error) ? '—' : `${orders.orders.length}${orders.enabled && orders.more ? '+' : ''}`}</Text>
            <Text style={styles.statLabel}>Orders Placed</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{favorites.length}</Text>
            <Text style={styles.statLabel}>Favorites</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statValue}>{addresses.length}</Text>
            <Text style={styles.statLabel}>Addresses</Text>
          </View>
        </View>

        {/* Menu Sections */}
        <View style={styles.menuCard}>
          <Text style={styles.sectionHeading}>Account Settings</Text>

          <TouchableOpacity style={styles.menuRow} onPress={() => setShowAddresses(true)} accessibilityRole="button" accessibilityLabel="Saved Addresses">
            <View style={styles.menuLeft}>
              <Ionicons name="location-outline" size={20} color={homeTheme.text} />
              <Text style={styles.menuTitle}>Saved Addresses</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={homeTheme.muted} />
          </TouchableOpacity>

          <View style={styles.menuRow}>
            <View style={styles.menuLeft}>
              <Ionicons name="notifications-outline" size={20} color={homeTheme.text} />
              <Text style={styles.menuTitle}>Order Notifications</Text>
            </View>
          </View>
          <NotificationSettings />

        </View>

        <View style={styles.menuCard}>
          <Text style={styles.sectionHeading}>Help & Information</Text>

          {onAdminOpen && uid && (ownerUid === uid || (Platform.OS === 'web' && emulator)) && (
            <>
              <TouchableOpacity style={styles.menuRow} onPress={onAdminOpen} accessibilityRole="button" accessibilityLabel="Open shop administration">
                <View style={styles.menuLeft}>
                  <Ionicons name="shield-checkmark-outline" size={20} color={homeTheme.primary} />
                  <Text style={[styles.menuTitle, { color: homeTheme.primary, fontWeight: '700' }]}>Shop administration</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={homeTheme.primary} />
              </TouchableOpacity>
              {emulator && <Text selectable style={{ color: homeTheme.muted, fontSize: 9, paddingHorizontal: 16, paddingBottom: 8 }}>Local emulator UID: {uid}</Text>}
            </>
          )}

          <TouchableOpacity style={styles.menuRow} onPress={() => { setSupportError(''); setShowSupport(true); }} accessibilityRole="button" accessibilityLabel="Customer Support">
            <View style={styles.menuLeft}>
              <Ionicons name="help-buoy-outline" size={20} color={homeTheme.text} />
              <Text style={styles.menuTitle}>Customer Support</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={homeTheme.muted} />
          </TouchableOpacity>

          {onLogout && (
            <TouchableOpacity
              style={[styles.menuRow, { borderBottomWidth: 0, marginTop: 4 }]}
              onPress={onLogout}
            >
              <View style={styles.menuLeft}>
                <Ionicons name="log-out-outline" size={20} color="#DC2626" />
                <Text style={[styles.menuTitle, { color: '#DC2626', fontWeight: '700' }]}>
                  Log Out / Switch Account
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#DC2626" />
            </TouchableOpacity>
          )}
        </View>

      </ScrollView>
      <Modal visible={showAddresses} animationType="slide" onRequestClose={() => setShowAddresses(false)}><ScrollView style={{ backgroundColor: homeTheme.background }} contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled"><TouchableOpacity accessibilityRole="button" onPress={() => setShowAddresses(false)}><Text style={{ color: homeTheme.primary, paddingVertical: 12 }}>Close saved addresses</Text></TouchableOpacity><SavedAddresses /></ScrollView></Modal>
      <Modal visible={showSupport} transparent animationType="fade" onRequestClose={() => setShowSupport(false)}>
        <View style={styles.supportBackdrop}>
          <View style={styles.supportDialog} accessibilityViewIsModal>
            <Text style={styles.supportTitle}>Customer Support</Text>
            <Text style={styles.supportNote}>Choose how you’d like to contact us.</Text>
            <TouchableOpacity accessibilityRole="link" accessibilityLabel={`Call customer support at ${SUPPORT_PHONE}`}
              style={styles.supportAction} onPress={() => { void Linking.openURL(`tel:${SUPPORT_PHONE.replace(/\s/g, '')}`).catch(() => setSupportError('Calling is not available on this device. Please email us instead.')); }}>
              <Ionicons name="call-outline" size={20} color={homeTheme.primary} />
              <View><Text style={styles.supportActionTitle}>Call us</Text><Text style={styles.supportActionValue}>{SUPPORT_PHONE}</Text></View>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="link" accessibilityLabel={`Email customer support at ${SUPPORT_EMAIL}`}
              style={styles.supportAction} onPress={() => { void Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => setSupportError('No email app is available. Please call us instead.')); }}>
              <Ionicons name="mail-outline" size={20} color={homeTheme.primary} />
              <View><Text style={styles.supportActionTitle}>Email us</Text><Text style={styles.supportActionValue}>{SUPPORT_EMAIL}</Text></View>
            </TouchableOpacity>
            <Text style={styles.supportNote}>Support hours may vary.</Text>
            {!!supportError && <Text accessibilityRole="alert" style={styles.supportError}>{supportError}</Text>}
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Close customer support" onPress={() => setShowSupport(false)} style={styles.supportClose}>
              <Text style={styles.supportCloseText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: homeTheme.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 18,
    backgroundColor: homeTheme.header,
    borderBottomWidth: 1,
    borderBottomColor: homeTheme.border,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: homeTheme.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    color: homeTheme.background,
    fontSize: 20,
    fontWeight: '800',
  },
  profileInfo: {
    marginLeft: 14,
    flex: 1,
  },
  userName: {
    fontSize: 18,
    fontWeight: '800',
    color: homeTheme.text,
  },
  userPhone: {
    fontSize: 12,
    color: homeTheme.muted,
    marginTop: 2,
  },
  content: {
    padding: 16,
    paddingBottom: 110,
  },
  walletBar: {
    backgroundColor: homeTheme.card,
    borderWidth: 1,
    borderColor: homeTheme.border,
    borderRadius: 14,
    padding: 14,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  walletLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  walletTitle: {
    fontSize: 12,
    color: homeTheme.muted,
    fontWeight: '600',
  },
  walletAmount: {
    fontSize: 18,
    fontWeight: '900',
    color: homeTheme.text,
  },
  addCashBtn: {
    backgroundColor: homeTheme.primary,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
  },
  addCashText: {
    color: homeTheme.background,
    fontSize: 12,
    fontWeight: '700',
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  statBox: {
    flex: 1,
    backgroundColor: homeTheme.card,
    borderRadius: 12,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: homeTheme.border,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '800',
    color: homeTheme.text,
  },
  statLabel: {
    fontSize: 11,
    color: homeTheme.muted,
    marginTop: 2,
  },
  menuCard: {
    backgroundColor: homeTheme.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: homeTheme.border,
    marginBottom: 14,
  },
  sectionHeading: {
    fontSize: 13,
    fontWeight: '700',
    color: homeTheme.muted,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  menuRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: homeTheme.border,
  },
  menuLeft: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  menuTitle: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: '600',
    color: homeTheme.text,
  },
  supportBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
    backgroundColor: 'rgba(25, 12, 7, 0.55)',
  },
  supportDialog: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    padding: 20,
    gap: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: homeTheme.border,
    backgroundColor: homeTheme.card,
  },
  supportTitle: { fontSize: 20, fontWeight: '800', color: homeTheme.text },
  supportNote: { fontSize: 13, color: homeTheme.muted },
  supportAction: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1, borderColor: homeTheme.border, borderRadius: 10 },
  supportActionTitle: { fontSize: 13, fontWeight: '700', color: homeTheme.text },
  supportActionValue: { fontSize: 13, color: homeTheme.primary, marginTop: 2 },
  supportError: { fontSize: 13, color: colors.danger },
  supportClose: { alignSelf: 'flex-end', paddingVertical: 8, paddingHorizontal: 12 },
  supportCloseText: { color: homeTheme.primary, fontWeight: '700' },
});

