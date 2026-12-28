import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

const TYPES = {
  csv: { mimeType: 'text/csv', UTI: 'public.comma-separated-values-text' },
  pdf: { mimeType: 'application/pdf', UTI: 'com.adobe.pdf' },
} as const;

/** Zieldatei im Cache-Ordner "exports". Eine gleichnamige Datei wird überschrieben. */
export function exportFile(fileName: string): File {
  const directory = new Directory(Paths.cache, 'exports');
  directory.create({ intermediates: true, idempotent: true });
  return new File(directory, fileName);
}

export async function shareFile(file: File, type: keyof typeof TYPES, dialogTitle: string): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Teilen wird auf diesem Gerät nicht unterstützt.');
  }
  await Sharing.shareAsync(file.uri, { ...TYPES[type], dialogTitle });
}

/** Macht aus einem Screen-Namen einen sicheren Teil eines Dateinamens. */
export function fileNamePart(text: string): string {
  const safe = text
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
    .replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue').replace(/ß/g, 'ss')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return safe || 'Screen';
}
