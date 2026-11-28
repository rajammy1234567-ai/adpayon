import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, PanResponder, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react-native';

const FALLBACK_BOARD_WIDTH = Math.min(328, Math.max(256, Dimensions.get('window').width - 56));
const BOARD_PADDING = 8;
const TILE_GAP = 8;

const TILE_COLORS: Record<number, { bg: string; text: string }> = {
  0: { bg: '#E2E8F0', text: 'transparent' },
  2: { bg: '#EDE9FE', text: '#4C1D95' },
  4: { bg: '#DDD6FE', text: '#4C1D95' },
  8: { bg: '#FDE68A', text: '#92400E' },
  16: { bg: '#FBBF24', text: '#FFFFFF' },
  32: { bg: '#F97316', text: '#FFFFFF' },
  64: { bg: '#EF4444', text: '#FFFFFF' },
  128: { bg: '#8B5CF6', text: '#FFFFFF' },
  256: { bg: '#7C3AED', text: '#FFFFFF' },
  512: { bg: '#6366F1', text: '#FFFFFF' },
  1024: { bg: '#10B981', text: '#FFFFFF' },
  2048: { bg: '#059669', text: '#FFFFFF' },
};

function spawnRandomTile(board: number[]): number[] {
  const emptyIndices = board.map((v, i) => (v === 0 ? i : -1)).filter((i) => i !== -1);
  if (emptyIndices.length === 0) return board;
  const pick = emptyIndices[Math.floor(Math.random() * emptyIndices.length)];
  const next = [...board];
  next[pick] = Math.random() < 0.9 ? 2 : 4;
  return next;
}

function createInitialBoard(): number[] {
  let b = Array(16).fill(0);
  b = spawnRandomTile(b);
  b = spawnRandomTile(b);
  return b;
}

function slideLineLeft(line: number[]): { result: number[]; gained: number; moved: boolean } {
  const nonZero = line.filter((v) => v !== 0);
  const merged: number[] = [];
  let gained = 0;
  let i = 0;
  while (i < nonZero.length) {
    if (i + 1 < nonZero.length && nonZero[i] === nonZero[i + 1]) {
      const sum = nonZero[i] * 2;
      merged.push(sum);
      gained += sum;
      i += 2; // Single merge per move!
    } else {
      merged.push(nonZero[i]);
      i += 1;
    }
  }
  while (merged.length < 4) merged.push(0);
  const moved = merged.some((v, idx) => v !== line[idx]);
  return { result: merged, gained, moved };
}

function moveBoard(board: number[], dir: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN') {
  const next = [...board];
  let totalGained = 0;
  let anyMoved = false;

  for (let i = 0; i < 4; i++) {
    const indices: number[] = [];
    for (let j = 0; j < 4; j++) {
      if (dir === 'LEFT') indices.push(i * 4 + j);
      else if (dir === 'RIGHT') indices.push(i * 4 + (3 - j));
      else if (dir === 'UP') indices.push(j * 4 + i);
      else indices.push((3 - j) * 4 + i);
    }
    const line = indices.map((idx) => board[idx]);
    const { result, gained, moved } = slideLineLeft(line);
    if (moved) anyMoved = true;
    totalGained += gained;
    indices.forEach((idx, k) => {
      next[idx] = result[k];
    });
  }

  return { nextBoard: anyMoved ? spawnRandomTile(next) : board, gained: totalGained, moved: anyMoved };
}

function hasValidMoves(board: number[]): boolean {
  if (board.some((v) => v === 0)) return true;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      const v = board[r * 4 + c];
      if (r < 3 && board[(r + 1) * 4 + c] === v) return true;
      if (c < 3 && board[r * 4 + (c + 1)] === v) return true;
    }
  }
  return false;
}

interface Props {
  disabled?: boolean;
  resetSignal: number;
  onScoreChange: (score: number) => void;
  onGameEnd: (finalScore: number, won: boolean) => void;
  onSwipeActiveChange?: (active: boolean) => void;
}

