import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ArrowLeft, RotateCcw, Sparkles, Trophy, CheckCircle2 } from 'lucide-react-native';
import { RootStackParamList } from '../../navigation/types';
import { useWalletStore } from '../../store/walletStore';
import { useBottomTabSpacing } from '../../hooks/useBottomTabSpacing';
import { useAds } from '../../components/ads/AdProvider';
import { AdaptiveBannerAd } from '../../components/ads/AdaptiveBannerAd';
import { NativeFeedAd } from '../../components/ads/NativeFeedAd';
import {
  completeGameZoneApi,
  fetchPlayEarnActivitiesApi,
  startGameZoneApi,
} from '../../services/api/playEarn.api';
import { BubbleShooterGame } from '../../components/games/BubbleShooterGame';
import { Game2048 } from '../../components/games/Game2048';
import { MemoryMatchGame } from '../../components/games/MemoryMatchGame';
import { WordPuzzleGame } from '../../components/games/WordPuzzleGame';
import { QuizChallengeGame } from '../../components/games/QuizChallengeGame';
import { TicTacToeGame } from '../../components/games/TicTacToeGame';
import { MathChallengeGame } from '../../components/games/MathChallengeGame';
import { SnakeGame } from '../../components/games/SnakeGame';
import { ReactionTestGame } from '../../components/games/ReactionTestGame';
import { SlidingPuzzleGame } from '../../components/games/SlidingPuzzleGame';
import { ColorMatchGame } from '../../components/games/ColorMatchGame';

type GameId =
  | 'QUIZ_CHALLENGE'
  | 'MEMORY'
  | '2048'
  | 'TIC_TAC_TOE'
  | 'MATH_CHALLENGE'
  | 'WORD'
  | 'SNAKE'
  | 'REACTION_TEST'
  | 'SLIDING_PUZZLE'
  | 'COLOR_MATCH'
  | 'BUBBLE';

const GAMES: { id: GameId; name: string; category: string; color: string; badge?: string }[] = [
  { id: 'QUIZ_CHALLENGE', name: 'Quiz Challenge', category: 'Trivia', color: '#8B5CF6', badge: 'NEW' },
  { id: 'MEMORY', name: 'Memory Match', category: 'Mind', color: '#10B981' },
  { id: '2048', name: '2048', category: 'Puzzle', color: '#6366F1' },
  { id: 'TIC_TAC_TOE', name: 'Tic Tac Toe', category: 'Strategy', color: '#EC4899' },
  { id: 'MATH_CHALLENGE', name: 'Math Challenge', category: 'Logic', color: '#3B82F6' },
  { id: 'WORD', name: 'Word Puzzle', category: 'Word', color: '#F59E0B' },
  { id: 'SNAKE', name: 'Snake', category: 'Arcade', color: '#10B981' },
  { id: 'REACTION_TEST', name: 'Reaction Test', category: 'Reflex', color: '#EF4444' },
  { id: 'SLIDING_PUZZLE', name: 'Sliding Puzzle', category: 'Puzzle', color: '#7C3AED' },
  { id: 'COLOR_MATCH', name: 'Color Match', category: 'Focus', color: '#0EA5E9' },
];

