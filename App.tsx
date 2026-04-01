import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { ClerkLoaded, ClerkLoading, ClerkProvider, SignedIn, SignedOut } from '@clerk/clerk-expo';
import { tokenCache } from '@clerk/clerk-expo/token-cache';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { queryClient, queryCachePersister } from './src/lib/query';
import { LoginScreen } from './src/features/auth/login-screen';
import { SignedInStack } from './src/features/navigation/signed-in-stack';

export default function App() {
  if (!process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.loadingWrap}>
          <StatusBar style="dark" backgroundColor="#f7f8fb" translucent={false} />
          <Text style={styles.loadingText}>Falta la clave de Clerk</Text>
          <Text style={styles.mutedText}>
            Configura EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY en tu entorno local (.env) y reinicia Metro.
          </Text>
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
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
          <View style={styles.shell}>
            <ClerkLoaded>
              <SignedOut>
                <SafeAreaView style={styles.authShell}>
                  <LoginScreen />
                </SafeAreaView>
              </SignedOut>
              <SignedIn>
                <SignedInStack />
              </SignedIn>
            </ClerkLoaded>
            <ClerkLoading>
              <SafeAreaView style={styles.loadingWrap}>
                <StatusBar style="dark" backgroundColor="#f7f8fb" translucent={false} />
                <ActivityIndicator />
                <Text style={styles.loadingText}>Cargando sesión...</Text>
              </SafeAreaView>
            </ClerkLoading>
          </View>
        </ClerkProvider>
      </PersistQueryClientProvider>
    </SafeAreaProvider>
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
  authShell: {
    flex: 1,
    backgroundColor: '#f8fbff',
  },
});
