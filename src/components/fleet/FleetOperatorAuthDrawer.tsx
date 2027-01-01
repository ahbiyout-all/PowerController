import React, { useEffect, useState } from 'react';
import { LogOut, Shield, Trash2, UserPlus, X } from 'lucide-react';
import { isCppWebView2Runtime } from '../../utils/cppWebViewBridge';

export interface OperatorUser {
  username: string;
  role: 'viewer' | 'operator' | 'admin';
  createdAt?: string;
}

export interface FleetOperatorAuthDrawerProps {
  L: (ko: string, en: string) => string;
  authBearerToken: string;
  currentUser: OperatorUser | null;
  authEnabled: boolean;
  setupRequired: boolean;
  masterKeyRequired?: boolean;
  onSessionChange: (token: string, user: OperatorUser | null, authEnabled: boolean) => void;
  cardSurface: string;
  inputSurface: string;
  subtleBtn: string;
  subText: string;
  dividerBorder: string;
  onClose: () => void;
}

export const FleetOperatorAuthDrawer: React.FC<FleetOperatorAuthDrawerProps> = ({
  L,
  authBearerToken,
  currentUser,
  authEnabled,
  setupRequired,
  masterKeyRequired = false,
  onSessionChange,
  cardSurface,
  inputSurface,
  subtleBtn,
  subText,
  dividerBorder,
  onClose,
}) => {
  const isNativeWebView = isCppWebView2Runtime();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [setupMasterKey, setSetupMasterKey] = useState('');
  const [users, setUsers] = useState<OperatorUser[]>([]);
  const [newUser, setNewUser] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newRole, setNewRole] = useState<'viewer' | 'operator' | 'admin'>('operator');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadUsers = async () => {
    if (!authBearerToken || currentUser?.role !== 'admin') return;
    try {
      const res = await fetch('/api/auth/users', {
        headers: { Authorization: `Bearer ${authBearerToken}` },
      });
      const data = (await res.json()) as { ok?: boolean; users?: OperatorUser[] };
      if (res.ok && data.ok && Array.isArray(data.users)) {
        setUsers(data.users);
      }
    } catch {
      // Ignore network errors cleanly
    }
  };

  useEffect(() => {
    void loadUsers();
  }, [authBearerToken, currentUser?.role]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const endpoint = setupRequired ? '/api/auth/setup' : '/api/auth/login';
    try {
      const payload = setupRequired && masterKeyRequired
        ? { username, password, masterKey: setupMasterKey.trim() }
        : { username, password };
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        token?: string;
        user?: OperatorUser;
        message?: string;
      };
      if (!res.ok || !data.ok || !data.token || !data.user) {
        throw new Error(data.message || L('인증 처리 실패', 'Authentication failed'));
      }
      onSessionChange(data.token, data.user, true);
      setPassword('');
      setSetupMasterKey('');
      setMsg({
        ok: true,
        text: setupRequired
          ? L('초기 관리자 계정이 생성되고 로그인되었습니다.', 'Initial admin claimed and signed in.')
          : L(`${data.user.username} (${data.user.role}) 로그인 완료`, `Signed in as ${data.user.username}`),
      });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      if (authBearerToken) {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${authBearerToken}` },
        });
      }
    } finally {
      onSessionChange('', null, authEnabled);
      setUsers([]);
      setMsg({ ok: true, text: L('로그아웃되었습니다.', 'Signed out.') });
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await fetch('/api/auth/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authBearerToken}`,
        },
        body: JSON.stringify({ username: newUser, password: newPass, role: newRole }),
      });
      const data = (await res.json()) as { ok?: boolean; users?: OperatorUser[]; message?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.message || L('계정 저장 실패', 'Failed to save operator'));
      }
      const updatedSelf = newUser.trim().toLowerCase() === currentUser?.username;
      setNewUser('');
      setNewPass('');
      if (updatedSelf) {
        onSessionChange('', null, authEnabled);
        setUsers([]);
        setMsg({
          ok: true,
          text: L(
            '본인 계정이 변경되어 세션이 만료되었습니다. 다시 로그인하세요.',
            'Your account was updated and your session expired. Please sign in again.'
          ),
        });
      } else {
        setUsers(Array.isArray(data.users) ? data.users : []);
        setMsg({ ok: true, text: L('운영자 계정이 저장되었습니다.', 'Operator account saved.') });
      }
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleDeleteUser = async (target: string) => {
    setMsg(null);
    try {
      const res = await fetch(`/api/auth/users/${encodeURIComponent(target)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authBearerToken}` },
      });
      const data = (await res.json()) as { ok?: boolean; users?: OperatorUser[]; message?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.message || L('계정 삭제 실패', 'Failed to delete operator'));
      }
      setUsers(Array.isArray(data.users) ? data.users : []);
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <div className={`border rounded-lg p-3 space-y-2.5 text-[11px] ${cardSurface}`}>
      <div className={`flex items-center justify-between pb-2 border-b ${dividerBorder}`}>
        <div className="font-bold flex items-center gap-1.5">
          <Shield className="w-3.5 h-3.5 text-indigo-500" />
          <span>{L('운영자 계정 · 역할 권한 (RBAC)', 'Operator Accounts & RBAC')}</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={L('계정 패널 닫기', 'Close auth panel')}
          className={`p-1 rounded border cursor-pointer ${subtleBtn}`}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {msg && (
        <div className={`text-[10.5px] font-medium ${msg.ok ? 'text-emerald-500' : 'text-rose-500'}`}>
          {msg.text}
        </div>
      )}

      {isNativeWebView ? (
        <div className="py-3 px-2 rounded border border-amber-500/30 bg-amber-500/10 text-amber-500 text-[10.5px] font-medium">
          {L(
            '운영자 계정 · 역할 권한(RBAC)은 Express 서버 모드에서만 지원됩니다. 독립 실행형 C++20 데스크톱 앱은 로컬 단일 관리자 및 Site Secret/ECDH 페어링으로 보호됩니다.',
            'Operator accounts and RBAC require Express server mode. Standalone C++20 desktop mode is protected locally by Site Secret / ECDH pairing.'
          )}
        </div>
      ) : !currentUser ? (
        <form onSubmit={handleAuthSubmit} className="space-y-2">
          <p className={`text-[10.5px] ${subText}`}>
            {setupRequired
              ? L(
                  '아직 등록된 운영자 계정이 없습니다. 초기 관리자 계정을 생성하면 관제 제어 명령이 권한별로 보호됩니다(세션 토큰은 메모리에만 유지).',
                  'No operator accounts exist yet. Claim the initial admin account to enable RBAC protection (session tokens stay in memory only).'
                )
              : L(
                  '운영자 아이디와 비밀번호로 로그인하세요.',
                  'Sign in with your operator credentials.'
                )}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <input
              type="text"
              required
              minLength={3}
              value={username}
              onChange={e => setUsername(e.target.value)}
              placeholder={L('아이디 (예: admin)', 'Username (e.g. admin)')}
              className={`border rounded px-2 py-1 text-[11px] ${inputSurface}`}
            />
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder={L('비밀번호 (8자 이상)', 'Password (8+ chars)')}
              className={`border rounded px-2 py-1 text-[11px] ${inputSurface}`}
            />
            {setupRequired && masterKeyRequired && (
              <input
                type="password"
                required
                value={setupMasterKey}
                onChange={e => setSetupMasterKey(e.target.value)}
                aria-label={L('서버 마스터 확인 키', 'Server master confirm key')}
                placeholder={L('서버 POWERCONTROLLER_MASTER_KEY', 'Server POWERCONTROLLER_MASTER_KEY')}
                className={`border rounded px-2 py-1 text-[11px] font-mono ${inputSurface}`}
              />
            )}
            <button
              type="submit"
              disabled={busy}
              className="px-3 py-1 rounded bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-bold cursor-pointer"
            >
              {setupRequired ? L('초기 관리자 등록', 'Claim Admin') : L('로그인', 'Sign In')}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div>
              <span className="font-bold">{currentUser.username}</span>{' '}
              <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-400 font-mono text-[10px] font-bold">
                {currentUser.role.toUpperCase()}
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className={`px-2 py-1 rounded border font-semibold inline-flex items-center gap-1 cursor-pointer ${subtleBtn}`}
            >
              <LogOut className="w-3 h-3" />
              <span>{L('로그아웃', 'Sign Out')}</span>
            </button>
          </div>

          {currentUser.role === 'admin' && (
            <div className={`pt-2 border-t space-y-2 ${dividerBorder}`}>
              <form onSubmit={handleAddUser} className="flex flex-wrap items-center gap-1.5">
                <input
                  type="text"
                  required
                  minLength={3}
                  value={newUser}
                  onChange={e => setNewUser(e.target.value)}
                  placeholder={L('신규/변경 아이디', 'Username')}
                  className={`border rounded px-2 py-1 text-[10.5px] ${inputSurface}`}
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPass}
                  onChange={e => setNewPass(e.target.value)}
                  placeholder={L('비밀번호 8자+', 'Password 8+')}
                  className={`border rounded px-2 py-1 text-[10.5px] ${inputSurface}`}
                />
                <select
                  value={newRole}
                  onChange={e =>
                    setNewRole(
                      e.target.value === 'admin' || e.target.value === 'viewer' ? e.target.value : 'operator'
                    )
                  }
                  className={`border rounded px-2 py-1 text-[10.5px] cursor-pointer ${inputSurface}`}
                >
                  <option value="viewer">viewer</option>
                  <option value="operator">operator</option>
                  <option value="admin">admin</option>
                </select>
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                >
                  <UserPlus className="w-3 h-3" />
                  <span>{L('추가/변경', 'Save')}</span>
                </button>
              </form>

              <div className="space-y-1 max-h-24 overflow-y-auto">
                {users.map(u => (
                  <div
                    key={u.username}
                    className="flex items-center justify-between gap-2 px-2 py-1 rounded border border-gray-500/15 font-mono text-[10px]"
                  >
                    <span>
                      <strong>{u.username}</strong> · {u.role}
                    </span>
                    {u.username !== currentUser.username && (
                      <button
                        type="button"
                        aria-label={L(`${u.username} 삭제`, `Delete ${u.username}`)}
                        onClick={() => void handleDeleteUser(u.username)}
                        className="text-gray-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
