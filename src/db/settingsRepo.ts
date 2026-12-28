import { newId, nowIso } from '@/utils/id';

import type { Db } from './schema';

/** Angaben, die im Kopf und Fuß der PDFs erscheinen. */
export interface BusinessInfo {
  name: string;
  address: string;
  taxNumber: string;
  footer: string;
}

const DEFAULTS: BusinessInfo = {
  name: 'Mein Marktstand',
  address: '',
  taxNumber: '',
  footer: 'Testbeleg (POC) ohne TSE-Signatur',
};

const KEYS = Object.keys(DEFAULTS) as (keyof BusinessInfo)[];

export function getBusinessInfo(db: Db): BusinessInfo {
  const stored = new Map(
    db
      .getAllSync<{ key: string; value: string }>("SELECT key, value FROM app_settings WHERE key LIKE 'business.%'")
      .map((row) => [row.key, row.value]),
  );
  const info = { ...DEFAULTS };
  for (const key of KEYS) info[key] = stored.get(`business.${key}`) ?? DEFAULTS[key];
  return info;
}

export function saveBusinessInfo(db: Db, info: BusinessInfo): void {
  const now = nowIso();
  db.withTransactionSync(() => {
    for (const key of KEYS) {
      db.runSync(
        `INSERT INTO app_settings (id, key, value, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        [newId(), `business.${key}`, info[key].trim(), now, now],
      );
    }
  });
}
