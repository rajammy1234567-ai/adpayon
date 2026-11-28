export const THEME = {
  colors: {
    // Light Theme Surfaces (White-dominant + Very Light Violet)
    background: '#F8F7FC',
    surface: '#FFFFFF',
    surfaceSubtle: '#F3EFFD',
    surfaceElevated: '#FFFFFF',
    border: '#ECE8F3',
    borderSubtle: '#F3EFFD',

    // Violet Brand & Primary Actions
    primary: '#7C3AED',
    primaryDark: '#5B21B6',
    primaryLight: '#8B5CF6',
    primaryGlow: 'rgba(124, 58, 237, 0.14)',
    primarySubtle: '#F3EFFD',

    // Violet Gradients
    gradientPurpleStart: '#7C3AED',
    gradientPurpleMid: '#5B21B6',
    gradientPurpleEnd: '#8B5CF6',

    // Success (Green for verified status)
    emerald: '#16A34A',
    emeraldDark: '#15803D',
    emeraldLight: '#22C55E',
    emeraldGlow: 'rgba(22, 163, 74, 0.10)',
    emeraldSubtle: '#F0FDF4',

    // Warm Yellow & Gold Accents (Dark readable text #211A35 on yellow!)
    gold: '#FACC15',
    goldLight: '#FACC15',
    goldAccent: '#EAB308',
    goldDark: '#211A35',
    goldGlow: 'rgba(250, 204, 21, 0.20)',
    goldSubtle: '#FEFCE8',

    // Earn Activity Palette (Exact match to reference grid)
    activityVideo: '#EF4444',
    activityNews: '#3B82F6',
    activityQuiz: '#8B5CF6',
    activitySpin: '#F97316',
    activityScratch: '#10B981',
    activityPuzzle: '#EC4899',
    activityGame: '#6366F1',
    activityOffer: '#7C3AED',
    activityRefer: '#F59E0B',

    // Cyan / Info
    cyan: '#0284C7',
    cyanGlow: 'rgba(2, 132, 199, 0.10)',

    // Danger / Error
    danger: '#EF4444',
    dangerGlow: 'rgba(239, 68, 68, 0.10)',

    warning: '#F59E0B',
    info: '#3B82F6',

    // Accessible Text Hierarchy
    textPrimary: '#211A35',
    textSecondary: '#716A80',
    textMuted: '#716A80',
    textDisabled: '#9CA3AF',
    textInverse: '#FFFFFF',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    xxl: 24,
    xxxl: 32,
  },
  borderRadius: {
    xs: 4,
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    full: 9999,
  },
  shadows: {
    card: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.05,
      shadowRadius: 8,
      elevation: 2,
    },
    floating: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.10,
      shadowRadius: 16,
      elevation: 8,
    },
    modal: {
      shadowColor: '#0F172A',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.15,
      shadowRadius: 24,
      elevation: 12,
    },
  },
  typography: {
    h1: { fontSize: 22, fontWeight: '900' as const, color: '#0F172A' },
    h2: { fontSize: 18, fontWeight: '900' as const, color: '#0F172A' },
    h3: { fontSize: 16, fontWeight: '800' as const, color: '#0F172A' },
    body: { fontSize: 14, fontWeight: '500' as const, color: '#475569' },
    caption: { fontSize: 12, fontWeight: '600' as const, color: '#64748B' },
    button: { fontSize: 15, fontWeight: '800' as const },
  },
  layout: {
    pagePadding: 16,
    cardRadius: 18,
    buttonHeight: 48,
    inputHeight: 48,
  },
  glass: {
    surface: 'rgba(255, 255, 255, 0.84)',
    surfaceStrong: 'rgba(255, 255, 255, 0.93)',
    surfaceInput: 'rgba(255, 255, 255, 0.96)',
    surfaceViolet: 'rgba(243, 239, 253, 0.84)',
    surfaceGold: 'rgba(254, 252, 232, 0.88)',
    border: 'rgba(124, 58, 237, 0.14)',
    borderStrong: 'rgba(124, 58, 237, 0.22)',
    highlightTop: 'rgba(255, 255, 255, 0.96)',
    lipBottom: 'rgba(212, 204, 230, 0.88)',
    backdrop: 'rgba(33, 26, 53, 0.44)',
    orbViolet: 'rgba(124, 58, 237, 0.08)',
    orbGold: 'rgba(250, 204, 21, 0.12)',
  },
};
