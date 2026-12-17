import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ArrowLeft, Bell, CheckCheck, ChevronRight } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import {
  fetchNotificationsApi,
  markAllNotificationsReadApi,
  markNotificationReadApi,
  MobileNotificationItem,
} from '../../services/api/notifications.api';
import { navigateFromNotificationPayload } from '../../services/pushNotifications';
import { navigationRef } from '../../navigation/RootNavigator';

const TYPE_COLORS: Record<string, string> = {
  TASK_PUBLISHED: '#7C3AED',
  TASK_APPROVED: '#10B981',
  TASK_REJECTED: '#EF4444',
  WALLET_CREDIT: '#059669',
  REFERRAL_JOINED: '#2563EB',
  RANK_UPGRADED: '#D97706',
  ADMIN_ANNOUNCEMENT: '#6366F1',
};

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const NotificationsScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [items, setItems] = useState<MobileNotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPage = useCallback(async (targetPage: number, mode: 'initial' | 'refresh' | 'more') => {
    if (mode === 'initial') setLoading(true);
    if (mode === 'refresh') setRefreshing(true);
    if (mode === 'more') setLoadingMore(true);
    setError(null);

    try {
      const data = await fetchNotificationsApi({ page: targetPage, limit: 20 });
      setItems((prev) => (targetPage === 1 ? data.items : [...prev, ...data.items]));
      setUnreadCount(data.unreadCount);
      setPage(data.pagination.page);
      setTotalPages(data.pagination.totalPages);
    } catch (err: any) {
      setError(err?.message || 'Unable to load notifications. Pull down to retry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    loadPage(1, 'initial');
  }, [loadPage]);

  const handleOpenItem = async (item: MobileNotificationItem) => {
    if (!item.isRead) {
      try {
        const res = await markNotificationReadApi(item.id);
        setItems((prev) =>
          prev.map((n) => (n.id === item.id ? { ...n, isRead: true, readAt: new Date().toISOString() } : n))
        );
        setUnreadCount(res.unreadCount);
      } catch {
        // Still allow navigation
      }
    }
    if (item.deepLink?.screen && item.deepLink.screen !== 'Notifications') {
      navigateFromNotificationPayload(navigationRef, item.deepLink);
    }
  };

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await markAllNotificationsReadApi();
      const now = new Date().toISOString();
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true, readAt: n.readAt || now })));
      setUnreadCount(0);
    } catch {
      setError('Could not mark all notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const renderItem = ({ item }: { item: MobileNotificationItem }) => {
    const accent = TYPE_COLORS[item.type] || '#7C3AED';
    return (
      <TouchableOpacity
        activeOpacity={0.75}
        onPress={() => handleOpenItem(item)}
        style={[styles.card, !item.isRead && styles.cardUnread]}
      >
        <View style={[styles.dotBar, { backgroundColor: accent }]} />
        <View style={styles.cardBody}>
          <View style={styles.cardHeaderRow}>
            <Text style={[styles.cardTitle, !item.isRead && styles.cardTitleUnread]} numberOfLines={1}>
              {item.title}
            </Text>
            {!item.isRead ? <View style={styles.unreadDot} /> : null}
          </View>
          <Text style={styles.cardText} numberOfLines={3}>
            {item.body}
          </Text>
          <View style={styles.cardFooter}>
            <Text style={styles.cardTime}>{formatDateTime(item.createdAt)}</Text>
            {item.deepLink?.screen && item.deepLink.screen !== 'Notifications' ? (
              <View style={styles.openHint}>
                <Text style={[styles.openHintText, { color: accent }]}>View</Text>
                <ChevronRight size={14} color={accent} />
              </View>
            ) : null}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backBtn}
          accessibilityLabel="Back"
        >
          <ArrowLeft size={20} color="#211A35" />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>Notifications</Text>
          {unreadCount > 0 ? (
            <View style={styles.unreadPill}>
              <Text style={styles.unreadPillText}>{unreadCount} new</Text>
            </View>
          ) : null}
        </View>
        <TouchableOpacity
          onPress={handleMarkAllRead}
          disabled={markingAll || unreadCount === 0}
          style={[styles.markAllBtn, unreadCount === 0 && styles.markAllDisabled]}
        >
          <CheckCheck size={16} color={unreadCount === 0 ? '#9CA3AF' : '#7C3AED'} />
          <Text style={[styles.markAllText, unreadCount === 0 && { color: '#9CA3AF' }]}>
            Mark all
          </Text>
        </TouchableOpacity>
      </View>

      {error ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity onPress={() => loadPage(1, 'refresh')}>
            <Text style={styles.retryText}>Retry</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#7C3AED" />
          <Text style={styles.mutedText}>Loading notifications…</Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={items.length === 0 ? styles.emptyContainer : styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => loadPage(1, 'refresh')}
              tintColor="#7C3AED"
            />
          }
          onEndReached={() => {
            if (!loadingMore && page < totalPages) {
              loadPage(page + 1, 'more');
            }
          }}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            loadingMore ? (
              <View style={{ paddingVertical: 16 }}>
                <ActivityIndicator color="#7C3AED" />
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <View style={styles.emptyIcon}>
                <Bell size={28} color="#7C3AED" />
              </View>
              <Text style={styles.emptyTitle}>No notifications yet</Text>
              <Text style={styles.emptySubtitle}>
                New tasks, rewards, referral updates, and announcements will appear here.
              </Text>
            </View>
          }
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F7FC' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EDE9FE',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F5F3FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 10,
  },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#211A35' },
  unreadPill: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  unreadPillText: { fontSize: 11, fontWeight: '700', color: '#6D28D9' },
  markAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
  },
  markAllDisabled: { opacity: 0.6 },
  markAllText: { fontSize: 12, fontWeight: '700', color: '#7C3AED' },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF2F2',
    borderBottomWidth: 1,
    borderBottomColor: '#FECACA',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  errorText: { flex: 1, fontSize: 12, color: '#991B1B', paddingRight: 10 },
  retryText: { fontSize: 12, fontWeight: '700', color: '#DC2626' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 },
  mutedText: { fontSize: 13, color: '#6B7280' },
  listContent: { padding: 14, gap: 10 },
  card: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  cardUnread: {
    backgroundColor: '#FAF8FF',
    borderColor: '#DDD6FE',
  },
  dotBar: { width: 4 },
  cardBody: { flex: 1, padding: 12, gap: 4 },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: '#374151' },
  cardTitleUnread: { color: '#1F1635', fontWeight: '800' },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#7C3AED' },
  cardText: { fontSize: 13, color: '#4B5563', lineHeight: 18 },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  cardTime: { fontSize: 11, color: '#9CA3AF', fontWeight: '500' },
  openHint: { flexDirection: 'row', alignItems: 'center' },
  openHintText: { fontSize: 12, fontWeight: '700' },
  emptyContainer: { flexGrow: 1, justifyContent: 'center', padding: 28 },
  emptyBox: { alignItems: 'center', gap: 10 },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#F5F3FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: '#211A35' },
  emptySubtitle: { fontSize: 13, color: '#6B7280', textAlign: 'center', lineHeight: 19 },
});
