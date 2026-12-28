import { Header, Screen, Text } from '@basalt/core';
import { useRouter } from 'expo-router';
import React from 'react';
import { AppPicker } from '../components/AppPicker';

export default function Apps() {
  const router = useRouter();
  return (
    <Screen>
      <Header title="Apps to save" onBack={() => router.back()} />
      <AppPicker />
      <Text variant="caption" color="textFaint">
        Switching an app off does not delete what is already saved, and rules, codes and Money skip it too.
      </Text>
    </Screen>
  );
}
