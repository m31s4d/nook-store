import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, FlatList, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CartPanel } from '@/components/CartPanel';
import { ProductTile } from '@/components/ProductTile';
import { Button, colors, EmptyText, showError } from '@/components/ui';
import { listScreenProducts, listScreens } from '@/db/catalogRepo';
import { getDb } from '@/db/client';
import { createOrder, PAYMENT_LABELS, type PaymentMethod } from '@/db/orderRepo';
import { useDbQuery } from '@/hooks/useDbQuery';
import { countItems, isCartEmpty, selectCart, useCartStore } from '@/store/useCartStore';
import { formatCents } from '@/utils/money';
import { calculateSale } from '@/utils/tax';

export { ErrorBoundary } from '@/components/ErrorBoundary';

const WIDE_LAYOUT = 700;
const CART_WIDTH = 360;

export default function PosScreen() {
  const { width } = useWindowDimensions();
  const [gridWidth, setGridWidth] = useState(width);
  const { data: screens } = useDbQuery(listScreens, []);
  const { activeScreenId, carts, setActiveScreen, addProduct } = useCartStore();

  // Fällt auf den ersten Screen zurück, falls der zuletzt aktive gelöscht wurde.
  const screen = screens.find((s) => s.id === activeScreenId) ?? screens[0];
  const { data: products } = useDbQuery((db) => (screen ? listScreenProducts(db, screen.id) : []), [screen?.id]);

  if (!screen) {
    return (
      <SafeAreaView style={[styles.container, styles.padded]}>
        <EmptyText>Lege zuerst einen Screen an, zum Beispiel „Markt 1“.</EmptyText>
        <Button label="Screen anlegen" variant="primary" onPress={() => router.push('/settings/screens')} />
      </SafeAreaView>
    );
  }

  const cart = selectCart(screen.id)({ carts });
  const quantityOf = (productId: string) =>
    cart.lines.reduce((sum, line) => (line.productId === productId ? sum + line.quantity : sum), 0);

  const completeOrder = (paymentMethod: PaymentMethod) => {
    // Den Korb erst jetzt lesen: Ein doppelter Tipp findet ihn dann leer vor.
    const current = selectCart(screen.id)(useCartStore.getState());
    if (isCartEmpty(current)) return;
    try {
      const orderId = createOrder(getDb(), { screen, cart: current, paymentMethod });
      useCartStore.getState().clearCart(screen.id);
      router.push({ pathname: '/receipt/[id]', params: { id: orderId } });
    } catch (error) {
      showError(error);
    }
  };

  const confirmCheckout = (paymentMethod: PaymentMethod) => {
    const total = formatCents(calculateSale(cart.lines).grossCents + cart.donationCents);
    Alert.alert(
      `${total} ${PAYMENT_LABELS[paymentMethod]}`,
      'Der Beleg kann nach dem Abschluss nicht mehr geändert werden.',
      [
        { text: 'Zurück', style: 'cancel' },
        { text: 'Abschließen', onPress: () => completeOrder(paymentMethod) },
      ],
    );
  };

  const wide = width >= WIDE_LAYOUT;
  const columns = Math.max(2, Math.floor(gridWidth / 150));

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.container}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.switcher} contentContainerStyle={styles.switcherContent}>
        {screens.map((s) => {
          const other = selectCart(s.id)({ carts });
          const count = countItems(other) + (other.donationCents > 0 ? 1 : 0);
          return (
            <Button
              key={s.id}
              label={count ? `${s.name} (${count})` : s.name}
              accessibilityLabel={`${s.name}, ${count} Positionen offen`}
              selected={s.id === screen.id}
              onPress={() => setActiveScreen(s.id)}
            />
          );
        })}
      </ScrollView>

      <View style={[styles.main, wide && styles.mainWide]}>
        <View style={styles.grid} onLayout={(event) => setGridWidth(event.nativeEvent.layout.width)}>
          <FlatList
            key={columns}
            data={products}
            numColumns={columns}
            keyExtractor={(product) => product.id}
            extraData={cart}
            contentContainerStyle={styles.gridContent}
            columnWrapperStyle={styles.gridRow}
            ListEmptyComponent={
              <View>
                <EmptyText>Diesem Screen sind noch keine Produkte zugeordnet.</EmptyText>
                <Button
                  label="Produkte zuordnen"
                  onPress={() => router.push({ pathname: '/settings/screen/[id]', params: { id: screen.id } })}
                />
              </View>
            }
            renderItem={({ item }) => (
              <View style={{ width: (gridWidth - 2 * PAD - (columns - 1) * GAP) / columns }}>
                <ProductTile product={item} quantity={quantityOf(item.id)} onPress={() => addProduct(screen.id, item)} />
              </View>
            )}
          />
        </View>
        <View style={wide ? styles.cartWide : styles.cart}>
          <CartPanel key={screen.id} screenId={screen.id} cart={cart} onCheckout={confirmCheckout} />
        </View>
      </View>
    </SafeAreaView>
  );
}

const PAD = 12;
const GAP = 8;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  padded: { padding: 16 },
  switcher: { flexGrow: 0, borderBottomWidth: 1, borderBottomColor: colors.line },
  switcherContent: { gap: GAP, paddingHorizontal: PAD, paddingVertical: 8 },
  main: { flex: 1 },
  mainWide: { flexDirection: 'row' },
  grid: { flex: 1 },
  gridContent: { padding: PAD, gap: GAP },
  gridRow: { gap: GAP },
  cart: { flex: 1, borderTopWidth: 1, borderTopColor: colors.line2 },
  cartWide: { width: CART_WIDTH, borderLeftWidth: 1, borderLeftColor: colors.line2 },
});
