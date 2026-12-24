import { useEffect, useRef } from 'react';
import {
  BACKUP_RESTORED_EVENT,
  type PowerControllerBackupV1,
} from '../utils/backupHelpers';

export function useBackupRestoreSync(
  onRestore: (snapshot: PowerControllerBackupV1) => void
): void {
  const callbackRef = useRef(onRestore);
  useEffect(() => {
    callbackRef.current = onRestore;
  }, [onRestore]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<PowerControllerBackupV1 | undefined>).detail;
      if (!detail || typeof detail !== 'object') return;
      callbackRef.current(detail);
    };
    window.addEventListener(BACKUP_RESTORED_EVENT, handler);
    return () => window.removeEventListener(BACKUP_RESTORED_EVENT, handler);
  }, []);
}
