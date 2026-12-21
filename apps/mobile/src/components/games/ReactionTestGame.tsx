import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface Props {
  onScoreChange: (score: number) => void;
  onGameComplete: (finalScore: number, stats?: Record<string, any>) => void;
  resetSignal: number;
}

export const ReactionTestGame: React.FC<Props> = ({ onScoreChange, onGameComplete, resetSignal }) => {
  const [phase, setPhase] = useState<'WAIT' | 'READY' | 'DONE'>('WAIT');
  const [round, setRound] = useState(0);
  const [score, setScore] = useState(0);
  const [lastMs, setLastMs] = useState<number | null>(null);
  const readyAtRef = useRef<number>(0);

  useEffect(() => {
    setRound(0);
    setScore(0);
    setLastMs(null);
    setPhase('WAIT');
    onScoreChange(0);
  }, [resetSignal, onScoreChange]);

  useEffect(() => {
    if (phase !== 'WAIT') return;
    const delay = 900 + Math.floor(Math.random() * 1400);
    const t = setTimeout(() => {
      readyAtRef.current = Date.now();
      setPhase('READY');
    }, delay);
    return () => clearTimeout(t);
  }, [phase, round]);

  const handleTap = () => {
    if (phase === 'WAIT') {
      setLastMs(null);
      return;
    }
    if (phase !== 'READY') return;
    const ms = Math.max(50, Date.now() - readyAtRef.current);
    setLastMs(ms);
    const roundPts = ms < 300 ? 400 : ms < 500 ? 250 : 120;
    const nextScore = score + roundPts;
    setScore(nextScore);
    onScoreChange(nextScore);

    if (round + 1 < 4) {
      setRound(round + 1);
      setPhase('WAIT');
    } else {
      setPhase('DONE');
      onGameComplete(nextScore, { lastReactionMs: ms });
    }
  };

  return (
    <View style={styles.box}>
      <Text style={styles.meta}>Round {Math.min(4, round + 1)} / 4 • Score: {score}{lastMs ? ` • Last: ${lastMs}ms` : ''}</Text>
      <TouchableOpacity
        onPress={handleTap}
        style={[styles.pad, phase === 'READY' ? styles.padReady : phase === 'DONE' ? styles.padDone : styles.padWait]}
      >
        <Text style={styles.padTxt}>
          {phase === 'WAIT' ? 'Wait for Green...' : phase === 'READY' ? 'TAP NOW!' : 'Completed!'}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { backgroundColor: '#1E1B2E', borderRadius: 14, padding: 16, alignItems: 'center', gap: 12 },
  meta: { color: '#CBD5E1', fontSize: 12, fontWeight: '700' },
  pad: { width: '100%', height: 170, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  padWait: { backgroundColor: '#7F1D1D' },
  padReady: { backgroundColor: '#059669' },
  padDone: { backgroundColor: '#4F46E5' },
  padTxt: { color: '#FFF', fontSize: 20, fontWeight: '900' },
});