export const Game2048: React.FC<Props> = ({
  disabled,
  resetSignal,
  onScoreChange,
  onGameEnd,
  onSwipeActiveChange,
}) => {
  const [board, setBoard] = useState<number[]>(() => createInitialBoard());
  const [gameOver, setGameOver] = useState(false);
  const [boardWidth, setBoardWidth] = useState<number>(FALLBACK_BOARD_WIDTH);
  const scoreRef = useRef(0);
  const boardRef = useRef(board);
  boardRef.current = board;
  const gameOverRef = useRef(false);

  useEffect(() => {
    const fresh = createInitialBoard();
    setBoard(fresh);
    boardRef.current = fresh;
    scoreRef.current = 0;
    onScoreChange(0);
    setGameOver(false);
    gameOverRef.current = false;
  }, [resetSignal, onScoreChange]);

  const applyMove = useCallback(
    (dir: 'LEFT' | 'RIGHT' | 'UP' | 'DOWN') => {
      if (disabled || gameOverRef.current) return;
      const { nextBoard, gained, moved } = moveBoard(boardRef.current, dir);
      if (!moved) return;

      boardRef.current = nextBoard;
      setBoard(nextBoard);
      if (gained > 0) {
        scoreRef.current += gained;
        onScoreChange(scoreRef.current);
      }

      if (!hasValidMoves(nextBoard)) {
        gameOverRef.current = true;
        setGameOver(true);
        onGameEnd(scoreRef.current, nextBoard.some((v) => v >= 2048));
      }
    },
    [disabled, onGameEnd, onScoreChange]
  );

  // Keyboard support on Web
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'a') {
        e.preventDefault();
        applyMove('LEFT');
      } else if (e.key === 'ArrowRight' || e.key === 'd') {
        e.preventDefault();
        applyMove('RIGHT');
      } else if (e.key === 'ArrowUp' || e.key === 'w') {
        e.preventDefault();
        applyMove('UP');
      } else if (e.key === 'ArrowDown' || e.key === 's') {
        e.preventDefault();
        applyMove('DOWN');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [applyMove]);

  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, gs) => Math.abs(gs.dx) > 10 || Math.abs(gs.dy) > 10,
      onPanResponderGrant: () => onSwipeActiveChange?.(true),
      onPanResponderRelease: (_, gs) => {
        onSwipeActiveChange?.(false);
        if (Math.abs(gs.dx) < 18 && Math.abs(gs.dy) < 18) return;
        if (Math.abs(gs.dx) > Math.abs(gs.dy)) {
          applyMove(gs.dx > 0 ? 'RIGHT' : 'LEFT');
        } else {
          applyMove(gs.dy > 0 ? 'DOWN' : 'UP');
        }
      },
      onPanResponderTerminate: () => onSwipeActiveChange?.(false),
    })
  ).current;

  const tileSize = Math.max(48, Math.floor((boardWidth - BOARD_PADDING * 2 - TILE_GAP * 3 - 4) / 4));
  const exactBoardHeight = tileSize * 4 + TILE_GAP * 3 + BOARD_PADDING * 2 + 4;

  return (
    <View style={styles.wrapper}>
      <View
        onLayout={(e) => {
          const w = Math.floor(e.nativeEvent.layout.width);
          if (w > 180 && Math.abs(w - boardWidth) > 2) {
            setBoardWidth(w);
          }
        }}
        style={[styles.board, { width: '100%', maxWidth: 332, height: exactBoardHeight }]}
        {...(Platform.OS !== 'web' ? panResponder.panHandlers : {})}
        {...(Platform.OS === 'web'
          ? ({
              onPointerDown: (e: any) => {
                onSwipeActiveChange?.(true);
                swipeStartRef.current = { x: e.clientX, y: e.clientY };
              },
              onPointerUp: (e: any) => {
                onSwipeActiveChange?.(false);
                if (!swipeStartRef.current) return;
                const dx = e.clientX - swipeStartRef.current.x;
                const dy = e.clientY - swipeStartRef.current.y;
                swipeStartRef.current = null;
                if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
                if (Math.abs(dx) > Math.abs(dy)) applyMove(dx > 0 ? 'RIGHT' : 'LEFT');
                else applyMove(dy > 0 ? 'DOWN' : 'UP');
              },
            } as any)
          : {})}
      >
        {[0, 1, 2, 3].map((rowIdx) => (
          <View key={`row-${rowIdx}`} style={styles.boardRow}>
            {[0, 1, 2, 3].map((colIdx) => {
              const idx = rowIdx * 4 + colIdx;
              const val = board[idx] ?? 0;
              const palette = TILE_COLORS[val] || { bg: '#0F172A', text: '#FFFFFF' };
              return (
                <View
                  key={idx}
                  style={[
                    styles.tile,
                    val > 0 ? styles.tileRaised : styles.tileEmpty,
                    { width: tileSize, height: tileSize, backgroundColor: palette.bg },
                  ]}
                >
                  {val > 0 && (
                    <Text
                      style={[
                        styles.tileText,
                        { color: palette.text, fontSize: val >= 1024 ? 17 : val >= 128 ? 20 : 24 },
                      ]}
                    >
                      {val}
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
        ))}

        {gameOver && (
          <View style={styles.overlay}>
            <Text style={styles.overlayText}>Game Over!</Text>
          </View>
        )}
      </View>

      {/* Thumb-friendly directional buttons */}
      <View style={styles.dpad}>
        <TouchableOpacity onPress={() => applyMove('LEFT')} style={styles.dpadBtn}>
          <ArrowLeft size={18} color="#334155" />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => applyMove('UP')} style={styles.dpadBtn}>
          <ArrowUp size={18} color="#334155" />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => applyMove('DOWN')} style={styles.dpadBtn}>
          <ArrowDown size={18} color="#334155" />
        </TouchableOpacity>
        <TouchableOpacity onPress={() => applyMove('RIGHT')} style={styles.dpadBtn}>
          <ArrowRight size={18} color="#334155" />
        </TouchableOpacity>
      </View>
      <Text style={styles.hint}>Swipe karein ya arrows dabakar tiles merge karein</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: { width: '100%', alignItems: 'center' },
  board: {
    backgroundColor: '#DDD6FE',
    borderRadius: 18,
    padding: BOARD_PADDING,
    flexDirection: 'column',
    justifyContent: 'space-between',
    gap: TILE_GAP,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1.5,
    borderColor: '#C4B5FD',
    borderBottomWidth: 4,
    borderBottomColor: '#A78BFA',
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 12,
    elevation: 5,
    ...(Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none' } as any) : {}),
  },
  boardRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: TILE_GAP,
  },
  tile: {
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileEmpty: {
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.14)',
  },
  tileRaised: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.55)',
    borderBottomWidth: 3.5,
    borderBottomColor: 'rgba(33, 26, 53, 0.24)',
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  tileText: { fontWeight: '900' },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayText: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  dpad: { flexDirection: 'row', gap: 12, marginTop: 14 },
  dpadBtn: {
    width: 46,
    height: 40,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hint: { fontSize: 11.5, color: '#64748B', marginTop: 8, fontWeight: '600' },
});
