/**
 * Types for the Power Shutdown & Restart Controller app
 */

export const APP_VERSION = '3.1.0';
export const APP_RELEASE_DATE = '2026-12-23';
export const COMMERCIAL_PROTOCOL_VERSION = '3.0';
export const DEFAULT_PORT = 3032;
export const DEVELOPER_NAME = 'AhBiYout';
export const COPYRIGHT_OWNER = 'AhBiYout';
export const GITHUB_REPO_OWNER = 'AhBiYout-all';
export const GITHUB_PROFILE_URL = `https://github.com/${GITHUB_REPO_OWNER}`;
export const GITHUB_REPO_NAME = 'PowerController';
export const GITHUB_REPO_URL = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}`;
export const GITHUB_RELEASES_URL = `https://github.com/${GITHUB_REPO_OWNER}/${GITHUB_REPO_NAME}/releases`;
export const OFFICIAL_BLOG_URL = 'https://ahbiyoutvibe.blogspot.com/';
export const COMPANY_URL = 'https://www.cisnet.co.kr';
export const COMPANY_NAME_KO = '(주)청운정보시스템';
export const COMPANY_NAME_EN = 'Cheongun Information System Co., Ltd.';

export type LicenseTier = 'TRIAL' | 'PRO' | 'ENTERPRISE';

export interface LicenseInfo {
  valid: boolean;
  tier: LicenseTier;
  maxSeats: number; // 0 = Unlimited (Enterprise)
  boundHwid: string;
  expiresAt: string; // "YYYY-MM-DD", "TRIAL-14D", or "PERPETUAL"
  licenseKey: string;
  statusMessage: string;
}

export interface QuotaCheckResult {
  allowed: boolean;
  reason: string;
  maxSeats: number;
}

export interface EnvelopeV3 {
  proto_ver: string;
  msg_id: string;
  timestamp: number;
  sender_hwid: string;
  target_ip: string;
  cipher_payload: string;
  hmac: string;
}

export type VerifyStatusV3 =
  | 'OK'
  | 'INVALID_JSON'
  | 'UNSUPPORTED_PROTOCOL_VERSION'
  | 'TIMESTAMP_OUT_OF_WINDOW'
  | 'REPLAY_DETECTED'
  | 'MISSING_SIGNATURE'
  | 'INVALID_HMAC'
  | 'DECRYPT_FAILED';

export interface ReplayGuardStats {
  cachedNonces: number;
  blockedReplays: number;
  blockedInvalidHmac: number;
  verifiedCount: number;
}

export interface SecurityAuditEvent {
  id: string;
  timestamp: string;
  status: VerifyStatusV3;
  sourceIp: string;
  detail: string;
}

export type PowerMode = 'shutdown' | 'restart' | 'sleep' | 'screenoff' | 'logout' | 'alarm';

export type TimerState = 'idle' | 'running' | 'paused' | 'complete';

export type ThemeType = 'dark' | 'gray' | 'white' | 'beige';

export type SoundTheme = 'classic' | 'marimba' | 'crystal' | 'scifi' | 'westminster' | 'urgent' | 'bubble';

export type ExplorerFolder = 'timer' | 'scheduler' | 'network' | 'packager' | 'command' | 'favorites' | 'logs';

export type LabDeviceStatus = 'online' | 'offline' | 'failed';

export type RemoteCommandAction =
  | 'shutdown'
  | 'reboot'
  | 'restart'
  | 'sleep'
  | 'screenoff'
  | 'lock'
  | 'logout'
  | 'alarm';

export interface HostControlCommand {
  kind: 'power' | 'profile' | 'poll' | 'clear';
  cmd?: string;
  authToken?: string;
  masterKey?: string;
  rulesAdded?: number;
  envelope?: EnvelopeV3;
}

export interface HostControlBridge {
  networkReceiveEnabled: boolean;
  hostAuthToken: string;
  masterRecoveryKey: string;
  licenseInfo?: LicenseInfo;
  onExecuteHostCommand: (command: HostControlCommand) => { ok: boolean; message: string; status?: VerifyStatusV3 };
}

export interface LabDevice {
  ip: string;
  port?: number;
  seatNo: string;
  hostname: string;
  mac: string;
  group: string;
  tags?: string[];
  row: number;
  col: number;
  memo?: string;
  isSelf?: boolean;
  hwid?: string;
  status: LabDeviceStatus;
  latencyMs?: number;
  rulesCount: number;
  timerRunning?: boolean;
  timerPaused?: boolean;
  remainingSeconds?: number;
  activeMode?: string;
  paired?: boolean;
  samePcLinked?: boolean;
  sessionConnected?: boolean;
  queuedCount?: number;
  lastAck?: string;
  lastError?: string;
}

export interface PendingPairRequest {
  active: boolean;
  reqId: string;
  schedulerIp: string;
  schedulerHostname: string;
  schedulerHwid: string;
  sasCode: string;
  expiresUtc: number;
}

export interface OutgoingPairingSession {
  reqId: string;
  targetIp: string;
  clientHwid: string;
  clientHostname: string;
  sasCode: string;
  status: 'awaiting_approval' | 'completed' | 'declined' | 'expired' | 'error' | 'pending' | 'approved';
  createdUtc?: number;
  expiresUtc?: number;
}

export interface PairingState {
  paired: boolean;
  samePcLinked: boolean;
  sessionConnected: boolean;
  schedulerIp: string;
  schedulerHostname: string;
  schedulerHwid: string;
  pendingRequest?: PendingPairRequest | null;
}

export interface DiscoveredLanAgent {
  ip: string;
  port: number;
  hwid: string;
  hostname: string;
  mac: string;
  paired: boolean;
  samePcLinked: boolean;
  latencyMs?: number;
}

export interface RemoteScheduleRule {
  id: string;
  ruleName: string;
  cmd: string;
  scheduleTime: string;
  daysCsv: string;
  enabled: boolean;
  forceClose: boolean;
}

export interface PendingCommandEntry {
  queueId: string;
  targetIp: string;
  targetPort: number;
  targetHwid: string;
  kind: string;
  cmd: string;
  summaryLabel: string;
  createdUtc: number;
  expiresUtc: number;
  attempts: number;
  status: 'queued' | 'sending' | 'delivered' | 'expired' | 'cancelled';
  lastError?: string;
}

export interface LabScheduleProfile {
  id: string;
  nameKo: string;
  nameEn: string;
  descKo: string;
  descEn: string;
  rulesCount: number;
  summaryRules: { labelKo: string; labelEn: string; time: string; mode: string }[];
}

export interface FavoritePreset {
  id: string;
  label: string;
  mode: PowerMode;
  durationSeconds: number;
}

export interface HistoryLog {
  id: string;
  mode: PowerMode;
  scheduledTime: Date; // date triggered or configured
  status: 'completed' | 'cancelled' | 'pending';
}

export type ScheduleType = 'once' | 'daily' | 'weekly' | 'interval';

export interface PowerSchedule {
  id: string;
  label: string;
  type: ScheduleType;
  mode: PowerMode;
  time?: string; // "HH:MM" form
  date?: string; // "YYYY-MM-DD" for 'once' schedules
  days?: number[]; // [0-6] 0 = Sunday, 1 = Monday ... 6 = Saturday
  intervalMinutes?: number; // e.g., repeat every 90 minutes
  forceCloseApps: boolean; // shutdown with /f
  warningNotification: boolean; // warn 1 min prior
  isActive: boolean;
  lastExecuted?: string; // timestamp string
  createdAt: string;
}
