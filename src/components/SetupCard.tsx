import { Button, Card, Text, useTheme } from '@basalt/core';
import React from 'react';
import { View } from 'react-native';
import { folderCardSetting, Listener } from '../lib/settings';
import { useConnect } from '../lib/useConnect';
import { useMediaStatus } from '../lib/useLive';
import { useSetup } from '../lib/useSetup';

/** What still has to be allowed before Notivault can do its job, most important first. */
export function SetupCard() {
  const { spacing } = useTheme();
  const [setup] = useSetup();
  const [media, reload] = useMediaStatus();
  const [showFolder, setShowFolder] = folderCardSetting.use();
  const { connecting, connect } = useConnect(reload);

  if (!setup.listener) {
    return (
      <Card variant="glow" style={{ gap: spacing.md }}>
        <Text variant="heading">Notivault is not saving anything yet</Text>
        <Text color="textMuted">It needs notification access to keep your messages. If Android says “Restricted setting”, open App info, tap ⋮, choose Allow restricted settings and try again.</Text>
        <Button label="Allow notification access" onPress={() => Listener.openListenerSettings()} />
        <Button label="Open App info" variant="ghost" onPress={() => Listener.openAppInfo()} />
      </Card>
    );
  }
  const missing = media?.folders.filter((f) => f.installed && !f.connected) ?? [];
  if (!showFolder || missing.length === 0 || media?.folders.some((f) => f.connected)) return null;
  return (
    <Card variant="glow" style={{ gap: spacing.md }}>
      <Text variant="heading">Save voice notes and photos too</Text>
      <Text color="textMuted">Only text is saved so far. Connect {missing[0].label}’s media folder and voice notes stay playable even after they are deleted.</Text>
      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        <Button label="Connect folder" loading={connecting} onPress={() => void connect(missing[0].package)} style={{ flex: 1 }} />
        <Button label="Not now" variant="ghost" onPress={() => setShowFolder(false)} />
      </View>
    </Card>
  );
}
