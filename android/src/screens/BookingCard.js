import { useState } from 'react';
import { Linking, View } from 'react-native';
import { api } from '../api';
import { useApp } from '../app-context';
import { isTool, latestProposal, placeOf, SERVICES, sizeOf, slotOf } from '../domain';
import { dateLabel, isoOf, timeLabel } from '../format';
import { errorKey } from '../i18n';
import { Button, C, Card, Icon, Sheet, T, s } from '../ui';

const OFFICE = process.env.EXPO_PUBLIC_OFFICE_NUMBER;
const AI_NUMBER = process.env.EXPO_PUBLIC_AI_NUMBER;
export const callOffice = OFFICE ? () => Linking.openURL(`tel:${OFFICE}`) : null;
export const callAI = () => Linking.openURL(`tel:${AI_NUMBER}`);

const TONE = {
  draft: [C.sunSoft, C.sunInk], awaiting_farmer: [C.sun, C.ink], confirmed: [C.leaf, C.field], in_progress: [C.field, '#fff'],
  done: [C.leaf, C.field], billed: [C.leaf, C.field], cancelled: [C.redSoft, C.red],
};
const REACHED = { draft: 1, awaiting_farmer: 1, confirmed: 2, in_progress: 3, done: 4, billed: 4 };

export function whenOf(b, t, lang) {
  const day = b.preferred_date ?? (b.scheduled_start ? isoOf(b.scheduled_start) : null);
  const slot = slotOf(b.scheduled_start);
  return [day && dateLabel(day, lang), !isTool(b.service) && slot && b.status === 'draft' ? t(`slot${slot}`) : ''].filter(Boolean).join(', ');
}

const Line = ({ icon, children, bold }) => (
  <View style={[s.row, { alignItems: 'flex-start' }]}>
    <Icon name={icon} size={20} color={C.soft} style={{ marginTop: 2 }} />
    <T bold={bold} style={{ flex: 1 }}>{children}</T>
  </View>
);

/** The facts of a booking, used on the card and in the phone-booking popup. */
export function Facts({ b }) {
  const { t, lang, data } = useApp();
  const place = placeOf(b, data);
  const size = sizeOf(b, t);
  const crop = b.details?.crop ?? data.fields.find((f) => f.id === b.field_id)?.crop;
  const due = b.details?.pickup_due_at;
  const planned = ['confirmed', 'in_progress'].includes(b.status) && b.scheduled_start;
  return (
    <View style={{ gap: 6 }}>
      {planned ? (
        <>
          <Line icon="truck-fast-outline" bold>{t('reaches', { day: dateLabel(isoOf(b.scheduled_start), lang), time: timeLabel(b.scheduled_start, lang) })}</Line>
          {b.status === 'confirmed' && b.dispatch_at ? <Line icon="clock-outline">{t('leaves', { time: timeLabel(b.dispatch_at, lang) })}</Line> : null}
        </>
      ) : whenOf(b, t, lang) ? <Line icon="calendar" bold>{whenOf(b, t, lang)}</Line> : null}
      {isTool(b.service) ? <Line icon="store-outline">{t('collect')}</Line> : null}
      {isTool(b.service) && due ? <Line icon="keyboard-return">{t('returnBy', { date: dateLabel(isoOf(due), lang) })}</Line> : null}
      {place && !isTool(b.service) ? <Line icon="map-marker-outline">{place}</Line> : null}
      {size || crop ? <Line icon="ruler-square">{[size, crop && t(crop)].filter(Boolean).join(', ')}</Line> : null}
    </View>
  );
}

function Steps({ status }) {
  const { t } = useApp();
  const reached = REACHED[status];
  if (!reached) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 4 }}>
      {[1, 2, 3, 4].map((n) => (
        <View key={n} style={{ flex: 1, gap: 4 }}>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: n <= reached ? C.field : C.line }} />
          <T size={14} bold={n === reached} color={n <= reached ? C.field : C.soft}>{t(`step${n}`)}</T>
        </View>
      ))}
    </View>
  );
}

