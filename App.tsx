import { ActivityIndicator, Platform, SafeAreaView, StatusBar as RNStatusBar, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { ClerkLoaded, ClerkLoading, ClerkProvider, SignedIn, SignedOut, tokenCache } from '@clerk/clerk-expo';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';

import { queryClient, queryCachePersister } from './src/lib/query';
import { LoginScreen } from './src/features/auth/login-screen';
import { ProtectedHome } from './src/features/home/protected-home';

export default function App() {
  const androidStatusBarHeight = Platform.OS === 'android' && RNStatusBar.currentHeight ? RNStatusBar.currentHeight : 24;
  const contentPaddingStyle = { paddingTop: androidStatusBarHeight };

  if (!process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    return (
      <SafeAreaView style={[styles.loadingWrap]}>
        <StatusBar style="dark" backgroundColor="#f7f8fb" translucent={false} />
        <Text style={styles.loadingText}>Clerk key missing</Text>
        <Text style={styles.mutedText}>
          Set EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY in your local environment (.env) and restart Metro.
        </Text>
      </SafeAreaView>
    );
  }

  return (
    <PersistQueryClientProvider
      client={queryClient}
      persistOptions={{
        persister: queryCachePersister,
        maxAge: 1000 * 60 * 60 * 24,
        buster: 'tecora-v1-cache',
      }}
      onSuccess={() => {
        queryClient.resumePausedMutations();
      }}
    >
      <ClerkProvider publishableKey={process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY} tokenCache={tokenCache}>
        <StatusBar style="dark" backgroundColor="#f8fbff" translucent={false} />
        <SafeAreaView style={[styles.shell, contentPaddingStyle]}>
          <ClerkLoaded>
            <SignedOut>
              <LoginScreen />
            </SignedOut>
            <SignedIn>
              <ProtectedHome />
            </SignedIn>
          </ClerkLoaded>
          <ClerkLoading>
            <View style={styles.loadingWrap}>
              <StatusBar style="dark" backgroundColor="#f7f8fb" translucent={false} />
              <ActivityIndicator />
              <Text style={styles.loadingText}>Loading session...</Text>
            </View>
          </ClerkLoading>
        </SafeAreaView>
      </ClerkProvider>
    </PersistQueryClientProvider>
  );
}

const styles = StyleSheet.create({
  loadingWrap: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f7f8fb',
    gap: 12,
  },
  loadingText: {
    color: '#5b6472',
    fontSize: 16,
  },
  mutedText: {
    marginTop: 8,
    color: '#64748b',
    textAlign: 'center',
    maxWidth: '90%',
  },
  shell: {
    flex: 1,
    backgroundColor: '#f8fbff',
  },
});
