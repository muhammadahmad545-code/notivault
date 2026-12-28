import { Badge, Pressable, Text, useTheme } from '@basalt/core';
import React from 'react';
import { View } from 'react-native';
import type { CapturedNotification } from '../../modules/pulse-listener';
import { KIND_LABEL, isWhatsApp, messageBody, timeOf } from '../lib/messages';
import { SavedFile } from './SavedFile';

/** Why a voice note or photo a message mentioned is not here. */
export function missingFile(item: CapturedNotification): string | null {
  if (!item.mediaKind || item.media) return null;
  const what = KIND_LABEL[item.mediaKind].toLowerCase();
  return isWhatsApp(item.package) ? `The ${what} is not saved: WhatsApp has not downloaded it, or its folder was not connected then.` : `The ${what} itself is not saved: ${item.app} did not put it in the notification.`;
}

/** One received message, with what happened to it since and the file it carried. */
export function Bubble({ item, onPress }: { item: CapturedNotification; onPress: () => void }) {
  const { colors, spacing, radius } = useTheme();
  const deleted = item.gone === 'deleted';
  const takenAway = !deleted && item.media?.goneBy === 'removed';
  const missing = missingFile(item);
  return (
    <View
      style={{
        alignSelf: 'flex-start',
        maxWidth: '90%',
        minWidth: item.media ? '80%' : undefined,
        backgroundColor: deleted ? colors.dangerSoft : colors.surface,
        borderWidth: 1,
        borderColor: deleted ? colors.danger : colors.border,
        borderRadius: radius.lg,
        padding: spacing.md,
        gap: spacing.sm,
      }}
    >
      {item.sender ? (
        <Text variant="label" color="accent">
          {item.sender}
        </Text>
      ) : null}
      {deleted ? <Badge label="Deleted by sender" tone="danger" /> : null}
      {takenAway ? <Badge label="No longer in its folder" tone="danger" /> : null}
      {item.gone === 'edited' ? <Badge label="Before it was edited" tone="warning" /> : null}
      {item.media ? <SavedFile media={item.media} title={item.sender ?? item.chat ?? item.title} /> : null}
      <Pressable accessibilityRole="button" accessibilityHint="Opens the message" pressScale={1} onPress={onPress} style={{ gap: 4 }}>
        <Text>{messageBody(item.text, item.sender)}</Text>
        {missing ? (
          <Text variant="caption" color="textMuted">
            {missing}
          </Text>
        ) : null}
        {item.media && !item.media.sure ? (
          <Text variant="caption" color="textMuted">
            Probably this file: matched by time.
          </Text>
        ) : null}
        <Text variant="caption" color="textFaint">
          {timeOf(item.postedAt)}
        </Text>
      </Pressable>
    </View>
  );
}
