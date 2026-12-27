import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { useApp } from '../app-context';
import { SERVICES } from '../domain';
import { Button, C, Icon, Sheet, T, s } from '../ui';
import { View } from 'react-native';
import { Facts } from './BookingCard';

const SEEN_KEY = 'phone_drafts_seen';
const FRESH_MS = 24 * 3600 * 1000;

/** After a call with the assistant: "is this correct?". The request has already reached the staff, so
 *  "yes" only closes this; "change" opens it for editing. Each phone booking is asked about once. */
export default function PhoneDraft({ busy }) {
  const { t, data, openBooking } = useApp();
  const [seen, setSeen] = useState(null);
  useEffect(() => {
    AsyncStorage.getItem(SEEN_KEY).then((saved) => setSeen(JSON.parse(saved ?? '[]')));
  }, []);

  const draft = seen && !busy
    ? data.bookings.find((b) => b.source === 'call' && b.status === 'draft' && !seen.includes(b.id) && Date.now() - new Date(b.created_at) < FRESH_MS)
    : null;
  if (!draft) return null;

  const done = () => {
    const next = [...seen, draft.id].slice(-50);
    setSeen(next);
    AsyncStorage.setItem(SEEN_KEY, JSON.stringify(next));
  };
  return (
    <Sheet visible onClose={done}>
      <View style={s.row}>
        <Icon name="phone-check" size={32} color={C.field} />
        <View style={{ flex: 1 }}>
          <T bold size={18}>{t('phoneDraft')}</T>
          <T color={C.soft}>{t('phoneDraftSub')}</T>
        </View>
      </View>
      <View style={[s.card, { backgroundColor: C.ground }]}>
        <View style={s.row}><Icon name={SERVICES[draft.service].icon} size={28} color={C.field} /><T bold size={18}>{t(draft.service)}</T></View>
        <Facts b={draft} />
      </View>
      <Button icon="check" label={t('yesRight')} onPress={done} />
      <Button kind="soft" icon="pencil" label={t('change')} onPress={() => { done(); openBooking({ editing: draft }); }} />
    </Sheet>
  );
}
