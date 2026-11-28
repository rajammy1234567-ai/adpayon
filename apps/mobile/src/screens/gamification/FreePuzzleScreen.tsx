import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Dimensions,
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Eye,
  Footprints,
  RotateCcw,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { RootStackParamList } from '../../navigation/types';
import { useWalletStore } from '../../store/walletStore';
import {
  fetchPlayEarnActivitiesApi,
  startPuzzleApi,
  validatePuzzleApi,
} from '../../services/api/playEarn.api';
import { RewardBurst } from '../../components/ui/MotionPrimitives';

const SOLVED_BOARD = [1, 2, 3, 4, 5, 6, 7, 8, 0];
const SCREEN_W = Dimensions.get('window').width;
const BOARD_INNER = Math.min(312, Math.max(264, SCREEN_W - 56));
const GAP = 4;
const TILE_SIZE = Math.floor((BOARD_INNER - GAP * 2) / 3);
const CELL_STEP = TILE_SIZE + GAP;

const ScenicArtwork: React.FC<{ size: number }> = ({ size }) => (
  <Svg width={size} height={size} viewBox="0 0 300 300">
    <Defs>
      <LinearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor="#4F46E5" />
        <Stop offset="0.55" stopColor="#EC4899" />
        <Stop offset="1" stopColor="#FACC15" />
      </LinearGradient>
      <LinearGradient id="lake" x1="0" y1="0" x2="0" y2="1">
        <Stop offset="0" stopColor="#0EA5E9" />
        <Stop offset="1" stopColor="#1E3A8A" />
      </LinearGradient>
    </Defs>
    {/* Sky */}
    <Rect x="0" y="0" width="300" height="210" fill="url(#sky)" />
    {/* Sun */}
    <Circle cx="220" cy="74" r="34" fill="#FDE047" />
    <Circle cx="220" cy="74" r="44" fill="#FDE047" opacity={0.28} />
    {/* Clouds */}
    <Circle cx="64" cy="58" r="18" fill="#FFFFFF" opacity={0.85} />
    <Circle cx="84" cy="54" r="22" fill="#FFFFFF" opacity={0.9} />
    <Circle cx="106" cy="60" r="16" fill="#FFFFFF" opacity={0.85} />
    {/* Back Mountains */}
    <Path d="M 0 200 L 75 110 L 160 200 Z" fill="#5B21B6" />
    <Path d="M 110 200 L 200 96 L 300 200 Z" fill="#4C1D95" />
    {/* Snow caps */}
    <Path d="M 75 110 L 58 130 L 72 126 L 88 134 Z" fill="#F8F7FC" />
    <Path d="M 200 96 L 180 120 L 198 114 L 216 122 Z" fill="#F8F7FC" />
    {/* Lake */}
    <Rect x="0" y="198" width="300" height="102" fill="url(#lake)" />
    {/* Sun reflection */}
    <Rect x="200" y="212" width="40" height="6" rx="3" fill="#FDE047" opacity={0.7} />
    <Rect x="208" y="226" width="28" height="5" rx="2.5" fill="#FDE047" opacity={0.55} />
    {/* Sailboat */}
    <Path d="M 92 228 L 154 228 L 142 246 L 104 246 Z" fill="#F97316" />
    <Path d="M 122 178 L 122 226 L 150 226 Z" fill="#FFFFFF" />
    <Path d="M 119 188 L 119 226 L 98 226 Z" fill="#FEF3C7" />
    {/* Foreground Trees */}
    <Path d="M 14 295 L 34 238 L 54 295 Z" fill="#065F46" />
    <Path d="M 248 295 L 270 232 L 292 295 Z" fill="#047857" />
  </Svg>
);

