import type { Session } from '@/types/session';

export interface TimelineBounds {
  readonly minMs: number;
  readonly maxMs: number;
  readonly days: number;
  readonly earliestSessionMs: number | null;
  readonly latestSessionMs: number | null;
}

export const TIMELINE_DAYS: 30;
export const DAY_MS: 86400000;

export function clampDayOffset(dayOffset: number): number;
export function computeTimelineBounds(
  sessions?: readonly Pick<Session, 'started_at' | 'ended_at'>[],
  nowMs?: number,
): TimelineBounds;
export function dayOffsetToMs(maxMs: number, dayOffset: number): number;
export function formatDayLabel(dayOffset: number, targetMs: number): string;
