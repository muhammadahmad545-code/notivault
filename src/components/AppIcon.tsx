import { useTheme } from '@basalt/core';
import React, { useEffect, useState } from 'react';
import { Image } from 'react-native';
import { Listener } from '../lib/settings';
import { AppAvatar } from './AppAvatar';

const known = new Map<string, string | null>();
const asked = new Map<string, Promise<string | null>>();

function ask(pkg: string): Promise<string | null> {
  let answer = asked.get(pkg);
  if (!answer) {
    answer = Listener.appIcon(pkg).catch(() => null);
    asked.set(pkg, answer);
    void answer.then((uri) => known.set(pkg, uri));
  }
  return answer;
}

/** The real icon of an app, or its first letter when it is not on this phone. */
export function AppIcon({ name, pkg, size = 40 }: { name: string; pkg: string; size?: number }) {
  const { radius } = useTheme();
  const [uri, setUri] = useState<string | null>(known.get(pkg) ?? null);
  useEffect(() => {
    let here = true;
    setUri(known.get(pkg) ?? null);
    void ask(pkg).then((found) => here && setUri(found));
    return () => {
      here = false;
    };
  }, [pkg]);
  if (!uri) return <AppAvatar name={name} pkg={pkg} size={size} />;
  return <Image source={{ uri }} onError={() => setUri(null)} style={{ width: size, height: size, borderRadius: Math.min(radius.md, size / 4) }} />;
}
