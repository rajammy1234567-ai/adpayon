import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { ArrowLeft, X } from 'lucide-react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, RadialGradient, Stop, Text as SvgText } from 'react-native-svg';
import { RootStackParamList } from '../../navigation/types';
import { useWalletStore } from '../../store/walletStore';
import { fetchPlayEarnActivitiesApi, spinWheelApi } from '../../services/api/playEarn.api';
import { PointsCoin } from '../../components/ui/PointsCoin';
import { RewardBurst } from '../../components/ui/MotionPrimitives';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { AdaptiveBannerAd } from '../../components/ads/AdaptiveBannerAd';
import { MOTION } from '../../utils/motion';

const WHEEL_SIZE = 292;
const CENTER = WHEEL_SIZE / 2;
const RADIUS = WHEEL_SIZE / 2 - 8;

const SEGMENT_COLORS = [
  '#7C3AED',
  '#FACC15',
  '#5B21B6',
  '#D97706',
  '#8B5CF6',
  '#FACC15',
  '#5B21B6',
  '#EA580C',
];

const LIGHT_WEDGE_COLORS = new Set(['#FACC15']);

function polarToCartesian(cx: number, cy: number, r: number, angleDegFromTop: number) {
  const rad = ((angleDegFromTop - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function createWedgePath(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return [
    `M ${cx} ${cy}`,
    `L ${start.x.toFixed(2)} ${start.y.toFixed(2)}`,
    `A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export const SpinWheelScreen: React.FC = () => {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { availablePoints, fetchSummary, fetchTransactions } = useWalletStore();

  const [segments, setSegments] = useState<number[]>([]);
  const [remainingAttempts, setRemainingAttempts] = useState<number>(3);
  const [dailyLimit, setDailyLimit] = useState<number>(3);
  const [enabled, setEnabled] = useState<boolean>(true);
  const [loadingConfig, setLoadingConfig] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [isSpinning, setIsSpinning] = useState(false);
  const [wonPoints, setWonPoints] = useState<number | null>(null);
  const [wonSegmentIdx, setWonSegmentIdx] = useState<number | null>(null);
  const [showResultModal, setShowResultModal] = useState(false);

  const reducedMotion = useReducedMotion();
  const spinAnim = useRef(new Animated.Value(0)).current;
  const currentAngleRef = useRef(0);

  const loadConfig = useCallback(async () => {
    try {
      setLoadingConfig(true);
      setErrorMsg(null);
      const activities = await fetchPlayEarnActivitiesApi();
      const spinCfg = activities.find((a) => a.activityType === 'SPIN_WHEEL');
      const validSegments = Array.isArray(spinCfg?.spinSegments)
        ? spinCfg.spinSegments.filter((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0)
        : [];
      if (!spinCfg || validSegments.length < 2) {
        setSegments([]);
        setErrorMsg('Spin wheel segments config unavailable hai.');
        return;
      }
      setSegments(validSegments);
      setDailyLimit(spinCfg.dailyLimit);
      setRemainingAttempts(spinCfg.attemptsRemainingToday);
      setEnabled(spinCfg.enabled);
    } catch (e: any) {
      setErrorMsg(e?.message || 'Spin wheel config load nahi ho payi.');
    } finally {
      setLoadingConfig(false);
    }
  }, []);

  useEffect(() => {
    loadConfig();
    fetchSummary();
  }, [loadConfig, fetchSummary]);

  const handleSpin = async () => {
    if (isSpinning || !enabled || remainingAttempts <= 0 || loadingConfig) return;

    setIsSpinning(true);
    setErrorMsg(null);

    try {
      const result = await spinWheelApi();
      const activeSegments = result.segments?.length ? result.segments : segments;
      if (result.segments?.length) {
        setSegments(result.segments);
      }

      const winningIndex = result.segmentIndex;
      const segAngle = 360 / activeSegments.length;
      const landingOffset = (360 - ((winningIndex * segAngle) % 360)) % 360;
      const baseTurns = Math.ceil(currentAngleRef.current / 360) * 360;
      const targetAngle = baseTurns + 360 * 6 + landingOffset;

      const onSpinComplete = () => {
        currentAngleRef.current = targetAngle;
        setIsSpinning(false);
        setWonPoints(result.pointsAwarded);
        setWonSegmentIdx(winningIndex);
        setRemainingAttempts(result.remainingAttempts);
        setShowResultModal(true);
        fetchSummary();
        fetchTransactions();
      };

      if (reducedMotion) {
        spinAnim.setValue(targetAngle);
        onSpinComplete();
      } else {
        // Anticipation windup (-12deg) -> multi-turn spin -> slow-out settle
        Animated.sequence([
          Animated.timing(spinAnim, {
            toValue: currentAngleRef.current - 12,
            duration: MOTION.windupMs,
            easing: Easing.out(Easing.quad),
            useNativeDriver: Platform.OS !== 'web',
          }),
          Animated.timing(spinAnim, {
            toValue: targetAngle,
            duration: 4100,
            easing: Easing.bezier(0.12, 0.85, 0.22, 1),
            useNativeDriver: Platform.OS !== 'web',
          }),
        ]).start(({ finished }) => {
          if (finished) onSpinComplete();
        });
      }
    } catch (e: any) {
      setIsSpinning(false);
      setErrorMsg(e?.message || 'Spin fail hua. Dobara koshish karein.');
      loadConfig();
    }
  };

  const rotateInterpolation = spinAnim.interpolate({
    inputRange: [0, 360],
    outputRange: ['0deg', '360deg'],
  });

  const segAngle = segments.length > 0 ? 360 / segments.length : 45;
  const maxSegmentPoints = segments.length > 0 ? Math.max(...segments) : 0;
  const hasValidSegments = segments.length >= 2;
  const canSpin = enabled && hasValidSegments && remainingAttempts > 0 && !isSpinning && !loadingConfig;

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
            <Text style={styles.headerTitle}>Spin Wheel</Text>
            <Text style={styles.headerSubtitle}>
              {hasValidSegments
                ? `रोज़ ${dailyLimit} spins • ${maxSegmentPoints} Points तक`
                : `रोज़ ${dailyLimit} spins`}
            </Text>
          </View>
        </View>

        <View style={styles.coinChip}>
          <PointsCoin size={20} />
          <Text style={styles.coinAmount}>{availablePoints.toLocaleString()}</Text>
        </View>
      </View>

      <View style={styles.content}>
        {errorMsg && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>{errorMsg}</Text>
          </View>
        )}

        {loadingConfig && !hasValidSegments ? (
          <View style={styles.stateBox}>
            <ActivityIndicator size="large" color="#7C3AED" />
            <Text style={styles.stateText}>Spin Wheel load ho raha hai...</Text>
          </View>
        ) : !hasValidSegments ? (
          <View style={styles.stateBox}>
            <Text style={styles.stateText}>Spin Wheel data abhi uplabdh nahi hai.</Text>
            <TouchableOpacity activeOpacity={0.85} onPress={loadConfig} style={styles.retryBtn}>
              <Text style={styles.retryBtnText}>Dobara Koshish Karein</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* Fixed Top Pointer */}
            <View style={styles.pointerWrapper}>
              <View style={styles.pointerPin}>
                <View style={styles.pointerPinDot} />
              </View>
              <View style={styles.pointerTriangle} />
            </View>

            {/* Circular SVG Wheel */}
            <View style={styles.wheelOuterBorder}>
              <Animated.View
                style={[
                  styles.wheelRotateContainer,
                  { transform: [{ rotate: rotateInterpolation }] },
                ]}
              >
                <Svg width={WHEEL_SIZE} height={WHEEL_SIZE} viewBox={`0 0 ${WHEEL_SIZE} ${WHEEL_SIZE}`}>
                  <Defs>
                    <LinearGradient id="spinWheelRim" x1="0" y1="0" x2="1" y2="1">
                      <Stop offset="0" stopColor="#FEF08A" stopOpacity="1" />
                      <Stop offset="0.5" stopColor="#F59E0B" stopOpacity="1" />
                      <Stop offset="1" stopColor="#92400E" stopOpacity="1" />
                    </LinearGradient>
                    <RadialGradient id="spinWheelSheen" cx="35%" cy="30%" r="70%">
                      <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.16" />
                      <Stop offset="0.6" stopColor="#FFFFFF" stopOpacity="0" />
                      <Stop offset="1" stopColor="#0F172A" stopOpacity="0.14" />
                    </RadialGradient>
                  </Defs>
                  <Circle cx={CENTER} cy={CENTER} r={RADIUS + 6} fill="url(#spinWheelRim)" />
                  <Circle cx={CENTER} cy={CENTER} r={RADIUS + 1.5} fill="#211A35" />
                  <G>
                    {segments.map((val, idx) => {
                      const startAngle = idx * segAngle - segAngle / 2;
                      const endAngle = idx * segAngle + segAngle / 2;
                      const fill = SEGMENT_COLORS[idx % SEGMENT_COLORS.length];

                      return (
                        <Path
                          key={`wedge-${idx}`}
                          d={createWedgePath(CENTER, CENTER, RADIUS, startAngle, endAngle)}
                          fill={fill}
                          stroke="#FFFFFF"
                          strokeWidth={2}
                        />
                      );
                    })}
                  </G>
                  {/* Subtle transparent sheen underneath labels so Android SVG never occludes wedges or text */}
                  <Circle cx={CENTER} cy={CENTER} r={RADIUS} fill="url(#spinWheelSheen)" />
                  <G>
                    {segments.map((val, idx) => {
                      const midAngle = idx * segAngle;
                      const labelPos = polarToCartesian(CENTER, CENTER, RADIUS * 0.66, midAngle);
                      const fill = SEGMENT_COLORS[idx % SEGMENT_COLORS.length];
                      const textColor = LIGHT_WEDGE_COLORS.has(fill) ? '#211A35' : '#FFFFFF';

                      return (
                        <SvgText
                          key={`label-${idx}`}
                          x={labelPos.x}
                          y={labelPos.y}
                          dy={5}
                          fill={textColor}
                          fontSize={segments.length > 8 ? 13 : 16}
                          fontWeight="900"
                          textAnchor="middle"
                          transform={`rotate(${midAngle}, ${labelPos.x}, ${labelPos.y})`}
                        >
                          {val}
                        </SvgText>
                      );
                    })}
                  </G>
                  {/* Decorative Gold Rim Studs */}
                  {segments.map((_, idx) => {
                    const dotPos = polarToCartesian(CENTER, CENTER, RADIUS + 3.5, idx * segAngle);
                    return (
                      <Circle
                        key={`dot-${idx}`}
                        cx={dotPos.x}
                        cy={dotPos.y}
                        r={3.2}
                        fill="#FEF9C3"
                        stroke="#92400E"
                        strokeWidth={0.8}
                      />
                    );
                  })}
                </Svg>

                {/* Raised 3D Centre Hub */}
                <View style={styles.centerHub}>
                  <PointsCoin size={42} />
                </View>
              </Animated.View>
            </View>

            {/* Spin Action Button */}
            <TouchableOpacity
              activeOpacity={0.88}
              onPress={handleSpin}
              disabled={!canSpin}
              style={[
                styles.spinBtn,
                canSpin ? styles.spinBtnActive : styles.spinBtnDisabled,
              ]}
            >
              {loadingConfig ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text
                  style={[
                    styles.spinBtnText,
                    canSpin ? styles.spinBtnTextActive : styles.spinBtnTextDisabled,
                  ]}
                >
                  {!enabled
                    ? 'Spin अभी बंद है'
                    : isSpinning
                    ? 'घूम रहा है...'
                    : remainingAttempts <= 0
                    ? 'आज के Spins पूरे हुए'
                    : 'Spin करें'}
                </Text>
              )}
            </TouchableOpacity>

            <Text style={styles.spinHint}>
              {!enabled
                ? 'Admin द्वारा Spin Wheel temporarily paused है'
                : remainingAttempts <= 0
                ? 'कल फिर आएं, नए spins मिलेंगे'
                : `आज ${remainingAttempts} / ${dailyLimit} spin बाकी है`}
            </Text>
            <View style={{ width: '100%', marginTop: 10 }}>
              <AdaptiveBannerAd
                screenName="SpinWheel"
                placement="spinWheelBanner"
                activeTimerBlocking={isSpinning}
              />
            </View>
          </>
        )}
      </View>

      {/* Result Celebration Modal */}
      <Modal visible={showResultModal} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalContent}>
            <RewardBurst active={showResultModal && (wonPoints ?? 0) > 0} />
            <TouchableOpacity
              onPress={() => setShowResultModal(false)}
              style={styles.closeBtn}
            >
              <X size={18} color="#716A80" />
            </TouchableOpacity>

            <Text style={styles.modalTitle}>बधाई हो Champion!</Text>

            <View style={{ marginVertical: 12 }}>
              <PointsCoin size={64} />
            </View>

            <Text style={styles.wonAmountText}>+{wonPoints ?? 0} Points</Text>
            <Text style={styles.modalSubNote}>
              {wonSegmentIdx !== null ? `Segment #${wonSegmentIdx + 1} • ` : ''}
              Wallet में Points जोड़ दिए गए हैं
            </Text>

            <TouchableOpacity
              activeOpacity={0.88}
              onPress={() => setShowResultModal(false)}
              style={styles.modalClaimBtn}
            >
              <Text style={styles.modalClaimBtnText}>बढ़िया! जारी रखें</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F7FC',
  },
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
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: '#211A35',
  },
  headerSubtitle: {
    fontSize: 11.5,
    color: '#716A80',
    fontWeight: '500',
    marginTop: 1,
  },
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
  coinIconText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
  },
  coinAmount: {
    fontSize: 14,
    fontWeight: '800',
    color: '#211A35',
  },
  content: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingHorizontal: 20,
    paddingTop: 28,
    paddingBottom: 24,
  },
  stateBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  stateText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#716A80',
    textAlign: 'center',
  },
  retryBtn: {
    backgroundColor: '#7C3AED',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },
  errorBanner: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginBottom: 12,
    width: '100%',
  },
  errorBannerText: {
    color: '#B91C1C',
    fontSize: 12.5,
    fontWeight: '600',
    textAlign: 'center',
  },
  pointerWrapper: {
    zIndex: 20,
    alignItems: 'center',
    marginBottom: -14,
  },
  pointerPin: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#211A35',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    marginBottom: -4,
  },
  pointerPinDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FACC15',
  },
  pointerTriangle: {
    width: 0,
    height: 0,
    backgroundColor: 'transparent',
    borderStyle: 'solid',
    borderLeftWidth: 11,
    borderRightWidth: 11,
    borderTopWidth: 20,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderTopColor: '#211A35',
  },
  wheelOuterBorder: {
    width: WHEEL_SIZE + 14,
    height: WHEEL_SIZE + 14,
    borderRadius: (WHEEL_SIZE + 14) / 2,
    backgroundColor: '#FFFFFF',
    borderWidth: 6,
    borderColor: '#EDE9FE',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 6,
  },
  wheelRotateContainer: {
    width: WHEEL_SIZE,
    height: WHEEL_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerHub: {
    position: 'absolute',
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 4,
    borderColor: '#EDE9FE',
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 4,
  },
  centerCoin: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#FACC15',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerCoinText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
  },
  spinBtn: {
    width: '100%',
    height: 52,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 28,
  },
  spinBtnActive: {
    backgroundColor: '#7C3AED',
    shadowColor: '#7C3AED',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 4,
  },
  spinBtnDisabled: {
    backgroundColor: '#ECE8F3',
  },
  spinBtnText: {
    fontSize: 16,
    fontWeight: '800',
  },
  spinBtnTextActive: {
    color: '#FFFFFF',
  },
  spinBtnTextDisabled: {
    color: '#94A3B8',
  },
  spinHint: {
    fontSize: 12.5,
    color: '#716A80',
    fontWeight: '600',
    marginTop: 12,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  modalContent: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    position: 'relative',
  },
  closeBtn: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '900',
    color: '#211A35',
    marginTop: 8,
    marginBottom: 16,
  },
  modalCoinCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FACC15',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  modalCoinText: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '900',
  },
  wonAmountText: {
    fontSize: 30,
    fontWeight: '900',
    color: '#7C3AED',
  },
  modalSubNote: {
    fontSize: 12.5,
    color: '#716A80',
    fontWeight: '600',
    marginTop: 6,
    marginBottom: 20,
    textAlign: 'center',
  },
  modalClaimBtn: {
    width: '100%',
    height: 48,
    backgroundColor: '#7C3AED',
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalClaimBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
