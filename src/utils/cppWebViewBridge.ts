/**
 * Bidirectional JSON-RPC Bridge for Microsoft Edge WebView2 (C++20 Win32 Host).
 * Uses window.chrome.webview when hosted inside PowerController.exe or
 * PowerNetworkScheduler.exe, and returns null/false cleanly in browser preview.
 */

export interface CppRpcBaseResponse {
  id?: string;
  ok: boolean;
  message?: string;
  [key: string]: unknown;
}

interface WebView2MessageEvent {
  data: string | Record<string, unknown>;
}

interface WebView2Global {
  postMessage: (message: string) => void;
  addEventListener?: (type: 'message', listener: (ev: WebView2MessageEvent) => void) => void;
  removeEventListener?: (type: 'message', listener: (ev: WebView2MessageEvent) => void) => void;
}

declare global {
  interface Window {
    chrome?: {
      webview?: WebView2Global;
    };
  }
}

interface PendingRpcEntry {
  resolve: (value: CppRpcBaseResponse | null) => void;
  timer: ReturnType<typeof setTimeout>;
}

export interface CppHostEventPayload {
  event: string;
  [key: string]: unknown;
}

type HostEventListener = (payload: CppHostEventPayload) => void;

const pendingRpcRequests = new Map<string, PendingRpcEntry>();
const hostEventListeners = new Set<HostEventListener>();
let messageListenerAttached = false;

function ensureMessageListener() {
  if (messageListenerAttached || typeof window === 'undefined') return;
  const wv = window.chrome?.webview;
  if (!wv?.addEventListener) return;

  wv.addEventListener('message', (ev: WebView2MessageEvent) => {
    try {
      const payload =
        typeof ev.data === 'string'
          ? (JSON.parse(ev.data) as Record<string, unknown>)
          : (ev.data as Record<string, unknown>);
      if (!payload || typeof payload !== 'object') return;

      if (typeof payload.event === 'string') {
        const eventPayload = payload as CppHostEventPayload;
        hostEventListeners.forEach(listener => {
          try {
            listener(eventPayload);
          } catch {
            // Isolate listener errors cleanly
          }
        });
      }

      if (typeof payload.id === 'string') {
        const entry = pendingRpcRequests.get(payload.id);
        if (!entry) return;
        clearTimeout(entry.timer);
        pendingRpcRequests.delete(payload.id);
        entry.resolve(payload as CppRpcBaseResponse);
      }
    } catch {
      // Ignore unrelated non-RPC WebView2 notifications
    }
  });
  messageListenerAttached = true;
}

export function subscribeCppHostEvents(listener: HostEventListener): () => void {
  ensureMessageListener();
  hostEventListeners.add(listener);
  return () => {
    hostEventListeners.delete(listener);
  };
}

export type NativeAppRole = 'client' | 'scheduler';

export function isCppWebView2Runtime(): boolean {
  return typeof window !== 'undefined' && Boolean(window.chrome?.webview?.postMessage);
}

export function detectNativeAppRole(): NativeAppRole | null {
  if (typeof window === 'undefined') return null;
  try {
    const params = new URLSearchParams(window.location.search);
    const appParam = (params.get('app') || '').trim().toLowerCase();
    if (appParam === 'network' || appParam === 'scheduler') {
      return 'scheduler';
    }
    if (appParam === 'client' || appParam === 'main') {
      return 'client';
    }
    const host = (window.location.hostname || '').trim().toLowerCase();
    if (host === 'powernetworkscheduler.local') {
      return 'scheduler';
    }
    if (host === 'powercontroller.local') {
      return 'client';
    }
  } catch {
    // Ignore URL parsing issues
  }
  return isCppWebView2Runtime() ? 'client' : null;
}

export function postCppHostRpc(method: string, params: Record<string, unknown> = {}): boolean {
  if (!isCppWebView2Runtime()) return false;
  try {
    window.chrome!.webview!.postMessage(
      JSON.stringify({
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        method,
        ...params,
      })
    );
    return true;
  } catch {
    return false;
  }
}

export function invokeCppHostRpc<T extends CppRpcBaseResponse = CppRpcBaseResponse>(
  method: string,
  params: Record<string, unknown> = {},
  timeoutMs = 2500
): Promise<T | null> {
  if (!isCppWebView2Runtime()) {
    return Promise.resolve(null);
  }
  ensureMessageListener();

  const id = `rpc-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
  return new Promise<T | null>(resolve => {
    const timer = setTimeout(() => {
      pendingRpcRequests.delete(id);
      resolve(null);
    }, timeoutMs);

    pendingRpcRequests.set(id, {
      resolve: value => resolve(value as T | null),
      timer,
    });

    try {
      window.chrome!.webview!.postMessage(JSON.stringify({ id, method, ...params }));
    } catch {
      clearTimeout(timer);
      pendingRpcRequests.delete(id);
      resolve(null);
    }
  });
}
