import express from 'express';
import type { createRuntimeSecurityManager } from './systemSecurity';
import type { createOperatorAuthManager } from './operatorAuth';
import type { createFleetAuditLogger } from './auditLog';
import type {
  PendingCommandEntry,
  RemoteScheduleRule,
} from './fleetStoreHelpers';
import type {
  ActiveTcpSession,
  LanListenersController,
  OutgoingPairingSession,
  ServerFleetHost,
} from './lanListeners';
import { registerFleetDiscoveryRoutes } from './fleetDiscoveryRoutes';
import { registerFleetSecurityRoutes } from './fleetSecurityRoutes';
import { registerFleetRulesRoutes } from './fleetRulesRoutes';
import { registerFleetRosterRoutes } from './fleetRosterRoutes';
import { registerFleetDispatchRoutes } from './fleetDispatchRoutes';

export interface TcpCommandV3Ack {
  ok: boolean;
  latencyMs?: number;
  message: string;
  ackJson?: Record<string, unknown>;
}

export interface FleetRoutesContext {
  defaultTcpPort: number;
  defaultBeaconPort: number;
  fleetRoster: Map<string, ServerFleetHost>;
  pendingQueue: PendingCommandEntry[];
  pairingSessions: Map<string, OutgoingPairingSession>;
  cachedRulesByIp: Map<string, RemoteScheduleRule[]>;
  activeSessions: Map<string, ActiveTcpSession>;
  securityManager: ReturnType<typeof createRuntimeSecurityManager>;
  operatorAuth: ReturnType<typeof createOperatorAuthManager>;
  auditLogger: ReturnType<typeof createFleetAuditLogger>;
  updateRuntimeSiteSecret: (nextSecret: string) => void;
  lanListeners: LanListenersController;
  refreshQueuedCounts: () => void;
  saveRosterToDisk: () => void;
  savePendingQueueToDisk: () => void;
  enqueuePendingCommand: (
    targetIp: string,
    targetPort: number,
    targetHwid: string,
    kind: string,
    cmd: string,
    summaryLabel: string,
    payloadObj: Record<string, unknown>,
    ttlSec?: number
  ) => PendingCommandEntry;
  sendSessionFrame: (ip: string, payloadObj: Record<string, unknown>) => boolean;
  sendTcpCommandV3: (
    ip: string,
    port: number,
    payloadObj: Record<string, unknown>,
    siteSecret: string,
    timeoutMs?: number
  ) => Promise<TcpCommandV3Ack>;
  broadcastWsEvent: (payload: Record<string, unknown>) => void;
  flushPendingQueueForHost: (ip: string, hwid?: string) => Promise<void>;
}

/**
 * Builds the Express Router containing all Fleet Control Tower (/api/fleet/*)
 * and commercial HWID licensing (/api/license/*) endpoints.
 */
export function createFleetRouter(ctx: FleetRoutesContext): express.Router {
  const router = express.Router();

  registerFleetDiscoveryRoutes(router, ctx);
  registerFleetSecurityRoutes(router, ctx);
  registerFleetRulesRoutes(router, ctx);
  registerFleetRosterRoutes(router, ctx);
  registerFleetDispatchRoutes(router, ctx);

  return router;
}
