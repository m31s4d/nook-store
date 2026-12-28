import { useState } from 'react';
import { ScrollView } from 'react-native';

import { Button, Choice, Field, FormModal, ListRow, showError } from '@/components/ui';
import { listTaxRates, saveTaxRate } from '@/db/catalogRepo';
import { getDb } from '@/db/client';
import { useDbQuery } from '@/hooks/useDbQuery';
import { formatRate, parseRate, rateToDecimalString } from '@/utils/tax';

export { ErrorBoundary } from '@/components/ErrorBoundary';

interface FormState {
  id?: string;
  name: string;
  rate: string;
  isActive: boolean;
}

export default function TaxRatesScreen() {
  const { data: rates, reload } = useDbQuery(listTaxRates, []);
  const [form, setForm] = useState<FormState | null>(null);
  const rateBps = form ? parseRate(form.rate) : null;

  const save = () => {
    if (!form || rateBps === null) return;
    try {
      saveTaxRate(getDb(), { id: form.id, name: form.name, rateBps, isActive: form.isActive });
      setForm(null);
      reload();
    } catch (error) {
      showError(error);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
      <Button label="MwSt.-Satz anlegen" variant="primary" onPress={() => setForm({ name: '', rate: '', isActive: true })} />
      {rates.map((rate) => (
        <ListRow
          key={rate.id}
          title={rate.name}
          detail={rate.isActive ? undefined : 'Deaktiviert'}
          value={formatRate(rate.rateBps)}
          dimmed={!rate.isActive}
          onPress={() => setForm({ ...rate, rate: rateToDecimalString(rate.rateBps) })}
        />
      ))}

      <FormModal
        title={form?.id ? 'MwSt.-Satz ändern' : 'MwSt.-Satz anlegen'}
        visible={form !== null}
        submitLabel="Speichern"
        canSubmit={rateBps !== null && !!form?.name.trim()}
        onClose={() => setForm(null)}
        onSubmit={save}
      >
        {form ? (
          <>
            <Field label="Name" value={form.name} onChangeText={(name) => setForm({ ...form, name })} placeholder="z. B. Regelsatz" />
            <Field label="Satz in Prozent" value={form.rate} onChangeText={(rate) => setForm({ ...form, rate })} keyboardType="decimal-pad" placeholder="19" />
            <Choice
              label="Status"
              options={[{ value: 'on', label: 'Aktiv' }, { value: 'off', label: 'Deaktiviert' }]}
              value={form.isActive ? 'on' : 'off'}
              onChange={(value) => setForm({ ...form, isActive: value === 'on' })}
            />
          </>
        ) : null}
      </FormModal>
    </ScrollView>
  );
}
