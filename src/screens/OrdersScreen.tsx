import React from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import { colors } from '../theme/colors';
import { homeTheme } from '../theme/homeTheme';

export const OrdersScreen: React.FC<{ onTrackOrder: (orderId: string) => void }> = ({ onTrackOrder }) => {
  const { orders, activeOrder } = useApp();

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Your Orders</Text>
        <Text style={styles.subtitle}>View order status and receipt history</Text>
      </View>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {/* Active Order Card */}
        {activeOrder && activeOrder.status !== 'delivered' && (
          <View style={styles.activeOrderCard}>
            <View style={styles.activeHeader}>
              <View style={styles.pulsingBadge}>
                <View style={styles.dot} />
                <Text style={styles.activeBadgeText}>ACTIVE ORDER</Text>
              </View>
            </View>

            <Text style={styles.activeOrderId}>{activeOrder.id}</Text>
            <Text style={styles.activeSummary}>
              {activeOrder.items.length} items • ₹{activeOrder.totalAmount}
            </Text>

            <TouchableOpacity
              style={styles.trackBtn}
              activeOpacity={0.8}
              onPress={() => onTrackOrder(activeOrder.id)}
            >
              <Text style={styles.trackBtnText}>Track Delivery Status</Text>
              <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
            </TouchableOpacity>
          </View>
        )}

        {/* Previous Orders Header */}
        <Text style={styles.sectionTitle}>
          {orders.length === 0 ? 'No Past Orders' : 'Past Deliveries'}
        </Text>

        {orders.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="receipt-outline" size={56} color={homeTheme.muted} />
            <Text style={styles.emptyTitle}>No orders yet</Text>
            <Text style={styles.emptySub}>
              Your placed orders and invoices will show up right here.
            </Text>
          </View>
        ) : (
          orders.map((order) => (
            <View key={order.id} style={styles.orderCard}>
              <View style={styles.orderCardTop}>
                <View>
                  <Text style={styles.orderId}>{order.id}</Text>
                  <Text style={styles.orderDate}>Ordered on {order.date}</Text>
                </View>
                <View style={styles.statusPill}>
                  <Text style={styles.statusText}>{order.status.toUpperCase()}</Text>
                </View>
              </View>

              <View style={styles.itemsSummary}>
                {order.items.map((item) => (
                  <Text key={item.product.id} style={styles.itemLine}>
                    • {item.quantity}x {item.product.name}
                  </Text>
                ))}
              </View>

              <View style={styles.orderFooter}>
                <Text style={styles.totalLabel}>
                  Total Paid: <Text style={styles.totalPrice}>₹{order.totalAmount}</Text>
                </Text>
                <TouchableOpacity
                  style={styles.reorderBtn}
                  onPress={() => onTrackOrder(order.id)}
                >
                  <Text style={styles.reorderText}>View Tracking</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: homeTheme.background,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
    backgroundColor: homeTheme.header,
    borderBottomWidth: 1,
    borderBottomColor: homeTheme.border,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: homeTheme.text,
  },
  subtitle: {
    fontSize: 12,
    color: homeTheme.muted,
    marginTop: 2,
  },
  content: {
    padding: 16,
    paddingBottom: 110,
  },
  activeOrderCard: {
    backgroundColor: homeTheme.primaryDark,
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  activeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  pulsingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#EF4444',
  },
  activeBadgeText: {
    color: '#EF4444',
    fontSize: 10,
    fontWeight: '800',
  },
  activeOrderId: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 4,
  },
  activeSummary: {
    color: homeTheme.header,
    fontSize: 12,
    marginTop: 2,
    marginBottom: 14,
  },
  trackBtn: {
    backgroundColor: homeTheme.primary,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    gap: 6,
  },
  trackBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: homeTheme.text,
    marginBottom: 12,
  },
  emptyState: {
    padding: 40,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: homeTheme.text,
    marginTop: 12,
  },
  emptySub: {
    fontSize: 12,
    color: homeTheme.muted,
    textAlign: 'center',
    marginTop: 4,
  },
  orderCard: {
    backgroundColor: homeTheme.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: homeTheme.border,
    marginBottom: 12,
  },
  orderCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderBottomWidth: 1,
    borderBottomColor: homeTheme.border,
    paddingBottom: 8,
    marginBottom: 8,
  },
  orderId: {
    fontSize: 14,
    fontWeight: '700',
    color: homeTheme.text,
  },
  orderDate: {
    fontSize: 11,
    color: homeTheme.muted,
    marginTop: 1,
  },
  statusPill: {
    backgroundColor: colors.secondaryLight,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.secondary,
  },
  itemsSummary: {
    marginVertical: 4,
  },
  itemLine: {
    fontSize: 12,
    color: homeTheme.text,
    lineHeight: 18,
  },
  orderFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: homeTheme.border,
    paddingTop: 8,
    marginTop: 6,
  },
  totalLabel: {
    fontSize: 12,
    color: homeTheme.muted,
  },
  totalPrice: {
    fontWeight: '800',
    color: homeTheme.text,
  },
  reorderBtn: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: homeTheme.header,
  },
  reorderText: {
    fontSize: 11,
    fontWeight: '700',
    color: homeTheme.primary,
  },
});

