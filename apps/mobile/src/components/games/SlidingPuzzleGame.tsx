import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface Props {
  onScoreChange: (score: number) => void;
  onGameComplete: (finalScore: number, stats?: Record<string, any>) => void;
  resetSignal: number;
}

function makeBoard(): number[] {
  // Guaranteed solvable 3x3 near-solved shuffle
  const b = [1, 2, 3, 4, 5, 6, 7, 0, 8];
  const swaps = [
    [7, 4], [4, 5], [5, 8], [8, 7],
  ];
  for (const [i, j] of swaps) {
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

export const SlidingPuzzleGame: React.FC<Props> = ({ onScoreChange, onGameComplete, resetSignal }) => {
  const [tiles, setTiles] = useState<number[]>(makeBoard);
  const [moves, setMoves] = useState(0);
  const [solved, setSolved] = useState(false);

  useEffect(() => {
    setTiles(makeBoard());
    setMoves(0);
    setSolved(false);
    onScoreChange(0);
  }, [resetSignal, onScoreChange]);

  const handleTile = (idx: number) => {
    if (solved) return;
    const emptyIdx = tiles.indexOf(0);
    const r1 = Math.floor(idx / 3), c1 = idx % 3;
    const r2 = Math.floor(emptyIdx / 3), c2 = emptyIdx % 3;
    if (Math.abs(r1 - r2) + Math.abs(c1 - c2) !== 1) return;

    const next = [...tiles];
    [next[idx], next[emptyIdx]] = [next[emptyIdx], next[idx]];
    const nextMoves = moves + 1;
    setTiles(next);
    setMoves(nextMoves);

    const isDone = next.slice(0, 8).every((v, i) => v === i + 1);
    if (isDone) {
      const finalScore = Math.max(400, 1600 - nextMoves * 25);
      setSolved(true);
      onScoreChange(finalScore);
      onGameComplete(finalScore, { moves: nextMoves });
    } else {
      onScoreChange(Math.min(350, nextMoves * 20));
    }
  };

  return (
    <View style={styles.box}>
      <Text style={styles.meta}>Moves: {moves} {solved ? '• Solved!' : '• Arrange 1–8'}</Text>
      <View style={styles.grid}>
        {tiles.map((t, i) => (
          <TouchableOpacity key={i} disabled={t === 0 || solved} onPress={() => handleTile(i)} style={[styles.cell, t === 0 && styles.empty]}>
            <Text style={styles.txt}>{t === 0 ? '' : t}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { backgroundColor: '#1E1B2E', borderRadius: 14, padding: 16, alignItems: 'center', gap: 12 },
  meta: { color: '#C4B5FD', fontSize: 13, fontWeight: '700' },
  grid: { width: 222, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cell: { width: 70, height: 70, backgroundColor: '#4C1D95', borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  empty: { backgroundColor: '#141122' },
  txt: { color: '#FFF', fontSize: 22, fontWeight: '900' },
});
