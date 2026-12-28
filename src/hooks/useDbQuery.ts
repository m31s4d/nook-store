import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState, type DependencyList } from 'react';

import { getDb } from '@/db/client';
import type { Db } from '@/db/schema';

/**
 * Liest synchron aus SQLite. Lädt neu, wenn sich `deps` ändern, die Ansicht wieder
 * in den Vordergrund kommt oder `reload()` aufgerufen wird.
 */
export function useDbQuery<T>(query: (db: Db) => T, deps: DependencyList): { data: T; reload: () => void } {
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  useFocusEffect(reload);
  const data = useMemo(() => query(getDb()), [version, ...deps]);
  return { data, reload };
}
