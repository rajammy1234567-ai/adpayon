import { apiClient } from './client';

export interface PlayEarnActivityStatus {
  activityType: 'SPIN_WHEEL' | 'SCRATCH_CARD' | 'NUMBER_PUZZLE' | 'QUIZ' | 'GAME_ZONE';
  title: string;
  description: string;
  icon: string;
  dailyLimit: number;
  attemptsUsedToday: number;
  attemptsRemainingToday: number;
  minPoints: number;
  maxPoints: number;
  enabled: boolean;
  spinSegments: number[];
}

interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
}

export async function fetchPlayEarnActivitiesApi(): Promise<PlayEarnActivityStatus[]> {
  const res = await apiClient<ApiResponse<PlayEarnActivityStatus[]>>('/play-earn/activities', {
    method: 'GET',
    requiresAuth: true,
  });
  return res.data;
}

export async function spinWheelApi(): Promise<{
  attemptId: string;
  segmentIndex: number;
  segments: number[];
  pointsAwarded: number;
  status: string;
  message: string;
  remainingAttempts: number;
}> {
  const res = await apiClient<ApiResponse<any>>('/play-earn/spin', {
    method: 'POST',
    requiresAuth: true,
  });
  return res.data;
}

export interface ScratchCardItem {
  cardId: string;
  attemptNumber: number;
  status: 'IN_PROGRESS' | 'COMPLETED';
  isRevealed: boolean;
  rewardPoints: number;
}

export async function getScratchStateApi(): Promise<{
  enabled: boolean;
  dailyLimit: number;
  minPoints: number;
  maxPoints: number;
  attemptsUsedToday: number;
  completedCount: number;
  remainingCards: number;
  activeCard: ScratchCardItem | null;
  cards: ScratchCardItem[];
}> {
  const res = await apiClient<ApiResponse<any>>('/play-earn/scratch/state', {
    method: 'GET',
    requiresAuth: true,
  });
  return res.data;
}

export async function startScratchCardApi(): Promise<{
  cardId: string;
  attemptNumber: number;
  rewardPoints: number;
  isRevealed: boolean;
  status: string;
  remainingCards: number;
}> {
  const res = await apiClient<ApiResponse<any>>('/play-earn/scratch/start', {
    method: 'POST',
    requiresAuth: true,
  });
  return res.data;
}

export async function completeScratchCardApi(
  cardId: string,
  scratchedPercent: number
): Promise<{
  cardId: string;
  revealedPoints: number;
  isRevealed: boolean;
  status: string;
  message: string;
  remainingCards: number;
}> {
  const res = await apiClient<ApiResponse<any>>('/play-earn/scratch/complete', {
    method: 'POST',
    requiresAuth: true,
    body: JSON.stringify({ cardId, scratchedPercent }),
  });
  return res.data;
}

export async function startPuzzleApi(): Promise<{
  attemptId: string;
  initialBoard: number[];
  rewardPoints: number;
  timeLimitSeconds: number;
  dailyLimit: number;
  remainingAttempts: number;
}> {
  const res = await apiClient<ApiResponse<any>>('/play-earn/puzzle/start', {
    method: 'POST',
    requiresAuth: true,
  });
  return res.data;
}

export async function validatePuzzleApi(payload: {
  attemptId: string;
  finalBoard: number[];
  moves: number;
  elapsedSeconds: number;
}): Promise<{
  attemptId: string;
  pointsAwarded: number;
  status: string;
  message: string;
  remainingAttempts: number;
}> {
  const res = await apiClient<ApiResponse<any>>('/play-earn/puzzle/validate', {
    method: 'POST',
    requiresAuth: true,
    body: JSON.stringify(payload),
  });
  return res.data;
}

export async function startGameZoneApi(gameId: 'BUBBLE' | '2048' | 'MEMORY' | 'WORD'): Promise<{
  attemptId: string;
  gameId: string;
  dailyLimit: number;
  remainingAttempts: number;
  minPoints: number;
  maxPoints: number;
}> {
  const res = await apiClient<ApiResponse<any>>('/play-earn/game-zone/start', {
    method: 'POST',
    requiresAuth: true,
    body: JSON.stringify({ gameId }),
  });
  return res.data;
}

export async function completeGameZoneApi(payload: {
  attemptId: string;
  gameId: 'BUBBLE' | '2048' | 'MEMORY' | 'WORD';
  score: number;
  durationSeconds: number;
  stats?: Record<string, any>;
}): Promise<{
  attemptId: string;
  gameId: string;
  score: number;
  pointsAwarded: number;
  status: string;
  message: string;
  remainingAttempts: number;
}> {
  const res = await apiClient<ApiResponse<any>>('/play-earn/game-zone/complete', {
    method: 'POST',
    requiresAuth: true,
    body: JSON.stringify(payload),
  });
  return res.data;
}