export const GameZoneScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const bottomSpacing = useBottomTabSpacing() + 24;
  const { config, isNativeSdkReady, interstitial } = useAds();
  const { availablePoints, fetchSummary, fetchTransactions } = useWalletStore();

  const [activeGame, setActiveGame] = useState<GameId>('QUIZ_CHALLENGE');
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [dailyLimit, setDailyLimit] = useState(5);
  const [remainingAttempts, setRemainingAttempts] = useState(5);
  const [minPoints, setMinPoints] = useState(5);
  const [maxPoints, setMaxPoints] = useState(50);
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [score, setScore] = useState(0);
  const [resetSignal, setResetSignal] = useState(0);
  const [claimed, setClaimed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [scrollLock, setScrollLock] = useState(false);
  const [wonPoints, setWonPoints] = useState(0);
  const [showVictoryModal, setShowVictoryModal] = useState(false);
  const startTimeRef = useRef<number>(Date.now());

  const previewPoints = (s: number) => {
    if (s >= 1500) return Math.min(maxPoints, Math.max(minPoints, 35));
    if (s >= 800) return Math.min(maxPoints, Math.max(minPoints, 15));
    if (s >= 300) return Math.min(maxPoints, minPoints);
    return 0;
  };

  const initSession = useCallback(async (gameId: GameId) => {
    try {
      setLoading(true);
      setErrorMsg(null);
      setClaimed(false);
      setScore(0);

      const activities = await fetchPlayEarnActivitiesApi();
      const gz = activities.find((a) => a.activityType === 'GAME_ZONE');
      if (gz) {
        setDailyLimit(gz.dailyLimit);
        setRemainingAttempts(gz.attemptsRemainingToday);
        setMinPoints(gz.minPoints);
        setMaxPoints(gz.maxPoints);
        setEnabled(gz.enabled);
        if (!gz.enabled || gz.attemptsRemainingToday <= 0) {
          setAttemptId(null);
          setLoading(false);
          return;
        }
      }

      const session = await startGameZoneApi(gameId);
      setAttemptId(session.attemptId);
      setDailyLimit(session.dailyLimit);
      setRemainingAttempts(session.remainingAttempts);
      setMinPoints(session.minPoints);
      setMaxPoints(session.maxPoints);
      startTimeRef.current = Date.now();
      setResetSignal((n) => n + 1);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Game session start nahi ho paya.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    initSession(activeGame);
    fetchSummary();
  }, [activeGame, initSession, fetchSummary]);

  const submitScore = useCallback(
    async (finalScore: number) => {
      if (!attemptId || claimed || submitting) return;
      setSubmitting(true);
      setErrorMsg(null);
      try {
        const durationSeconds = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
        const res = await completeGameZoneApi({
          attemptId,
          gameId: activeGame,
          score: finalScore,
          durationSeconds,
        });
        setClaimed(true);
        setWonPoints(res.pointsAwarded);
        setRemainingAttempts(res.remainingAttempts);
        setShowVictoryModal(true);
        await Promise.all([fetchSummary(), fetchTransactions()]);
        interstitial
          .showAtNaturalBreak(config, isNativeSdkReady, Date.now(), 'gameCompletionInterstitial')
          .catch(() => {});
      } catch (e: any) {
        setErrorMsg(e?.message || 'Reward claim nahi ho paya.');
      } finally {
        setSubmitting(false);
      }
    },
    [attemptId, claimed, submitting, activeGame, fetchSummary, fetchTransactions]
  );

  const handleGameEnd = useCallback(
    (finalScore: number) => {
      if (finalScore >= 300 && !claimed) {
        submitScore(finalScore);
      }
    },
    [claimed, submitScore]
  );

  const earnedPreview = previewPoints(score);

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => navigation.goBack()}
            style={styles.backButton}
          >
            <ArrowLeft size={20} color="#211A35" />
          </TouchableOpacity>
          <View>
            <Text style={styles.headerTitle}>Game Zone</Text>
            <Text style={styles.headerSubtitle}>
              आज {remainingAttempts} / {dailyLimit} games बाकी • Points जीतें
            </Text>
          </View>
        </View>

        <View style={styles.coinChip}>
          <View style={styles.coinIconBadge}>
            <Text style={styles.coinIconText}>A</Text>
          </View>
          <Text style={styles.coinAmount}>{availablePoints.toLocaleString()}</Text>
        </View>
      </View>

      <ScrollView
        scrollEnabled={!scrollLock}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomSpacing }]}
        showsVerticalScrollIndicator={false}
      >
        {/* Game Selector Tabs */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsRow}>
          {GAMES.map((g) => {
            const isSelected = activeGame === g.id;
            return (
              <TouchableOpacity
                key={g.id}
                activeOpacity={0.8}
                onPress={() => setActiveGame(g.id)}
                style={[
                  styles.gameTab,
                  isSelected && { borderColor: g.color, backgroundColor: '#FFFFFF' },
                ]}
              >
                {g.badge && (
                  <View style={styles.tabBadge}>
                    <Text style={styles.tabBadgeText}>{g.badge}</Text>
                  </View>
                )}
                <Text style={[styles.gameTabName, isSelected && { color: g.color, fontWeight: '800' }]}>
                  {g.name}
                </Text>
                <Text style={styles.gameTabLimit}>Up to {maxPoints} Points</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {errorMsg && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        )}
        <AdaptiveBannerAd screenName="GameZone" placement="gamesBanner" />
        <NativeFeedAd screenName="GameZone" placement="gamesNative" />

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator size="large" color="#7C3AED" />
            <Text style={styles.loadingText}>Game तैयार हो रहा है...</Text>
          </View>
        ) : !enabled ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Game Zone अभी बंद है</Text>
            <Text style={styles.emptySub}>Admin द्वारा यह activity temporarily paused है।</Text>
          </View>
        ) : !attemptId && remainingAttempts <= 0 ? (
          <View style={styles.emptyCard}>
            <CheckCircle2 size={36} color="#10B981" />
            <Text style={styles.emptyTitle}>आज की Game Limit पूरी हुई!</Text>
            <Text style={styles.emptySub}>
              आपने आज के {dailyLimit}/{dailyLimit} games खेल लिए हैं। कल फिर आएं!
            </Text>
          </View>
        ) : (
          <View style={styles.gameBoardCard}>
            {/* Milestone Bar */}
            <View style={styles.milestoneBar}>
              <View style={[styles.milestoneItem, score >= 300 && styles.milestoneActive]}>
                <Text style={styles.milestoneText}>300 → {minPoints} Pts</Text>
              </View>
              <View style={[styles.milestoneItem, score >= 800 && styles.milestoneActive]}>
                <Text style={styles.milestoneText}>800 → {Math.min(maxPoints, 15)} Pts</Text>
              </View>
              <View style={[styles.milestoneItem, score >= 1500 && styles.milestoneActive]}>
                <Text style={styles.milestoneText}>1500 → {Math.min(maxPoints, 35)} Pts</Text>
              </View>
            </View>

            {/* Score & Reward Row */}
            <View style={styles.scoreboardRow}>
              <View>
                <Text style={styles.scoreLabel}>Current Score</Text>
                <Text style={styles.scoreValue}>{score}</Text>
              </View>
              <View style={styles.earnedBadge}>
                <Sparkles size={15} color="#7C3AED" />
                <Text style={styles.earnedText}>+{earnedPreview} Points</Text>
              </View>
            </View>

            {/* Active Playable Game */}
            {activeGame === 'BUBBLE' && (
              <BubbleShooterGame
                disabled={claimed || submitting}
                resetSignal={resetSignal}
                onScoreChange={setScore}
                onGameEnd={handleGameEnd}
                onAimingChange={setScrollLock}
              />
            )}
            {activeGame === '2048' && (
              <Game2048
                disabled={claimed || submitting}
                resetSignal={resetSignal}
                onScoreChange={setScore}
                onGameEnd={handleGameEnd}
                onSwipeActiveChange={setScrollLock}
              />
            )}
            {activeGame === 'MEMORY' && (
              <MemoryMatchGame
                disabled={claimed || submitting}
                resetSignal={resetSignal}
                onScoreChange={setScore}
                onGameEnd={handleGameEnd}
              />
            )}
            {activeGame === 'WORD' && (
              <WordPuzzleGame
                disabled={claimed || submitting}
                resetSignal={resetSignal}
                onScoreChange={setScore}
                onGameEnd={handleGameEnd}
              />
            )}
            {activeGame === 'QUIZ_CHALLENGE' && (
              <QuizChallengeGame
                resetSignal={resetSignal}
                onScoreChange={setScore}
                onGameComplete={(finalScore) => handleGameEnd(finalScore)}
              />
            )}
            {activeGame === 'TIC_TAC_TOE' && (
              <TicTacToeGame
                resetSignal={resetSignal}
                onScoreChange={setScore}
                onGameComplete={(finalScore) => handleGameEnd(finalScore)}
              />
            )}
            {activeGame === 'MATH_CHALLENGE' && (
              <MathChallengeGame
                resetSignal={resetSignal}
                onScoreChange={setScore}
                onGameComplete={(finalScore) => handleGameEnd(finalScore)}
              />
            )}
            {activeGame === 'SNAKE' && (
              <SnakeGame
                resetSignal={resetSignal}
                onScoreChange={setScore}
                onGameComplete={(finalScore) => handleGameEnd(finalScore)}
              />
            )}
            {activeGame === 'REACTION_TEST' && (
              <ReactionTestGame
                resetSignal={resetSignal}
                onScoreChange={setScore}
                onGameComplete={(finalScore) => handleGameEnd(finalScore)}
              />
            )}
            {activeGame === 'SLIDING_PUZZLE' && (
              <SlidingPuzzleGame
                resetSignal={resetSignal}
                onScoreChange={setScore}
                onGameComplete={(finalScore) => handleGameEnd(finalScore)}
              />
            )}
            {activeGame === 'COLOR_MATCH' && (
              <ColorMatchGame
                resetSignal={resetSignal}
                onScoreChange={setScore}
                onGameComplete={(finalScore) => handleGameEnd(finalScore)}
              />
            )}

            {/* Bottom Controls */}
            <View style={styles.controlsRow}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => {
                  if (claimed) initSession(activeGame);
                  else {
                    setScore(0);
                    setResetSignal((n) => n + 1);
                  }
                }}
                style={styles.restartBtn}
              >
                <RotateCcw size={16} color="#716A80" />
                <Text style={styles.restartText}>{claimed ? 'Next Game' : 'Restart'}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.88}
                onPress={() => submitScore(score)}
                disabled={claimed || submitting || earnedPreview === 0}
                style={[
                  styles.claimGameBtn,
                  (claimed || submitting || earnedPreview === 0) && styles.claimGameBtnDisabled,
                ]}
              >
                <Text style={styles.claimGameBtnText}>
                  {submitting
                    ? 'Claiming...'
                    : claimed
                    ? `✓ +${wonPoints} Points Claimed`
                    : `Finish & Claim +${earnedPreview} Points`}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>

      {/* Victory Modal */}
      <Modal visible={showVictoryModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.trophyCircle}>
              <Trophy size={46} color="#FACC15" />
            </View>
            <Text style={styles.modalTitle}>शानदार खेल Champion!</Text>
            <Text style={styles.modalSubtitle}>
              आपने {score} score बनाया और {wonPoints} Points जीते!
            </Text>

            <View style={styles.modalRewardBadge}>
              <Text style={styles.modalRewardText}>+{wonPoints} Points Credited</Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => setShowVictoryModal(false)}
              style={styles.modalDoneBtn}
            >
              <Text style={styles.modalDoneBtnText}>आगे बढ़ें</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8F7FC' },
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
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: { fontSize: 18, fontWeight: '900', color: '#211A35' },
  headerSubtitle: { fontSize: 11.5, color: '#716A80', fontWeight: '500', marginTop: 1 },
  coinChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEFCE8',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 20,
    paddingVertical: 4,
    paddingHorizontal: 8,
    gap: 6,
  },
  coinIconBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FACC15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinIconText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  coinAmount: { fontSize: 14, fontWeight: '800', color: '#211A35' },
  scrollContent: { paddingTop: 12 },
  tabsRow: { paddingHorizontal: 16, gap: 10, paddingBottom: 10 },
  gameTab: {
    backgroundColor: '#F1F5F9',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderWidth: 1.5,
    borderColor: 'transparent',
    minWidth: 126,
  },
  tabBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    marginBottom: 4,
  },
  tabBadgeText: { fontSize: 9, fontWeight: '800', color: '#6366F1' },
  gameTabName: { fontSize: 13.5, fontWeight: '700', color: '#334155' },
  gameTabLimit: { fontSize: 11, color: '#716A80', marginTop: 2, fontWeight: '600' },
  errorBanner: {
    marginHorizontal: 16,
    marginBottom: 10,
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  errorText: { color: '#B91C1C', fontSize: 12.5, fontWeight: '600', textAlign: 'center' },
  loadingCard: {
    margin: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 40,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: { color: '#716A80', fontSize: 13, fontWeight: '600' },
  emptyCard: {
    margin: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderColor: '#ECE8F3',
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: '#211A35' },
  emptySub: { fontSize: 13, color: '#716A80', textAlign: 'center' },
  gameBoardCard: {
    marginHorizontal: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 14,
    borderWidth: 1,
    borderColor: '#ECE8F3',
  },
  milestoneBar: { flexDirection: 'row', gap: 6, marginBottom: 12 },
  milestoneItem: {
    flex: 1,
    backgroundColor: '#F8F7FC',
    borderRadius: 10,
    paddingVertical: 6,
    paddingHorizontal: 4,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ECE8F3',
  },
  milestoneActive: { backgroundColor: '#EDE9FE', borderColor: '#7C3AED' },
  milestoneText: { fontSize: 10.5, fontWeight: '800', color: '#475569' },
  scoreboardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  scoreLabel: { fontSize: 11, color: '#716A80', fontWeight: '600' },
  scoreValue: { fontSize: 22, fontWeight: '900', color: '#211A35' },
  earnedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
  },
  earnedText: { fontSize: 13, fontWeight: '800', color: '#5B21B6' },
  controlsRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  restartBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
  },
  restartText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  claimGameBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  claimGameBtnDisabled: { backgroundColor: '#CBD5E1' },
  claimGameBtnText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '800' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
  },
  trophyCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#FEFCE8',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  modalTitle: { fontSize: 20, fontWeight: '900', color: '#211A35' },
  modalSubtitle: { fontSize: 13, color: '#716A80', textAlign: 'center', marginTop: 6 },
  modalRewardBadge: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 14,
    marginVertical: 16,
  },
  modalRewardText: { fontSize: 18, fontWeight: '900', color: '#7C3AED' },
  modalDoneBtn: {
    width: '100%',
    height: 48,
    backgroundColor: '#7C3AED',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalDoneBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
