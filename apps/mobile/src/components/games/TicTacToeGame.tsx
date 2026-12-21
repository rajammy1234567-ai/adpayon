import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface Props {
  onScoreChange: (score: number) => void;
  onGameComplete: (finalScore: number, stats?: Record<string, any>) => void;
  resetSignal: number;
}

const WIN_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

function checkWinner(board: (string | null)[]): string | null {
  for (const [a, b, c] of WIN_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) return board[a];
  }
  return null;
}

export const TicTacToeGame: React.FC<Props> = ({ onScoreChange, onGameComplete, resetSignal }) => {
  const [board, setBoard] = useState<(string | null)[]>(Array(9).fill(null));
  const [status, setStatus] = useState<string>('Your turn (X)');
  const [finished, setFinished] = useState(false);

  useEffect(() => {
    setBoard(Array(9).fill(null));
    setStatus('Your turn (X)');
    setFinished(false);
    onScoreChange(0);
  }, [resetSignal, onScoreChange]);

  const handlePress = (idx: number) => {
    if (finished || board[idx]) return;
    const next = [...board];
    next[idx] = 'X';
    const winX = checkWinner(next);
    if (winX === 'X') {
      setBoard(next);
      setFinished(true);
      setStatus('You Won!');
      onScoreChange(900);
      onGameComplete(900, { outcome: 'WIN' });
      return;
    }
    const empty = next.map((v, i) => (v === null ? i : -1)).filter((i) => i >= 0);
    if (empty.length === 0) {
      setBoard(next);
      setFinished(true);
      setStatus('Draw!');
      onScoreChange(400);
      onGameComplete(400, { outcome: 'DRAW' });
      return;
    }
    const cpuIdx = empty[Math.floor(Math.random() * empty.length)];
    next[cpuIdx] = 'O';
    const winO = checkWinner(next);
    setBoard(next);
    if (winO === 'O') {
      setFinished(true);
      setStatus('CPU Won! Try again.');
      onScoreChange(200);
      onGameComplete(200, { outcome: 'LOSS' });
    } else if (next.every((v) => v !== null)) {
      setFinished(true);
      setStatus('Draw!');
      onScoreChange(400);
      onGameComplete(400, { outcome: 'DRAW' });
    }
  };

  return (
    <View style={styles.box}>
      <Text style={styles.status}>{status}</Text>
      <View style={styles.grid}>
        {board.map((cell, i) => (
          <TouchableOpacity key={i} onPress={() => handlePress(i)} style={styles.cell}>
            <Text style={[styles.cellText, cell === 'X' ? styles.xText : styles.oText]}>{cell || ''}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { backgroundColor: '#1E1B2E', borderRadius: 14, padding: 16, alignItems: 'center', gap: 12 },
  status: { color: '#FDE68A', fontSize: 15, fontWeight: '700' },
  grid: { width: 240, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  cell: { width: 76, height: 76, backgroundColor: '#2D2744', borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  cellText: { fontSize: 28, fontWeight: '900' },
  xText: { color: '#34D399' },
  oText: { color: '#F472B6' },
});
