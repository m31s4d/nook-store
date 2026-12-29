# Nook Store

Homebrew POS for Art Markets

Offline-Kasse für iOS und Android mit Expo SDK 58, React Native, TypeScript (strict) und SQLite.

> **Nicht für den Echtbetrieb.** Es fehlen TSE-Anbindung, DSFinV-K-Export und Storno.

## Starten

```bash
npm install
npm start             # Simulator / Emulator: danach "i" oder "a" drücken
npm run start:lan     # echtes Gerät im selben WLAN: QR-Code mit Expo Go scannen
npm test              # benötigt Node 22.13 oder neuer
npm run typecheck
```

`npm start`, `npm run ios` und `npm run android` nutzen `localhost`. So startet die App auch dann im Simulator,
wenn die macOS-Firewall eingehende Verbindungen für `node` blockiert. Mit `npx expo start` ohne `--localhost`
meldet Expo Go in diesem Fall „The network connection was lost“.

`npm run start:lan` braucht eine Firewall-Freigabe für `node`, weil sich das Gerät über das Netzwerk verbindet.

Neu aufsetzen statt übernehmen:

```bash
npx create-expo-app@latest pos-poc --template blank-typescript
npx expo install expo-router expo-sqlite expo-print expo-file-system expo-sharing expo-crypto \
  expo-constants expo-linking expo-status-bar react-dom react-native-safe-area-context \
  react-native-screens @react-native-community/datetimepicker @expo/vector-icons zustand
npm install -D jest@^30 jest-expo@~58.0.18 @react-native/jest-preset@0.88.2 @types/jest@^30 @types/node@22
```

`react-dom` muss dieselbe Version wie `react` haben, sonst bricht npm mit `ERESOLVE` ab.

## Ordnerstruktur

```text
src/
  app/                      Expo Router, jede Datei ist eine Route
    _layout.tsx             Stack, Theme
    (tabs)/index.tsx        Kasse
    (tabs)/report.tsx       Tagesabschluss
    (tabs)/settings.tsx     Einstellungen
    receipt/[id].tsx        Einzelrechnung mit PDF
    settings/               Produkte, MwSt.-Sätze, Screens, Kacheln, Belegangaben
  components/               UI-Bausteine, Warenkorb, Produktkachel, Datumswahl
  db/
    schema.ts               Schema, Trigger, Migrationen
    client.ts               Öffnen, migrieren, Startdaten anlegen
    catalogRepo.ts          MwSt.-Sätze, Produkte, Screens, Kacheln
    orderRepo.ts            Checkout und Belege
    reportRepo.ts           Tagesauswertung
  services/                 CSV, PDF, Teilen
  store/useCartStore.ts     Warenkörbe je Screen
  utils/                    money.ts, tax.ts, date.ts
__tests__/                  Laufen gegen echtes SQLite (node:sqlite)
```

## Datenmodell

```text
tax_rates 1─n products 1─n screen_tiles n─1 screens
                  │                            │
orders n──────────┼────────────────────────────┘
  ├─ order_items ─┘   Positionen mit kopiertem Namen, Preis und Satz
  ├─ order_tax_lines  MwSt. je Steuersatz
  └─ donations        Spenden, getrennt vom Umsatz
receipt_counters      letzte Belegnummer je Jahr
app_settings          Angaben für die PDFs
```

## Regeln

- **Geld** ist immer ein ganzzahliger Cent-Wert, **Steuersätze** sind Basispunkte (19 % = 1900).
- **Rundung:** Half-Up, einmal je Beleg, Steuersatz und Preisart. Der gerundete Betrag wird centgenau auf die
  Positionen verteilt. Der Tagesbericht summiert nur gespeicherte Belegwerte und rundet nicht neu.
- **Belege** sind durch SQLite-Trigger gegen Ändern, Löschen und nachträgliches Ergänzen gesperrt.
- **Belegnummern** entstehen in derselben Transaktion wie der Beleg und beginnen jedes Jahr bei 0001.
- **Tageszuordnung** nach Ortszeit beim Abschluss (`business_date`).
- **Reine Spenden** ohne Ware sind möglich und zählen als Kunde.
- **Offene Warenkörbe** überstehen einen Neustart der App.
- **Migrationen:** ausgelieferte Einträge in `MIGRATIONS` nie ändern, nur neue anhängen.

## Für einen späteren Sync

Alle Tabellen haben `id` (UUID), `created_at` und `updated_at`. Screens und Kacheln werden weich gelöscht.
Belege sind gesperrt, deshalb gehört der Sync-Status in eine eigene Tabelle. Sobald mehrere Geräte Belege
schreiben, braucht jedes einen eigenen Nummernkreis, zum Beispiel `K1-2026-0001`.
