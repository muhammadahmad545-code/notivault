import { useSyncExternalStore } from 'react';
import type { PlayerState } from '../../modules/pulse-listener';
import { Listener } from './settings';

const IDLE: PlayerState = { id: 0, playing: false, active: false, error: false, positionMs: 0, durationMs: 0 };
let state = IDLE;
let speed = 1;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());

Listener.addListener('onPlayer', (next) => {
  state = next;
  tell();
});

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const SPEEDS = [1, 1.5, 2];

/** The one voice player, as seen by the voice note `id`: idle unless that one is playing or paused. */
export function usePlayer(id: number): PlayerState & { speed: number } {
  const current = useSyncExternalStore(subscribe, () => state);
  const rate = useSyncExternalStore(subscribe, () => speed);
  return { ...(current.id === id && current.active ? current : { ...IDLE, id, error: current.id === id && current.error }), speed: rate };
}

export function nextSpeed(): void {
  speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
  Listener.setSpeed(speed);
  tell();
}
