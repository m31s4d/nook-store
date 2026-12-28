import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Platform, StyleSheet, View } from 'react-native';

import { addDays, formatDateKey, fromDateKey, toDateKey, type DateKey } from '@/utils/date';

import { Button, colors } from './ui';

/** Tagesauswahl: vor, zurück, heute und der Kalender des Systems. Zukünftige Tage sind gesperrt. */
export function DateSelector({ value, onChange }: { value: DateKey; onChange: (date: DateKey) => void }) {
  const today = toDateKey(new Date());
  const picker = {
    value: fromDateKey(value),
    maximumDate: fromDateKey(today),
    onValueChange: (_event: unknown, date: Date) => onChange(toDateKey(date)),
  };

  return (
    <View style={styles.row}>
      <Button label="‹" accessibilityLabel="Vorheriger Tag" onPress={() => onChange(addDays(value, -1))} />
      <View style={styles.date}>
        {Platform.OS === 'ios' ? (
          <DateTimePicker {...picker} mode="date" display="compact" locale="de-DE" themeVariant="dark" accentColor={colors.accent} />
        ) : (
          <Button
            label={formatDateKey(value)}
            accessibilityLabel={`Datum wählen, aktuell ${formatDateKey(value)}`}
            onPress={() => DateTimePickerAndroid.open({ ...picker, mode: 'date' })}
          />
        )}
      </View>
      <Button label="›" accessibilityLabel="Nächster Tag" disabled={value >= today} onPress={() => onChange(addDays(value, 1))} />
      <Button label="Heute" selected={value === today} onPress={() => onChange(today)} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  date: { flex: 1, justifyContent: 'center', alignItems: Platform.OS === 'ios' ? 'center' : 'stretch' },
});
