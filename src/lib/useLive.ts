import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import type { MediaStatus } from '../../modules/pulse-listener';
import { Listener } from './settings';

/** Runs `load` when the screen opens and again, shortly after, whenever something is saved, deleted or matched. */
export function useLive(load: () => void): void {
  useFocusEffect(
    useCallback(() => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const soon = () => {
        if (timer) return;
        timer = setTimeout(() => {
          timer = null;
          load();
        }, 400);
      };
      load();
      const subs = [Listener.addListener('onNotification', soon), Listener.addListener('onChange', soon)];
      return () => {
        subs.forEach((s) => s.remove());
        if (timer) clearTimeout(timer);
      };
    }, [load]),
  );
}

/** Which WhatsApp folders are connected, and how much space the saved files take. */
export function useMediaStatus(): [MediaStatus | null, () => void] {
  const [status, setStatus] = useState<MediaStatus | null>(null);
  const reload = useCallback(() => {
    Listener.mediaStatus().then(setStatus).catch(() => {});
  }, []);
  useEffect(() => {
    reload();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && reload());
    return () => sub.remove();
  }, [reload]);
  return [status, reload];
}
