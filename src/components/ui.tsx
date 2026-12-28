import type { ReactNode } from 'react';
import {
  Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type ViewStyle,
} from 'react-native';

/** Farben aus dem TRACK-Design-System. */
export const colors = {
  bg: '#0a0a0a', bg2: '#131313', bg3: '#1a1a1a',
  line: '#262626', line2: '#333333',
  text: '#f5f5f5', text2: '#a3a3a3',
  accent: '#ef4444',
  /** Dunkler als accent, damit weiße Schrift darauf gut lesbar ist. */
  accentFill: '#dc2626',
} as const;

export const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });

/** Mindestgröße für Touch-Ziele */
export const TOUCH = 48;

export function showError(error: unknown): void {
  Alert.alert('Das hat nicht geklappt', error instanceof Error ? error.message : String(error));
}

export function Button(props: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'ghost';
  selected?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const { label, onPress, variant = 'ghost', selected = false, disabled = false, accessibilityLabel, style } = props;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        variant === 'primary' && styles.buttonPrimary,
        selected && styles.buttonSelected,
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      <Text style={styles.buttonText} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, ...input }: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={colors.text2}
        {...input}
        style={[styles.input, input.multiline && styles.inputMultiline]}
      />
    </View>
  );
}

/** Auswahl aus wenigen Möglichkeiten */
export function Choice<T extends string>(props: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{props.label}</Text>
      <View style={styles.wrap}>
        {props.options.map((option) => (
          <Button
            key={option.value}
            label={option.label}
            selected={option.value === props.value}
            onPress={() => props.onChange(option.value)}
          />
        ))}
      </View>
    </View>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text accessibilityRole="header" style={styles.section}>{children}</Text>;
}

export function EmptyText({ children }: { children: ReactNode }) {
  return <Text style={styles.empty}>{children}</Text>;
}

/** Zeile mit Beschriftung links und Wert rechts */
export function ValueRow(props: { label: string; value: string; detail?: string; strong?: boolean }) {
  return (
    <View style={styles.valueRow}>
      <View style={styles.flex}>
        <Text style={[styles.text, props.strong && styles.strong]}>{props.label}</Text>
        {props.detail ? <Text style={styles.detail}>{props.detail}</Text> : null}
      </View>
      <Text style={[styles.value, props.strong && styles.strong]}>{props.value}</Text>
    </View>
  );
}

/** Antippbare Listenzeile */
export function ListRow(props: { title: string; detail?: string; value?: string; dimmed?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={props.onPress}
      style={({ pressed }) => [styles.listRow, pressed && styles.pressed, props.dimmed && styles.dimmed]}
    >
      <View style={styles.flex}>
        <Text style={styles.text}>{props.title}</Text>
        {props.detail ? <Text style={styles.detail}>{props.detail}</Text> : null}
      </View>
      {props.value ? <Text style={styles.value}>{props.value}</Text> : null}
    </Pressable>
  );
}

/** Dialog mit Eingaben und einer Hauptaktion. `children` nur rendern, wenn sichtbar. */
export function FormModal(props: {
  title: string;
  visible: boolean;
  submitLabel: string;
  canSubmit: boolean;
  onSubmit: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Modal visible={props.visible} transparent animationType="fade" onRequestClose={props.onClose}>
      <KeyboardAvoidingView behavior="padding" style={styles.backdrop}>
        <View style={styles.dialog} accessibilityViewIsModal>
          <Text accessibilityRole="header" style={styles.dialogTitle}>{props.title}</Text>
          <ScrollView keyboardShouldPersistTaps="handled" style={styles.dialogBody}>{props.children}</ScrollView>
          <View style={styles.dialogActions}>
            <Button label="Abbrechen" onPress={props.onClose} style={styles.flex} />
            <Button
              label={props.submitLabel}
              variant="primary"
              disabled={!props.canSubmit}
              onPress={props.onSubmit}
              style={styles.flex}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  button: {
    minHeight: TOUCH, minWidth: TOUCH, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: colors.line2, backgroundColor: colors.bg2,
  },
  buttonPrimary: { backgroundColor: colors.accentFill, borderColor: colors.accentFill },
  buttonSelected: { borderColor: colors.accent, backgroundColor: '#2a1212' },
  buttonText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  pressed: { opacity: 0.65 },
  disabled: { opacity: 0.4 },
  dimmed: { opacity: 0.6 },
  field: { marginBottom: 16 },
  label: { color: colors.text2, fontSize: 14, marginBottom: 6 },
  input: {
    minHeight: TOUCH, paddingHorizontal: 12, color: colors.text, fontSize: 17,
    backgroundColor: colors.bg3, borderWidth: 1, borderColor: colors.line2,
  },
  inputMultiline: { minHeight: 88, paddingTop: 12, textAlignVertical: 'top' },
  section: { color: colors.text, fontSize: 18, fontWeight: '700', marginTop: 24, marginBottom: 8 },
  empty: { color: colors.text2, fontSize: 16, lineHeight: 23, paddingVertical: 16 },
  text: { color: colors.text, fontSize: 16 },
  detail: { color: colors.text2, fontSize: 14, marginTop: 2 },
  value: { color: colors.text, fontSize: 15, fontFamily: mono },
  strong: { fontWeight: '700', fontSize: 17 },
  valueRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: colors.line,
  },
  listRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 10,
    borderBottomWidth: 1, borderBottomColor: colors.line,
  },
  backdrop: { flex: 1, justifyContent: 'center', padding: 16, backgroundColor: 'rgba(0,0,0,0.75)' },
  dialog: {
    width: '100%', maxWidth: 520, maxHeight: '90%', alignSelf: 'center', padding: 20,
    backgroundColor: colors.bg2, borderWidth: 1, borderColor: colors.line2,
  },
  dialogTitle: { color: colors.text, fontSize: 20, fontWeight: '700', marginBottom: 16 },
  dialogBody: { flexGrow: 0 },
  dialogActions: { flexDirection: 'row', gap: 8, marginTop: 8 },
});