export default function BookingCard({ b }) {
  const { t, data, reload, toast, openBooking } = useApp();
  const [sheet, setSheet] = useState(null); // 'offer' | 'cancel'
  const [busy, setBusy] = useState('');
  const toolKind = data.tools.find((x) => x.id === b.details?.tool_id)?.kind;
  const [bg, fg] = TONE[b.status];

  async function act(action, message) {
    setBusy(action);
    try {
      await api('POST', `/farmer/bookings/${b.id}/${action}`, {});
      toast(t(message));
      setSheet(null);
    } catch (e) {
      setSheet(null); // a message under an open sheet could not be seen
      toast(t(errorKey(e)));
    }
    setBusy('');
    reload();
  }

  return (
    <Card>
      <View style={[s.row, { alignItems: 'flex-start' }]}>
        <View style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: C.leaf, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={SERVICES[b.service].icon} size={28} color={C.field} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <T bold size={18}>{t(toolKind ?? b.service)}</T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <View style={{ backgroundColor: bg, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 2 }}><T bold size={14} color={fg}>{t(b.status)}</T></View>
            {b.source === 'call' ? <View style={[s.row, { gap: 4 }]}><Icon name="phone" size={16} color={C.soft} /><T size={14} color={C.soft}>{t('byPhone')}</T></View> : null}
          </View>
        </View>
      </View>
      <Facts b={b} />
      <Steps status={b.status} />

      {b.status === 'awaiting_farmer' ? <Button kind="sun" icon="bell-ring-outline" label={t('newOffer')} onPress={() => setSheet('offer')} /> : null}
      {b.status === 'draft' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button kind="soft" icon="pencil" label={t('change')} onPress={() => openBooking({ editing: b })} style={{ flex: 1 }} />
          <Button kind="danger" icon="close" label={t('cancel')} onPress={() => setSheet('cancel')} style={{ flex: 1 }} />
        </View>
      ) : null}
      {b.status === 'confirmed' ? <Button kind="danger" icon="close" label={t('cancel')} onPress={() => setSheet('cancel')} /> : null}
      {['done', 'billed', 'cancelled'].includes(b.status) ? <Button kind="soft" icon="repeat" label={t('again')} onPress={() => openBooking({ copy: b })} /> : null}

      <Sheet visible={sheet === 'cancel'} onClose={() => setSheet(null)}>
        <T bold size={18}>{t('cancelAsk')}</T>
        <Button kind="danger" label={t('yesCancel')} busy={busy === 'cancel'} onPress={() => act('cancel', 'cancelledOk')} />
        <Button kind="soft" label={t('keep')} onPress={() => setSheet(null)} />
      </Sheet>
      <Sheet visible={sheet === 'offer'} onClose={() => setSheet(null)}>
        <Offer b={b} />
        <Button icon="check" label={t('accept')} busy={busy === 'accept'} disabled={Boolean(busy)} onPress={() => act('accept', 'accepted')} />
        <Button kind="danger" label={t('reject')} busy={busy === 'reject'} disabled={Boolean(busy)} onPress={() => act('reject', 'cancelledOk')} />
        {callOffice ? <Button kind="plain" icon="phone" label={t('callOffice')} onPress={callOffice} /> : null}
        <T size={14} color={C.soft}>{t('rejectNote')}</T>
      </Sheet>
    </Card>
  );
}

/** What the farmer asked for, next to what the staff offer. Only the values the staff changed. */
function Offer({ b }) {
  const { t, lang, data } = useApp();
  const proposal = latestProposal(b, data.changes);
  const offer = proposal?.new ?? {};
  const asked = { ...b, ...(proposal?.old ?? {}) };
  const day = (x) => (x.scheduled_start ? isoOf(x.scheduled_start) : x.preferred_date);
  const slot = slotOf(asked.scheduled_start);
  const lines = [
    ['date', day(asked) && dateLabel(day(asked), lang), day(offer) && dateLabel(day(offer), lang)],
    ['time', slot ? t(`slot${slot}`) : t('anyTime'), offer.scheduled_start && timeLabel(offer.scheduled_start, lang)],
    ['size', sizeOf(asked, t), offer.estimated_acres && `${Number(offer.estimated_acres)} ${t('acre')}`],
    ['note', b.notes, offer.notes],
  ].filter(([, , next]) => next);
  return (
    <View style={{ gap: 12 }}>
      <T bold size={18}>{t('newOffer')}</T>
      {proposal?.reason ? <T>{proposal.reason}</T> : null}
      {lines.map(([key, before, next]) => (
        <View key={key} style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1, padding: 12, borderRadius: 14, backgroundColor: C.ground }}>
            <T size={14} color={C.soft}>{t('youAsked')}</T>
            <T>{before || '-'}</T>
          </View>
          <View style={{ flex: 1, padding: 12, borderRadius: 14, backgroundColor: C.sunSoft }}>
            <T size={14} color={C.sunInk}>{t('weOffer')}</T>
            <T bold>{next}</T>
          </View>
        </View>
      ))}
    </View>
  );
}
