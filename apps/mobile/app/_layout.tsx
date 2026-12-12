import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Stack } from 'expo-router';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 30_000,
    },
  },
});

const RouterStack = Stack as unknown as React.ComponentType<{
  screenOptions?: Record<string, unknown>;
  children?: React.ReactNode;
}> & {
  Screen: React.ComponentType<{ name: string; options?: Record<string, unknown> }>;
};

export default function RootLayout() {
  return (
    <QueryClientProvider client={queryClient}>
      <RouterStack
        screenOptions={{
          headerStyle: { backgroundColor: '#0B6E4F' },
          headerTintColor: '#FFFFFF',
          headerTitleStyle: { fontWeight: '700' },
        }}
      >
        <RouterStack.Screen name="index" options={{ title: 'Carry My Parcel ZW' }} />
        <RouterStack.Screen name="verify-account" options={{ title: 'Verify Account' }} />
        <RouterStack.Screen name="live-tracking" options={{ title: 'Live GPS Tracking' }} />
        <RouterStack.Screen name="create-parcel" options={{ title: 'Send a Parcel' }} />
        <RouterStack.Screen name="publish-journey" options={{ title: 'Publish Journey' }} />
        <RouterStack.Screen name="earnings" options={{ title: 'Earnings & Payouts' }} />
      </RouterStack>
    </QueryClientProvider>
  );
}
