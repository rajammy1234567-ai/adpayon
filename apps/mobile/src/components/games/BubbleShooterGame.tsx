import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, PanResponder, Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, RadialGradient, Stop } from 'react-native-svg';

const BUBBLE_COLORS = ['#EF4444', '#3B82F6', '#10B981', '#F59E0B', '#8B5CF6'];
const BUBBLE_SHADES: Record<string, { hi: string; mid: string; dark: string; id: string }> = {
  '#EF4444': { id: 'bRed', hi: '#FCA5A5', mid: '#EF4444', dark: '#991B1B' },
  '#3B82F6': { id: 'bBlue', hi: '#93C5FD', mid: '#3B82F6', dark: '#1E40AF' },
  '#10B981': { id: 'bGreen', hi: '#6EE7B7', mid: '#10B981', dark: '#065F46' },
  '#F59E0B': { id: 'bGold', hi: '#FDE68A', mid: '#F59E0B', dark: '#B45309' },
  '#8B5CF6': { id: 'bViolet', hi: '#DDD6FE', mid: '#8B5CF6', dark: '#4C1D95' },
};

function renderBubble3D(x: number, y: number, r: number, color: string, key: string) {
  const shade = BUBBLE_SHADES[color] || BUBBLE_SHADES['#8B5CF6'];
  return (
    <G key={key}>
      {/* Contact shadow */}
      <Ellipse cx={x + 1} cy={y + r * 0.88} rx={r * 0.78} ry={r * 0.24} fill="rgba(33, 26, 53, 0.22)" />
      {/* 3D radial sphere */}
      <Circle cx={x} cy={y} r={r} fill={`url(#${shade.id})`} stroke="rgba(255,255,255,0.45)" strokeWidth={1} />
      {/* Specular top-left highlight */}
      <Ellipse
        cx={x - r * 0.3}
        cy={y - r * 0.34}
        rx={r * 0.34}
        ry={r * 0.2}
        transform={`rotate(-28 ${x - r * 0.3} ${y - r * 0.34})`}
        fill="#FFFFFF"
        opacity={0.62}
      />
      <Circle cx={x - r * 0.45} cy={y - r * 0.12} r={r * 0.09} fill="#FFFFFF" opacity={0.45} />
    </G>
  );
}
const COLS = 8;
const ROWS = 9;
const PAD_X = 6;
const PAD_TOP = 6;
const INITIAL_BOARD_W = Math.min(340, Math.max(280, Dimensions.get('window').width - 48));

function computeBoardMetrics(boardW: number) {
  // Staggered hex grid: odd rows shift +0.5 * cellW, so total span is (COLS + 0.5) * cellW
  const cellW = (boardW - PAD_X * 2) / (COLS + 0.5);
  const radius = cellW * 0.46; // 2*radius = 0.92 * cellW < 1.0 * cellW (guarantees zero overlap)
  const rowH = cellW * 0.8660254; // sqrt(3)/2 * cellW -> neighbor center distance == 1.0 * cellW
  const boardH = Math.round(rowH * ROWS + radius * 3.1 + PAD_TOP + 12);
  const shooterX = boardW / 2;
  const shooterY = boardH - radius - 10;
  return { boardW, boardH, cellW, radius, rowH, shooterX, shooterY };
}

function getCellCenterFor(r: number, c: number, m: ReturnType<typeof computeBoardMetrics>) {
  const stagger = r % 2 === 1 ? m.cellW * 0.5 : 0;
  return {
    x: PAD_X + c * m.cellW + m.cellW / 2 + stagger,
    y: PAD_TOP + r * m.rowH + m.radius + 2,
  };
}

interface Props {
  disabled?: boolean;
  resetSignal: number;
  onScoreChange: (score: number) => void;
  onGameEnd: (finalScore: number, won: boolean) => void;
  onAimingChange?: (aiming: boolean) => void;
}

