import { useState } from 'react';
import { FlatList, RefreshControl, View } from 'react-native';
import { useApp } from '../app-context';
import { isOpen } from '../domain';
import { Button, C, Choice, Empty, T } from '../ui';
import BookingCard from './BookingCard';

export default function Bookings() {
  const { t, data, reload, openBooking } = useApp();
  const [tab, setTab] = useState('open');
  const [pulling, setPulling] = useState(false);
  const list = data.bookings.filter((b) => isOpen(b) === (tab === 'open'));
  const pull = async () => { setPulling(true); await reload(); setPulling(false); };

  return (
    <FlatList data={list} keyExtractor={(b) => String(b.id)} renderItem={({ item }) => <BookingCard b={item} />}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} colors={[C.field]} />}
      ListHeaderComponent={(
        <View style={{ gap: 12 }}>
          <T bold size={24}>{t('myBookings')}</T>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {['open', 'old'].map((key) => (
              <Choice key={key} on={tab === key} onPress={() => setTab(key)} style={{ flex: 1 }}><T bold style={{ textAlign: 'center' }}>{t(key)}</T></Choice>
            ))}
          </View>
        </View>
      )}
      ListEmptyComponent={tab === 'open' ? (
        <Empty icon="calendar-blank-outline" title={t('noOpen')} sub={t('noOpenSub')}>
          <Button icon="plus" label={t('bookMachine')} onPress={() => openBooking()} style={{ marginTop: 8 }} />
        </Empty>
      ) : <Empty icon="history" title={t('noOld')} />} />
  );
}
