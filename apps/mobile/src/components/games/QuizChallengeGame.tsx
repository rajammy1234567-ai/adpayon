import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface Props {
  onScoreChange: (score: number) => void;
  onGameComplete: (finalScore: number, stats?: Record<string, any>) => void;
  resetSignal: number;
}

const QUESTIONS = [
  { q: 'Which planet is known as the Red Planet?', opts: ['Venus', 'Mars', 'Jupiter', 'Saturn'], ans: 1 },
  { q: 'What is the capital of India?', opts: ['Mumbai', 'Kolkata', 'New Delhi', 'Chennai'], ans: 2 },
  { q: 'How many continents are there on Earth?', opts: ['5', '6', '7', '8'], ans: 2 },
  { q: 'Which gas do plants absorb from the atmosphere?', opts: ['Oxygen', 'Nitrogen', 'Carbon Dioxide', 'Hydrogen'], ans: 2 },
  { q: 'What is 15 × 6?', opts: ['75', '80', '90', '95'], ans: 2 },
];

export const QuizChallengeGame: React.FC<Props> = ({ onScoreChange, onGameComplete, resetSignal }) => {
  const [idx, setIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    setIdx(0);
    setScore(0);
    setCorrect(0);
    setDone(false);
    onScoreChange(0);
  }, [resetSignal, onScoreChange]);

  const handleAnswer = (choice: number) => {
    if (done) return;
    const isRight = choice === QUESTIONS[idx].ans;
    const nextScore = score + (isRight ? 300 : 50);
    const nextCorrect = correct + (isRight ? 1 : 0);
    setScore(nextScore);
    setCorrect(nextCorrect);
    onScoreChange(nextScore);

    if (idx + 1 < QUESTIONS.length) {
      setIdx(idx + 1);
    } else {
      setDone(true);
      onGameComplete(nextScore, { correct: nextCorrect, total: QUESTIONS.length });
    }
  };

  const current = QUESTIONS[idx];

  return (
    <View style={styles.box}>
      <Text style={styles.meta}>Question {idx + 1} / {QUESTIONS.length} • Score: {score}</Text>
      <Text style={styles.question}>{current.q}</Text>
      {current.opts.map((opt, i) => (
        <TouchableOpacity key={i} disabled={done} onPress={() => handleAnswer(i)} style={styles.optBtn}>
          <Text style={styles.optText}>{opt}</Text>
        </TouchableOpacity>
      ))}
      {done && <Text style={styles.doneText}>Completed! {correct}/{QUESTIONS.length} correct.</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { backgroundColor: '#1E1B2E', borderRadius: 14, padding: 16, gap: 10 },
  meta: { color: '#A78BFA', fontSize: 12, fontWeight: '700' },
  question: { color: '#FFF', fontSize: 16, fontWeight: '700', marginBottom: 4 },
  optBtn: { backgroundColor: '#2D2744', padding: 12, borderRadius: 10, borderWidth: 1, borderColor: '#433B63' },
  optText: { color: '#F3F4F6', fontSize: 14, fontWeight: '600' },
  doneText: { color: '#34D399', fontSize: 13, fontWeight: '700', marginTop: 4 },
});
