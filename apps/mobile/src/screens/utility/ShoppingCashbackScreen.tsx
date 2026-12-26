import React, { useEffect, useState } from 'react';
import { appAlert } from '../../utils/feedback';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ShoppingMerchantItem, CashbackClaimItem, formatUsd } from '@adpayon/shared';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Header } from '../../components/ui/Header';
import { Modal } from '../../components/ui/Modal';
import { ProofImagePicker } from '../../components/ui/ProofImagePicker';
import { THEME } from '../../constants/theme';
import { useScreenBottomSpacing } from '../../hooks/useBottomTabSpacing';
import { AdaptiveBannerAd } from '../../components/ads/AdaptiveBannerAd';
import { NativeFeedAd } from '../../components/ads/NativeFeedAd';
import {
  getShoppingMerchantsApi,
  submitCashbackClaimApi,
  getUserCashbackClaimsApi,
} from '../../services/api/features.api';

export const ShoppingCashbackScreen: React.FC = () => {
  const { width: screenWidth } = useWindowDimensions();
  const bottomSpacing = useScreenBottomSpacing(56);
  const columnGap = 12;
  const horizontalPad = THEME.spacing.lg;
  const cardWidth = Math.max(136, Math.floor((screenWidth - horizontalPad * 2 - columnGap) / 2));

  const cleanMerchantName = (name: string) =>
    String(name || '').replace(/\s*\(Demo Preview\)\s*$/i, '').trim();

  const isPreviewMerchant = (store: any) =>
    Boolean(
      store?.featuredBadge === 'DEMO PREVIEW' ||
      /preview|affiliate integration pending/i.test(String(store?.cashbackTerms || ''))
    );

  const isValidExternalUrl = (url?: string) =>
    Boolean(url && /^https:\/\//i.test(url.trim()));
  const [activeTab, setActiveTab] = useState<'STORES' | 'MY_CLAIMS'>('STORES');
  const [merchants, setMerchants] = useState<ShoppingMerchantItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [claims, setClaims] = useState<CashbackClaimItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Claim Modal State
  const [claimModalVisible, setClaimModalVisible] = useState(false);
  const [selectedMerchant, setSelectedMerchant] = useState<ShoppingMerchantItem | null>(null);
  const [orderId, setOrderId] = useState('');
  const [orderAmount, setOrderAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [uploadedFileId, setUploadedFileId] = useState<string | null>(null);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(null);
  const [submittingClaim, setSubmittingClaim] = useState(false);

  const loadData = async () => {
    try {
      if (activeTab === 'STORES') {
        const data = await getShoppingMerchantsApi();
        setMerchants(data);
      } else {
        const data = await getUserCashbackClaimsApi();
        setClaims(data);
      }
    } catch (err: any) {
      console.error('Failed to load shopping data', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    setLoading(true);
    loadData();
  }, [activeTab]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const handleOpenStore = (store: ShoppingMerchantItem) => {
    if (!isValidExternalUrl(store.destinationUrl)) {
      appAlert('Unavailable', 'Store link is not configured yet.');
      return;
    }
    const displayName = cleanMerchantName(store.name);
    const previewMode = isPreviewMerchant(store);
    appAlert(
      `Open ${displayName}`,
      previewMode
        ? 'Opening store website in your browser. Affiliate cashback tracking is currently in Preview Mode and disabled.'
        : 'Opening partner store in your browser. Return here after your purchase to submit an invoice claim.',
      [
        {
          text: 'Open Store',
          onPress: () => {
            Linking.openURL(store.destinationUrl).catch(() => {});
          },
        },
        { text: 'Cancel', style: 'cancel' },
      ]
    );
  };

  const handleOpenClaimModal = (store: ShoppingMerchantItem) => {
    setSelectedMerchant(store);
    setOrderId('');
    setOrderAmount('');
    setNotes('');
    setUploadedFileId(null);
    setUploadedUrl(null);
    setClaimModalVisible(true);
  };

  const handleSubmitClaim = async () => {
    if (!selectedMerchant) return;
    if (!orderId.trim()) {
      appAlert('Required', 'Please enter your order ID or invoice number.');
      return;
    }
    const amt = parseFloat(orderAmount);
    if (isNaN(amt) || amt <= 0) {
      appAlert('Required', 'Please enter a valid positive order amount.');
      return;
    }
    if (!uploadedFileId && !uploadedUrl) {
      appAlert('Required', 'Please upload a screenshot of your purchase invoice or receipt.');
      return;
    }

    try {
      setSubmittingClaim(true);
      // Estimate points as ~5% of purchase (50 pts per dollar, 1,000 pts = $1)
      const estimatedPoints = Math.max(10, Math.round(amt * 50));

      await submitCashbackClaimApi({
        merchantId: selectedMerchant.id,
        orderId: orderId.trim(),
        orderAmount: amt,
        claimedPoints: estimatedPoints,
        proofFileId: uploadedFileId || undefined,
        proofUrl: uploadedUrl || undefined,
        notes: notes.trim() || undefined,
      });

      setClaimModalVisible(false);
      appAlert(
        'Claim Submitted! 🛍️',
        'Your invoice has been submitted for admin verification. Points will be credited once the purchase is confirmed.'
      );
      setActiveTab('MY_CLAIMS');
    } catch (err: any) {
      appAlert('Submission Failed', err.message || 'Could not submit claim.');
    } finally {
      setSubmittingClaim(false);
    }
  };

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <Header
        title="Shopping Cashback"
        subtitle="Explore partner retail stores & verified offers"
      />

      {/* Tabs */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setActiveTab('STORES')}
          style={[styles.tabBtn, activeTab === 'STORES' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'STORES' && styles.tabTextActive]}>
            Partner Stores
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setActiveTab('MY_CLAIMS')}
          style={[styles.tabBtn, activeTab === 'MY_CLAIMS' && styles.tabBtnActive]}
        >
          <Text style={[styles.tabText, activeTab === 'MY_CLAIMS' && styles.tabTextActive]}>
            My Claims
          </Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        contentContainerStyle={[styles.scroll, { paddingBottom: bottomSpacing }]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={THEME.colors.primary}
          />
        }
      >
        {activeTab === 'STORES' ? (
          <>
            {/* Concise Preview Disclosure */}
            <Card variant="gold" style={styles.bannerCard}>
              <View style={styles.bannerRow}>
                <Text style={styles.bannerEmoji}>🛍️</Text>
                <View style={styles.bannerCol}>
                  <Text style={styles.bannerTitle}>Partner Stores (Preview)</Text>
                  <Text style={styles.bannerDesc}>
                    Explore verified store links by category. Affiliate cashback claims remain disabled until partner tracking is activated.
                  </Text>
                </View>
              </View>
            </Card>
            <AdaptiveBannerAd screenName="ShoppingCashback" placement="shoppingBanner" />
            <NativeFeedAd screenName="ShoppingCashback" placement="shoppingNative" />

            {/* Popular Stores Horizontal Strip */}
            {merchants.length > 0 && (
              <View style={{ marginBottom: 14 }}>
                <Text style={styles.storesHeader}>Popular Stores</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingRight: 4 }}>
                  {merchants.slice(0, 6).map((store: any, idx: number) => (
                    <TouchableOpacity
                      key={`pop-${store.id}`}
                      activeOpacity={0.8}
                      onPress={() => handleOpenStore(store)}
                      style={[styles.popularStoreChip, { marginRight: idx < Math.min(merchants.length, 6) - 1 ? 10 : 0 }]}
                    >
                      <View style={styles.logoCircle}>
                        {store.logoUrl ? (
                          <Image source={{ uri: store.logoUrl }} style={styles.logoImg} resizeMode="contain" />
                        ) : (
                          <Text style={styles.logoFallback}>{cleanMerchantName(store.name).charAt(0).toUpperCase()}</Text>
                        )}
                      </View>
                      <Text style={styles.popularStoreName} numberOfLines={1}>{cleanMerchantName(store.name)}</Text>
                      <Text style={styles.popularStoreTerms} numberOfLines={1}>{store.category || 'General'}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}

            <Text style={styles.storesHeader}>All Partner Stores</Text>

            <TextInput
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="Search stores, categories or offers..."
              placeholderTextColor={THEME.colors.textMuted}
              style={{
                backgroundColor: THEME.colors.surface,
                borderWidth: 1,
                borderColor: THEME.colors.border,
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 9,
                color: THEME.colors.textPrimary,
                marginBottom: 10,
                fontSize: 13,
              }}
            />

            {(() => {
              const cats = ['ALL', ...Array.from(new Set(merchants.map((m: any) => m.category || 'General')))];
              return cats.length > 1 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 12 }}>
                  {cats.map((cat) => (
                    <TouchableOpacity
                      key={cat}
                      onPress={() => setSelectedCategory(cat)}
                      style={{
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        borderRadius: 16,
                        marginRight: 8,
                        backgroundColor: selectedCategory === cat ? THEME.colors.primary : THEME.colors.surface,
                        borderWidth: 1,
                        borderColor: selectedCategory === cat ? THEME.colors.primary : THEME.colors.border,
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '600', color: selectedCategory === cat ? '#FFF' : THEME.colors.textSecondary }}>
                        {cat}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              ) : null;
            })()}

            {loading ? (
              <View style={styles.loaderBox}>
                <ActivityIndicator size="large" color={THEME.colors.primary} />
                <Text style={styles.loaderText}>Loading verified merchant partners...</Text>
              </View>
            ) : merchants.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyEmoji}>🏬</Text>
                <Text style={styles.emptyTitle}>No Merchants Listed</Text>
                <Text style={styles.emptyDesc}>New partner retail stores will appear here soon.</Text>
              </View>
            ) : (
              (() => {
                const filteredMerchants = merchants.filter((m: any) => {
                  const catOk = selectedCategory === 'ALL' || (m.category || 'General') === selectedCategory;
                  const q = searchQuery.trim().toLowerCase();
                  const qOk =
                    !q ||
                    m.name.toLowerCase().includes(q) ||
                    (m.description || '').toLowerCase().includes(q) ||
                    (m.cashbackTerms || '').toLowerCase().includes(q);
                  return catOk && qOk;
                });
                if (filteredMerchants.length === 0) {
                  return (
                    <View style={styles.emptyBox}>
                      <Text style={styles.emptyEmoji}>🔍</Text>
                      <Text style={styles.emptyTitle}>No Matching Stores</Text>
                      <Text style={styles.emptyDesc}>Try another search term or category filter.</Text>
                    </View>
                  );
                }
                return (
                  <View style={styles.storesGrid}>
                    {filteredMerchants.map((store: any, idx: number) => {
                      const displayName = cleanMerchantName(store.name);
                      const previewOnly = isPreviewMerchant(store);
                      const canOpen = isValidExternalUrl(store.destinationUrl);
                      return (
                        <Card
                          key={store.id}
                          variant="default"
                          style={[
                            styles.storeCard,
                            {
                              width: cardWidth,
                              marginRight: idx % 2 === 0 ? columnGap : 0,
                              marginBottom: columnGap,
                            },
                          ] as any}
                        >
                          <View style={styles.storeHeader}>
                            <View style={styles.logoCircle}>
                              {store.logoUrl ? (
                                <Image source={{ uri: store.logoUrl }} style={styles.logoImg} resizeMode="contain" />
                              ) : (
                                <Text style={styles.logoFallback}>{displayName.charAt(0).toUpperCase()}</Text>
                              )}
                            </View>
                            <View style={styles.categoryPill}>
                              <Text style={styles.categoryPillText} numberOfLines={1}>
                                {store.category || 'General'}
                              </Text>
                            </View>
                          </View>

                          <Text style={styles.storeName} numberOfLines={1}>{displayName}</Text>
                          <Text style={styles.storeStatusText} numberOfLines={1}>
                            {previewOnly ? 'Preview Mode' : store.cashbackTerms}
                          </Text>

                          <View style={styles.storeBtnRow}>
                            <Button
                              title="Explore ↗"
                              onPress={() => handleOpenStore(store)}
                              disabled={!canOpen}
                              variant="secondary"
                              size="sm"
                              style={{ flex: 1 }}
                            />
                            {!previewOnly ? (
                              <Button
                                title="Claim"
                                onPress={() => handleOpenClaimModal(store)}
                                variant="primary"
                                size="sm"
                                style={{ flex: 1 }}
                              />
                            ) : null}
                          </View>
                        </Card>
                      );
                    })}
                  </View>
                );
              })()
            )}
          </>
        ) : (
          // My Claims Tab
          <View style={styles.claimsContainer}>
            <Text style={styles.storesHeader}>My Submitted Claims</Text>

            {loading ? (
              <View style={styles.loaderBox}>
                <ActivityIndicator size="large" color={THEME.colors.primary} />
                <Text style={styles.loaderText}>Loading your claims history...</Text>
              </View>
            ) : claims.length === 0 ? (
              <View style={styles.emptyBox}>
                <Text style={styles.emptyEmoji}>🧾</Text>
                <Text style={styles.emptyTitle}>No Claims Submitted Yet</Text>
                <Text style={styles.emptyDesc}>After making a partner purchase, submit your invoice here.</Text>
              </View>
            ) : (
              <View style={styles.claimsList}>
                {claims.map((claim) => (
                  <Card key={claim.id} variant="default" style={styles.claimCard}>
                    <View style={styles.claimHeader}>
                      <View>
                        <Text style={styles.claimMerchant}>{claim.merchantName}</Text>
                        <Text style={styles.claimOrderId}>Order #{claim.orderId}</Text>
                      </View>
                      <View
                        style={[
                          styles.claimStatusBadge,
                          claim.status === 'APPROVED'
                            ? styles.statusApproved
                            : claim.status === 'REJECTED'
                            ? styles.statusRejected
                            : styles.statusPending,
                        ]}
                      >
                        <Text
                          style={[
                            styles.claimStatusText,
                            claim.status === 'APPROVED'
                              ? styles.statusTextApproved
                              : claim.status === 'REJECTED'
                              ? styles.statusTextRejected
                              : styles.statusTextPending,
                          ]}
                        >
                          {claim.status}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.claimMetaRow}>
                      <Text style={styles.claimAmount}>Amount: ${claim.orderAmount} {claim.currency}</Text>
                      <Text style={styles.claimPoints}>
                        {claim.status === 'APPROVED' && claim.approvedPoints
                          ? `+${claim.approvedPoints} pts (${formatUsd(claim.approvedPoints / 1000)})`
                          : `Claimed: ${claim.claimedPoints} pts`}
                      </Text>
                    </View>

                    {claim.rejectionReason && (
                      <View style={styles.rejectionBox}>
                        <Text style={styles.rejectionHeader}>Rejection Reason:</Text>
                        <Text style={styles.rejectionText}>{claim.rejectionReason}</Text>
                      </View>
                    )}
                  </Card>
                ))}
              </View>
            )}
          </View>
        )}
      </ScrollView>

      {/* Claim Submission Modal */}
      {selectedMerchant && (
        <Modal
          visible={claimModalVisible}
          onClose={() => setClaimModalVisible(false)}
          title={`Claim Cashback: ${selectedMerchant.name}`}
        >
          <ScrollView style={styles.modalScroll}>
            <Text style={styles.inputLabel}>Order ID / Receipt Number *</Text>
            <TextInput
              value={orderId}
              onChangeText={setOrderId}
              placeholder="e.g. AMZ-982144-IN"
              placeholderTextColor={THEME.colors.textSecondary}
              style={styles.modalInput}
            />

            <Text style={styles.inputLabel}>Order Total Amount (USD) *</Text>
            <TextInput
              value={orderAmount}
              onChangeText={setOrderAmount}
              placeholder="e.g. 45.00"
              keyboardType="decimal-pad"
              placeholderTextColor={THEME.colors.textSecondary}
              style={styles.modalInput}
            />

            <Text style={styles.inputLabel}>Upload Invoice / Receipt Screenshot *</Text>
            <ProofImagePicker
              onProofUploaded={(proof) => {
                setUploadedFileId(proof?.fileId || null);
                setUploadedUrl(proof?.url || null);
              }}
            />

            <Text style={styles.inputLabel}>Notes (Optional)</Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="Item purchased or delivery note"
              placeholderTextColor={THEME.colors.textSecondary}
              style={[styles.modalInput, { height: 60 }]}
              multiline
            />

            <Button
              title={submittingClaim ? 'Submitting...' : 'Submit for Review'}
              onPress={handleSubmitClaim}
              variant="primary"
              size="lg"
              disabled={submittingClaim}
              style={{ marginTop: 16 }}
            />
          </ScrollView>
        </Modal>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.colors.background,
  },
  tabBar: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: THEME.colors.border,
    backgroundColor: THEME.colors.surface,
  },
  tabBtn: {
    flex: 1,
    paddingVertical: 12,
    alignItems: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabBtnActive: {
    borderBottomColor: THEME.colors.primary,
  },
  tabText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.colors.textSecondary,
  },
  tabTextActive: {
    color: THEME.colors.primary,
    fontWeight: '800',
  },
  scroll: {
    padding: THEME.spacing.lg,
    paddingBottom: 40,
  },
  bannerCard: {
    padding: THEME.spacing.lg,
    marginBottom: 20,
  },
  bannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bannerEmoji: {
    fontSize: 32,
    marginRight: 12,
  },
  bannerCol: {
    flex: 1,
  },
  bannerTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.colors.textPrimary,
    marginBottom: 2,
  },
  bannerDesc: {
    fontSize: 11,
    color: THEME.colors.textSecondary,
    lineHeight: 16,
  },
  storesHeader: {
    fontSize: 16,
    fontWeight: '800',
    color: THEME.colors.textPrimary,
    marginBottom: 12,
  },
  loaderBox: {
    padding: 30,
    alignItems: 'center',
  },
  loaderText: {
    marginTop: 8,
    fontSize: 12,
    color: THEME.colors.textSecondary,
  },
  emptyBox: {
    padding: 30,
    alignItems: 'center',
  },
  emptyEmoji: {
    fontSize: 36,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.colors.textPrimary,
  },
  emptyDesc: {
    fontSize: 12,
    color: THEME.colors.textSecondary,
    marginTop: 2,
  },
  storesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'stretch',
  },
  popularStoreChip: {
    width: 98,
    backgroundColor: THEME.colors.surface,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
  },
  popularStoreName: {
    fontSize: 12,
    fontWeight: '800',
    color: THEME.colors.textPrimary,
    marginTop: 6,
    textAlign: 'center',
  },
  popularStoreTerms: {
    fontSize: 10,
    fontWeight: '600',
    color: THEME.colors.primary,
    marginTop: 2,
    textAlign: 'center',
  },
  logoCircle: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: THEME.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    padding: 4,
  },
  logoImg: {
    width: 34,
    height: 34,
  },
  logoFallback: {
    fontSize: 16,
    fontWeight: '900',
    color: THEME.colors.primary,
  },
  categoryPill: {
    backgroundColor: THEME.colors.surfaceElevated,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 3,
    maxWidth: 88,
  },
  categoryPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.colors.textSecondary,
  },
  storeCard: {
    padding: 12,
    borderRadius: 14,
  },
  storeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  storeName: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.colors.textPrimary,
    marginBottom: 3,
  },
  storeStatusText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#B45309',
    marginBottom: 10,
  },
  storeBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  claimsContainer: {
    gap: 12,
  },
  claimsList: {
    gap: 12,
  },
  claimCard: {
    padding: 14,
  },
  claimHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  claimMerchant: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.colors.textPrimary,
  },
  claimOrderId: {
    fontSize: 11,
    color: THEME.colors.textSecondary,
  },
  claimStatusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  statusApproved: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
  },
  statusRejected: {
    backgroundColor: 'rgba(220, 38, 38, 0.12)',
  },
  statusPending: {
    backgroundColor: 'rgba(217, 119, 6, 0.12)',
  },
  claimStatusText: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  statusTextApproved: {
    color: THEME.colors.emerald,
  },
  statusTextRejected: {
    color: THEME.colors.primary,
  },
  statusTextPending: {
    color: '#D97706',
  },
  claimMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: THEME.colors.border,
  },
  claimAmount: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.colors.textPrimary,
  },
  claimPoints: {
    fontSize: 12,
    fontWeight: '800',
    color: THEME.colors.emerald,
  },
  rejectionBox: {
    marginTop: 8,
    padding: 8,
    borderRadius: 6,
    backgroundColor: 'rgba(220, 38, 38, 0.06)',
  },
  rejectionHeader: {
    fontSize: 10,
    fontWeight: '800',
    color: THEME.colors.primary,
    textTransform: 'uppercase',
  },
  rejectionText: {
    fontSize: 11,
    color: THEME.colors.textSecondary,
    marginTop: 2,
  },
  modalScroll: {
    maxHeight: 400,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.colors.textPrimary,
    marginTop: 10,
    marginBottom: 4,
  },
  modalInput: {
    backgroundColor: THEME.colors.surface,
    borderWidth: 1,
    borderColor: THEME.colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: THEME.colors.textPrimary,
  },
});
