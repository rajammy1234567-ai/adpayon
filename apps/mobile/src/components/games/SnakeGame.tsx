import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';

interface Props {
  onScoreChange: (score: number) => void;
  onGameComplete: (finalScore: number, stats?: Record<string, any>) => void;
  resetSignal: number;
}

const SIZE = 10;
type Pt = { x: number; y: number };

export const SnakeGame: React.FC<Props> = ({ onScoreChange, onGameComplete, resetSignal }) => {
  const [snake, setSnake] = useState<Pt[]>([{ x: 4, y: 4 }]);
  const [food, setFood] = useState<Pt>({ x: 7, y: 4 });
  const [score, setScore] = useState(0);
  const [gameOver, setGameOver] = useState(false);
  const dirRef = useRef<Pt>({ x: 1, y: 0 });
  const scoreRef = useRef(0);

  useEffect(() => {
    setSnake([{ x: 4, y: 4 }]);
    setFood({ x: 7, y: 4 });
    setScore(0);
    setGameOver(false);
    dirRef.current = { x: 1, y: 0 };
    scoreRef.current = 0;
    onScoreChange(0);
  }, [resetSignal, onScoreChange]);

  useEffect(() => {
    if (gameOver) return;
    const t = setInterval(() => {
      setSnake((prev) => {
        const head = { x: prev[0].x + dirRef.current.x, y: prev[0].y + dirRef.current.y };
        if (head.x < 0 || head.x >= SIZE || head.y < 0 || head.y >= SIZE || prev.some((p) => p.x === head.x && p.y === head.y)) {
          setGameOver(true);
          onGameComplete(scoreRef.current, { length: prev.length });
          return prev;
        }
        const ate = head.x === food.x && head.y === food.y;
        const next = ate ? [head, ...prev] : [head, ...prev.slice(0, -1)];
        if (ate) {
          scoreRef.current += 150;
          setScore(scoreRef.current);
          onScoreChange(scoreRef.current);
          setFood({ x: Math.floor(Math.random() * SIZE), y: Math.floor(Math.random() * SIZE) });
        }
        return next;
      });
    }, 240);
    return () => clearInterval(t);
  }, [food, gameOver, onGameComplete, onScoreChange]);

  return (
    <View style={styles.box}>
      <Text style={styles.meta}>Score: {score} {gameOver ? '• Game Over' : ''}</Text>
      <View style={styles.board}>
        {Array.from({ length: SIZE * SIZE }, (_, idx) => {
          const x = idx % SIZE;
          const y = Math.floor(idx / SIZE);
          const isSnake = snake.some((p) => p.x === x && p.y === y);
          const isFood = food.x === x && food.y === y;
          return <View key={idx} style={[styles.cell, isSnake && styles.snake, isFood && styles.food]} />;
        })}
      </View>
      <View style={styles.controls}>
        <TouchableOpacity onPress={() => { dirRef.current = { x: 0, y: -1 }; }} style={styles.dirBtn}><Text style={styles.dirTxt}>▲</Text></TouchableOpacity>
        <View style={styles.row}>
          <TouchableOpacity onPress={() => { dirRef.current = { x: -1, y: 0 }; }} style={styles.dirBtn}><Text style={styles.dirTxt}>◀</Text></TouchableOpacity>
          <TouchableOpacity onPress={() => { dirRef.current = { x: 0, y: 1 }; }} style={styles.dirBtn}><Text style={styles.dirTxt}>▼</Text></TouchableOpacity>
          <TouchableOpacity onPress={() => { dirRef.current = { x: 1, y: 0 }; }} style={styles.dirBtn}><Text style={styles.dirTxt}>▶</Text></TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  box: { backgroundColor: '#1E1B2E', borderRadius: 14, padding: 14, alignItems: 'center', gap: 10 },
  meta: { color: '#34D399', fontSize: 13, fontWeight: '700' },
  board: { width: 220, height: 220, flexDirection: 'row', flexWrap: 'wrap', backgroundColor: '#110F1A', borderRadius: 8, overflow: 'hidden' },
  cell: { width: 22, height: 22, borderWidth: 0.5, borderColor: '#1F1B30' },
  snake: { backgroundColor: '#10B981', borderRadius: 4 },
  food: { backgroundColor: '#F59E0B', borderRadius: 11 },
  controls: { alignItems: 'center', gap: 6 },
  row: { flexDirection: 'row', gap: 12 },
  dirBtn: { width: 46, height: 38, backgroundColor: '#2D2744', borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  dirTxt: { color: '#FFF', fontSize: 16, fontWeight: '700' },
});
