/**
 * In-memory operator bearer token & user session store.
 * Intentionally never writes to localStorage or sessionStorage.
 */

export interface OperatorSessionUser {
  username: string;
  role: 'viewer' | 'operator' | 'admin';
  createdAt?: string;
}

let currentOperatorBearerToken: string | null = null;
let currentOperatorUser: OperatorSessionUser | null = null;

export function getOperatorBearerToken(): string | null {
  return currentOperatorBearerToken;
}

export function getOperatorUser(): OperatorSessionUser | null {
  return currentOperatorUser;
}

export function setOperatorBearerToken(token: string | null | undefined): void {
  const normalized = typeof token === 'string' ? token.trim() : '';
  currentOperatorBearerToken = normalized.length > 0 ? normalized : null;
  if (!currentOperatorBearerToken) {
    currentOperatorUser = null;
  }
}

export function setOperatorSession(
  token: string | null | undefined,
  user: OperatorSessionUser | null | undefined
): void {
  setOperatorBearerToken(token);
  currentOperatorUser = currentOperatorBearerToken && user ? user : null;
}

export function clearOperatorBearerToken(): void {
  currentOperatorBearerToken = null;
  currentOperatorUser = null;
}

export function getOperatorAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  if (currentOperatorBearerToken) {
    headers.Authorization = `Bearer ${currentOperatorBearerToken}`;
  }
  return headers;
}
