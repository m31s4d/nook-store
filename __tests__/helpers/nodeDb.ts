import type { DatabaseSync as NodeDatabase, SQLInputValue } from 'node:sqlite';

import type { Db } from '@/db/schema';

/** Bildet die genutzte expo-sqlite-API auf das echte SQLite von Node (ab 22.13) ab. */
export function createNodeDb(): Db {
  // Jest kann "node:sqlite" nicht auflösen, getBuiltinModule umgeht das.
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as { DatabaseSync: typeof NodeDatabase };
  const native = new DatabaseSync(':memory:');
  const bind = (params: unknown[]) =>
    (params.length === 1 && Array.isArray(params[0]) ? params[0] : params) as SQLInputValue[];
  const db = {
    execSync: (sql: string) => native.exec(sql),
    runSync: (sql: string, ...params: unknown[]) => native.prepare(sql).run(...bind(params)),
    getFirstSync: (sql: string, ...params: unknown[]) => native.prepare(sql).get(...bind(params)) ?? null,
    getAllSync: (sql: string, ...params: unknown[]) => native.prepare(sql).all(...bind(params)).map((r) => ({ ...r })),
    withTransactionSync: (task: () => void) => {
      native.exec('BEGIN');
      try {
        task();
        native.exec('COMMIT');
      } catch (error) {
        native.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return db as unknown as Db;
}
