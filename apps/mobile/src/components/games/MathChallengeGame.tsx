import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface Props {
  onScoreChange: (score: number) => void;
  onGameComplete: (finalScore: number, stats?: Record<string, any>) => void;
  resetSignal: number;
}

function makeProblem() {
  const a = 5 + Math.floor(Math.random() * 20);
  const b = 3 + Math.floor(Math.random() * 15);
  const isAdd = Math.random() > 0.4;
  const ans = isAdd ? a + b : a * b;
  const opts = new Set<number>([ans]);
  while (opts.size < 4) {
    opts.add(Math.max(1, ans + Math.floor(Math.random() * 11) - 5));
  }
  return {
    text: isAdd ? `${a} + ${b} = ?` : `${a} × ${b} = ?`,
    ans,
    options: Array.from(opts).sort(() => Math.random() - 0.5),
  };
}

export const MathChallengeGame: React.FC<Props> = ({ onScoreChange, onGameComplete, resetSignal }) => {
  const [round, setRound] = useState(0);
  const [score, setScore] = useState(0);
  const [problem, setProblem] = useState(makeProblem);
  const [done, setDone] = useState(false);

  useEffect(() => {
    setRound(0);
    setScore(0);
    setProblem(makeProblem());
    setDone(false);
    onScoreChange(0);
  }, [resetSignal, onScoreChange]);

  const handlePick = (val: number) => {
    if (done) return;
    const nextScore = score + (val === problem.ans ? 200 : 25);
    setScore(nextScore);
    onScoreChange(nextScore);
    if (round + 1 < 6) {
      setRound(round + 1);
      setProblem(makeProblem());
    } else {
      setDone(true);
      onGameComplete(nextScore, { rounds: 6 });
    }
  };

  return (
    <View style={styles.box}>
      <Text style={styles.meta}>Round {round + 1} / 6 • Score: {score}</Text>
      <Text style={styles.expr}>{problem.text}</Text>
      <View style={styles.grid}>
        {problem.options.map((o, i) => (
          <TouchableOpacity key={i} disabled={done} onPress={() => handlePick(o)} style={styles.btn}>
            <Text style={styles.btnText}>{o}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { backgroundColor: '#1E1B2E', borderRadius: 14, padding: 16, alignItems: 'center', gap: 14 },
  meta: { color: '#93C5FD', fontSize: 12, fontWeight: '700' },
  expr: { color: '#FFF', fontSize: 28, fontWeight: '900' },
  grid: { width: '100%', flexDirection: 'row', flexWrap: 'wrap', gap: 10, justifyContent: 'center' },
  btn: { width: '46%', backgroundColor: '#2D2744', paddingVertical: 14, borderRadius: 10, alignItems: 'center' },
  btnText: { color: '#FFF', fontSize: 18, fontWeight: '700' },
});
