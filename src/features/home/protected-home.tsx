import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useAuth, useClerk, useUser } from '@clerk/clerk-expo';
import { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import type { AppStackParamList } from '../navigation/signed-in-stack';

export function ProtectedHome() {
  const drawerWidth = 270;
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const insets = useSafeAreaInsets();
  const { user } = useUser();
  const { signOut } = useClerk();
  const { getToken } = useAuth();
  const [devModeEnabled, setDevModeEnabled] = useState(false);
  const [tokenSnippet, setTokenSnippet] = useState('Hidden until requested');
  const [activeSection, setActiveSection] = useState<'home' | 'ordenes' | 'developer'>('home');
  const [isMenuVisible, setIsMenuVisible] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const drawerOffset = useRef(new Animated.Value(-drawerWidth)).current;
  const edgeSwipeThreshold = 44;
  const edgeSwipeWidth = 70;
  const edgeVelocityThreshold = 0.12;

  const swipeResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onStartShouldSetPanResponderCapture: () => false,
      onMoveShouldSetPanResponder: (_, gestureState) => {
        if (isMenuOpen) {
          return false;
        }

        const fromEdge = gestureState.x0 <= edgeSwipeWidth;
        const movePastHorizontal = Math.abs(gestureState.dx) > Math.abs(gestureState.dy) + 6;
        return fromEdge && movePastHorizontal && gestureState.dx > 0;
      },
      onMoveShouldSetPanResponderCapture: (_, gestureState) => {
        if (isMenuOpen) {
          return false;
        }

        const fromEdge = gestureState.x0 <= edgeSwipeWidth;
        const movePastHorizontal = Math.abs(gestureState.dx) > Math.abs(gestureState.dy) + 6;
        return fromEdge && movePastHorizontal && gestureState.dx > 0;
      },
      onPanResponderRelease: (_, gestureState) => {
        const startedFromEdge = gestureState.x0 <= edgeSwipeWidth;
        const swipedFarEnough = gestureState.dx >= edgeSwipeThreshold;
        const swipedFastEnough = gestureState.vx > edgeVelocityThreshold;

        if (startedFromEdge && (swipedFarEnough || swipedFastEnough)) {
          openDrawer();
        }
      },
      onPanResponderTerminate: () => {
        return;
      },
    }),
  ).current;

  const refreshTokenPreview = async () => {
    const token = await getToken();
    if (!token) {
      setTokenSnippet('No token available');
      return;
    }

    setTokenSnippet(`${token.slice(0, 20)}...`);
  };

  const openDrawer = () => {
    setIsMenuVisible(true);
    setIsMenuOpen(true);
  };

  const closeDrawer = () => {
    setIsMenuOpen(false);
    Animated.timing(drawerOffset, {
      toValue: -drawerWidth,
      duration: 220,
      useNativeDriver: true,
    }).start(() => {
      setIsMenuVisible(false);
    });
  };

  const openHome = () => {
    setActiveSection('home');
    closeDrawer();
  };

  const openOrdenes = () => {
    setActiveSection('ordenes');
    closeDrawer();
  };

  const openDeveloper = () => {
    setActiveSection('developer');
    closeDrawer();
  };

  useEffect(() => {
    if (isMenuOpen) {
      Animated.timing(drawerOffset, {
        toValue: 0,
        duration: 220,
        useNativeDriver: true,
      }).start();
    }
  }, [isMenuOpen, drawerOffset]);

  const overlayOpacity = drawerOffset.interpolate({
    inputRange: [-drawerWidth, 0],
    outputRange: [0, 0.45],
    extrapolate: 'clamp',
  });

  const menuTranslate = { transform: [{ translateX: drawerOffset }] };

  return (
    <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']} {...swipeResponder.panHandlers}>
      <View style={[styles.header, { paddingTop: insets.top + 12 }]}>
        <Pressable onPress={openDrawer} style={styles.menuButton} accessibilityRole="button" accessibilityLabel="Open menu">
          <View style={styles.menuIcon}>
            <View style={styles.menuBar} />
            <View style={styles.menuBar} />
            <View style={styles.menuBar} />
          </View>
        </Pressable>
        <Text style={styles.titleInline}>Tecora</Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView contentContainerStyle={styles.scroll}>
        <Text style={styles.sectionHeader}>Hola, {user?.firstName ?? 'técnico'}</Text>
        <Text style={styles.subtitle}>Signed in as {user?.firstName ?? user?.emailAddresses?.[0]?.emailAddress}</Text>

        {activeSection === 'home' && <WorkInProgressSection onOpenDemo={() => navigation.navigate('DemoForm')} />}
        {activeSection === 'ordenes' && <OrdenesSection />}
        {activeSection === 'developer' && (
          <DeveloperSection
            devModeEnabled={devModeEnabled}
            onToggleDeveloperMode={() => {
              setDevModeEnabled(value => !value);
            }}
            tokenSnippet={tokenSnippet}
            onRefreshToken={refreshTokenPreview}
            onSignOut={() => void signOut()}
          />
        )}
      </ScrollView>

      {isMenuVisible && (
        <>
          <Animated.View style={[styles.backdrop, { opacity: overlayOpacity }]}>
            <Pressable style={styles.backdropTouch} onPress={closeDrawer} />
          </Animated.View>
          <Animated.View style={[styles.drawer, menuTranslate]}>
            <View style={{ paddingTop: insets.top + 8 }}>
              <Text style={styles.menuTitle}>Menu</Text>
            </View>
            <Pressable
              style={[styles.menuItem, activeSection === 'home' ? styles.menuItemActive : undefined]}
              onPress={openHome}
            >
              <Text style={styles.menuItemText}>Home</Text>
            </Pressable>
            <Pressable
              style={[styles.menuItem, activeSection === 'ordenes' ? styles.menuItemActive : undefined]}
              onPress={openOrdenes}
            >
              <Text style={styles.menuItemText}>Ordenes</Text>
            </Pressable>
            <Pressable
              style={[styles.menuItem, activeSection === 'developer' ? styles.menuItemActive : undefined]}
              onPress={openDeveloper}
            >
              <Text style={styles.menuItemText}>Developer settings</Text>
            </Pressable>
            <Text style={styles.menuSection}>Actions</Text>
            <Pressable style={styles.menuItem} onPress={() => void signOut()}>
              <Text style={[styles.menuItemText, { color: '#dc2626' }]}>Sign out</Text>
            </Pressable>
            <Pressable style={styles.closeItem} onPress={closeDrawer}>
              <Text style={styles.closeText}>Close menu</Text>
            </Pressable>
            <Text style={styles.menuHint}>Use this drawer to switch between Home, Ordenes and developer tools.</Text>
          </Animated.View>
        </>
      )}
    </SafeAreaView>
  );
}

