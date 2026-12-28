import { openDatabaseSync } from 'expo-sqlite';

import { migrate, type Db } from './schema';
import { seedIfEmpty } from './seed';

let instance: Db | null = null;

/** Öffnet die Datenbank beim ersten Zugriff, migriert sie und legt Startdaten an. */
export function getDb(): Db {
  if (!instance) {
    const db = openDatabaseSync('pos.db');
    migrate(db);
    seedIfEmpty(db);
    instance = db;
  }
  return instance;
}
