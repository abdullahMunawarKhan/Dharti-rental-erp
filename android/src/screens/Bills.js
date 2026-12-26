import { FlatList, View } from 'react-native';
import { useApp } from '../app-context';
import { dateLabel, isoOf, rupees } from '../format';
import { C, Card, Empty, T, s } from '../ui';

/** The khata: every bill, what was paid and what is left. */
export default function Bills() {
  const { t, lang, data } = useApp();
  const due = data.bills.reduce((sum, bill) => sum + bill.due_paise, 0);
  const titleOf = (bill) => {
    const booking = data.bookings.find((b) => b.id === bill.booking_id);
    return booking ? t(booking.service) : bill.tool_rental_id ? t('small_tool') : t('bill');
  };

  return (
    <FlatList data={data.bills} keyExtractor={(bill) => String(bill.id)}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
      ListHeaderComponent={(
        <View style={{ gap: 12 }}>
          <T bold size={24}>{t('bills')}</T>
          {data.bills.length ? (
            <View style={{ backgroundColor: C.field, borderRadius: 18, padding: 20, gap: 4 }}>
              <T color="#DCE9DD">{t(due > 0 ? 'totalDue' : 'allPaid')}</T>
              <T bold size={32} color="#fff">{rupees(due)}</T>
              {due > 0 ? <T size={14} color="#DCE9DD">{t('payNote')}</T> : null}
            </View>
          ) : null}
        </View>
      )}
      renderItem={({ item: bill }) => (
        <Card>
          <View style={[s.row, { alignItems: 'flex-start' }]}>
            <View style={{ flex: 1 }}>
              <T bold size={18}>{titleOf(bill)}</T>
              <T size={14} color={C.soft}>{dateLabel(isoOf(bill.created_at), lang)}</T>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <T bold size={18}>{rupees(bill.amount_paise)}</T>
              <T bold size={14} color={bill.due_paise > 0 ? C.red : C.field}>{bill.due_paise > 0 ? t('due', { amount: rupees(bill.due_paise) }) : t('paid')}</T>
            </View>
          </View>
          {bill.description ? <T size={14} color={C.soft}>{bill.description}</T> : null}
          {data.payments.filter((p) => p.invoice_id === bill.id).map((p) => (
            <View key={p.id} style={s.row}>
              <T size={14} style={{ flex: 1 }}>{t('paidOn', { date: dateLabel(isoOf(p.paid_at), lang) })}</T>
              <T size={14} bold>{rupees(p.amount_paise)}</T>
            </View>
          ))}
        </Card>
      )}
      ListEmptyComponent={<Empty icon="notebook-outline" title={t('noBills')} sub={t('noBillsSub')} />} />
  );
}
