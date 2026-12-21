import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface Props {
  onScoreChange: (score: number) => void;
  onGameComplete: (finalScore: number, stats?: Record<string, any>) => void;
  resetSignal: number;
}

const COLORS = [
  { name: 'RED', hex: '#EF4444' },
  { name: 'BLUE', hex: '#3B82F6' },
  { name: 'GREEN', hex: '#10B981' },
  { name: 'GOLD', hex: '#F59E0B' },
];

function nextPrompt() {
  const word = COLORS[Math.floor(Math.random() * COLORS.length)];
  const ink = COLORS[Math.floor(Math.random() * COLORS.length)];
  return { word: word.name, inkHex: ink.hex, inkName: ink.name };
}

export const ColorMatchGame: React.FC<Props> = ({ onScoreChange, onGameComplete, resetSignal }) => {
  const [round, setRound] = useState(0);
  const [score, setScore] = useState(0);
  const [prompt, setPrompt] = useState(nextPrompt);
  const [done, setDone] = useState(false);

  useEffect(() => {
    setRound(0);
    setScore(0);
    setPrompt(nextPrompt());
    setDone(false);
    onScoreChange(0);
  }, [resetSignal, onScoreChange]);

  const handlePick = (colorName: string) => {
    if (done) return;
    const nextScore = score + (colorName === prompt.inkName ? 250 : 30);
    setScore(nextScore);
    onScoreChange(nextScore);
    if (round + 1 < 6) {
      setRound(round + 1);
      setPrompt(nextPrompt());
    } else {
      setDone(true);
      onGameComplete(nextScore, { rounds: 6 });
    }
  };

  return (
    <View style={styles.box}>
      <Text style={styles.meta}>Tap the INK COLOR (Round {round + 1}/6) • Score: {score}</Text>
      <Text style={[styles.word, { color: prompt.inkHex }]}>{prompt.word}</Text>
      <View style={styles.grid}>
        {COLORS.map((c) => (
          <TouchableOpacity key={c.name} disabled={done} onPress={() => handlePick(c.name)} style={[styles.btn, { backgroundColor: c.hex }]}>
            <Text style={styles.btnTxt}>{c.name}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { backgroundColor: '#1E1B2E', borderRadius: 14, padding: 16, alignItems: 'center', gap: 14 },
  meta: { color: '#E2E8F0', fontSize: 12, fontWeight: '700' },
  word: { fontSize: 32, fontWeight: '900', letterSpacing: 2 },
  grid: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  btn: { width: '46%', paddingVertical: 12, borderRadius: 10, alignItems: 'center' },
  btnTxt: { color: '#FFF', fontSize: 14, fontWeight: '800' },
});
