/**
 * Lightweight Web Audio Sound Engine for PowerController
 *
 * Themes:
 * - classic: Clean melodic bell / chime alerts
 * - urgent: High-visibility pulse alarm for critical countdowns
 *
 * Legacy themes from older backups/preferences normalize safely to 'classic'.
 */

export type SoundTheme = 'classic' | 'urgent';

const LEGACY_CLASSIC_THEMES = new Set([
  'classic',
  'marimba',
  'crystal',
  'scifi',
  'westminster',
  'bubble',
]);

export function normalizeSoundTheme(raw: unknown): SoundTheme {
  if (raw === 'urgent') return 'urgent';
  if (typeof raw === 'string' && LEGACY_CLASSIC_THEMES.has(raw)) return 'classic';
  return 'classic';
}

export type SoundTriggerType =
  | 'preview'       // 테마 대표 미리듣기
  | 'warningTick'   // 사전 경고 틱 (10초/30초/60초 전)
  | 'hourlyChime'   // 매시 정각 알림음
  | 'timerAlarm'    // 타이머 만료 & 알람 모드 경보음
  | 'actionSuccess' // 작업 완료 / 스케줄 등록 효과음
  | 'buttonClick';  // UI 터치 피드백

export interface SoundThemeInfo {
  id: SoundTheme;
  nameKo: string;
  nameEn: string;
  descKo: string;
  descEn: string;
  icon: string;
  color: string;
}

