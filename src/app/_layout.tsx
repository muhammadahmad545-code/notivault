import { ErrorBoundary, ThemeProvider, ToastProvider, useBasaltFonts, useTheme } from '@basalt/core';
import { LockGate } from '@basalt/core/src/lock/LockGate';
import { Stack } from 'expo-router/stack';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Setup } from '../components/Setup';
import { clearExports } from '../lib/exportCsv';
import { ACCENT, lockSetting, setupSetting, syncNative } from '../lib/settings';

SplashScreen.preventAutoHideAsync().catch(() => {});

function Navigator() {
  const { colors, scheme, reduceMotion } = useTheme();
  const [ready] = setupSetting.use();
  return (
    <>
      <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
      {ready ? <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: reduceMotion ? 'fade' : 'slide_from_right' }} /> : <Setup />}
    </>
  );
}

export default function RootLayout() {
  const fontsReady = useBasaltFonts();

  useEffect(() => {
    syncNative();
    clearExports();
  }, []);

  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync().catch(() => {});
  }, [fontsReady]);

  if (!fontsReady) return null;

  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <ThemeProvider accent={ACCENT}>
            <ToastProvider>
              <LockGate setting={lockSetting} appName="Notivault" message="Your messages and saved files stay hidden until you unlock.">
                <Navigator />
              </LockGate>
            </ToastProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
}
