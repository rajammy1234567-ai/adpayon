import React, { useEffect } from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import * as ExpoSplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import './src/i18n';
import { RootNavigator } from './src/navigation/RootNavigator';
import { FeedbackHost } from './src/components/ui/FeedbackHost';
import { AdProvider } from './src/components/ads/AdProvider';

if (Platform.OS !== 'web') {
  ExpoSplashScreen.preventAutoHideAsync().catch(() => {});
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 15_000, // Reflect Admin-published updates within 15-20s
      refetchInterval: 20_000,
      refetchOnWindowFocus: true,
    },
  },
});

export default function App() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (status: AppStateStatus) => {
      focusManager.setFocused(status === 'active');
    });
    return () => sub.remove();
  }, []);

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AdProvider>
          <StatusBar style="dark" />
          <RootNavigator />
          <FeedbackHost />
        </AdProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}
