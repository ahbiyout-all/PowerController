import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type express from 'express';

export type OperatorRole = 'viewer' | 'operator' | 'admin';

export interface StoredOperator {
  username: string;
  role: OperatorRole;
  saltHex: string;
  hashHex: string;
  createdAt: string;
}

export interface PublicOperator {
  username: string;
  role: OperatorRole;
  createdAt: string;
}

export interface OperatorSession {
  token: string;
  username: string;
  role: OperatorRole;
  expiresAtMs: number;
}

const ROLE_RANK: Record<OperatorRole, number> = {
  viewer: 1,
  operator: 2,
  admin: 3,
};

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;

function hashPasswordScrypt(password: string, saltHex: string): string {
  return crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), 64).toString('hex');
}

function verifyPasswordScrypt(password: string, saltHex: string, expectedHex: string): boolean {
  try {
    const actual = Buffer.from(hashPasswordScrypt(password, saltHex), 'hex');
    const expected = Buffer.from(expectedHex, 'hex');
    return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function createOperatorAuthManager(
  dataDir: string,
  usersFile: string,
  isMasterKeyConfigured: () => boolean
) {
  let users: StoredOperator[] = [];
  let loaded = false;
  const sessions = new Map<string, OperatorSession>();

  const loadUsers = () => {
    if (loaded) return;
    loaded = true;
    try {
      if (!fs.existsSync(usersFile)) return;
      const parsed = JSON.parse(fs.readFileSync(usersFile, 'utf8'));
      if (!Array.isArray(parsed)) return;
      users = parsed.filter(
        (u): u is StoredOperator =>
          Boolean(u) &&
          typeof u.username === 'string' &&
          USERNAME_RE.test(u.username) &&
          (u.role === 'admin' || u.role === 'operator' || u.role === 'viewer') &&
          typeof u.saltHex === 'string' &&
          typeof u.hashHex === 'string' &&
          typeof u.createdAt === 'string'
      );
    } catch {
      users = [];
    }
  };

  const persistUsers = () => {
    try {
      if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(usersFile, JSON.stringify(users, null, 2), { encoding: 'utf8', mode: 0o600 });
    } catch {
      // Non-fatal in read-only environments
    }
  };

  const cleanupExpiredSessions = () => {
    const now = Date.now();
    for (const [token, sess] of sessions.entries()) {
      if (sess.expiresAtMs <= now) sessions.delete(token);
    }
  };

  const isEnabled = (): boolean => {
    loadUsers();
    return users.length > 0;
  };

  const extractBearerToken = (req: express.Request): string => {
    const auth = req.headers.authorization;
    if (typeof auth !== 'string' || !auth.startsWith('Bearer ')) return '';
    return auth.slice(7).trim();
  };

  const getSession = (req: express.Request): OperatorSession | null => {
    cleanupExpiredSessions();
    const token = extractBearerToken(req);
    if (!token) return null;
    const sess = sessions.get(token);
    if (!sess) return null;
    return sess;
  };

  const setupInitialAdmin = (
    usernameRaw: string,
    password: string,
    options?: { masterKeyVerified?: boolean }
  ): { ok: true; session: OperatorSession; user: PublicOperator } | { ok: false; status: number; message: string } => {
    loadUsers();
    if (users.length > 0) {
      return { ok: false, status: 409, message: '초기 관리자 계정이 이미 설정되어 있습니다.' };
    }
    if (isMasterKeyConfigured() && !options?.masterKeyVerified) {
      return {
        ok: false,
        status: 403,
        message: '초기 관리자 계정을 생성하려면 서버 POWERCONTROLLER_MASTER_KEY 확인 키가 필요합니다.',
      };
    }
    const username = usernameRaw.trim().toLowerCase();
    if (!USERNAME_RE.test(username)) {
      return { ok: false, status: 400, message: '아이디는 영문/숫자/._- 3~32자여야 합니다.' };
    }
    if (password.length < 8) {
      return { ok: false, status: 400, message: '비밀번호는 최소 8자 이상이어야 합니다.' };
    }

    const saltHex = crypto.randomBytes(16).toString('hex');
    const rec: StoredOperator = {
      username,
      role: 'admin',
      saltHex,
      hashHex: hashPasswordScrypt(password, saltHex),
      createdAt: new Date().toISOString(),
    };
    users.push(rec);
    persistUsers();
    const session = createSession(rec.username, rec.role);
    return {
      ok: true,
      session,
      user: { username: rec.username, role: rec.role, createdAt: rec.createdAt },
    };
  };

  const createSession = (username: string, role: OperatorRole): OperatorSession => {
    cleanupExpiredSessions();
    const token = crypto.randomBytes(32).toString('base64url');
    const session: OperatorSession = {
      token,
      username,
      role,
      expiresAtMs: Date.now() + SESSION_TTL_MS,
    };
    sessions.set(token, session);
    return session;
  };

  const login = (
    usernameRaw: string,
    password: string
  ): { ok: true; session: OperatorSession; user: PublicOperator } | { ok: false; status: number; message: string } => {
    loadUsers();
    const username = usernameRaw.trim().toLowerCase();
    const found = users.find(u => u.username === username);
    if (!found || !verifyPasswordScrypt(password, found.saltHex, found.hashHex)) {
      return { ok: false, status: 401, message: '아이디 또는 비밀번호가 올바르지 않습니다.' };
    }
    const session = createSession(found.username, found.role);
    return {
      ok: true,
      session,
      user: { username: found.username, role: found.role, createdAt: found.createdAt },
    };
  };

  const logout = (req: express.Request): void => {
    const token = extractBearerToken(req);
    if (token) sessions.delete(token);
  };

  const listUsers = (): PublicOperator[] => {
    loadUsers();
    return users.map(u => ({ username: u.username, role: u.role, createdAt: u.createdAt }));
  };

  const upsertUser = (
    usernameRaw: string,
    password: string,
    role: OperatorRole
  ): { ok: true; user: PublicOperator } | { ok: false; status: number; message: string } => {
    loadUsers();
    const username = usernameRaw.trim().toLowerCase();
    if (!USERNAME_RE.test(username)) {
      return { ok: false, status: 400, message: '아이디는 영문/숫자/._- 3~32자여야 합니다.' };
    }
    if (password.length < 8) {
      return { ok: false, status: 400, message: '비밀번호는 최소 8자 이상이어야 합니다.' };
    }
    const saltHex = crypto.randomBytes(16).toString('hex');
    const hashHex = hashPasswordScrypt(password, saltHex);
    const existingIdx = users.findIndex(u => u.username === username);
    if (existingIdx >= 0) {
      if (users[existingIdx].role === 'admin' && role !== 'admin') {
        const adminCount = users.filter(u => u.role === 'admin').length;
        if (adminCount <= 1) {
          return { ok: false, status: 400, message: '최소 1명의 관리자 계정이 필요합니다.' };
        }
      }
      users[existingIdx] = { ...users[existingIdx], role, saltHex, hashHex };
      for (const [token, sess] of sessions.entries()) {
        if (sess.username === username) sessions.delete(token);
      }
    } else {
      users.push({ username, role, saltHex, hashHex, createdAt: new Date().toISOString() });
    }
    persistUsers();
    const saved = users.find(u => u.username === username)!;
    return { ok: true, user: { username: saved.username, role: saved.role, createdAt: saved.createdAt } };
  };

  const deleteUser = (
    usernameRaw: string,
    actorUsername: string
  ): { ok: true } | { ok: false; status: number; message: string } => {
    loadUsers();
    const username = usernameRaw.trim().toLowerCase();
    const idx = users.findIndex(u => u.username === username);
    if (idx === -1) {
      return { ok: false, status: 404, message: '계정을 찾을 수 없습니다.' };
    }
    if (username === actorUsername) {
      return { ok: false, status: 400, message: '현재 로그인한 본인 계정은 삭제할 수 없습니다.' };
    }
    const adminCount = users.filter(u => u.role === 'admin').length;
    if (users[idx].role === 'admin' && adminCount <= 1) {
      return { ok: false, status: 400, message: '최소 1명의 관리자 계정이 필요합니다.' };
    }
    users.splice(idx, 1);
    for (const [token, sess] of sessions.entries()) {
      if (sess.username === username) sessions.delete(token);
    }
    persistUsers();
    return { ok: true };
  };

  const getActorLabel = (req: express.Request): { actor: string; role: OperatorRole | 'open' } => {
    const sess = getSession(req);
    if (sess) return { actor: sess.username, role: sess.role };
    return { actor: isEnabled() ? 'anonymous' : 'local', role: 'open' };
  };

  const requireRole =
    (minRole: OperatorRole): express.RequestHandler =>
    (req, res, next) => {
      if (!isEnabled()) {
        next();
        return;
      }
      const sess = getSession(req);
      if (!sess) {
        res.status(401).json({ ok: false, message: '운영자 로그인이 필요합니다.' });
        return;
      }
      if (ROLE_RANK[sess.role] < ROLE_RANK[minRole]) {
        res.status(403).json({
          ok: false,
          message: `이 작업은 ${minRole} 이상 권한이 필요합니다. (현재: ${sess.role})`,
        });
        return;
      }
      next();
    };

  const assertUsersPathSafe = () => {
    const resolvedDir = path.resolve(dataDir);
    const resolvedFile = path.resolve(usersFile);
    if (!resolvedFile.startsWith(resolvedDir + path.sep)) {
      throw new Error('Unsafe operator auth store path');
    }
  };
  assertUsersPathSafe();

  return {
    isEnabled,
    getSession,
    getActorLabel,
    setupInitialAdmin,
    login,
    logout,
    listUsers,
    upsertUser,
    deleteUser,
    requireRole,
  };
}
