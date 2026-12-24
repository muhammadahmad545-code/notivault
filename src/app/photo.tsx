import { IconButton, Text } from '@basalt/core';
import { useLocalSearchParams, useRouter } from 'expo-router';
import Share2 from 'lucide-react-native/icons/share-2';
import X from 'lucide-react-native/icons/x';
import React from 'react';
import { Image, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOpenFile } from '../components/SavedFile';

/** A saved photo, full screen. A normal screen, so the app lock covers it. */
export default function Photo() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const open = useOpenFile();
  const { id, uri, title } = useLocalSearchParams<{ id: string; uri: string; title: string }>();
  return (
    <View style={{ flex: 1, backgroundColor: '#000000', paddingTop: insets.top, paddingBottom: insets.bottom }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}>
        <IconButton icon={X} label="Close" onPress={() => router.back()} />
        <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1, color: '#FFFFFF' }}>
          {title}
        </Text>
        <IconButton icon={Share2} label="Share" onPress={() => open(Number(id), true)} />
      </View>
      {/* Only a picture saved by Notivault: a link from outside cannot load anything else. */}
      {uri?.startsWith('file://') && uri.includes('/files/media/') ? <Image accessibilityLabel="Saved photo" source={{ uri }} resizeMode="contain" style={{ flex: 1 }} /> : null}
    </View>
  );
}