function createInitialGrid(): (string | null)[][] {
  const g: (string | null)[][] = Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < COLS; c++) {
      // Cluster colors slightly so 3-matches are satisfying and achievable
      const cluster = Math.floor((c + r) / 2) % BUBBLE_COLORS.length;
      const color =
        Math.random() < 0.65
          ? BUBBLE_COLORS[cluster]
          : BUBBLE_COLORS[Math.floor(Math.random() * BUBBLE_COLORS.length)];
      g[r][c] = color;
    }
  }
  return g;
}

function getNeighbors(r: number, c: number): [number, number][] {
  const sameRow: [number, number][] = [
    [0, -1],
    [0, 1],
  ];
  const diag: [number, number][] =
    r % 2 === 0
      ? [
          [-1, -1],
          [-1, 0],
          [1, -1],
          [1, 0],
        ]
      : [
          [-1, 0],
          [-1, 1],
          [1, 0],
          [1, 1],
        ];
  return [...sameRow, ...diag]
    .map(([dr, dc]): [number, number] => [r + dr, c + dc])
    .filter(([nr, nc]) => nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS);
}

export const BubbleShooterGame: React.FC<Props> = ({
  disabled,
  resetSignal,
  onScoreChange,
  onGameEnd,
  onAimingChange,
}) => {
  const [boardW, setBoardW] = useState(INITIAL_BOARD_W);
  const metrics = computeBoardMetrics(boardW);
  const metricsRef = useRef(metrics);
  metricsRef.current = metrics;

  const [grid, setGrid] = useState<(string | null)[][]>(() => createInitialGrid());
  const [currentColor, setCurrentColor] = useState<string>(BUBBLE_COLORS[0]);
  const [nextColor, setNextColor] = useState<string>(BUBBLE_COLORS[1]);
  const [aimAngle, setAimAngle] = useState<number>(0); // radians from straight up (-1.25 to +1.25)
  const [shotPos, setShotPos] = useState<{ x: number; y: number; color: string } | null>(null);
  const [popRings, setPopRings] = useState<{ id: number; x: number; y: number; color: string }[]>([]);
  const [gameOver, setGameOver] = useState<string | null>(null);
  const [recoilY, setRecoilY] = useState(0);
  const popTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recoilTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const gridRef = useRef(grid);
  gridRef.current = grid;
  const scoreRef = useRef(0);
  const currentColorRef = useRef(currentColor);
  currentColorRef.current = currentColor;
  const nextColorRef = useRef(nextColor);
  nextColorRef.current = nextColor;
  const shootingRef = useRef(false);
  const animFrameRef = useRef<number | null>(null);
  const boardRef = useRef<View | null>(null);
  const gameEndedRef = useRef(false);

  useEffect(() => {
    const fresh = createInitialGrid();
    setGrid(fresh);
    gridRef.current = fresh;
    scoreRef.current = 0;
    onScoreChange(0);
    setCurrentColor(BUBBLE_COLORS[0]);
    setNextColor(BUBBLE_COLORS[1]);
    setShotPos(null);
    setGameOver(null);
    shootingRef.current = false;
    gameEndedRef.current = false;
    if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
  }, [resetSignal, onScoreChange]);

  useEffect(() => {
    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (popTimerRef.current) clearTimeout(popTimerRef.current);
      if (recoilTimerRef.current) clearTimeout(recoilTimerRef.current);
    };
  }, []);

  const pickAvailableColor = (g: (string | null)[][]) => {
    const present = new Set<string>();
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        if (g[r][c]) present.add(g[r][c]!);
      }
    }
    const list = Array.from(present);
    if (list.length === 0) return BUBBLE_COLORS[0];
    return list[Math.floor(Math.random() * list.length)];
  };

  const resolveLanding = useCallback(
    (x: number, y: number, color: string) => {
      const m = metricsRef.current;
      const g = gridRef.current.map((row) => [...row]);

      // Find nearest valid EMPTY cell attached to row 0 or an occupied neighbor
      let bestR = -1;
      let bestC = -1;
      let bestDist = Infinity;
      const minCenterDist = m.radius * 2 - 0.5;

      const isValidAttachment = (r: number, c: number) => {
        if (r === 0) return true;
        return getNeighbors(r, c).some(([nr, nc]) => g[nr][nc] !== null);
      };

      const hasNoOverlap = (r: number, c: number) => {
        const cand = getCellCenterFor(r, c, m);
        for (let rr = 0; rr < ROWS; rr++) {
          for (let cc = 0; cc < COLS; cc++) {
            if (g[rr][cc] === null) continue;
            const other = getCellCenterFor(rr, cc, m);
            if (Math.hypot(other.x - cand.x, other.y - cand.y) < minCenterDist) {
              return false;
            }
          }
        }
        return true;
      };

      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (g[r][c] !== null) continue;
          if (!isValidAttachment(r, c) || !hasNoOverlap(r, c)) continue;
          const center = getCellCenterFor(r, c, m);
          const d = Math.hypot(center.x - x, center.y - y);
          if (d < bestDist) {
            bestDist = d;
            bestR = r;
            bestC = c;
          }
        }
      }

      // Fallback to nearest empty non-overlapping cell if board is crowded at bottom
      if (bestR === -1) {
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            if (g[r][c] !== null || !hasNoOverlap(r, c)) continue;
            const center = getCellCenterFor(r, c, m);
            const d = Math.hypot(center.x - x, center.y - y);
            if (d < bestDist) {
              bestDist = d;
              bestR = r;
              bestC = c;
            }
          }
        }
      }

      if (bestR === -1) {
        setShotPos(null);
        shootingRef.current = false;
        return;
      }

      g[bestR][bestC] = color;

      // BFS for 3+ matching color
      const visited = new Set<string>();
      const queue: [number, number][] = [[bestR, bestC]];
      const matched: [number, number][] = [];
      visited.add(`${bestR},${bestC}`);

      while (queue.length > 0) {
        const [cr, cc] = queue.shift()!;
        matched.push([cr, cc]);
        for (const [nr, nc] of getNeighbors(cr, cc)) {
          const key = `${nr},${nc}`;
          if (!visited.has(key) && g[nr][nc] === color) {
            visited.add(key);
            queue.push([nr, nc]);
          }
        }
      }

      let gained = 0;
      const poppedCoords: { id: number; x: number; y: number; color: string }[] = [];
      let pid = Date.now();
      if (matched.length >= 3) {
        for (const [mr, mc] of matched) {
          const cPos = getCellCenterFor(mr, mc, m);
          poppedCoords.push({ id: pid++, x: cPos.x, y: cPos.y, color: g[mr][mc] || color });
          g[mr][mc] = null;
          gained += 100;
        }

        // Drop disconnected bubbles not reachable from row 0
        const connected = new Set<string>();
        const topQ: [number, number][] = [];
        for (let c = 0; c < COLS; c++) {
          if (g[0][c] !== null) {
            connected.add(`0,${c}`);
            topQ.push([0, c]);
          }
        }
        while (topQ.length > 0) {
          const [cr, cc] = topQ.shift()!;
          for (const [nr, nc] of getNeighbors(cr, cc)) {
            const key = `${nr},${nc}`;
            if (!connected.has(key) && g[nr][nc] !== null) {
              connected.add(key);
              topQ.push([nr, nc]);
            }
          }
        }
        for (let r = 0; r < ROWS; r++) {
          for (let c = 0; c < COLS; c++) {
            if (g[r][c] !== null && !connected.has(`${r},${c}`)) {
              const cPos = getCellCenterFor(r, c, m);
              poppedCoords.push({ id: pid++, x: cPos.x, y: cPos.y, color: g[r][c] || color });
              g[r][c] = null;
              gained += 120;
            }
          }
        }
      }

      if (poppedCoords.length > 0) {
        setPopRings(poppedCoords);
        if (popTimerRef.current) clearTimeout(popTimerRef.current);
        popTimerRef.current = setTimeout(() => setPopRings([]), 280);
      }

      if (gained > 0) {
        scoreRef.current += gained;
        onScoreChange(scoreRef.current);
      }

      setGrid(g);
      gridRef.current = g;
      setShotPos(null);
      shootingRef.current = false;

      // Check win or game-over
      let remaining = 0;
      let bottomOccupied = false;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          if (g[r][c] !== null) {
            remaining++;
            if (r >= ROWS - 1) bottomOccupied = true;
          }
        }
      }

      if (remaining === 0 && !gameEndedRef.current) {
        gameEndedRef.current = true;
        scoreRef.current += 500;
        onScoreChange(scoreRef.current);
        setGameOver('Board Cleared! (+500 Bonus)');
        onGameEnd(scoreRef.current, true);
        return;
      }

      if (bottomOccupied && !gameEndedRef.current) {
        gameEndedRef.current = true;
        setGameOver('Game Over!');
        onGameEnd(scoreRef.current, false);
        return;
      }

      const next = nextColorRef.current;
      const upcoming = pickAvailableColor(g);
      setCurrentColor(next);
      setNextColor(upcoming);
    },
    [onGameEnd, onScoreChange]
  );

  const fireShot = useCallback(
    (angleRad: number) => {
      if (disabled || shootingRef.current || gameEndedRef.current) return;
      shootingRef.current = true;
      setRecoilY(3.5);
      if (recoilTimerRef.current) clearTimeout(recoilTimerRef.current);
      recoilTimerRef.current = setTimeout(() => setRecoilY(0), 110);
      const m = metricsRef.current;
      const shotColor = currentColorRef.current;
      const speed = 10.5;
      const subSteps = 2;
      let x = m.shooterX;
      let y = m.shooterY;
      let vx = (Math.sin(angleRad) * speed) / subSteps;
      let vy = (-Math.cos(angleRad) * speed) / subSteps;

      const step = () => {
        const curM = metricsRef.current;
        const minX = PAD_X + curM.radius;
        const maxX = curM.boardW - PAD_X - curM.radius;
        const minY = PAD_TOP + curM.radius + 2;

        let hit = false;
        for (let s = 0; s < subSteps; s++) {
          x += vx;
          y += vy;

          // Wall bounce
          if (x <= minX) {
            x = minX;
            vx = Math.abs(vx);
          } else if (x >= maxX) {
            x = maxX;
            vx = -Math.abs(vx);
          }

          // Collision with top or existing bubble
          if (y <= minY) {
            y = minY;
            hit = true;
            break;
          }
          const g = gridRef.current;
          outer: for (let r = 0; r < ROWS; r++) {
            for (let c = 0; c < COLS; c++) {
              if (!g[r][c]) continue;
              const center = getCellCenterFor(r, c, curM);
              if (Math.hypot(center.x - x, center.y - y) <= curM.radius * 1.94) {
                hit = true;
                break outer;
              }
            }
          }
          if (hit) break;
        }

        if (hit) {
          resolveLanding(x, y, shotColor);
          return;
        }

        setShotPos({ x, y, color: shotColor });
        animFrameRef.current = requestAnimationFrame(step);
      };

      animFrameRef.current = requestAnimationFrame(step);
    },
    [disabled, resolveLanding]
  );

  const updateAimFromLocalPoint = useCallback((lx: number, ly: number) => {
    const m = metricsRef.current;
    const dx = lx - m.shooterX;
    const dy = Math.max(24, m.shooterY - ly);
    const rawAngle = Math.atan2(dx, dy);
    const clamped = Math.max(-1.22, Math.min(1.22, rawAngle));
    setAimAngle(clamped);
    return clamped;
  }, []);

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !disabled && !gameEndedRef.current,
      onMoveShouldSetPanResponder: () => !disabled && !gameEndedRef.current,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (evt) => {
        onAimingChange?.(true);
        const { locationX, locationY } = evt.nativeEvent;
        updateAimFromLocalPoint(locationX, locationY);
      },
      onPanResponderMove: (evt) => {
        const { locationX, locationY } = evt.nativeEvent;
        updateAimFromLocalPoint(locationX, locationY);
      },
      onPanResponderRelease: (evt) => {
        onAimingChange?.(false);
        const { locationX, locationY } = evt.nativeEvent;
        const angle = updateAimFromLocalPoint(locationX, locationY);
        fireShot(angle);
      },
      onPanResponderTerminate: () => onAimingChange?.(false),
    })
  ).current;

  // Compute trajectory preview with 1 wall bounce using exact same wall & radius bounds
  const computeGuidePoints = () => {
    const pts: { x1: number; y1: number; x2: number; y2: number }[] = [];
    let x = metrics.shooterX;
    let y = metrics.shooterY;
    let vx = Math.sin(aimAngle);
    let vy = -Math.cos(aimAngle);
    const maxLen = 240;
    let remaining = maxLen;
    const minX = PAD_X + metrics.radius;
    const maxX = metrics.boardW - PAD_X - metrics.radius;
    const minY = PAD_TOP + metrics.radius + 2;

    for (let seg = 0; seg < 2 && remaining > 0; seg++) {
      let tWall = Infinity;
      if (vx < -0.001) tWall = (minX - x) / vx;
      else if (vx > 0.001) tWall = (maxX - x) / vx;

      const t = Math.min(remaining, Math.max(0, tWall));
      const nx = x + vx * t;
      const ny = Math.max(minY, y + vy * t);
      pts.push({ x1: x, y1: y, x2: nx, y2: ny });
      remaining -= t;
      x = nx;
      y = ny;
      vx = -vx;
    }
    return pts;
  };

  const guideSegments = computeGuidePoints();

  const handleWebPointer = (type: 'down' | 'move' | 'up', e: any) => {
    if (disabled || gameEndedRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const lx = e.clientX - rect.left;
    const ly = e.clientY - rect.top;
    if (type === 'down') {
      onAimingChange?.(true);
      updateAimFromLocalPoint(lx, ly);
    } else if (type === 'move') {
      updateAimFromLocalPoint(lx, ly);
    } else if (type === 'up') {
      onAimingChange?.(false);
      const angle = updateAimFromLocalPoint(lx, ly);
      fireShot(angle);
    }
  };

  const dangerY = PAD_TOP + ROWS * metrics.rowH - 2;

  return (
    <View
      style={styles.wrapper}
      onLayout={(e) => {
        const avail = Math.min(340, Math.max(260, Math.floor(e.nativeEvent.layout.width - 8)));
        if (avail > 0 && Math.abs(avail - boardW) > 2) {
          setBoardW(avail);
        }
      }}
    >
      <View
        ref={boardRef}
        style={[styles.board, { width: metrics.boardW, height: metrics.boardH }]}
        {...(Platform.OS !== 'web' ? panResponder.panHandlers : {})}
        {...(Platform.OS === 'web'
          ? ({
              onPointerDown: (e: any) => handleWebPointer('down', e),
              onPointerMove: (e: any) => handleWebPointer('move', e),
              onPointerUp: (e: any) => handleWebPointer('up', e),
            } as any)
          : {})}
      >
        <Svg width={metrics.boardW} height={metrics.boardH}>
          <Defs>
            {Object.values(BUBBLE_SHADES).map((s) => (
              <RadialGradient key={s.id} id={s.id} cx="32%" cy="28%" r="72%">
                <Stop offset="0" stopColor={s.hi} />
                <Stop offset="0.48" stopColor={s.mid} />
                <Stop offset="1" stopColor={s.dark} />
              </RadialGradient>
            ))}
            <LinearGradient id="turretMetal" x1="0" y1="0" x2="1" y2="1">
              <Stop offset="0" stopColor="#DDD6FE" />
              <Stop offset="0.5" stopColor="#7C3AED" />
              <Stop offset="1" stopColor="#4C1D95" />
            </LinearGradient>
          </Defs>

          {/* Danger line */}
          <Line
            x1={0}
            y1={dangerY}
            x2={metrics.boardW}
            y2={dangerY}
            stroke="#FECACA"
            strokeWidth={1.5}
            strokeDasharray="6,4"
          />

          {/* Trajectory Guide */}
          {!shotPos &&
            !gameOver &&
            guideSegments.map((s, idx) => (
              <Line
                key={idx}
                x1={s.x1}
                y1={s.y1}
                x2={s.x2}
                y2={s.y2}
                stroke="#7C3AED"
                strokeWidth={2.5}
                strokeDasharray="6,6"
                opacity={0.65}
              />
            ))}

          {/* Grid Bubbles (3D spherical) */}
          {grid.map((row, r) =>
            row.map((color, c) => {
              if (!color) return null;
              const center = getCellCenterFor(r, c, metrics);
              return renderBubble3D(center.x, center.y, metrics.radius, color, `${r}-${c}`);
            })
          )}

          {/* Pop & Drop Ring Effects */}
          {popRings.map((p) => (
            <G key={`pop-${p.id}`}>
              <Circle
                cx={p.x}
                cy={p.y}
                r={metrics.radius * 1.25}
                fill="none"
                stroke={p.color}
                strokeWidth={2.5}
                opacity={0.75}
              />
              <Circle cx={p.x} cy={p.y} r={metrics.radius * 0.45} fill="#FFFFFF" opacity={0.65} />
            </G>
          ))}

          {/* Moving Shot (3D spherical) */}
          {shotPos && renderBubble3D(shotPos.x, shotPos.y, metrics.radius, shotPos.color, 'moving-shot')}

          {/* Polished 3D Launcher Base, Barrel & Current Bubble (with subtle recoil) */}
          <Circle cx={metrics.shooterX} cy={metrics.shooterY + 3 + recoilY} r={metrics.radius + 8} fill="rgba(33, 26, 53, 0.14)" />
          <Circle cx={metrics.shooterX} cy={metrics.shooterY + recoilY} r={metrics.radius + 7} fill="url(#turretMetal)" stroke="#FFFFFF" strokeWidth={1.5} />
          <Line
            x1={metrics.shooterX}
            y1={metrics.shooterY}
            x2={metrics.shooterX + Math.sin(aimAngle) * 34}
            y2={metrics.shooterY - Math.cos(aimAngle) * 34}
            stroke="#211A35"
            strokeWidth={8}
            strokeLinecap="round"
          />
          <Line
            x1={metrics.shooterX}
            y1={metrics.shooterY}
            x2={metrics.shooterX + Math.sin(aimAngle) * 32}
            y2={metrics.shooterY - Math.cos(aimAngle) * 32}
            stroke="#FACC15"
            strokeWidth={3.5}
            strokeLinecap="round"
          />
          {renderBubble3D(metrics.shooterX, metrics.shooterY, metrics.radius, currentColor, 'shooter-bubble')}

          {/* Next Bubble Preview */}
          <Circle cx={metrics.shooterX + 54} cy={metrics.shooterY + 5} r={metrics.radius * 0.85} fill="#EDE9FE" stroke="#C4B5FD" strokeWidth={1.5} />
          {renderBubble3D(metrics.shooterX + 54, metrics.shooterY + 4, metrics.radius * 0.68, nextColor, 'next-bubble')}
        </Svg>

        {gameOver && (
          <View style={styles.overlay}>
            <Text style={styles.overlayText}>{gameOver}</Text>
          </View>
        )}
      </View>

      <Text style={styles.hint}>
        Aim karne ke liye drag/move karein aur shoot karne ke liye release/tap karein (3+ match pop)
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: { alignItems: 'center' },
  board: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    overflow: 'hidden',
    position: 'relative',
    ...(Platform.OS === 'web' ? ({ touchAction: 'none', userSelect: 'none', cursor: 'crosshair' } as any) : {}),
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayText: { color: '#FFFFFF', fontSize: 20, fontWeight: '900' },
  hint: { fontSize: 11.5, color: '#64748B', marginTop: 10, textAlign: 'center', fontWeight: '600' },
});
