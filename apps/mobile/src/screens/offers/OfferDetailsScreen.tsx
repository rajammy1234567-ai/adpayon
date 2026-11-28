import React, { useState, useEffect, useCallback, useRef } from 'react';
import { appAlert } from '../../utils/feedback';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Image,
  Linking,
  TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRoute, useNavigation, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ArrowLeft,
  ExternalLink,
  UploadCloud,
  Clock,
  CheckCircle2,
  AlertCircle,
  Share2,
  Check,
  ShieldCheck,
  XCircle,
} from 'lucide-react-native';
import { Offer } from '@adpayon/shared';
import {
  getOfferDetailsApi,
  getOfferActivityApi,
  completeOfferApi,
  startOffer18ClickApi,
  getOffer18StatusApi,
  generateOfferShareLinkApi,
} from '../../services/api/offer.api';
import { RootStackParamList } from '../../navigation/types';
import { ProofImagePicker } from '../../components/ui/ProofImagePicker';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';
import { useWalletStore } from '../../store/walletStore';

export const OfferDetailsScreen = () => {
  const { params } = useRoute<RouteProp<RootStackParamList, 'OfferDetails'>>();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const bottomSpacing = useBottomTabSpacing() + 30;
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);
  const { fetchSummary, fetchTransactions } = useWalletStore();

  const [offer, setOffer] = useState<Offer | null>(null);
  const [submission, setSubmission] = useState<Offer['submission'] | null>(null);
  const [offer18Status, setOffer18Status] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [launchingClick, setLaunchingClick] = useState(false);

  // Manual proof form fields (1-3 screenshots, optional note)
  const [completionCode, setCompletionCode] = useState('');
  const [notes, setNotes] = useState('');
  const [proofFiles, setProofFiles] = useState<Array<{ fileId: string; url: string }>>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const detail = await getOfferDetailsApi(params.offerId || params.slug || '');
      if (!detail.success || !detail.data?.id) {
        throw new Error('Offer not found.');
      }
      const loadedOffer = detail.data;
      setOffer(loadedOffer);

      if (loadedOffer.verificationMode === 'OFFER18_TRACKED') {
        const o18Res = await getOffer18StatusApi(loadedOffer.id).catch(() => ({ success: false, data: null }));
        setOffer18Status(o18Res.data || null);
      } else {
        const actRes = await getOfferActivityApi(loadedOffer.id).catch(() => ({ success: false, data: null }));
        setSubmission(actRes.data?.submission || null);
      }
    } catch (err: any) {
      setError(err.message || 'Unable to load offer details.');
    } finally {
      setLoading(false);
    }
  }, [params.offerId, params.slug]);

  useEffect(() => {
    load();
  }, [load]);

  const handleOpenOffer = async () => {
    if (!offer) return;
    if (offer.verificationMode === 'OFFER18_TRACKED') {
      try {
        setLaunchingClick(true);
        const res = await startOffer18ClickApi(offer.id);
        if (res.success && res.data?.trackingUrl) {
          await Linking.openURL(res.data.trackingUrl);
          await load();
        } else {
          appAlert('Tracking Error', 'Could not generate Offer18 tracking link.');
        }
      } catch (err: any) {
        appAlert('Offer18 Tracking', err.message || 'Failed to launch Offer18 link.');
      } finally {
        setLaunchingClick(false);
      }
      return;
    }

    const url = offer.completionConditions?.targetUrl;
    if (!url || !/^https?:\/\//i.test(url)) {
      appAlert('Notice', 'Partner link is not configured for this offer.');
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      appAlert('Cannot open link', 'Please try again.');
    }
  };

  const handleShare = async () => {
    if (!offer) return;
    try {
      const res = await generateOfferShareLinkApi(offer.id);
      if (res.success && res.data?.shareUrl) {
        appAlert('Share Link Ready', res.data.shareUrl);
      }
    } catch (err: any) {
      appAlert('Share', err.message || 'Unable to generate share link.');
    }
  };

  const handleSubmitProof = async () => {
    if (!offer || offer.verificationMode === 'OFFER18_TRACKED') return;
    if (proofFiles.length === 0) {
      appAlert('Proof Required', 'कृपया 1 से 3 completion screenshots upload करें।');
      return;
    }
    if (offer.completionConditions?.completionCodeRequired && !completionCode.trim()) {
      appAlert('Reference Required', 'कृपया Registered Mobile ya Order Reference भरें।');
      return;
    }
    const combinedNotes = [completionCode.trim(), notes.trim()].filter(Boolean).join(' - ');

    setSubmitting(true);
    try {
      await completeOfferApi(offer.id, {
        proofFileId: proofFiles[0].fileId,
        proofUrl: proofFiles[0].url,
        proofFiles,
        notes: combinedNotes || undefined,
        completionCode: completionCode.trim() || undefined,
      });
      appAlert('Proof Submitted', 'आपका proof review queue में भेज दिया गया है। Admin approval पर Points credit होंगे।');
      setProofFiles([]);
      await Promise.all([load(), fetchSummary(), fetchTransactions()]);
    } catch (err: any) {
      appAlert('Submission Failed', err.message || 'Unable to submit proof.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
        <View style={styles.loadingCenter}>
          <ActivityIndicator size="large" color="#7C3AED" />
        </View>
      </SafeAreaView>
    );
  }

  if (error || !offer) {
    return (
      <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity activeOpacity={0.7} onPress={() => navigation.goBack()} style={styles.backButton}>
            <ArrowLeft size={20} color="#211A35" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Offer Details</Text>
          <View style={{ width: 36 }} />
        </View>
        <View style={styles.loadingCenter}>
          <AlertCircle size={32} color="#EF4444" />
          <Text style={{ fontSize: 14, color: '#334155', marginTop: 8 }}>{error || 'Offer not found'}</Text>
        </View>
      </SafeAreaView>
    );
  }

  const pts = offer.rewardPoints || 0;
  const isOffer18 = offer.verificationMode === 'OFFER18_TRACKED';
  const logoUri = offer.content?.logoUrl || offer.bannerUrl || offer.images?.[0];
  const canSubmitManual = !isOffer18 && (!submission || submission.status === 'REJECTED');

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity activeOpacity={0.7} onPress={() => navigation.goBack()} style={styles.backButton}>
          <ArrowLeft size={20} color="#211A35" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Offer Details</Text>
        <TouchableOpacity activeOpacity={0.7} onPress={handleShare} style={styles.shareButton}>
          <Share2 size={18} color="#716A80" />
        </TouchableOpacity>
      </View>

      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Top Hero Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            {logoUri ? (
              <Image source={{ uri: logoUri }} style={styles.heroLogo} />
            ) : (
              <View style={[styles.heroLogo, { alignItems: 'center', justifyContent: 'center' }]}>
                <ShieldCheck size={24} color="#7C3AED" />
              </View>
            )}
            <View style={styles.heroInfo}>
              <View style={styles.categoryBadge}>
                <Text style={styles.categoryBadgeText}>
                  {offer.categoryName || (isOffer18 ? 'Offer18 Auto-Tracked' : 'Manual Verification')}
                </Text>
              </View>
              <Text style={styles.heroTitle}>{offer.title}</Text>
            </View>
          </View>

          <Text style={styles.heroDesc}>{offer.description}</Text>

          {/* Reward & Timeline Bar */}
          <View style={styles.heroRewardStrip}>
            <View>
              <Text style={styles.rewardSubtext}>REWARD</Text>
              <Text style={styles.rewardBoldText}>{pts.toLocaleString()} Points</Text>
            </View>
            <View style={styles.timeTag}>
              <Clock size={13} color="#716A80" />
              <Text style={styles.timeTagText}>{isOffer18 ? 'S2S Auto Tracked' : 'Admin Review'}</Text>
            </View>
          </View>

          {/* Action Buttons */}
          <View style={styles.heroActionRow}>
            <TouchableOpacity
              activeOpacity={0.88}
              disabled={launchingClick}
              onPress={handleOpenOffer}
              style={styles.startBtn}
            >
              <Text style={styles.startBtnText}>
                {launchingClick ? 'Generating Link...' : 'Start Offer'}
              </Text>
              <ExternalLink size={15} color="#FFFFFF" />
            </TouchableOpacity>

            {!isOffer18 && (
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => scrollRef.current?.scrollToEnd({ animated: true })}
                style={styles.proofBtn}
              >
                <UploadCloud size={15} color="#7C3AED" />
                <Text style={styles.proofBtnText}>Upload Proof</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* How to Complete */}
        {Array.isArray(offer.instructions) && offer.instructions.length > 0 && (
          <View style={styles.cardSection}>
            <Text style={styles.sectionTitle}>How to Complete</Text>
            <View style={styles.stepsList}>
              {offer.instructions.map((step, idx) => (
                <View key={idx} style={styles.stepRow}>
                  <View style={styles.stepNum}><Text style={styles.stepNumText}>{idx + 1}</Text></View>
                  <Text style={styles.stepDesc}>{step}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        {/* Terms & Eligibility */}
        {(offer.content?.eligibility?.length || offer.content?.terms?.length || offer.content?.benefits?.length) ? (
          <View style={styles.cardSection}>
            <Text style={styles.sectionTitle}>Terms & Eligibility</Text>
            <View style={styles.termsList}>
              {(offer.content?.eligibility || []).map((el, i) => (
                <View key={`e-${i}`} style={styles.termRow}>
                  <Check size={14} color="#7C3AED" />
                  <Text style={styles.termText}>{el}</Text>
                </View>
              ))}
              {(offer.content?.benefits || []).map((b, i) => (
                <View key={`b-${i}`} style={styles.termRow}>
                  <Check size={14} color="#059669" />
                  <Text style={styles.termText}>{b}</Text>
                </View>
              ))}
              {(offer.content?.terms || []).map((t, i) => (
                <View key={`t-${i}`} style={styles.termRow}>
                  <AlertCircle size={14} color="#716A80" />
                  <Text style={styles.termText}>{t}</Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}

        {/* Verification Status / Submission Section */}
        {isOffer18 ? (
          <View style={styles.cardSection}>
            <Text style={styles.sectionTitle}>Offer18 Automatic Verification Status</Text>
            {offer18Status ? (
              <View style={[
                styles.statusBox,
                offer18Status.status === 'APPROVED' ? styles.statusApproved :
                offer18Status.status === 'REJECTED' || offer18Status.status === 'CANCELLED' ? styles.statusRejected :
                styles.statusPending
              ]}>
                <Text style={styles.statusTitle}>Status: {offer18Status.status}</Text>
                <Text style={styles.statusDesc}>Click ID: {offer18Status.clickId}</Text>
                {offer18Status.status === 'APPROVED' && (
                  <Text style={styles.statusDesc}>+{offer18Status.rewardCoins} Points credited to your wallet!</Text>
                )}
                {(offer18Status.status === 'CLICKED' || offer18Status.status === 'PENDING') && (
                  <Text style={styles.statusDesc}>
                    Partner conversion approve होने पर Points स्वतः जुड़ जाएंगे। इसमें manual proof की आवश्यकता नहीं है।
                  </Text>
                )}
              </View>
            ) : (
              <Text style={styles.termText}>
                ऊपर "Offer शुरू करें" बटन पर क्लिक करके पार्टनर पेज पर टास्क पूरा करें। कन्वर्जन अप्रूव होते ही रिवॉर्ड ऑटोमैटिक क्रेडिट होगा।
              </Text>
            )}
          </View>
        ) : (
          <View style={styles.cardSection}>
            <Text style={styles.sectionTitle}>Upload Proof (Manual Verification)</Text>

            {submission?.status === 'PENDING' && (
              <View style={[styles.statusBox, styles.statusPending]}>
                <Clock size={24} color="#D97706" />
                <Text style={styles.statusTitle}>Pending Admin Review</Text>
                <Text style={styles.statusDesc}>
                  आपका screenshot समीक्षा के लिए भेजा जा चुका है। Admin approval के बाद {pts.toLocaleString()} Points क्रेडिट होंगे।
                </Text>
              </View>
            )}

            {submission?.status === 'APPROVED' && (
              <View style={[styles.statusBox, styles.statusApproved]}>
                <CheckCircle2 size={28} color="#059669" />
                <Text style={styles.statusTitle}>Approved & Credited!</Text>
                <Text style={styles.statusDesc}>
                  आपका proof अप्रूव हो गया है और +{pts.toLocaleString()} Points वॉलेट में जुड़ चुके हैं।
                </Text>
              </View>
            )}

            {submission?.status === 'REJECTED' && (
              <View style={[styles.statusBox, styles.statusRejected]}>
                <XCircle size={24} color="#DC2626" />
                <Text style={[styles.statusTitle, { color: '#991B1B' }]}>Submission Rejected — Resubmit Corrected Proof</Text>
                <Text style={[styles.statusDesc, { color: '#B91C1C' }]}>
                  Reason: {submission.reviewNotes || 'Please upload a clearer valid screenshot.'}
                </Text>
              </View>
            )}

            {canSubmitManual && (
              <View style={styles.formContainer}>
                <Text style={styles.inputLabel}>Completion Screenshots * ({proofFiles.length}/3)</Text>
                {proofFiles.length > 0 && (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 }}>
                    {proofFiles.map((pf, idx) => (
                      <View
                        key={pf.fileId}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 6,
                          backgroundColor: '#F3EFFD',
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 10,
                          borderWidth: 1,
                          borderColor: '#DDD6FE',
                        }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#5B21B6' }}>
                          Screenshot #{idx + 1}
                        </Text>
                        <TouchableOpacity
                          onPress={() =>
                            setProofFiles((prev) => prev.filter((item) => item.fileId !== pf.fileId))
                          }
                        >
                          <XCircle size={15} color="#EF4444" />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}
                {proofFiles.length < 3 && (
                  <ProofImagePicker
                    key={`picker-${proofFiles.length}`}
                    onProofUploaded={(proof) => {
                      if (proof) {
                        setProofFiles((prev) =>
                          prev.some((p) => p.fileId === proof.fileId) || prev.length >= 3
                            ? prev
                            : [...prev, { fileId: proof.fileId, url: proof.url }]
                        );
                      }
                    }}
                  />
                )}

                <Text style={styles.inputLabel}>
                  Registered Mobile / Order Reference {offer.completionConditions?.completionCodeRequired ? '*' : '(Optional)'}
                </Text>
                <TextInput
                  value={completionCode}
                  onChangeText={setCompletionCode}
                  placeholder="e.g. 9876543210 ya Order #12345"
                  placeholderTextColor="#94A3B8"
                  style={styles.textInput}
                />

                <Text style={styles.inputLabel}>Note (Optional)</Text>
                <TextInput
                  value={notes}
                  onChangeText={setNotes}
                  placeholder="Optional completion note"
                  placeholderTextColor="#94A3B8"
                  style={[styles.textInput, styles.textArea]}
                  multiline
                  numberOfLines={3}
                />

                <TouchableOpacity
                  activeOpacity={0.88}
                  onPress={handleSubmitProof}
                  disabled={submitting}
                  style={[styles.submitProofBtn, submitting && styles.submitProofBtnDisabled]}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <>
                      <UploadCloud size={16} color="#FFFFFF" />
                      <Text style={styles.submitProofBtnText}>
                        {submission?.status === 'REJECTED' ? 'Corrected Proof Resubmit करें' : 'Proof Submit करें'}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F7FC' },
  loadingCenter: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  backButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 17, fontWeight: '800', color: '#211A35' },
  shareButton: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' },
  scrollContent: { padding: 16, gap: 14 },
  heroCard: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16, borderWidth: 1, borderColor: '#ECE8F3', gap: 12 },
  heroTopRow: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  heroLogo: { width: 52, height: 52, borderRadius: 14, backgroundColor: '#F1F5F9' },
  heroInfo: { flex: 1 },
  categoryBadge: { backgroundColor: '#F3E8FF', alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, marginBottom: 4 },
  categoryBadgeText: { color: '#7C3AED', fontSize: 9.5, fontWeight: '800' },
  heroTitle: { fontSize: 16, fontWeight: '900', color: '#211A35' },
  heroDesc: { fontSize: 12.5, color: '#475569', lineHeight: 18 },
  heroRewardStrip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#F8F7FC', borderRadius: 14, padding: 12 },
  rewardSubtext: { fontSize: 10, fontWeight: '800', color: '#716A80', letterSpacing: 0.5 },
  rewardBoldText: { fontSize: 16, fontWeight: '900', color: '#059669', marginTop: 2 },
  timeTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  timeTagText: { fontSize: 11.5, fontWeight: '600', color: '#716A80' },
  heroActionRow: { flexDirection: 'row', gap: 10 },
  startBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#7C3AED', paddingVertical: 12, borderRadius: 14 },
  startBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  proofBtn: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#F5F3FF', borderWidth: 1, borderColor: '#DDD6FE', paddingVertical: 12, borderRadius: 14 },
  proofBtnText: { color: '#7C3AED', fontSize: 13, fontWeight: '800' },
  cardSection: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 16, borderWidth: 1, borderColor: '#ECE8F3', gap: 12 },
  sectionTitle: { fontSize: 15, fontWeight: '900', color: '#211A35' },
  stepsList: { gap: 10 },
  stepRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  stepNum: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  stepNumText: { fontSize: 11, fontWeight: '800', color: '#475569' },
  stepDesc: { flex: 1, fontSize: 12.5, color: '#334155', lineHeight: 18 },
  termsList: { gap: 8 },
  termRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  termText: { flex: 1, fontSize: 12, color: '#475569', lineHeight: 17 },
  formContainer: { gap: 10 },
  inputLabel: { fontSize: 12, fontWeight: '700', color: '#334155', marginTop: 4 },
  textInput: { backgroundColor: '#F8F7FC', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 13, color: '#211A35' },
  textArea: { height: 70, textAlignVertical: 'top' },
  submitProofBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: '#7C3AED', paddingVertical: 12, borderRadius: 14, marginTop: 6 },
  submitProofBtnDisabled: { backgroundColor: '#CBD5E1' },
  submitProofBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  statusBox: { borderRadius: 14, padding: 14, alignItems: 'center', borderWidth: 1, gap: 6 },
  statusPending: { backgroundColor: '#FEFCE8', borderColor: '#FDE68A' },
  statusApproved: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  statusRejected: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  statusTitle: { fontSize: 14, fontWeight: '800', color: '#211A35', textAlign: 'center' },
  statusDesc: { fontSize: 12, color: '#475569', textAlign: 'center', lineHeight: 17 },
});
