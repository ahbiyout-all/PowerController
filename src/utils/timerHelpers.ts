/**
 * Pure countdown timer, final-60-second & final-10-second pulse state helpers.
 * Shared across DesktopAppView, App, CompactWidget, and automated unit tests.
 */

export type CountdownLifecycleState = 'idle' | 'running' | 'paused' | 'complete';

export const FINAL_MINUTE_PULSE_WINDOW_SECONDS = 60;
export const FINAL_COUNTDOWN_PULSE_WINDOW_SECONDS = 10;

/**
 * Returns true only when the countdown is actively running (not idle/paused/complete)
 * and remaining seconds are strictly within 1..60 seconds.
 */
export function isFinalMinutePulseActive(
  stateOrRunning: CountdownLifecycleState | boolean,
  remainingSeconds: number,
  isPaused = false
): boolean {
  if (!Number.isFinite(remainingSeconds)) return false;
  if (typeof stateOrRunning === 'boolean') {
    return (
      stateOrRunning &&
      !isPaused &&
      remainingSeconds > 0 &&
      remainingSeconds <= FINAL_MINUTE_PULSE_WINDOW_SECONDS
    );
  }
  return (
    stateOrRunning === 'running' &&
    remainingSeconds > 0 &&
    remainingSeconds <= FINAL_MINUTE_PULSE_WINDOW_SECONDS
  );
}

/**
 * Returns true only when the countdown is actively running (not idle/paused/complete)
 * and remaining seconds are strictly within 1..10 seconds.
 */
export function isFinalTenSecondsActive(
  stateOrRunning: CountdownLifecycleState | boolean,
  remainingSeconds: number,
  isPaused = false
): boolean {
  if (!Number.isFinite(remainingSeconds)) return false;
  if (typeof stateOrRunning === 'boolean') {
    return (
      stateOrRunning &&
      !isPaused &&
      remainingSeconds > 0 &&
      remainingSeconds <= FINAL_COUNTDOWN_PULSE_WINDOW_SECONDS
    );
  }
  return (
    stateOrRunning === 'running' &&
    remainingSeconds > 0 &&
    remainingSeconds <= FINAL_COUNTDOWN_PULSE_WINDOW_SECONDS
  );
}

/**
 * Formats integer seconds (clamped at >= 0) as HH:MM:SS.
 */
export function formatCountdownTime(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

/**
 * Computes remaining seconds from HH:MM target clock to current date (rolls to next day if target <= now).
 */
export function computeSecondsUntilClockTarget(targetHour: number, targetMinute: number, now = new Date()): number {
  const h = Math.max(0, Math.min(23, Math.floor(targetHour)));
  const m = Math.max(0, Math.min(59, Math.floor(targetMinute)));
  const target = new Date(now.getTime());
  target.setHours(h, m, 0, 0);
  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }
  return Math.max(1, Math.floor((target.getTime() - now.getTime()) / 1000));
}

export interface FinalWarningOverlayOptions {
  isPaused?: boolean;
  dismissed?: boolean;
  isLocked?: boolean;
}

/**
 * Returns true when the full-screen final 10-second warning overlay should be shown.
 * Hidden automatically when paused, idle, completed, dismissed for the current run, or locked.
 */
export function shouldShowFinalWarningOverlay(
  stateOrRunning: CountdownLifecycleState | boolean,
  remainingSeconds: number,
  options: FinalWarningOverlayOptions = {}
): boolean {
  if (options.dismissed || options.isLocked) return false;
  return isFinalTenSecondsActive(stateOrRunning, remainingSeconds, Boolean(options.isPaused));
}

/**
 * Safely extends a countdown by deltaSeconds (ignoring negative/NaN deltas and clamping to maxSeconds).
 */
export function computeExtendedRemainingSeconds(
  currentSeconds: number,
  deltaSeconds: number,
  maxSeconds = 99 * 3600 + 59 * 60 + 59
): number {
  const safeCurrent = Number.isFinite(currentSeconds) ? Math.max(0, Math.floor(currentSeconds)) : 0;
  const safeDelta = Number.isFinite(deltaSeconds) ? Math.max(0, Math.floor(deltaSeconds)) : 0;
  return Math.min(maxSeconds, safeCurrent + safeDelta);
}

export interface ProgressRingGeometry {
  radius: number;
  circumference: number;
  progress: number;
  percent: number;
  dashOffset: number;
}

/**
 * Computes pure SVG circle geometry for a smooth countdown progress ring.
 * Safely clamps progress to [0, 1] against NaN, Infinity, negative values, or remaining > total.
 */
export function computeProgressRingGeometry(
  remainingSeconds: number,
  totalSeconds: number,
  size: number,
  strokeWidth: number
): ProgressRingGeometry {
  const safeSize = Number.isFinite(size) ? Math.max(0, size) : 0;
  const safeStroke = Number.isFinite(strokeWidth) ? Math.max(0, strokeWidth) : 0;
  const radius = Math.max(0, (safeSize - safeStroke) / 2);
  const circumference = 2 * Math.PI * radius;

  const safeRem = Number.isFinite(remainingSeconds) ? Math.max(0, remainingSeconds) : 0;
  const safeTotal = Number.isFinite(totalSeconds) ? Math.max(0, totalSeconds) : 0;

  let progress: number;
  if (safeTotal <= 0) {
    progress = safeRem > 0 ? 1 : 0;
  } else {
    progress = Math.max(0, Math.min(1, safeRem / safeTotal));
  }

  return {
    radius,
    circumference,
    progress,
    percent: Math.round(progress * 100),
    dashOffset: circumference * (1 - progress),
  };
}