export const SOUND_THEMES: SoundThemeInfo[] = [
  {
    id: 'classic',
    nameKo: '클래식 벨',
    nameEn: 'Classic Bell',
    descKo: '맑고 선명한 2음계 차임벨 알림음',
    descEn: 'Clean 2-tone melodic bell chime',
    icon: '🔔',
    color: 'emerald',
  },
  {
    id: 'urgent',
    nameKo: '긴급 경보 알람',
    nameEn: 'Urgent Siren',
    descKo: '놓치지 않는 3단 상승 펄스 경고음',
    descEn: 'High-visibility triple-pulse alert alarm',
    icon: '🚨',
    color: 'rose',
  },
];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterVolume: number = 0.8; // 0.0 to 1.0

  constructor() {
    try {
      const savedVol = localStorage.getItem('power_sound_volume');
      if (savedVol !== null) {
        const trimmed = savedVol.trim();
        const parsed = Number(trimmed);
        if (Number.isFinite(parsed)) {
          if (trimmed.includes('.')) {
            this.masterVolume = Math.min(1, Math.max(0, parsed));
          } else if (parsed > 1) {
            this.masterVolume = Math.min(1, parsed / 100);
          } else {
            this.masterVolume = Math.min(1, Math.max(0, parsed));
          }
        }
      }
    } catch {
      this.masterVolume = 0.8;
    }
  }

  private getAudioContext(): AudioContext | null {
    try {
      if (!this.ctx) {
        const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtxClass) {
          this.ctx = new AudioCtxClass();
        }
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public getVolume(): number {
    return Math.round(this.masterVolume * 100);
  }

  public setVolume(percent: number) {
    if (!Number.isFinite(percent)) return;
    const clamped = Math.min(100, Math.max(0, Math.round(percent)));
    this.masterVolume = clamped / 100;
    try {
      localStorage.setItem('power_sound_volume', this.masterVolume.toFixed(2));
    } catch {}
  }

  /**
   * Unlock AudioContext on first user gesture
   */
  public unlock() {
    try {
      const ctx = this.getAudioContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    } catch {}
  }

  /**
   * Play a bell or tone with acoustic harmonics and exponential decay
   */
  private playHarmonicTone(
    ctx: AudioContext,
    freq: number,
    startTime: number,
    duration: number,
    type: OscillatorType = 'sine',
    baseGain = 0.15,
    decayRate = 0.8
  ) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    const peakGain = Math.max(0.0001, baseGain * this.masterVolume);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(peakGain, startTime + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.00001, startTime + duration * decayRate);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(startTime);
    osc.stop(startTime + duration);
  }

  /**
   * Play curated sound based on theme and trigger type
   */
  public play(theme: SoundTheme = 'classic', trigger: SoundTriggerType = 'preview') {
    if (this.masterVolume <= 0.001) return;
    const ctx = this.getAudioContext();
    if (!ctx) return;

    const resolvedTheme = normalizeSoundTheme(theme);

    if (ctx.state === 'suspended') {
      ctx
        .resume()
        .then(() => {
          this.executeSound(ctx, resolvedTheme, trigger);
        })
        .catch(() => {
          this.executeSound(ctx, resolvedTheme, trigger);
        });
      return;
    }

    this.executeSound(ctx, resolvedTheme, trigger);
  }

  /**
   * Preview a sound at a temporary volume without mutating persisted masterVolume
   */
  public previewPlay(theme: SoundTheme = 'classic', trigger: SoundTriggerType = 'preview', percent?: number) {
    if (percent === undefined || !Number.isFinite(percent)) {
      this.play(theme, trigger);
      return;
    }
    const prevVol = this.masterVolume;
    const clamped = Math.min(100, Math.max(0, Math.round(percent)));
    this.masterVolume = clamped / 100;
    try {
      this.play(theme, trigger);
    } finally {
      this.masterVolume = prevVol;
    }
  }

  private executeSound(ctx: AudioContext, theme: SoundTheme, trigger: SoundTriggerType) {
    try {
      const now = ctx.currentTime;

      // 1. CLICK / BUTTON INTERACTION
      if (trigger === 'buttonClick') {
        if (theme === 'urgent') {
          this.playHarmonicTone(ctx, 1318, now, 0.05, 'square', 0.09, 0.4);
        } else {
          this.playHarmonicTone(ctx, 1200, now, 0.04, 'sine', 0.09, 0.5);
        }
        return;
      }

      // 2. ACTION SUCCESS (Chime chord / Operation complete)
      if (trigger === 'actionSuccess') {
        if (theme === 'urgent') {
          [988, 1318, 1760].forEach((freq, idx) => {
            this.playHarmonicTone(ctx, freq, now + idx * 0.07, 0.25, 'square', 0.1, 0.7);
          });
        } else {
          [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
            this.playHarmonicTone(ctx, freq, now + idx * 0.08, 0.45, 'triangle', 0.14, 0.8);
          });
        }
        return;
      }

      // 3. WARNING TICK (10s / 30s / 60s countdown)
      if (trigger === 'warningTick') {
        if (theme === 'urgent') {
          this.playHarmonicTone(ctx, 1760, now, 0.08, 'square', 0.1, 0.8);
        } else {
          this.playHarmonicTone(ctx, 1000, now, 0.08, 'sine', 0.12, 0.7);
        }
        return;
      }

      // 4. HOURLY CHIME
      if (trigger === 'hourlyChime') {
        if (theme === 'urgent') {
          [587.33, 880.0, 1174.66].forEach((f, idx) => {
            this.playHarmonicTone(ctx, f, now + idx * 0.16, 0.6, 'sine', 0.15);
          });
        } else {
          const notes = [
            { f: 659.25, d: 0.28 },
            { f: 523.25, d: 0.28 },
            { f: 587.33, d: 0.28 },
            { f: 392.0, d: 0.65 },
          ];
          let timeOffset = 0;
          notes.forEach(({ f, d }) => {
            this.playHarmonicTone(ctx, f, now + timeOffset, d + 0.4, 'sine', 0.18, 0.9);
            this.playHarmonicTone(ctx, f * 2.76, now + timeOffset, d * 0.5, 'sine', 0.04, 0.4);
            timeOffset += d;
          });
        }
        return;
      }

      // 5. TIMER ALARM & MODE COMPLETE
      if (trigger === 'timerAlarm') {
        if (theme === 'urgent') {
          for (let rep = 0; rep < 3; rep++) {
            const startT = now + rep * 0.35;
            this.playHarmonicTone(ctx, 880, startT, 0.1, 'sawtooth', 0.15);
            this.playHarmonicTone(ctx, 1174.66, startT + 0.12, 0.15, 'sawtooth', 0.18);
          }
        } else {
          [659.25, 783.99, 1046.5, 1318.51].forEach((f, idx) => {
            this.playHarmonicTone(ctx, f, now + idx * 0.14, 0.6, 'sine', 0.16, 0.85);
          });
        }
        return;
      }

      // 6. PREVIEW & THEME AUDITION
      if (theme === 'urgent') {
        for (let i = 0; i < 2; i++) {
          const t = now + i * 0.18;
          this.playHarmonicTone(ctx, 1174.66, t, 0.12, 'sawtooth', 0.16);
          this.playHarmonicTone(ctx, 1567.98, t + 0.06, 0.1, 'sawtooth', 0.16);
        }
      } else {
        this.playHarmonicTone(ctx, 587.33, now, 0.45, 'triangle', 0.2, 0.85);
        this.playHarmonicTone(ctx, 880.0, now + 0.16, 0.6, 'triangle', 0.22, 0.9);
      }
    } catch {
      // AudioContext fallback
    }
  }
}

export const soundEngine = new SoundEngine();

// Auto-unlock AudioContext on first user interaction anywhere on the page
if (typeof window !== 'undefined') {
  const unlockAudio = () => {
    soundEngine.unlock();
  };
  ['click', 'keydown', 'touchstart', 'pointerdown'].forEach((evt) => {
    window.addEventListener(evt, unlockAudio, { once: true, passive: true });
  });
}
