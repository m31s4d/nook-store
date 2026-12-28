import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, ScrollView } from 'react-native';

import { Button, Field, showError } from '@/components/ui';
import { getDb } from '@/db/client';
import { getBusinessInfo, saveBusinessInfo, type BusinessInfo } from '@/db/settingsRepo';

export { ErrorBoundary } from '@/components/ErrorBoundary';

export default function BusinessScreen() {
  const [form, setForm] = useState<BusinessInfo>(() => getBusinessInfo(getDb()));
  const bind = (key: keyof BusinessInfo) => ({
    value: form[key],
    onChangeText: (value: string) => setForm((current) => ({ ...current, [key]: value })),
  });

  const save = () => {
    try {
      saveBusinessInfo(getDb(), form);
      router.back();
    } catch (error) {
      showError(error);
    }
  };

  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        <Field label="Name" {...bind('name')} />
        <Field label="Adresse" multiline {...bind('address')} />
        <Field label="Steuernummer oder USt-IdNr." {...bind('taxNumber')} />
        <Field label="Fußzeile" multiline {...bind('footer')} />
        <Button label="Speichern" variant="primary" disabled={!form.name.trim()} onPress={save} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
