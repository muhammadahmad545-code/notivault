import { IconButton, Pressable, Text, formatBytes, toMessage, useTheme, useToast } from '@basalt/core';
import { useLock } from '@basalt/core/src/lock/LockGate';
import { useRouter } from 'expo-router';
import FileText from 'lucide-react-native/icons/file-text';
import Film from 'lucide-react-native/icons/film';
import Pause from 'lucide-react-native/icons/pause';
import Play from 'lucide-react-native/icons/play';
import Share2 from 'lucide-react-native/icons/share-2';
import React, { useState } from 'react';
import { Image, View } from 'react-native';
import type { SavedMedia } from '../../modules/pulse-listener';
import { KIND_LABEL, clockLength } from '../lib/messages';
import { Listener } from '../lib/settings';
import { nextSpeed, usePlayer } from '../lib/usePlayer';

/** Opens a saved file in another app, or shares it, without the app lock closing behind it. */
export function useOpenFile() {
  const toast = useToast();
  const lock = useLock();
  return (id: number, share: boolean) => {
    lock.runExternal(() => Listener.openMedia(id, share)).catch((error) => toast(toMessage(error, 'Could not open this file.'), 'danger'));
  };
}

function VoiceNote({ media }: { media: SavedMedia }) {
  const { colors, spacing, radius } = useTheme();
  const toast = useToast();
  const player = usePlayer(media.id);
  const [width, setWidth] = useState(1);
  const total = player.durationMs || media.durationMs || 0;
  const progress = total > 0 ? Math.min(1, player.positionMs / total) : 0;
  const toggle = () => {
    try {
      if (player.playing) Listener.pause();
      else Listener.play(media.id);
    } catch (error) {
      toast(toMessage(error, 'Could not play this voice note.'), 'danger');
    }
  };
  const Icon = player.playing ? Pause : Play;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={player.playing ? 'Pause voice note' : 'Play voice note'}
        onPress={toggle}
        style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon size={20} color={colors.onAccent} fill={colors.onAccent} />
      </Pressable>
      <View style={{ flex: 1, gap: 6 }}>
        <Pressable
          accessibilityRole="adjustable"
          accessibilityLabel="Position in the voice note"
          hitSlop={12}
          pressScale={1}
          disabled={!player.active}
          onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))}
          onPress={(e) => Listener.seek((e.nativeEvent.locationX / width) * total)}
          style={{ height: 6, borderRadius: radius.pill, backgroundColor: colors.border, overflow: 'hidden' }}
        >
          <View pointerEvents="none" style={{ height: 6, width: `${progress * 100}%`, backgroundColor: colors.accent }} />
        </Pressable>
        <Text variant="caption" color={player.error ? 'danger' : 'textMuted'}>
          {player.error ? 'This file cannot be played' : player.active ? `${clockLength(player.positionMs)} / ${clockLength(total)}` : clockLength(total)}
        </Text>
      </View>
      {player.active ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Speed ${player.speed} times`} hitSlop={10} onPress={nextSpeed} style={{ paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.fill }}>
          <Text variant="label">{player.speed}×</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** One saved file, shown the way its kind needs: a player, a picture, or a row that opens it. */
export function SavedFile({ media, title }: { media: SavedMedia; title: string }) {
  const { colors, spacing, radius } = useTheme();
  const router = useRouter();
  const open = useOpenFile();
  if (media.kind === 'voice' || media.kind === 'audio') return <VoiceNote media={media} />;
  if (media.kind === 'photo') {
    return (
      <Pressable accessibilityRole="imagebutton" accessibilityLabel="Open photo" onPress={() => router.push({ pathname: '/photo', params: { id: String(media.id), uri: media.uri, title } })}>
        <Image source={{ uri: media.uri }} resizeMethod="resize" resizeMode="cover" style={{ width: '100%', height: 190, borderRadius: radius.md, backgroundColor: colors.fill }} />
      </Pressable>
    );
  }
  const Icon = media.kind === 'video' ? Film : FileText;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open ${KIND_LABEL[media.kind].toLowerCase()}`} onPress={() => open(media.id, false)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
        <View style={{ width: 44, height: 44, borderRadius: radius.md, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
          <Icon size={20} color={colors.accent} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {media.kind === 'video' ? 'Video' : media.name || 'Document'}
          </Text>
          <Text variant="caption" color="textMuted">
            {media.durationMs ? `${clockLength(media.durationMs)} · ` : ''}
            {formatBytes(media.size)}
          </Text>
        </View>
      </Pressable>
      <IconButton icon={Share2} label="Share" onPress={() => open(media.id, true)} />
    </View>
  );
}
