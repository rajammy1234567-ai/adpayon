import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  AppStateStatus,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { WebView } from 'react-native-webview';
import { ArrowLeft, AlertCircle, CheckCircle2, RefreshCw } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useWalletStore } from '../../store/walletStore';
import { apiClient } from '../../services/api/client';
import { sanitizeErrorMessage, showAppToast } from '../../utils/feedback';

type RouteProps = RouteProp<RootStackParamList, 'ArticleReadTask'>;

const getMonotonicMs = (): number =>
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();

export const ArticleReadTaskScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProps>();
  const { taskId } = route.params;
  const { availablePoints, fetchSummary, fetchTransactions } = useWalletStore();

  const [loading, setLoading] = useState(true);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [source, setSource] = useState('');
  const [articleUrl, setArticleUrl] = useState('');
  const [requiredSeconds, setRequiredSeconds] = useState(30);
  const [remainingSeconds, setRemainingSeconds] = useState(30);
  const [rewardPoints, setRewardPoints] = useState(10);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [wasReset, setWasReset] = useState(false);
  const [isClaimed, setIsClaimed] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const sessionIdRef = useRef<string | null>(null);
  const attemptIdRef = useRef<string | null>(null);
  const isClaimedRef = useRef(false);
  const isLoadedRef = useRef(false);
  const isForegroundRef = useRef(true);
  const monotonicStartMsRef = useRef<number | null>(null);
  const appStateRef = useRef<AppStateStatus>((AppState.currentState as AppStateStatus) || 'active');
  const loadedNotifiedRef = useRef(false);
  const claimInFlightRef = useRef(false);

  const startFreshAttempt = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      setIsLoaded(false);
      setLoadFailed(false);
      setWasReset(false);
      isLoadedRef.current = false;
      loadedNotifiedRef.current = false;
      monotonicStartMsRef.current = null;

      const res = await apiClient<{ success: boolean; data: any }>(`/news/${taskId}/session/start`, {
        method: 'POST',
        requiresAuth: true,
      });
      const d = res.data;
      sessionIdRef.current = d.sessionId;
      attemptIdRef.current = d.attemptId;
      setSessionId(d.sessionId);
      setAttemptId(d.attemptId);
      setTitle(d.title);
      setSource(d.source);
      const safeUrl = typeof d.url === 'string' && /^https?:\/\//i.test(d.url.trim()) ? d.url.trim() : '';
      setArticleUrl(safeUrl);
      if (!safeUrl) {
        setLoadFailed(true);
      }
      const reqSec = d.requiredSeconds || 30;
      setRequiredSeconds(reqSec);
      setRemainingSeconds(reqSec);
      setRewardPoints(d.rewardPoints ?? 10);
      setReloadNonce((n) => n + 1);
    } catch (err: any) {
      if (err?.status === 409) {
        isClaimedRef.current = true;
        setIsClaimed(true);
        setRemainingSeconds(0);
      } else {
        setErrorMsg(sanitizeErrorMessage(err, 'Unable to start article session.'));
      }
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  const resetIncompleteAttempt = useCallback(
    async (reason: string) => {
      if (isClaimedRef.current || !sessionIdRef.current || !attemptIdRef.current) return;
      const sid = sessionIdRef.current;
      const aid = attemptIdRef.current;
      attemptIdRef.current = null;
      isLoadedRef.current = false;
      monotonicStartMsRef.current = null;
      setIsLoaded(false);
      setWasReset(true);
      setRemainingSeconds(requiredSeconds);
      await apiClient(`/news/${taskId}/session/reset`, {
        method: 'POST',
        requiresAuth: true,
        body: JSON.stringify({ sessionId: sid, attemptId: aid, reason }),
      }).catch(() => {});
    },
    [requiredSeconds, taskId]
  );

  useEffect(() => {
    startFreshAttempt();
    return () => {
      // Closing reader before claim resets incomplete attempt
      if (!isClaimedRef.current && sessionIdRef.current && attemptIdRef.current) {
        apiClient(`/news/${taskId}/session/reset`, {
          method: 'POST',
          requiresAuth: true,
          body: JSON.stringify({
            sessionId: sessionIdRef.current,
            attemptId: attemptIdRef.current,
            reason: 'READER_CLOSED',
          }),
        }).catch(() => {});
      }
    };
  }, [startFreshAttempt, taskId]);

  // Background / screen-lock resets incomplete attempt immediately
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      appStateRef.current = nextState;
      const active = nextState === 'active';
      isForegroundRef.current = active;
      if (!active && !isClaimedRef.current && attemptIdRef.current) {
        resetIncompleteAttempt('APP_BACKGROUNDED');
      }
    });
    const onVis = () => {
      if (typeof document !== 'undefined') {
        const visible = document.visibilityState === 'visible';
        isForegroundRef.current = visible;
        if (!visible && !isClaimedRef.current && attemptIdRef.current) {
          resetIncompleteAttempt('TAB_HIDDEN');
        }
      }
    };
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVis);
    }
    return () => {
      sub.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVis);
      }
    };
  }, [resetIncompleteAttempt]);

  const handleReaderLoaded = useCallback(async () => {
    if (
      loadFailed ||
      isClaimedRef.current ||
      !isForegroundRef.current ||
      !sessionIdRef.current ||
      !attemptIdRef.current ||
      loadedNotifiedRef.current
    ) {
      return;
    }
    loadedNotifiedRef.current = true;
    try {
      await apiClient(`/news/${taskId}/session/reader-loaded`, {
        method: 'POST',
        requiresAuth: true,
        body: JSON.stringify({
          sessionId: sessionIdRef.current,
          attemptId: attemptIdRef.current,
        }),
      });
      isLoadedRef.current = true;
      monotonicStartMsRef.current = getMonotonicMs();
      setIsLoaded(true);
      setWasReset(false);
    } catch {
      loadedNotifiedRef.current = false;
    }
  }, [loadFailed, taskId]);

  const handleReaderError = useCallback(() => {
    setLoadFailed(true);
    resetIncompleteAttempt('LOAD_FAILED');
  }, [resetIncompleteAttempt]);

  // Display-only local monotonic countdown (zero per-second API polling/writes)
  useEffect(() => {
    if (!isLoaded || loadFailed || wasReset || isClaimed || monotonicStartMsRef.current === null) {
      return;
    }
    const tick = setInterval(() => {
      if (monotonicStartMsRef.current === null || !isForegroundRef.current) return;
      const elapsed = Math.floor((getMonotonicMs() - monotonicStartMsRef.current) / 1000);
      const nextRem = Math.max(0, requiredSeconds - elapsed);
      setRemainingSeconds(nextRem);
    }, 1000);
    return () => clearInterval(tick);
  }, [isClaimed, isLoaded, loadFailed, requiredSeconds, wasReset]);

  const handleClaim = async () => {
    if (
      !sessionId ||
      !attemptId ||
      claimInFlightRef.current ||
      claiming ||
      isClaimed ||
      remainingSeconds > 0 ||
      !isLoaded ||
      loadFailed ||
      wasReset
    ) {
      return;
    }
    claimInFlightRef.current = true;
    setClaiming(true);
    setErrorMsg(null);
    try {
      await apiClient(`/news/${taskId}/session/claim`, {
        method: 'POST',
        requiresAuth: true,
        body: JSON.stringify({ sessionId, attemptId }),
      });
      isClaimedRef.current = true;
      setIsClaimed(true);
      showAppToast(`+${rewardPoints} Points credited!`, 'success');
      await Promise.all([fetchSummary(), fetchTransactions()]);
    } catch (err: any) {
      setErrorMsg(sanitizeErrorMessage(err, 'Unable to verify 30-second reading interval.'));
    } finally {
      claimInFlightRef.current = false;
      setClaiming(false);
    }
  };

  const elapsedDisplay = Math.max(0, requiredSeconds - remainingSeconds);
  const progressPercent = isClaimed
    ? 100
    : isLoaded && !wasReset && !loadFailed
    ? Math.min(100, Math.round((elapsedDisplay / Math.max(1, requiredSeconds)) * 100))
    : 0;
  const canClaimNow =
    !isClaimed && isLoaded && !loadFailed && !wasReset && remainingSeconds === 0;

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity activeOpacity={0.75} onPress={() => navigation.goBack()} style={styles.backButton}>
            <ArrowLeft size={20} color="#211A35" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle} numberOfLines={1}>Read News</Text>
            <Text style={styles.headerSubtitle} numberOfLines={1}>{source || 'Publisher Article'}</Text>
          </View>
        </View>
        <View style={styles.coinChip}>
          <View style={styles.coinIconBadge}><Text style={styles.coinIconText}>A</Text></View>
          <Text style={styles.coinAmount}>{availablePoints.toLocaleString()}</Text>
        </View>
      </View>

      {loading ? (
        <View style={styles.centerBox}><ActivityIndicator size="large" color="#7C3AED" /></View>
      ) : errorMsg && !sessionId && !isClaimed ? (
        <View style={styles.centerBox}>
          <AlertCircle size={32} color="#EF4444" />
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
      ) : (
        <View style={styles.content}>
          <View style={styles.headlineCard}>
            <Text style={styles.headline} numberOfLines={2}>{title}</Text>
            <View style={styles.progressRow}>
              <Text style={styles.timerText}>
                {isClaimed
                  ? 'Reward credited'
                  : wasReset
                  ? 'Session reset — dobara article load karein'
                  : !isLoaded
                  ? 'Article load hone ka wait karein...'
                  : remainingSeconds > 0
                  ? `Reading time: ${elapsedDisplay}s / ${requiredSeconds}s`
                  : '30 seconds complete — ab claim karein'}
              </Text>
              <Text style={styles.rewardTag}>+{rewardPoints} Points</Text>
            </View>
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${progressPercent}%` }]} />
            </View>
          </View>

          {errorMsg ? <Text style={styles.inlineErr}>{errorMsg}</Text> : null}

          <View style={styles.readerBox}>
            {loadFailed || wasReset ? (
              <View style={styles.readerFallback}>
                <AlertCircle size={28} color="#EF4444" />
                <Text style={styles.fallbackTitle}>
                  {wasReset
                    ? 'Reader background/close hone par attempt reset ho gaya'
                    : 'Publisher page in-app reader mein load nahi ho saka'}
                </Text>
                <Text style={styles.fallbackSub}>
                  30 seconds continuous foreground reading ke liye article dobara load karein.
                </Text>
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={startFreshAttempt}
                  style={styles.reloadBtn}
                >
                  <RefreshCw size={15} color="#FFFFFF" />
                  <Text style={styles.reloadBtnText}>Reload Article</Text>
                </TouchableOpacity>
              </View>
            ) : Platform.OS === 'web' && articleUrl ? (
              <iframe
                key={reloadNonce}
                src={articleUrl}
                title={title}
                sandbox="allow-scripts allow-same-origin allow-popups"
                style={{ width: '100%', height: '100%', border: 'none', backgroundColor: '#FFFFFF' } as any}
                onLoad={handleReaderLoaded}
                onError={handleReaderError}
              />
            ) : articleUrl ? (
              <WebView
                key={reloadNonce}
                source={{ uri: articleUrl }}
                sharedCookiesEnabled={false}
                thirdPartyCookiesEnabled={false}
                onLoad={handleReaderLoaded}
                onError={handleReaderError}
                onHttpError={(e) => {
                  if (e.nativeEvent.statusCode >= 400) handleReaderError();
                }}
                startInLoadingState
                renderLoading={() => (
                  <View style={styles.centerBox}>
                    <ActivityIndicator size="small" color="#7C3AED" />
                  </View>
                )}
              />
            ) : null}
          </View>

          {isClaimed ? (
            <View style={styles.claimedBtn}>
              <CheckCircle2 size={18} color="#16A34A" />
              <Text style={styles.claimedText}>+{rewardPoints} Points Credited</Text>
            </View>
          ) : (
            <TouchableOpacity
              activeOpacity={0.88}
              disabled={!canClaimNow || claiming}
              onPress={handleClaim}
              style={[styles.claimBtn, (!canClaimNow || claiming) && styles.claimBtnDisabled]}
            >
              <Text style={styles.claimBtnText}>
                {claiming
                  ? 'Verifying...'
                  : wasReset
                  ? 'Article Dobara Load Karein'
                  : !isLoaded
                  ? 'Article Load Ho Raha Hai...'
                  : remainingSeconds > 0
                  ? `${remainingSeconds}s baaki hai`
                  : `Claim +${rewardPoints} Points`}
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F7FC' },
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#FFFFFF',
    borderBottomWidth: 1, borderBottomColor: '#ECE8F3', gap: 10,
  },
  headerLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  backButton: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#F3EFFD', alignItems: 'center', justifyContent: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#211A35' },
  headerSubtitle: { fontSize: 12, color: '#716A80', fontWeight: '500' },
  coinChip: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#FEF9C3', borderWidth: 1, borderColor: '#FDE047', borderRadius: 20, paddingVertical: 5, paddingHorizontal: 10, gap: 6 },
  coinIconBadge: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#FACC15', alignItems: 'center', justifyContent: 'center' },
  coinIconText: { color: '#211A35', fontSize: 11, fontWeight: '900' },
  coinAmount: { fontSize: 14, fontWeight: '800', color: '#211A35' },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  errorText: { fontSize: 14, fontWeight: '700', color: '#EF4444', textAlign: 'center' },
  content: { flex: 1, padding: 16, gap: 12 },
  headlineCard: { backgroundColor: '#FFFFFF', borderRadius: 18, padding: 14, borderWidth: 1, borderColor: '#ECE8F3', gap: 8 },
  headline: { fontSize: 15, fontWeight: '800', color: '#211A35' },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  timerText: { fontSize: 12.5, fontWeight: '700', color: '#716A80' },
  rewardTag: { fontSize: 12.5, fontWeight: '800', color: '#7C3AED' },
  progressTrack: { height: 6, backgroundColor: '#ECE8F3', borderRadius: 3, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: '#7C3AED' },
  inlineErr: { fontSize: 12.5, fontWeight: '700', color: '#EF4444', textAlign: 'center' },
  readerBox: { flex: 1, borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: '#ECE8F3', backgroundColor: '#FFFFFF' },
  readerFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  fallbackTitle: { fontSize: 15, fontWeight: '800', color: '#211A35', textAlign: 'center' },
  fallbackSub: { fontSize: 12.5, color: '#716A80', textAlign: 'center' },
  reloadBtn: {
    marginTop: 4, flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: '#7C3AED', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 12,
  },
  reloadBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
  claimBtn: { height: 48, borderRadius: 14, backgroundColor: '#7C3AED', alignItems: 'center', justifyContent: 'center' },
  claimBtnDisabled: { backgroundColor: '#CBD5E1' },
  claimBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  claimedBtn: { height: 48, borderRadius: 14, backgroundColor: '#F0FDF4', borderWidth: 1, borderColor: '#BBF7D0', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  claimedText: { color: '#16A34A', fontSize: 15, fontWeight: '800' },
});
