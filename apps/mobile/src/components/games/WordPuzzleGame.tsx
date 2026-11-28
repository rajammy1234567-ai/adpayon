import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

const WORDS = [
  { word: 'POINTS', hint: 'Adpayon rewards unit' },
  { word: 'WALLET', hint: 'Where your earnings live' },
  { word: 'PUZZLE', hint: 'Brain teaser game' },
  { word: 'REWARD', hint: 'Prize for completing tasks' },
  { word: 'FRIEND', hint: 'Invite via referral' },
  { word: 'TARGET', hint: 'Goal to achieve' },
];

function scrambleWord(word: string): string[] {
  const letters = word.split('');
  for (let i = letters.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [letters[i], letters[j]] = [letters[j], letters[i]];
  }
  if (letters.join('') === word) {
    [letters[0], letters[letters.length - 1]] = [letters[letters.length - 1], letters[0]];
  }
  return letters;
}

interface Props {
  disabled?: boolean;
  resetSignal: number;
  onScoreChange: (score: number) => void;
  onGameEnd: (finalScore: number, won: boolean) => void;
}

export const WordPuzzleGame: React.FC<Props> = ({
  disabled,
  resetSignal,
  onScoreChange,
  onGameEnd,
}) => {
  const [wordIdx, setWordIdx] = useState(0);
  const [pool, setPool] = useState<string[]>(() => scrambleWord(WORDS[0].word));
  const [pickedIndices, setPickedIndices] = useState<number[]>([]);
  const [feedback, setFeedback] = useState<string | null>(null);
  const scoreRef = useRef(0);

  useEffect(() => {
    setWordIdx(0);
    setPool(scrambleWord(WORDS[0].word));
    setPickedIndices([]);
    setFeedback(null);
    scoreRef.current = 0;
    onScoreChange(0);
  }, [resetSignal, onScoreChange]);

  const current = WORDS[wordIdx];

  const handlePickLetter = (idx: number) => {
    if (disabled || pickedIndices.includes(idx)) return;
    const nextPicked = [...pickedIndices, idx];
    setPickedIndices(nextPicked);
    setFeedback(null);

    if (nextPicked.length === current.word.length) {
      const guess = nextPicked.map((i) => pool[i]).join('');
      if (guess === current.word) {
        scoreRef.current += 250;
        onScoreChange(scoreRef.current);
        setFeedback('Sahi jawab! +250 score');

        setTimeout(() => {
          const nextIdx = wordIdx + 1;
          if (nextIdx >= WORDS.length) {
            onGameEnd(scoreRef.current, true);
          } else {
            setWordIdx(nextIdx);
            setPool(scrambleWord(WORDS[nextIdx].word));
            setPickedIndices([]);
            setFeedback(null);
          }
        }, 500);
      } else {
        setFeedback('Galat word — letters tap karke retry karein');
      }
    }
  };

  const handleRemoveLast = (slotPos: number) => {
    if (disabled || slotPos >= pickedIndices.length) return;
    setPickedIndices((prev) => prev.filter((_, i) => i !== slotPos));
    setFeedback(null);
  };

  return (
    <View style={styles.wrapper}>
      <Text style={styles.progressText}>
        Word {wordIdx + 1} / {WORDS.length}
      </Text>
      <Text style={styles.hintText}>Hint: {current.hint}</Text>

      {/* Answer Slots */}
      <View style={styles.slotsRow}>
        {current.word.split('').map((_, idx) => {
          const letter = idx < pickedIndices.length ? pool[pickedIndices[idx]] : '';
          return (
            <TouchableOpacity
              key={idx}
              onPress={() => handleRemoveLast(idx)}
              style={[styles.slot, letter ? styles.slotFilled : null]}
            >
              <Text style={styles.slotText}>{letter}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {feedback && <Text style={styles.feedback}>{feedback}</Text>}

      {/* Scrambled Pool */}
      <View style={styles.poolRow}>
        {pool.map((ch, idx) => {
          const used = pickedIndices.includes(idx);
          return (
            <TouchableOpacity
              key={idx}
              disabled={used || disabled}
              onPress={() => handlePickLetter(idx)}
              style={[styles.letterBtn, used && styles.letterBtnUsed]}
            >
              <Text style={[styles.letterText, used && styles.letterTextUsed]}>{ch}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <TouchableOpacity
        onPress={() => {
          setPickedIndices([]);
          setFeedback(null);
        }}
        style={styles.clearBtn}
      >
        <Text style={styles.clearBtnText}>Clear Letters</Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: { alignItems: 'center', paddingVertical: 8 },
  progressText: { fontSize: 13, fontWeight: '800', color: '#7C3AED' },
  hintText: { fontSize: 13, color: '#475569', fontWeight: '600', marginTop: 4, marginBottom: 16 },
  slotsRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  slot: {
    width: 42,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#F3EFFD',
    borderWidth: 1.5,
    borderColor: '#DDD6FE',
    borderTopWidth: 2.5,
    borderTopColor: '#C4B5FD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotFilled: {
    backgroundColor: '#EDE9FE',
    borderColor: '#7C3AED',
    borderBottomWidth: 3,
    borderBottomColor: '#5B21B6',
  },
  slotText: { fontSize: 20, fontWeight: '900', color: '#4C1D95' },
  feedback: { fontSize: 12.5, fontWeight: '700', color: '#059669', marginBottom: 10 },
  poolRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 6 },
  letterBtn: {
    width: 46,
    height: 48,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#ECE8F3',
    borderBottomWidth: 3.5,
    borderBottomColor: '#C4B5FD',
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.1,
    shadowRadius: 5,
    elevation: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  letterBtnUsed: { backgroundColor: '#F1F5F9', borderColor: '#E2E8F0', opacity: 0.45 },
  letterText: { fontSize: 18, fontWeight: '900', color: '#0F172A' },
  letterTextUsed: { color: '#94A3B8' },
  clearBtn: {
    marginTop: 16,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  clearBtnText: { fontSize: 12.5, fontWeight: '700', color: '#475569' },
});
