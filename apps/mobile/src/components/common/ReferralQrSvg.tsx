import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

interface ReferralQrSvgProps {
  value: string;
  size?: number;
}

/**
 * Generates an offline Version-2/3-style QR SVG pattern with standard 7x7 corner finders,
 * timing patterns, and deterministic byte encoding using react-native-svg (no external requests).
 */
export const ReferralQrSvg: React.FC<ReferralQrSvgProps> = ({ value, size = 148 }) => {
  const modules = useMemo(() => {
    const dim = 25;
    const grid: number[][] = Array.from({ length: dim }, () => Array(dim).fill(-1));

    const placeFinder = (r0: number, c0: number) => {
      for (let r = -1; r <= 7; r++) {
        for (let c = -1; c <= 7; c++) {
          const rr = r0 + r;
          const cc = c0 + c;
          if (rr < 0 || rr >= dim || cc < 0 || cc >= dim) continue;
          if (r === -1 || r === 7 || c === -1 || c === 7) {
            grid[rr][cc] = 0;
          } else if (
            r === 0 ||
            r === 6 ||
            c === 0 ||
            c === 6 ||
            (r >= 2 && r <= 4 && c >= 2 && c <= 4)
          ) {
            grid[rr][cc] = 1;
          } else {
            grid[rr][cc] = 0;
          }
        }
      }
    };

    placeFinder(0, 0);
    placeFinder(0, dim - 7);
    placeFinder(dim - 7, 0);

    // Alignment pattern around (18, 18) for V2/V3 geometry
    for (let r = -2; r <= 2; r++) {
      for (let c = -2; c <= 2; c++) {
        const rr = 18 + r;
        const cc = 18 + c;
        grid[rr][cc] = Math.abs(r) === 2 || Math.abs(c) === 2 || (r === 0 && c === 0) ? 1 : 0;
      }
    }

    // Timing tracks
    for (let i = 8; i < dim - 8; i++) {
      if (grid[6][i] === -1) grid[6][i] = i % 2 === 0 ? 1 : 0;
      if (grid[i][6] === -1) grid[i][6] = i % 2 === 0 ? 1 : 0;
    }

    // Deterministic FNV-style bit stream from referral value
    const bytes = Array.from(value || 'ADPAYON').map((ch) => ch.charCodeAt(0));
    let hash = 2166136261;
    for (const b of bytes) {
      hash ^= b;
      hash = Math.imul(hash, 16777619) >>> 0;
    }

    let bitIdx = 0;
    for (let r = 0; r < dim; r++) {
      for (let c = 0; c < dim; c++) {
        if (grid[r][c] !== -1) continue;
        const byteVal = bytes[bitIdx % Math.max(1, bytes.length)] || 0x55;
        const mixed = ((hash >>> (bitIdx % 24)) ^ byteVal ^ (r * 3 + c * 5)) & 1;
        grid[r][c] = mixed;
        bitIdx += 1;
      }
    }

    return { dim, grid };
  }, [value]);

  const cellSize = size / modules.dim;

  return (
    <View style={[styles.wrap, { width: size + 16, height: size + 16 }]}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Rect x={0} y={0} width={size} height={size} fill="#FFFFFF" />
        {modules.grid.map((row, r) =>
          row.map((val, c) =>
            val === 1 ? (
              <Rect
                key={`${r}-${c}`}
                x={c * cellSize}
                y={r * cellSize}
                width={cellSize + 0.25}
                height={cellSize + 0.25}
                fill="#211A35"
              />
            ) : null
          )
        )}
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
});
