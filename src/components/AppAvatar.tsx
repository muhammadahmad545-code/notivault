import { Text, useTheme } from '@basalt/core';
import React from 'react';
import { View } from 'react-native';

const HUES = [12, 32, 160, 200, 230, 265, 300, 340];

/** A coloured tile with the first letter of a name. */
export function AppAvatar({ name, pkg, size = 40 }: { name: string; pkg: string; size?: number }) {
  const { scheme } = useTheme();
  let hash = 0;
  for (const c of pkg) hash = (hash * 31 + c.charCodeAt(0)) | 0;
  const hue = HUES[Math.abs(hash) % HUES.length];
  const bg = scheme === 'dark' ? `hsl(${hue}, 45%, 22%)` : `hsl(${hue}, 70%, 92%)`;
  const fg = scheme === 'dark' ? `hsl(${hue}, 80%, 75%)` : `hsl(${hue}, 60%, 32%)`;
  return (
    <View style={{ width: size, height: size, borderRadius: size / 3, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Text variant={size < 24 ? 'caption' : 'bodyStrong'} style={{ color: fg, ...(size < 24 ? { fontSize: 10, lineHeight: 14 } : null) }}>
        {(name.trim()[0] ?? '?').toUpperCase()}
      </Text>
    </View>
  );
}