function WorkInProgressSection({ onOpenDemo }: { onOpenDemo: () => void }) {
  return (
    <View style={styles.row}>
      <Text style={styles.sectionHeader}>Work in progress</Text>
      <Text style={styles.cardText}>Home is focused on v1 iteration. Full technician workflows will arrive next.</Text>
      <Pressable style={styles.demoButton} onPress={onOpenDemo}>
        <Text style={styles.demoButtonText}>Demo</Text>
      </Pressable>
      <Text style={styles.muted}>Use this shortcut to open the local-only form prototype behind login.</Text>
    </View>
  );
}

function OrdenesSection() {
  return (
    <View style={styles.row}>
      <Text style={styles.sectionHeader}>Ordenes</Text>
      <Text style={styles.cardText}>Ordenes module placeholder. Here we will display assigned work orders.</Text>
      <Text style={styles.muted}>Planned fields: order list, status, priority, and sync state.</Text>
    </View>
  );
}

function DeveloperSection({
  devModeEnabled,
  onToggleDeveloperMode,
  tokenSnippet,
  onRefreshToken,
  onSignOut,
}: {
  devModeEnabled: boolean;
  onToggleDeveloperMode: () => void;
  tokenSnippet: string;
  onRefreshToken: () => void;
  onSignOut: () => void;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.sectionHeader}>Developer settings</Text>
      <Text style={styles.cardText}>Use this screen for debug toggles and environment validation.</Text>
      <Pressable style={styles.menuItem} onPress={onToggleDeveloperMode}>
        <Text style={styles.menuItemText}>Developer mode: {devModeEnabled ? 'ON' : 'OFF'}</Text>
      </Pressable>
      <Pressable style={styles.menuItem} onPress={onRefreshToken}>
        <Text style={styles.menuItemText}>Preview Clerk session token</Text>
      </Pressable>
      <Text style={styles.cardText}>Session token snippet: {tokenSnippet}</Text>
      <Pressable style={styles.menuItemDanger} onPress={onSignOut}>
        <Text style={styles.menuItemDangerText}>Sign out</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8fbff',
  },
  scroll: {
    padding: 24,
    gap: 16,
  },
  header: {
    paddingBottom: 8,
    paddingHorizontal: 16,
    backgroundColor: '#f8fbff',
    borderBottomWidth: 1,
    borderBottomColor: '#e2e8f0',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  menuButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#1d4ed8',
    borderRadius: 8,
  },
  menuIcon: {
    width: 16,
    gap: 4,
  },
  menuBar: {
    width: 16,
    height: 2,
    backgroundColor: '#fff',
    borderRadius: 2,
  },
  titleInline: {
    fontSize: 20,
    color: '#0b1a2f',
    fontWeight: '700',
  },
  headerSpacer: {
    flex: 1,
  },
  subtitle: {
    fontSize: 16,
    color: '#475569',
    marginTop: 6,
    marginBottom: 16,
  },
  sectionHeader: {
    fontSize: 16,
    color: '#0b1a2f',
    marginBottom: 8,
    fontWeight: '600',
  },
  row: {
    backgroundColor: '#fff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#dbe4f0',
    padding: 16,
    marginBottom: 8,
  },
  cardText: {
    color: '#334155',
    fontSize: 16,
    marginBottom: 8,
  },
  demoButton: {
    marginTop: 6,
    marginBottom: 8,
    backgroundColor: '#2563eb',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  demoButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
  },
  muted: {
    color: '#64748b',
    fontSize: 12,
  },
  backdrop: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    zIndex: 2,
  },
  backdropTouch: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 3,
  },
  drawer: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: 270,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#dbe4f0',
    padding: 14,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 10,
    elevation: 8,
    zIndex: 4,
  },
  menuTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0b1a2f',
    marginBottom: 4,
  },
  menuSection: {
    fontSize: 12,
    textTransform: 'uppercase',
    color: '#475569',
    marginBottom: 4,
    marginTop: 2,
  },
  menuItem: {
    backgroundColor: '#f1f5f9',
    borderRadius: 8,
    padding: 10,
  },
  menuItemActive: {
    backgroundColor: '#dbeafe',
  },
  menuItemText: {
    color: '#0f172a',
    fontSize: 16,
  },
  closeItem: {
    marginTop: 6,
    backgroundColor: '#dbeafe',
    borderRadius: 8,
    padding: 10,
  },
  closeText: {
    color: '#1e40af',
    fontSize: 15,
    fontWeight: '600',
  },
  menuHint: {
    color: '#64748b',
    fontSize: 12,
    marginTop: 4,
  },
  menuItemDanger: {
    marginTop: 8,
    backgroundColor: '#fee2e2',
    borderRadius: 8,
    padding: 10,
  },
  menuItemDangerText: {
    color: '#b91c1c',
    fontWeight: '600',
    fontSize: 16,
  },
});
