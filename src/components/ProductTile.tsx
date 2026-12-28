import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { ProductWithRate } from '@/db/catalogRepo';
import { formatCents } from '@/utils/money';
import { unitGrossCents } from '@/utils/tax';

import { colors, mono } from './ui';

export function ProductTile(props: { product: ProductWithRate; quantity: number; onPress: () => void }) {
  const { product, quantity, onPress } = props;
  const gross = unitGrossCents({ ...product, unitPriceCents: product.priceCents });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${product.name}, ${formatCents(gross)}, ${quantity} im Warenkorb`}
      onPress={onPress}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
    >
      <View style={[styles.stripe, { backgroundColor: product.color ?? colors.line2 }]} />
      <Text style={styles.name} numberOfLines={2}>{product.name}</Text>
      <View style={styles.footer}>
        <View>
          <Text style={styles.price}>{formatCents(gross)}</Text>
          {product.priceType === 'NET' ? (
            <Text style={styles.net}>netto {formatCents(product.priceCents)}</Text>
          ) : null}
        </View>
        {quantity > 0 ? <Text style={styles.badge}>{quantity}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1, minHeight: 108, padding: 12, paddingTop: 16, justifyContent: 'space-between',
    backgroundColor: colors.bg3, borderWidth: 1, borderColor: colors.line,
  },
  pressed: { backgroundColor: colors.line2 },
  stripe: { position: 'absolute', top: 0, left: 0, right: 0, height: 5 },
  name: { color: colors.text, fontSize: 16, fontWeight: '600' },
  footer: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: 8 },
  price: { color: colors.text, fontSize: 15, fontFamily: mono },
  net: { color: colors.text2, fontSize: 12, marginTop: 1 },
  badge: {
    minWidth: 28, paddingHorizontal: 6, paddingVertical: 3, textAlign: 'center', overflow: 'hidden',
    color: colors.bg, backgroundColor: colors.text, fontSize: 15, fontWeight: '700',
  },
});
