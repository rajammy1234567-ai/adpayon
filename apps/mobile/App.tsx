import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import './src/i18n';
import { RootNavigator } from './src/navigation/RootNavigator';
import { FeedbackHost } from './src/components/ui/FeedbackHost';
import { AdProvider } from './src/components/ads/AdProvider';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 1000 * 60 * 5, // 5 minutes
    },
  },
});

export default function App() {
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
