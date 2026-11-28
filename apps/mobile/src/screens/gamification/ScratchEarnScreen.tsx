import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  PanResponder,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ArrowLeft, Frown, Sparkles, CheckCircle2 } from 'lucide-react-native';
import Svg, { Defs, G, LinearGradient, Mask, Path as SvgPath, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { RootStackParamList } from '../../navigation/types';
import { useWalletStore } from '../../store/walletStore';
import { PointsCoin } from '../../components/ui/PointsCoin';
import { RewardBurst } from '../../components/ui/MotionPrimitives';
import {
  completeScratchCardApi,
  getScratchStateApi,
  ScratchCardItem,
  startScratchCardApi,
} from '../../services/api/playEarn.api';

const GRID_COLS = 16;
const GRID_ROWS = 8;
const SCRATCH_THRESHOLD = 60;

interface ScratchSurfaceProps {
  card: ScratchCardItem;
  onScratchActiveChange: (active: boolean) => void;
  onComplete: (cardId: string, pct: number) => Promise<void>;
}

const ScratchCardSurface: React.FC<ScratchSurfaceProps> = ({
  card,
  onScratchActiveChange,
  onComplete,
}) => {
  const [size, setSize] = useState({ width: 320, height: 150 });
  const [percent, setPercent] = useState(0);
  const [nativePaths, setNativePaths] = useState<string[]>([]);
  const [completing, setCompleting] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPosRef = useRef<{ x: number; y: number } | null>(null);
  const dragDistanceRef = useRef(0);
  const gridRef = useRef<Uint8Array>(new Uint8Array(GRID_COLS * GRID_ROWS));
  const completedRef = useRef(false);
  const currentPathRef = useRef('');

  useEffect(() => {
    completedRef.current = card.isRevealed;
    setPercent(card.isRevealed ? 100 : 0);
    setNativePaths([]);
    dragDistanceRef.current = 0;
    gridRef.current = new Uint8Array(GRID_COLS * GRID_ROWS);
  }, [card.cardId, card.isRevealed]);

  // Initialize opaque foil on Web canvas
  useEffect(() => {
    if (Platform.OS !== 'web' || card.isRevealed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, size.width, size.height);
    grad.addColorStop(0, '#7C3AED');
    grad.addColorStop(0.5, '#5B21B6');
    grad.addColorStop(1, '#5B21B6');
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size.width, size.height);

    // Subtle pattern + prompt text
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    for (let x = 18; x < size.width; x += 36) {
      for (let y = 18; y < size.height; y += 36) {
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 16px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('यहाँ उंगली / Mouse से Scratch करें', size.width / 2, size.height / 2 - 10);
    ctx.fillStyle = '#DDD6FE';
    ctx.font = '600 12px system-ui, -apple-system, sans-serif';
    ctx.fillText('Drag to scratch (60% reveal needed)', size.width / 2, size.height / 2 + 14);
  }, [size.width, size.height, card.cardId, card.isRevealed]);

  const markCoverage = useCallback(
    (x: number, y: number) => {
      const cellW = size.width / GRID_COLS;
      const cellH = size.height / GRID_ROWS;
      const brushCellsX = Math.max(1, Math.ceil(18 / cellW));
      const brushCellsY = Math.max(1, Math.ceil(18 / cellH));
      const cx = Math.floor(x / cellW);
      const cy = Math.floor(y / cellH);

      for (let dy = -brushCellsY; dy <= brushCellsY; dy++) {
        for (let dx = -brushCellsX; dx <= brushCellsX; dx++) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx >= 0 && nx < GRID_COLS && ny >= 0 && ny < GRID_ROWS) {
            gridRef.current[ny * GRID_COLS + nx] = 1;
          }
        }
      }

      let filled = 0;
      for (let i = 0; i < gridRef.current.length; i++) {
        if (gridRef.current[i]) filled++;
      }
      const pct = Math.round((filled / gridRef.current.length) * 100);
      setPercent(pct);

      if (pct >= SCRATCH_THRESHOLD && dragDistanceRef.current > 20 && !completedRef.current) {
        completedRef.current = true;
        setCompleting(true);
        onScratchActiveChange(false);
        onComplete(card.cardId, pct).finally(() => setCompleting(false));
      }
    },
    [size.width, size.height, card.cardId, onComplete, onScratchActiveChange]
  );

  // Web pointer handlers
  const handleWebPointerDown = (e: any) => {
    if (card.isRevealed || completedRef.current) return;
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    drawingRef.current = true;
    onScratchActiveChange(true);
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    lastPosRef.current = { x, y };
    if (e.currentTarget?.setPointerCapture) {
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {}
    }
  };

  const handleWebPointerMove = (e: any) => {
    if (!drawingRef.current || card.isRevealed || completedRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = Math.max(0, Math.min(size.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(size.height, e.clientY - rect.top));
    const prev = lastPosRef.current || { x, y };
    const dist = Math.hypot(x - prev.x, y - prev.y);
    if (dist < 1) return;

    dragDistanceRef.current += dist;
    ctx.globalCompositeOperation = 'destination-out';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 34;
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(x, y);
    ctx.stroke();

    // Interpolate coverage along segment
    const steps = Math.max(1, Math.ceil(dist / 10));
    for (let s = 1; s <= steps; s++) {
      const ix = prev.x + ((x - prev.x) * s) / steps;
      const iy = prev.y + ((y - prev.y) * s) / steps;
      markCoverage(ix, iy);
    }
    lastPosRef.current = { x, y };
  };

  const handleWebPointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPosRef.current = null;
    onScratchActiveChange(false);
  };

  // Native PanResponder
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !card.isRevealed,
      onMoveShouldSetPanResponder: () => !card.isRevealed,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        if (card.isRevealed || completedRef.current) return;
        onScratchActiveChange(true);
        const { locationX, locationY } = evt.nativeEvent;
        lastPosRef.current = { x: locationX, y: locationY };
        currentPathRef.current = `M ${locationX.toFixed(1)} ${locationY.toFixed(1)}`;
        setNativePaths((paths) => [...paths, currentPathRef.current]);
      },
      onPanResponderMove: (evt) => {
        if (card.isRevealed || completedRef.current) return;
        const { locationX, locationY } = evt.nativeEvent;
        const prev = lastPosRef.current || { x: locationX, y: locationY };
        const dist = Math.hypot(locationX - prev.x, locationY - prev.y);
        if (dist < 2) return;
        dragDistanceRef.current += dist;
        currentPathRef.current += ` L ${locationX.toFixed(1)} ${locationY.toFixed(1)}`;
        setNativePaths((paths) => [...paths.slice(0, -1), currentPathRef.current]);
        markCoverage(locationX, locationY);
        lastPosRef.current = { x: locationX, y: locationY };
      },
      onPanResponderRelease: () => {
        onScratchActiveChange(false);
        lastPosRef.current = null;
      },
      onPanResponderTerminate: () => {
        onScratchActiveChange(false);
        lastPosRef.current = null;
      },
    })
  ).current;

  return (
    <View>
      <View
        style={styles.scratchBox}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout;
          if (width > 0 && height > 0) setSize({ width, height });
        }}
      >
        {/* Underlying Reward Layer */}
        <View style={styles.revealedSurface}>
          <RewardBurst active={card.isRevealed && card.rewardPoints > 0} />
          {card.rewardPoints > 0 ? (
            <View style={styles.rewardBox}>
              <PointsCoin size={54} />
              <Text style={styles.rewardText}>+{card.rewardPoints} Points</Text>
              {card.isRevealed && (
                <View style={styles.claimedPill}>
                  <CheckCircle2 size={14} color="#059669" />
                  <Text style={styles.claimedPillText}>Wallet में जोड़ा गया</Text>
                </View>
              )}
            </View>
          ) : (
            <View style={styles.unluckyBox}>
              <Frown size={28} color="#716A80" />
              <Text style={styles.unluckyText}>Better luck next time</Text>
            </View>
          )}
        </View>

        {/* Scratchable Coating Layer */}
        {!card.isRevealed && (
          Platform.OS === 'web' ? (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                touchAction: 'none',
                userSelect: 'none',
                cursor: 'crosshair',
                borderRadius: 14,
                overflow: 'hidden',
              }}
              onPointerDown={handleWebPointerDown}
              onPointerMove={handleWebPointerMove}
              onPointerUp={handleWebPointerUp}
              onPointerCancel={handleWebPointerUp}
            >
              <canvas
                ref={canvasRef}
                style={{ width: '100%', height: '100%', display: 'block' }}
              />
            </div>
          ) : (
            <View style={StyleSheet.absoluteFill} {...panResponder.panHandlers}>
              <Svg width={size.width} height={size.height}>
                <Defs>
                  <LinearGradient id={`foil-${card.cardId}`} x1="0" y1="0" x2="1" y2="1">
                    <Stop offset="0" stopColor="#8B5CF6" />
                    <Stop offset="0.45" stopColor="#7C3AED" />
                    <Stop offset="0.72" stopColor="#FACC15" />
                    <Stop offset="1" stopColor="#5B21B6" />
                  </LinearGradient>
                  <Mask id={`mask-${card.cardId}`}>
                    <Rect x="0" y="0" width={size.width} height={size.height} fill="white" />
                    {nativePaths.map((d, i) => (
                      <SvgPath
                        key={i}
                        d={d}
                        stroke="black"
                        strokeWidth={34}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        fill="none"
                      />
                    ))}
                  </Mask>
                </Defs>
                <G mask={`url(#mask-${card.cardId})`}>
                  <Rect
                    x="0"
                    y="0"
                    width={size.width}
                    height={size.height}
                    rx={14}
                    fill={`url(#foil-${card.cardId})`}
                  />
                  <Rect
                    x="4"
                    y="4"
                    width={Math.max(0, size.width - 8)}
                    height={Math.max(0, size.height - 8)}
                    rx={11}
                    fill="none"
                    stroke="rgba(255,255,255,0.35)"
                    strokeWidth={1.5}
                  />
                  <SvgText
                    x={size.width / 2}
                    y={size.height / 2 - 8}
                    fill="#FFFFFF"
                    fontSize="16"
                    fontWeight="900"
                    textAnchor="middle"
                  >
                    यहाँ उंगली से Scratch करें
                  </SvgText>
                  <SvgText
                    x={size.width / 2}
                    y={size.height / 2 + 15}
                    fill="#FEF9C3"
                    fontSize="12"
                    fontWeight="700"
                    textAnchor="middle"
                  >
                    Drag to scratch (60% reveal needed)
                  </SvgText>
                </G>
              </Svg>
            </View>
          )
        )}

        {completing && (
          <View style={styles.completingOverlay}>
            <ActivityIndicator color="#7C3AED" />
          </View>
        )}
      </View>

      {!card.isRevealed && (
        <View style={styles.progressRow}>
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressFill,
                { width: `${Math.min(100, Math.round((percent / SCRATCH_THRESHOLD) * 100))}%` },
              ]}
            />
          </View>
          <Text style={styles.progressLabel}>{percent}% / {SCRATCH_THRESHOLD}%</Text>
        </View>
      )}
    </View>
  );
};

