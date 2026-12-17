import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  AppStateStatus,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { RouteProp, useRoute } from '@react-navigation/native';
import { AlertCircle, CheckCircle2, Clock, ExternalLink, Play } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useWalletStore } from '../../store/walletStore';
import { apiClient } from '../../services/api/client';
import { ScreenHeader } from '../../components/ui/ScreenHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { RewardBurst } from '../../components/ui/MotionPrimitives';
import { appAlert, sanitizeErrorMessage, showAppToast } from '../../utils/feedback';
import { THEME } from '../../constants/theme';

type RouteProps = RouteProp<RootStackParamList, 'VideoWatchTask'>;
type LifecycleState = 'LAUNCHED' | 'IN_BACKGROUND' | 'READY_TO_CLAIM' | 'INVALIDATED' | null;

const EARLY_RETURN_MESSAGE = 'Aap jaldi wapas aa gaye. Video dobara kholkar 60 seconds baad lautein.';

interface VideoSessionStatus {
  sessionId: string | null;
  attemptId?: string | null;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  lifecycleState?: LifecycleState;
  title: string;
  url: string;
  instructions: string[];
  canClaim: boolean;
  requiredSeconds: number;
  rewardPoints: number;
  message?: string;
}

export const VideoWatchTaskScreen: React.FC = () => {
  const route = useRoute<RouteProps>();
  const { taskId } = route.params;
  const { fetchSummary, fetchTransactions } = useWalletStore();

  const [loading, setLoading] = useState(true);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [sessionStatus, setSessionStatus] = useState<'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED'>('NOT_STARTED');
  const [lifecycleState, setLifecycleState] = useState<LifecycleState>(null);
  const [title, setTitle] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [instructions, setInstructions] = useState<string[]>([]);
  const [requiredSeconds, setRequiredSeconds] = useState(60);
  const [rewardPoints, setRewardPoints] = useState(20);
  const [launching, setLaunching] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sessionIdRef = useRef<string | null>(null);
  const attemptIdRef = useRef<string | null>(null);
  const sessionStatusRef = useRef<'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED'>('NOT_STARTED');
  const lifecycleStateRef = useRef<LifecycleState>(null);
  const appStateRef = useRef<AppStateStatus>((AppState.currentState as AppStateStatus) || 'active');
  const webHiddenRef = useRef<boolean>(false);

  const syncInFlightRef = useRef<Promise<void> | null>(null);
  const leaveInFlightRef = useRef<Promise<void> | null>(null);
  const returnInFlightRef = useRef<Promise<void> | null>(null);
  const startInFlightRef = useRef<boolean>(false);
  const claimInFlightRef = useRef<boolean>(false);

  const applyServerState = useCallback(
    (d: VideoSessionStatus, statusOverride?: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED') => {
      const nextStatus = statusOverride ?? d.status;
      const nextLifecycle: LifecycleState = d.lifecycleState ?? null;
      sessionIdRef.current = d.sessionId;
      attemptIdRef.current = d.attemptId ?? null;
      sessionStatusRef.current = nextStatus;
      lifecycleStateRef.current = nextLifecycle;

      setSessionId(d.sessionId);
      setAttemptId(d.attemptId ?? null);
      setSessionStatus(nextStatus);
      setLifecycleState(nextLifecycle);
      if (d.title) setTitle(d.title);
      if (d.url) setVideoUrl(d.url);
      if (Array.isArray(d.instructions)) setInstructions(d.instructions);
      setRequiredSeconds(d.requiredSeconds || 60);
      setRewardPoints(d.rewardPoints || 20);
    },
    []
  );

  const syncFromServer = useCallback(
    async (force = false) => {
      if (!force && sessionStatusRef.current === 'COMPLETED') return;
      if (syncInFlightRef.current) return syncInFlightRef.current;

      const task = (async () => {
        try {
          const res = await apiClient<{ success: boolean; data: VideoSessionStatus }>(
            `/videos/${taskId}/session/status`,
            { requiresAuth: true }
          );
          applyServerState(res.data);
          setErrorMsg(
            res.data.lifecycleState === 'INVALIDATED' ? EARLY_RETURN_MESSAGE : null
          );
        } catch (err: any) {
          setErrorMsg(sanitizeErrorMessage(err, 'Unable to load video task.'));
        } finally {
          setLoading(false);
          syncInFlightRef.current = null;
        }
      })();
      syncInFlightRef.current = task;
      return task;
    },
    [applyServerState, taskId]
  );

  useEffect(() => {
    sessionStatusRef.current = 'NOT_STARTED';
    lifecycleStateRef.current = null;
    setLoading(true);
    syncFromServer(true);
  }, [syncFromServer]);

  const notifyBackgroundLeave = useCallback(async () => {
    if (
      sessionStatusRef.current !== 'IN_PROGRESS' ||
      lifecycleStateRef.current !== 'LAUNCHED' ||
      !sessionIdRef.current ||
      !attemptIdRef.current
    ) {
      return;
    }
    if (leaveInFlightRef.current) return leaveInFlightRef.current;

    const sid = sessionIdRef.current;
    const aid = attemptIdRef.current;
    lifecycleStateRef.current = 'IN_BACKGROUND';
    setLifecycleState('IN_BACKGROUND');

    const task = (async () => {
      try {
        await apiClient(`/videos/${taskId}/session/leave`, {
          method: 'POST',
          requiresAuth: true,
          body: JSON.stringify({ sessionId: sid, attemptId: aid }),
        });
      } catch {
        // Server rejects claim if leave wasn't recorded
      } finally {
        leaveInFlightRef.current = null;
      }
    })();
    leaveInFlightRef.current = task;
    return task;
  }, [taskId]);

  const notifyForegroundReturn = useCallback(async () => {
    if (
      sessionStatusRef.current !== 'IN_PROGRESS' ||
      !sessionIdRef.current ||
      !attemptIdRef.current ||
      (lifecycleStateRef.current !== 'IN_BACKGROUND' && lifecycleStateRef.current !== 'LAUNCHED')
    ) {
      return;
    }
    if (returnInFlightRef.current) return returnInFlightRef.current;

    const sid = sessionIdRef.current;
    const aid = attemptIdRef.current;

    const task = (async () => {
      try {
        if (leaveInFlightRef.current) {
          await leaveInFlightRef.current;
        }
        const res = await apiClient<{ success: boolean; data: VideoSessionStatus }>(
          `/videos/${taskId}/session/return`,
          {
            method: 'POST',
            requiresAuth: true,
            body: JSON.stringify({ sessionId: sid, attemptId: aid }),
          }
        );
        const d = res.data;
        lifecycleStateRef.current = d.lifecycleState ?? null;
        setLifecycleState(d.lifecycleState ?? null);
        if (d.lifecycleState === 'INVALIDATED') {
          setErrorMsg(d.message || EARLY_RETURN_MESSAGE);
        } else if (d.lifecycleState === 'READY_TO_CLAIM') {
          setErrorMsg(null);
        }
      } catch (err: any) {
        setErrorMsg(sanitizeErrorMessage(err, 'Unable to verify return status.'));
      } finally {
        returnInFlightRef.current = null;
      }
    })();
    returnInFlightRef.current = task;
    return task;
  }, [taskId]);

  // Only true 'background' (native) or 'hidden' (web) starts/validates the background interval;
  // notification shade / 'inactive' / blur is intentionally ignored.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;

      if (nextState === 'background' && prevState !== 'background') {
        notifyBackgroundLeave();
      } else if (nextState === 'active' && prevState === 'background') {
        notifyForegroundReturn();
      }
    });

    const onVis = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        webHiddenRef.current = true;
        notifyBackgroundLeave();
      } else if (document.visibilityState === 'visible' && webHiddenRef.current) {
        webHiddenRef.current = false;
        notifyForegroundReturn();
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
  }, [notifyBackgroundLeave, notifyForegroundReturn]);

  const handleWatchVideo = async () => {
    if (startInFlightRef.current || launching || sessionStatusRef.current === 'COMPLETED') return;
    startInFlightRef.current = true;
    setLaunching(true);
    setErrorMsg(null);

    let startedSid: string | null = null;
    try {
      const startRes = await apiClient<{ success: boolean; data: VideoSessionStatus }>(
        `/videos/${taskId}/session/start`,
        { method: 'POST', requiresAuth: true }
      );
      const d = startRes.data;
      startedSid = d.sessionId;
      const targetUrl = (d.url || videoUrl || '').trim();
      if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
        throw new Error('Configured video URL is invalid or missing.');
      }

      // Commit attempt state BEFORE Linking.openURL so immediate background transition captures it
      applyServerState(d, 'IN_PROGRESS');

      // On Android 11+ (API 30+), Linking.canOpenURL("https://...") can return false
      // when package visibility <queries> is restricted (e.g. Expo Go). Attempt Linking.openURL directly.
      await Linking.openURL(targetUrl).catch(() => {
        throw new Error('Could not open video link. Please ensure YouTube or a web browser is installed.');
      });
    } catch (err: any) {
      if (startedSid) {
        await apiClient(`/videos/${taskId}/session/cancel`, {
          method: 'POST',
          requiresAuth: true,
          body: JSON.stringify({ sessionId: startedSid }),
        }).catch(() => {});
        sessionIdRef.current = null;
        attemptIdRef.current = null;
        sessionStatusRef.current = 'NOT_STARTED';
        lifecycleStateRef.current = null;
        setSessionId(null);
        setAttemptId(null);
        setSessionStatus('NOT_STARTED');
        setLifecycleState(null);
      }
      const msg = sanitizeErrorMessage(err, 'YouTube video open nahi ho paya.');
      setErrorMsg(msg);
      appAlert('Video Open Failed', msg, undefined, 'error');
    } finally {
      startInFlightRef.current = false;
      setLaunching(false);
    }
  };

  const handleClaim = async () => {
    if (
      !sessionId ||
      !attemptId ||
      claimInFlightRef.current ||
      claiming ||
      sessionStatusRef.current === 'COMPLETED'
    ) {
      return;
    }
    claimInFlightRef.current = true;
    setClaiming(true);
    setErrorMsg(null);
    try {
      await apiClient(`/videos/${taskId}/session/claim`, {
        method: 'POST',
        requiresAuth: true,
        body: JSON.stringify({ sessionId, attemptId }),
      });
      sessionStatusRef.current = 'COMPLETED';
      lifecycleStateRef.current = 'READY_TO_CLAIM';
      setSessionStatus('COMPLETED');
      setLifecycleState('READY_TO_CLAIM');
      showAppToast(`+${rewardPoints} Points credited!`, 'success');
      await Promise.all([fetchSummary(), fetchTransactions()]);
    } catch (err: any) {
      const msg = sanitizeErrorMessage(err, EARLY_RETURN_MESSAGE);
      setErrorMsg(msg);
      await syncFromServer(true);
    } finally {
      claimInFlightRef.current = false;
      setClaiming(false);
    }
  };

  const canClaimNow =
    sessionStatus === 'IN_PROGRESS' && lifecycleState === 'READY_TO_CLAIM';
  const showOpenAgain =
    sessionStatus === 'IN_PROGRESS' &&
    (lifecycleState === 'LAUNCHED' || lifecycleState === 'INVALIDATED' || lifecycleState === 'IN_BACKGROUND');

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={styles.container}>
      <ScreenHeader title="Watch Video" subtitle={title || 'External Video Task'} />

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={THEME.colors.primary} />
        </View>
      ) : errorMsg && !title ? (
        <View style={styles.centerBox}>
          <AlertCircle size={32} color={THEME.colors.danger} />
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <Card variant="elevated" style={styles.heroCard}>
            <View style={styles.heroIconWrap}>
              <Play size={26} color="#FFFFFF" fill="#FFFFFF" />
            </View>
            <Text style={styles.videoTitle}>{title}</Text>
            <Text style={styles.rewardSub}>Reward: +{rewardPoints} Points</Text>
            <Text style={styles.ruleText}>60 seconds ke baad wapas aakar claim karein</Text>

            {instructions.length > 0 && (
              <View style={styles.instructionsBox}>
                <Text style={styles.sectionHeading}>Task Instructions</Text>
                {instructions.map((step, i) => (
                  <Text key={i} style={styles.instructionItem}>
                    {i + 1}. {step}
                  </Text>
                ))}
              </View>
            )}

            <View style={{ width: '100%', marginTop: 12 }}>
              <Button
                title={showOpenAgain ? 'Open Video Again' : 'Watch Video on YouTube'}
                variant="primary"
                isLoading={launching}
                disabled={sessionStatus === 'COMPLETED'}
                rightIcon={<ExternalLink size={16} color="#FFFFFF" />}
                onPress={handleWatchVideo}
              />
            </View>
          </Card>

          <Card variant="default" style={styles.statusCard}>
            <View style={styles.progressRow}>
              <View style={styles.timerLeft}>
                <Clock size={15} color={THEME.colors.primary} />
                <Text style={styles.timerText}>
                  {sessionStatus === 'COMPLETED'
                    ? 'Task complete — Points credited'
                    : canClaimNow
                    ? '60 seconds complete — ab claim karein'
                    : lifecycleState === 'INVALIDATED'
                    ? EARLY_RETURN_MESSAGE
                    : sessionStatus === 'IN_PROGRESS'
                    ? `YouTube par kam se kam ${requiredSeconds} seconds ruk kar wapas aayein`
                    : 'Watch Video dabakar YouTube kholein'}
                </Text>
              </View>
              <Text style={styles.rewardTag}>+{rewardPoints} Points</Text>
            </View>

            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  { width: `${sessionStatus === 'COMPLETED' || canClaimNow ? 100 : 0}%` },
                ]}
              />
            </View>
          </Card>

          {errorMsg ? <Text style={styles.inlineErr}>{errorMsg}</Text> : null}

          {sessionStatus === 'COMPLETED' ? (
            <Card variant="emerald" style={styles.claimedCard}>
              <RewardBurst active />
              <CheckCircle2 size={20} color={THEME.colors.emerald} />
              <Text style={styles.claimedText}>+{rewardPoints} Points Credited</Text>
            </Card>
          ) : (
            <Button
              title={
                claiming
                  ? 'Verifying...'
                  : canClaimNow
                  ? `Claim +${rewardPoints} Points`
                  : lifecycleState === 'INVALIDATED'
                  ? 'Video Dobara Kholein'
                  : 'Pehle 60s YouTube Par Watch Karein'
              }
              variant={canClaimNow ? 'gold' : 'secondary'}
              isLoading={claiming}
              disabled={!canClaimNow || claiming}
              onPress={handleClaim}
            />
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: THEME.colors.background },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 },
  errorText: { fontSize: 14, fontWeight: '700', color: THEME.colors.danger, textAlign: 'center' },
  content: { padding: 16, gap: 14 },
  heroCard: { alignItems: 'center', gap: 6 },
  heroIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: THEME.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
    borderBottomWidth: 3,
    borderBottomColor: THEME.colors.primaryDark,
  },
  videoTitle: { fontSize: 17, fontWeight: '900', color: THEME.colors.textPrimary, textAlign: 'center' },
  rewardSub: { fontSize: 14, fontWeight: '800', color: THEME.colors.primary },
  ruleText: { fontSize: 13, fontWeight: '700', color: THEME.colors.textSecondary, textAlign: 'center' },
  instructionsBox: {
    width: '100%',
    backgroundColor: '#F5F3FF',
    borderRadius: 10,
    padding: 12,
    marginTop: 8,
    gap: 4,
  },
  sectionHeading: { fontSize: 14, fontWeight: '800', color: THEME.colors.textPrimary, marginBottom: 2 },
  instructionItem: { fontSize: 13, color: THEME.colors.textSecondary, lineHeight: 19 },
  statusCard: { gap: 10 },
  progressRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  timerLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6 },
  timerText: { flex: 1, fontSize: 13, fontWeight: '700', color: THEME.colors.textPrimary },
  rewardTag: { fontSize: 13, fontWeight: '800', color: THEME.colors.primary },
  progressTrack: { height: 7, backgroundColor: '#ECE8F3', borderRadius: 4, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: THEME.colors.primary },
  inlineErr: { fontSize: 12.5, fontWeight: '700', color: THEME.colors.danger, textAlign: 'center' },
  claimedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    position: 'relative',
    overflow: 'hidden',
  },
  claimedText: { fontSize: 15, fontWeight: '900', color: THEME.colors.emerald },
});
