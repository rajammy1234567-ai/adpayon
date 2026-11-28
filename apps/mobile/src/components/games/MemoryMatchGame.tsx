import React, { useEffect, useRef, useState } from 'react';
import { Dimensions, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

const SYMBOLS = ['★', '◆', '●', '▲', '♥', '♣', '☀', '⚡'];
const COLORS = ['#EF4444', '#3B82F6', '#10B981', '#F59E0B', '#EC4899', '#8B5CF6', '#EA580C', '#0EA5E9'];

interface Card {
  id: number;
  pairId: number;
  symbol: string;
  color: string;
  flipped: boolean;
  matched: boolean;
}

function buildDeck(): Card[] {
  const deck: Card[] = [];
  SYMBOLS.forEach((symbol, pairId) => {
    deck.push({ id: pairId * 2, pairId, symbol, color: COLORS[pairId], flipped: false, matched: false });
    deck.push({ id: pairId * 2 + 1, pairId, symbol, color: COLORS[pairId], flipped: false, matched: false });
  });
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

const BOARD_SIZE = Math.min(320, Math.max(264, Dimensions.get('window').width - 56));
const GAP = 8;
const CARD_SIZE = Math.floor((BOARD_SIZE - GAP * 3) / 4);

interface Props {
  disabled?: boolean;
  resetSignal: number;
  onScoreChange: (score: number) => void;
  onGameEnd: (finalScore: number, won: boolean) => void;
}

export const MemoryMatchGame: React.FC<Props> = ({
  disabled,
  resetSignal,
  onScoreChange,
  onGameEnd,
}) => {
  const [cards, setCards] = useState<Card[]>(() => buildDeck());
  const [selected, setSelected] = useState<number[]>([]);
  const [moves, setMoves] = useState(0);
  const [locked, setLocked] = useState(false);
  const scoreRef = useRef(0);
  const timerRef = useRef<any>(null);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setCards(buildDeck());
    setSelected([]);
    setMoves(0);
    setLocked(false);
    scoreRef.current = 0;
    onScoreChange(0);
  }, [resetSignal, onScoreChange]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleFlip = (index: number) => {
    if (disabled || locked) return;
    const card = cards[index];
    if (!card || card.flipped || card.matched) return;

    const updated = cards.map((c, i) => (i === index ? { ...c, flipped: true } : c));
    setCards(updated);

    const nextSelected = [...selected, index];
    setSelected(nextSelected);

    if (nextSelected.length === 2) {
      const nextMoves = moves + 1;
      setMoves(nextMoves);
      const [firstIdx, secondIdx] = nextSelected;
      const first = updated[firstIdx];
      const second = updated[secondIdx];

      if (first.pairId === second.pairId) {
        const matchedDeck = updated.map((c, i) =>
          i === firstIdx || i === secondIdx ? { ...c, matched: true } : c
        );
        setCards(matchedDeck);
        setSelected([]);
        scoreRef.current += 150;
        onScoreChange(scoreRef.current);

        if (matchedDeck.every((c) => c.matched)) {
          const bonus = Math.max(100, 400 - nextMoves * 10);
          scoreRef.current += bonus;
          onScoreChange(scoreRef.current);
          onGameEnd(scoreRef.current, true);
        }
      } else {
        setLocked(true);
        timerRef.current = setTimeout(() => {
          setCards((prev) =>
            prev.map((c, i) =>
              i === firstIdx || i === secondIdx ? { ...c, flipped: false } : c
            )
          );
          setSelected([]);
          setLocked(false);
        }, 700);
      }
    }
  };

  const matchedPairs = cards.filter((c) => c.matched).length / 2;

  return (
    <View style={styles.wrapper}>
      <View style={styles.statsRow}>
        <Text style={styles.statText}>Moves: {moves}</Text>
        <Text style={styles.statText}>Pairs: {matchedPairs} / {SYMBOLS.length}</Text>
      </View>

      <View style={[styles.grid, { width: BOARD_SIZE }]}>
        {cards.map((card, idx) => {
          const isOpen = card.flipped || card.matched;
          return (
            <TouchableOpacity
              key={card.id}
              activeOpacity={0.8}
              onPress={() => handleFlip(idx)}
              style={[
                styles.card,
                { width: CARD_SIZE, height: CARD_SIZE },
                isOpen ? styles.cardOpen : styles.cardHidden,
                card.matched && styles.cardMatched,
              ]}
            >
              <Text style={[styles.cardText, isOpen && { color: card.color }]}>
                {isOpen ? card.symbol : '?'}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={styles.hint}>Cards flip karke sabhi 8 pairs match karein</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: { alignItems: 'center' },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: BOARD_SIZE,
    marginBottom: 10,
  },
  statText: { fontSize: 13, fontWeight: '800', color: '#334155' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  card: {
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderBottomWidth: 4,
    shadowColor: '#211A35',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.12,
    shadowRadius: 5,
    elevation: 3,
  },
  cardHidden: {
    backgroundColor: '#7C3AED',
    borderColor: '#8B5CF6',
    borderBottomColor: '#4C1D95',
  },
  cardOpen: {
    backgroundColor: '#FFFFFF',
    borderColor: '#E2E8F0',
    borderBottomColor: '#CBD5E1',
  },
  cardMatched: {
    backgroundColor: '#FEFCE8',
    borderColor: '#FACC15',
    borderBottomColor: '#CA8A04',
  },
  cardText: { fontSize: 26, fontWeight: '900', color: '#FFFFFF' },
  hint: { fontSize: 11.5, color: '#64748B', marginTop: 10, fontWeight: '600' },
});