export const ScratchEarnScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { availablePoints, fetchSummary, fetchTransactions } = useWalletStore();

  const [loading, setLoading] = useState(true);
  const [enabled, setEnabled] = useState(true);
  const [dailyLimit, setDailyLimit] = useState(2);
  const [maxPoints, setMaxPoints] = useState(150);
  const [remainingCards, setRemainingCards] = useState(0);
  const [completedCards, setCompletedCards] = useState<ScratchCardItem[]>([]);
  const [activeCard, setActiveCard] = useState<ScratchCardItem | null>(null);
  const [isScratching, setIsScratching] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadState = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const state = await getScratchStateApi();
      setEnabled(state.enabled);
      setDailyLimit(state.dailyLimit);
      setMaxPoints(state.maxPoints);
      setRemainingCards(state.remainingCards);
      setCompletedCards(state.cards.filter((c) => c.isRevealed));

      if (state.activeCard) {
        setActiveCard(state.activeCard);
      } else if (state.enabled && state.remainingCards > 0) {
        const started = await startScratchCardApi();
        setActiveCard({
          cardId: started.cardId,
          attemptNumber: started.attemptNumber,
          status: 'IN_PROGRESS',
          isRevealed: false,
          rewardPoints: started.rewardPoints,
        });
      } else {
        setActiveCard(null);
      }
    } catch (e: any) {
      setErrorMsg(e?.message || 'Scratch cards load nahi ho paye.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
    fetchSummary();
  }, [loadState, fetchSummary]);

  const handleCompleteCard = async (cardId: string, pct: number) => {
    try {
      setErrorMsg(null);
      const res = await completeScratchCardApi(cardId, pct);
      setRemainingCards(res.remainingCards);
      setActiveCard((prev) =>
        prev && prev.cardId === cardId
          ? { ...prev, isRevealed: true, status: 'COMPLETED', rewardPoints: res.revealedPoints }
          : prev
      );
      await Promise.all([fetchSummary(), fetchTransactions()]);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Card complete nahi ho paya.');
    }
  };

  const handleNextCard = async () => {
    await loadState();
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
            <Text style={styles.headerTitle}>Scratch & Win</Text>
            <Text style={styles.headerSubtitle}>
              रोज़ {dailyLimit} cards • {maxPoints} Points तक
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
        scrollEnabled={!isScratching}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
      >
        {/* Counter */}
        <View style={styles.counterRow}>
          <Sparkles size={16} color="#7C3AED" />
          <Text style={styles.counterText}>
            आज {remainingCards} / {dailyLimit} card बाकी
          </Text>
        </View>

        {errorMsg && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{errorMsg}</Text>
          </View>
        )}

        {loading ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator size="large" color="#7C3AED" />
            <Text style={styles.loadingText}>Scratch Card तैयार हो रहा है...</Text>
          </View>
        ) : !enabled ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>Scratch & Win अभी बंद है</Text>
            <Text style={styles.emptySub}>Admin द्वारा यह activity temporarily paused है।</Text>
          </View>
        ) : (
          <>
            {activeCard && (
              <View style={styles.cardWrapper}>
                <Text style={styles.cardTitle}>
                  Card #{activeCard.attemptNumber}
                  {activeCard.isRevealed ? ' • Revealed' : ' • Drag to Scratch'}
                </Text>

                <ScratchCardSurface
                  card={activeCard}
                  onScratchActiveChange={setIsScratching}
                  onComplete={handleCompleteCard}
                />

                {activeCard.isRevealed && remainingCards > 0 && (
                  <TouchableOpacity
                    activeOpacity={0.88}
                    onPress={handleNextCard}
                    style={styles.nextCardBtn}
                  >
                    <Text style={styles.nextCardBtnText}>अगला Card Scratch करें</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {!activeCard && remainingCards === 0 && (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>आज के सभी Scratch Cards पूरे हुए!</Text>
                <Text style={styles.emptySub}>कल फिर आएं, नए cards मिलेंगे।</Text>
              </View>
            )}

            {/* Previously Revealed Cards Today */}
            {completedCards
              .filter((c) => c.cardId !== activeCard?.cardId)
              .map((c) => (
                <View key={c.cardId} style={styles.cardWrapper}>
                  <Text style={styles.cardTitle}>Card #{c.attemptNumber} • Scratched</Text>
                  <ScratchCardSurface
                    card={c}
                    onScratchActiveChange={() => {}}
                    onComplete={async () => {}}
                  />
                </View>
              ))}
          </>
        )}

        <Text style={styles.footerNote}>
          Card पर उंगली या mouse घुमाकर कम से कम 60% खुरचें — केवल tap से reveal नहीं होगा।
        </Text>
      </ScrollView>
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
  content: { padding: 16, gap: 14 },
  counterRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  counterText: { fontSize: 13.5, fontWeight: '800', color: '#7C3AED' },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
  },
  errorText: { color: '#B91C1C', fontSize: 12.5, fontWeight: '600', textAlign: 'center' },
  loadingCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 36,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: { color: '#716A80', fontSize: 13, fontWeight: '600' },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ECE8F3',
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: '#211A35' },
  emptySub: { fontSize: 12.5, color: '#716A80', marginTop: 6, textAlign: 'center' },
  cardWrapper: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: '#ECE8F3',
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  cardTitle: { fontSize: 13, fontWeight: '800', color: '#334155', marginBottom: 10 },
  scratchBox: {
    height: 150,
    borderRadius: 14,
    overflow: 'hidden',
    position: 'relative',
  },
  revealedSurface: {
    flex: 1,
    backgroundColor: '#F8F7FC',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#ECE8F3',
    borderRadius: 14,
  },
  rewardBox: { alignItems: 'center', gap: 6 },
  coinIconLarge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FACC15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coinIconLargeText: { color: '#FFFFFF', fontSize: 17, fontWeight: '900' },
  rewardText: { fontSize: 24, fontWeight: '900', color: '#059669' },
  claimedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  claimedPillText: { fontSize: 11.5, fontWeight: '700', color: '#059669' },
  unluckyBox: { alignItems: 'center', gap: 6 },
  unluckyText: { fontSize: 14, fontWeight: '700', color: '#716A80' },
  completingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255,255,255,0.6)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
  },
  progressTrack: {
    flex: 1,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#EDE9FE',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#7C3AED',
    borderRadius: 4,
  },
  progressLabel: { fontSize: 11.5, fontWeight: '700', color: '#5B21B6' },
  nextCardBtn: {
    marginTop: 12,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextCardBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  footerNote: {
    textAlign: 'center',
    fontSize: 12,
    color: '#716A80',
    marginTop: 6,
    lineHeight: 18,
  },
});
