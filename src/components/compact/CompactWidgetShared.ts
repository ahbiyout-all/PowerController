import {
  Clock,
  Laptop,
  Layers,
  LogOut,
  Moon,
  Power,
  RotateCw,
  Sparkles,
} from 'lucide-react';
import type { PowerMode } from '../../types';

export type CompactWidgetDesign = 'standard' | 'minimal_bar';

export interface CompactActionItem {
  id: PowerMode;
  icon: typeof Power;
  labelKo: string;
  labelEn: string;
  color: string;
}

export interface CompactDesignOption {
  id: CompactWidgetDesign;
  labelKo: string;
  labelEn: string;
  icon: typeof Sparkles;
}

export const COMPACT_ACTION_ITEMS: ReadonlyArray<CompactActionItem> = [
  { id: 'shutdown', icon: Power, labelKo: '종료', labelEn: 'Shutdown', color: 'rose' },
  { id: 'restart', icon: RotateCw, labelKo: '재시동', labelEn: 'Restart', color: 'blue' },
  { id: 'sleep', icon: Moon, labelKo: '절전', labelEn: 'Sleep', color: 'indigo' },
  { id: 'screenoff', icon: Laptop, labelKo: '화면끔', labelEn: 'Screen Off', color: 'amber' },
  { id: 'logout', icon: LogOut, labelKo: '로그아웃', labelEn: 'Log Out', color: 'emerald' },
  { id: 'alarm', icon: Clock, labelKo: '알람', labelEn: 'Alarm', color: 'pink' },
];

export const COMPACT_DESIGN_OPTIONS: ReadonlyArray<CompactDesignOption> = [
  { id: 'standard', labelKo: '네온 링', labelEn: 'Neon Ring', icon: Sparkles },
  { id: 'minimal_bar', labelKo: '슬림 바', labelEn: 'Slim Bar', icon: Layers },
];
