import { Pressable, ScrollView, View } from 'react-native';
import { useApp } from '../app-context';
import { isOpen } from '../domain';
import { rupees } from '../format';
import { Button, C, Icon, Section, T, s } from '../ui';
import BookingCard, { callAI, callOffice } from './BookingCard';

const ORDER = ['awaiting_farmer', 'in_progress', 'confirmed', 'draft']; // what needs the farmer's eyes first
const when = (b) => b.scheduled_start ?? b.preferred_date ?? '9999';

export default function Home() {
  const { t, lang, setLang, data, openBooking, openField, goTo } = useApp();
  const open = data.bookings.filter(isOpen)
    .sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || (when(a) < when(b) ? -1 : 1));
  const due = data.bills.reduce((sum, bill) => sum + bill.due_paise, 0);

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 24, paddingBottom: 32 }}>
      <View style={s.row}>
        <T bold size={24} style={{ flex: 1 }}>{t('hello', { name: data.farmer.name.split(' ')[0] })}</T>
        <Pressable accessibilityRole="button" onPress={() => setLang(lang === 'hi' ? 'en' : 'hi')} hitSlop={8}
          style={{ borderWidth: 1.5, borderColor: C.line, backgroundColor: C.card, borderRadius: 12, paddingHorizontal: 14, minHeight: 44, justifyContent: 'center' }}>
          <T bold color={C.field}>{lang === 'hi' ? 'English' : 'हिंदी'}</T>
        </Pressable>
      </View>

      <View style={{ gap: 12 }}>
        <Big icon="tractor-variant" title={t('bookMachine')} sub={t('bookMachineSub')} bg={C.field} fg="#fff" subColor="#DCE9DD" iconColor={C.sun} onPress={() => openBooking()} />
        <Big icon="phone-in-talk" title={t('talkAI')} sub={t('talkAISub')} bg={C.sun} fg={C.ink} subColor={C.sunInk} iconColor={C.ink} onPress={callAI} />
        <Big icon="calendar-check" title={t('myBookings')} sub={t('myBookingsSub', { n: open.length })} bg={C.card} fg={C.ink} subColor={C.soft} iconColor={C.field} border onPress={() => goTo('bookings')} />
      </View>

      {due > 0 ? (
        <Pressable accessibilityRole="button" onPress={() => goTo('bills')} style={[s.card, s.row]}>
          <Icon name="notebook-outline" size={26} color={C.field} />
          <T style={{ flex: 1 }}>{t('dueNow')}</T>
          <T bold size={18}>{rupees(due)}</T>
          <Icon name="chevron-right" size={24} color={C.soft} />
        </Pressable>
      ) : null}

      {data.fields.length === 0 ? (
        <View style={s.card}>
          <T>{t('noFields')}</T>
          <Button kind="soft" icon="plus" label={t('addField')} onPress={() => openField()} />
        </View>
      ) : null}

      {open[0] ? <Section title={t('nextUp')}><BookingCard b={open[0]} /></Section> : null}
      {callOffice ? <Button kind="soft" icon="phone" label={t('callOffice')} onPress={callOffice} /> : null}
    </ScrollView>
  );
}

const Big = ({ icon, title, sub, bg, fg, subColor, iconColor, border, onPress }) => (
  <Pressable accessibilityRole="button" onPress={onPress}
    style={({ pressed }) => [s.row, { backgroundColor: bg, borderRadius: 18, padding: 18, minHeight: 92, gap: 16, opacity: pressed ? 0.85 : 1, borderWidth: border ? 1 : 0, borderColor: C.line }]}>
    <Icon name={icon} size={42} color={iconColor} />
    <View style={{ flex: 1 }}>
      <T bold size={18} color={fg}>{title}</T>
      <T color={subColor}>{sub}</T>
    </View>
  </Pressable>
);
