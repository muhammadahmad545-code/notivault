import { Chip, Pressable, Text, formatRelativeTime, useTheme } from '@basalt/core';
import BellOff from 'lucide-react-native/icons/bell-off';
import KeyRound from 'lucide-react-native/icons/key-round';
import Paperclip from 'lucide-react-native/icons/paperclip';
import Star from 'lucide-react-native/icons/star';
import Trash from 'lucide-react-native/icons/trash';
import React from 'react';
import { View } from 'react-native';
import type { CapturedNotification } from '../../modules/pulse-listener';
import { KIND_LABEL } from '../lib/messages';
import { AppIcon } from './AppIcon';

export function NotificationRow({ item, onPress }: { item: CapturedNotification; onPress: () => void }) {
  const { colors, spacing } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.app}: ${item.title}. ${item.text}`}
      pressScale={0.99}
      onPress={onPress}
      style={{ flexDirection: 'row', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border }}
    >
      <AppIcon name={item.app} pkg={item.package} />
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text variant="caption" color="textMuted" numberOfLines={1} style={{ flex: 1 }}>
            {item.app}
          </Text>
          {item.starred ? <Star size={14} color={colors.warning} fill={colors.warning} /> : null}
          <Text variant="caption" color="textFaint">
            {formatRelativeTime(item.postedAt)}
          </Text>
        </View>
        {item.title ? (
          <Text variant="bodyStrong" numberOfLines={1}>
            {item.title}
          </Text>
        ) : null}
        <Text color="textMuted" numberOfLines={2}>
          {item.text}
        </Text>
        {item.code || item.state !== 'shown' || item.gone || item.media ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs }}>
            {item.code ? <Chip label={item.code} icon={KeyRound} /> : null}
            {item.state === 'muted' ? <Chip label="Quieted" icon={BellOff} /> : null}
            {item.media ? <Chip label={`${KIND_LABEL[item.media.kind]} saved`} icon={Paperclip} /> : null}
            {item.gone ? <Chip label={item.gone === 'deleted' ? 'Deleted by sender' : 'Edited later'} icon={Trash} tone={item.gone === 'deleted' ? 'danger' : 'warning'} /> : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}