export const FreePuzzleScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { availablePoints, fetchSummary, fetchTransactions } = useWalletStore();

  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [initialBoard, setInitialBoard] = useState<number[]>([1, 2, 3, 4, 5, 6, 0, 7, 8]);
  const [tiles, setTiles] = useState<number[]>([1, 2, 3, 4, 5, 6, 0, 7, 8]);
  const [rewardPoints, setRewardPoints] = useState(25);
  const [remainingAttempts, setRemainingAttempts] = useState(2);
  const [dailyLimit, setDailyLimit] = useState(2);
  const [enabled, setEnabled] = useState(true);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [isSolved, setIsSolved] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [showRewardModal, setShowRewardModal] = useState(false);
  const [wonPoints, setWonPoints] = useState(0);
  const [submitting, setSubmitting] = useState(false);

  const timerRef = useRef<any>(null);
  const tileAnims = useRef<Record<number, Animated.ValueXY>>(
    Object.fromEntries(
      [1, 2, 3, 4, 5, 6, 7, 8].map((n) => [n, new Animated.ValueXY({ x: 0, y: 0 })])
    )
  ).current;

  const syncAnimPositions = useCallback(
    (board: number[], animate: boolean) => {
      board.forEach((tileNum, idx) => {
        if (tileNum === 0) return;
        const row = Math.floor(idx / 3);
        const col = idx % 3;
        const target = { x: col * CELL_STEP, y: row * CELL_STEP };
        if (animate) {
          Animated.timing(tileAnims[tileNum], {
            toValue: target,
            duration: 130,
            useNativeDriver: false,
          }).start();
        } else {
          tileAnims[tileNum].setValue(target);
        }
      });
    },
    [tileAnims]
  );

  const loadSession = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const activities = await fetchPlayEarnActivitiesApi();
      const puzzleCfg = activities.find((a) => a.activityType === 'NUMBER_PUZZLE');
      if (puzzleCfg) {
        setDailyLimit(puzzleCfg.dailyLimit);
        setRemainingAttempts(puzzleCfg.attemptsRemainingToday);
        setEnabled(puzzleCfg.enabled);
        if (!puzzleCfg.enabled || puzzleCfg.attemptsRemainingToday <= 0) {
          setAttemptId(null);
          setLoading(false);
          return;
        }
      }

      const session = await startPuzzleApi();
      setAttemptId(session.attemptId);
      setInitialBoard(session.initialBoard);
      setTiles(session.initialBoard);
      setRewardPoints(session.rewardPoints);
      setRemainingAttempts(session.remainingAttempts);
      setMoves(0);
      setSeconds(0);
      setIsSolved(false);
      syncAnimPositions(session.initialBoard, false);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Puzzle load nahi ho paya.');
    } finally {
      setLoading(false);
    }
  }, [syncAnimPositions]);

  useEffect(() => {
    loadSession();
    fetchSummary();
  }, [loadSession, fetchSummary]);

  useEffect(() => {
    if (!loading && attemptId && !isSolved) {
      timerRef.current = setInterval(() => {
        setSeconds((prev) => prev + 1);
      }, 1000);
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [loading, attemptId, isSolved]);

  const formatTime = (totalSec: number) => {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleTilePress = async (tileNum: number) => {
    if (isSolved || submitting || !attemptId) return;
    const index = tiles.indexOf(tileNum);
    const emptyIndex = tiles.indexOf(0);
    if (index === -1 || emptyIndex === -1) return;

    const row = Math.floor(index / 3);
    const col = index % 3;
    const emptyRow = Math.floor(emptyIndex / 3);
    const emptyCol = emptyIndex % 3;

    const isAdjacent =
      (Math.abs(row - emptyRow) === 1 && col === emptyCol) ||
      (Math.abs(col - emptyCol) === 1 && row === emptyRow);

    if (!isAdjacent) return;

    const newTiles = [...tiles];
    newTiles[emptyIndex] = tileNum;
    newTiles[index] = 0;
    const nextMoves = moves + 1;

    setTiles(newTiles);
    setMoves(nextMoves);
    syncAnimPositions(newTiles, true);

    const won = newTiles.every((val, idx) => val === SOLVED_BOARD[idx]);
    if (won) {
      setIsSolved(true);
      if (timerRef.current) clearInterval(timerRef.current);
      setSubmitting(true);
      try {
        const res = await validatePuzzleApi({
          attemptId,
          finalBoard: newTiles,
          moves: nextMoves,
          elapsedSeconds: Math.max(1, seconds),
        });
        setWonPoints(res.pointsAwarded);
        setRemainingAttempts(res.remainingAttempts);
        setShowRewardModal(true);
        await Promise.all([fetchSummary(), fetchTransactions()]);
      } catch (e: any) {
        setErrorMsg(e?.message || 'Puzzle verify nahi ho paya.');
      } finally {
        setSubmitting(false);
      }
    }
  };

  const handleReset = () => {
    if (isSolved) return;
    setTiles(initialBoard);
    setMoves(0);
    setSeconds(0);
    syncAnimPositions(initialBoard, true);
  };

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
            <Text style={styles.headerTitle}>Photo Puzzle</Text>
            <Text style={styles.headerSubtitle}>
              3×3 Photo सुलझाओ • +{rewardPoints} Points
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

      <View style={styles.content}>
        {/* Stats Row */}
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Footprints size={16} color="#6366F1" />
            <Text style={styles.statLabel}>Moves</Text>
            <Text style={styles.statValue}>{moves}</Text>
          </View>
          <View style={styles.statCard}>
            <Clock size={16} color="#3B82F6" />
            <Text style={styles.statLabel}>Time</Text>
            <Text style={styles.statValue}>{formatTime(seconds)}</Text>
          </View>
          <View style={[styles.statCard, styles.rewardCard]}>
            <Sparkles size={16} color="#211A35" />
            <Text style={styles.rewardLabel}>Reward</Text>
            <Text style={styles.rewardValue}>+{rewardPoints} Points</Text>
          </View>
        </View>

        {errorMsg && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        )}

        {loading ? (
          <View style={styles.loadingBox}>
            <ActivityIndicator size="large" color="#7C3AED" />
            <Text style={styles.loadingText}>Photo Puzzle लोड हो रहा है...</Text>
          </View>
        ) : !enabled ? (
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>Photo Puzzle अभी बंद है</Text>
            <Text style={styles.emptySub}>Admin द्वारा यह activity temporarily paused है।</Text>
          </View>
        ) : !attemptId && remainingAttempts <= 0 ? (
          <View style={styles.emptyBox}>
            <CheckCircle2 size={36} color="#10B981" />
            <Text style={styles.emptyTitle}>आज के सभी Puzzles पूरे हुए!</Text>
            <Text style={styles.emptySub}>
              Daily limit ({dailyLimit}/{dailyLimit}) पूरी हो चुकी है। कल फिर आएं!
            </Text>
          </View>
        ) : (
          <>
            {/* 3x3 Photo Sliding Board */}
            <View style={styles.boardContainer}>
              <View style={[styles.board, { width: BOARD_INNER, height: BOARD_INNER }]}>
                {[1, 2, 3, 4, 5, 6, 7, 8].map((tileNum) => {
                  const origIdx = tileNum - 1;
                  const origRow = Math.floor(origIdx / 3);
                  const origCol = origIdx % 3;
                  const anim = tileAnims[tileNum];

                  return (
                    <Animated.View
                      key={`photo-tile-${tileNum}`}
                      style={[
                        styles.photoTile,
                        {
                          width: TILE_SIZE,
                          height: TILE_SIZE,
                          transform: anim.getTranslateTransform(),
                        },
                      ]}
                    >
                      <TouchableOpacity
                        activeOpacity={0.85}
                        onPress={() => handleTilePress(tileNum)}
                        style={styles.tileTouch}
                      >
                        <View
                          style={{
                            position: 'absolute',
                            width: BOARD_INNER,
                            height: BOARD_INNER,
                            left: -origCol * CELL_STEP,
                            top: -origRow * CELL_STEP,
                          }}
                        >
                          <ScenicArtwork size={BOARD_INNER} />
                        </View>
                        <View style={styles.tileNumberBadge}>
                          <Text style={styles.tileNumberText}>{tileNum}</Text>
                        </View>
                      </TouchableOpacity>
                    </Animated.View>
                  );
                })}
              </View>
            </View>

            {/* Action Buttons */}
            <View style={styles.actionsRow}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setShowPreview(true)}
                style={styles.actionBtn}
              >
                <Eye size={16} color="#5B21B6" />
                <Text style={styles.actionBtnText}>Original Photo</Text>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={handleReset}
                disabled={isSolved}
                style={[styles.actionBtn, isSolved && { opacity: 0.5 }]}
              >
                <RotateCcw size={16} color="#475569" />
                <Text style={styles.actionBtnText}>Reset</Text>
              </TouchableOpacity>
            </View>

            {isSolved && remainingAttempts > 0 && (
              <TouchableOpacity
                activeOpacity={0.88}
                onPress={loadSession}
                style={styles.nextPuzzleBtn}
              >
                <Text style={styles.nextPuzzleBtnText}>नया Puzzle खेलें ({remainingAttempts} बाकी)</Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </View>

      {/* Original Photo Preview Modal */}
      <Modal visible={showPreview} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.previewCard}>
            <TouchableOpacity onPress={() => setShowPreview(false)} style={styles.closeBtn}>
              <X size={18} color="#716A80" />
            </TouchableOpacity>
            <Text style={styles.previewTitle}>Original Photo Preview</Text>
            <View style={styles.previewFrame}>
              <ScenicArtwork size={250} />
            </View>
          </View>
        </View>
      </Modal>

      {/* Reward Modal */}
      <Modal visible={showRewardModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <RewardBurst active={showRewardModal && wonPoints > 0} />
            <View style={styles.trophyCircle}>
              <Trophy size={46} color="#FACC15" />
            </View>
            <Text style={styles.modalTitle}>बधाई हो Champion!</Text>
            <Text style={styles.modalSubtitle}>
              आपने {moves} moves और {formatTime(seconds)} में Photo Puzzle सुलझा लिया!
            </Text>

            <View style={styles.modalRewardBadge}>
              <Text style={styles.modalRewardText}>+{wonPoints} Points Credited</Text>
            </View>

            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => setShowRewardModal(false)}
              style={styles.modalClaimButton}
            >
              <Text style={styles.modalClaimButtonText}>बढ़िया! जारी रखें</Text>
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
  content: { flex: 1, padding: 16, alignItems: 'center' },
  statsRow: { flexDirection: 'row', gap: 10, width: '100%', marginBottom: 14 },
  statCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ECE8F3',
    gap: 3,
  },
  rewardCard: { backgroundColor: '#FEFCE8', borderColor: '#FDE68A' },
  statLabel: { fontSize: 11, color: '#716A80', fontWeight: '600' },
  statValue: { fontSize: 16, fontWeight: '900', color: '#211A35' },
  rewardLabel: { fontSize: 11, color: '#92400E', fontWeight: '700' },
  rewardValue: { fontSize: 14, fontWeight: '900', color: '#211A35' },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    width: '100%',
    marginBottom: 12,
  },
  errorText: { color: '#B91C1C', fontSize: 12.5, fontWeight: '600', textAlign: 'center' },
  loadingBox: { marginTop: 48, alignItems: 'center', gap: 12 },
  loadingText: { color: '#716A80', fontSize: 13, fontWeight: '600' },
  emptyBox: {
    marginTop: 32,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 28,
    alignItems: 'center',
    gap: 10,
    width: '100%',
    borderWidth: 1,
    borderColor: '#ECE8F3',
  },
  emptyTitle: { fontSize: 17, fontWeight: '800', color: '#211A35' },
  emptySub: { fontSize: 13, color: '#716A80', textAlign: 'center' },
  boardContainer: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderRadius: 22,
    borderWidth: 1,
    borderTopColor: '#FFFFFF',
    borderColor: '#ECE8F3',
    borderBottomWidth: 4,
    borderBottomColor: '#D4CCE6',
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 7,
  },
  board: {
    backgroundColor: '#DDD6FE',
    borderRadius: 14,
    position: 'relative',
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: '#C4B5FD',
  },
  photoTile: {
    position: 'absolute',
    borderRadius: 9,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderTopColor: 'rgba(255,255,255,0.85)',
    borderLeftColor: 'rgba(255,255,255,0.65)',
    borderRightColor: 'rgba(33,26,53,0.28)',
    borderBottomWidth: 3,
    borderBottomColor: 'rgba(33,26,53,0.38)',
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.22,
    shadowRadius: 4,
    elevation: 4,
  },
  tileTouch: {
    flex: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  tileNumberBadge: {
    position: 'absolute',
    top: 4,
    left: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.62)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileNumberText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  actionsRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 18,
    width: '100%',
    justifyContent: 'center',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#ECE8F3',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  actionBtnText: { fontSize: 13, fontWeight: '700', color: '#334155' },
  nextPuzzleBtn: {
    marginTop: 16,
    width: '100%',
    height: 48,
    backgroundColor: '#7C3AED',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextPuzzleBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.58)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  previewCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 20,
    alignItems: 'center',
    position: 'relative',
  },
  closeBtn: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewTitle: { fontSize: 16, fontWeight: '800', color: '#211A35', marginBottom: 14 },
  previewFrame: { borderRadius: 14, overflow: 'hidden', borderWidth: 1, borderColor: '#ECE8F3' },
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
  modalClaimButton: {
    width: '100%',
    height: 48,
    backgroundColor: '#7C3AED',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalClaimButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
