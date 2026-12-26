import { useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { api } from '../api';
import { useApp } from '../app-context';
import { isTool, SERVICES, SLOT_HOURS, slotOf, TOOL_KINDS } from '../domain';
import { addDays, atHour, dateLabel, dayISO, dayParts, rupees } from '../format';
import { errorKey } from '../i18n';
import { Button, C, Choice, Empty, Icon, Page, Section, T, s } from '../ui';
import FieldForm from './FieldForm';

const DAYS_AHEAD = 21;
const RETURN_DAYS = [1, 2, 3, 5, 7];
const STEP = { hour: 0.5, acre: 0.5 };
const RETURN_HOUR = 18; // tools come back by 6 PM

/** One screen, top to bottom: machine, field, day, time, amount. `start`: {} | { editing } | { copy } */
export default function Book({ start, onClose }) {
  const { t, lang, data, reload, goTo } = useApp();
  const from = start.editing ?? start.copy ?? {};
  const [service, setService] = useState(from.service ?? null);
  const [toolKind, setToolKind] = useState(data.tools.find((x) => x.id === from.details?.tool_id)?.kind ?? null);
  const [fieldId, setFieldId] = useState(from.field_id ?? (data.fields.length === 1 && !start.editing ? data.fields[0].id : null));
  const [day, setDay] = useState(() => (from.preferred_date >= dayISO(0) ? from.preferred_date : dayISO(1)));
  const [slot, setSlot] = useState(start.editing ? slotOf(from.scheduled_start) : null); // null = any time
  const [amount, setAmount] = useState(Number(from.billing_quantity
    ?? (SERVICES[from.service]?.unit === 'acre' ? from.estimated_acres : null)) || null); // null = suggest one
  const [days, setDays] = useState(1);
  const [free, setFree] = useState(null); // { 6: 3, 10: 0, ... } or null while unknown
  const [addingField, setAddingField] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  const tool = service && isTool(service);
  const field = data.fields.find((f) => f.id === fieldId);
  const unit = service && SERVICES[service].unit;
  const suggested = unit === 'acre' ? Number(field?.area_acres) || 1 : 2;
  const work = amount ?? suggested;
  const quantity = tool ? days : work;
  const cost = service ? quantity * (data.settings[SERVICES[service].rate] ?? 0) : 0;
  const dayList = useMemo(() => Array.from({ length: DAYS_AHEAD }, (_, i) => dayISO(i)), []);
  const toolsFree = (kind) => data.tools.filter((x) => x.kind === kind && x.status === 'available');

  // Free machines per slot. If the server cannot say, the farmer can still ask: staff confirm every booking.
  useEffect(() => {
    if (!service || isTool(service)) return undefined;
    let current = true;
    setFree(null);
    api('GET', `/farmer/availability?service=${service}&date=${day}`)
      .then((slots) => current && setFree(Object.fromEntries(slots.map((x, i) => [SLOT_HOURS[i], x.free]))))
      .catch(() => {});
    return () => { current = false; };
  }, [service, day]);

  const slotOver = (hour) => atHour(day, hour) <= new Date();
  useEffect(() => { // the chosen time may not exist on the newly chosen day
    if (slot && (slotOver(slot) || free?.[slot] === 0)) setSlot(null);
  }, [day, free]);

  useEffect(() => setError(''), [toolKind, fieldId]); // the missing choice was made

  function pickService(next) {
    if (next === service) return;
    setService(next);
    setAmount(null);
    setError('');
  }

  async function send() {
    if (!service) return setError('chooseMachine');
    if (tool && !toolKind) return setError('chooseTool');
    // a phone booking may have only a village; it can be changed without choosing a saved field
    if (!tool && !fieldId && !start.editing) return setError('chooseField');
    setError('');
    setBusy(true);
    const body = {
      service,
      ...(tool || !fieldId ? null : { field_id: fieldId }), // left out = the server keeps the place it has
      preferred_date: day,
      scheduled_start: !tool && slot ? atHour(day, slot).toISOString() : null,
      billing_quantity: tool ? null : work,
      tool_id: tool ? toolsFree(toolKind)[0]?.id ?? null : null,
      pickup_due_at: tool ? atHour(addDays(day, days), RETURN_HOUR).toISOString() : null,
    };
    try {
      if (start.editing) await api('PATCH', `/farmer/bookings/${start.editing.id}`, body);
      else await api('POST', '/farmer/bookings', { ...body, source: 'app', estimated_acres: tool ? null : unit === 'acre' ? work : field?.area_acres });
      setSent(true);
      reload();
    } catch (e) {
      setError(errorKey(e));
    }
    setBusy(false);
    return undefined;
  }

  if (sent) {
    return (
      <Page visible title="" closeLabel={t('back')} onClose={onClose}
        footer={<Button label={t('seeBookings')} onPress={() => { goTo('bookings'); onClose(); }} />}>
        <Empty icon="check-circle" title={t('sentTitle')} sub={t('sentSub')} />
      </Page>
    );
  }

  return (
    <Page visible title={t(start.editing ? 'editBooking' : 'bookMachine')} closeLabel={t('back')} onClose={onClose}
      footer={(
        <>
          {error ? <T bold color={C.red} accessibilityLiveRegion="polite">{t(error)}</T> : null}
          {cost > 0 ? (
            <View style={[s.row, { alignItems: 'flex-end' }]}>
              <View style={{ flex: 1 }}>
                <T bold>{t('aboutCost')}</T>
                <T size={14} color={C.soft}>{tool ? t('deposit', { amount: rupees(data.settings.tool_deposit_paise) }) : t('costNote')}</T>
              </View>
              <T bold size={24}>{rupees(cost)}</T>
            </View>
          ) : null}
          <Button icon="send" label={t(start.editing ? 'save' : 'send')} busy={busy} onPress={send} />
        </>
      )}>
      <Section title={t('whichMachine')}>
        <View style={{ gap: 8 }}>
          {Object.entries(SERVICES).map(([key, info]) => (
            <Choice key={key} on={service === key} onPress={() => pickService(key)}>
              <View style={s.row}>
                <Icon name={info.icon} size={34} color={C.field} />
                <View style={{ flex: 1 }}><T bold>{t(key)}</T><T size={14} color={C.soft}>{t(`${key}Use`)}</T></View>
                <View style={{ alignItems: 'flex-end' }}>
                  <T bold>{rupees(data.settings[info.rate])}</T><T size={14} color={C.soft}>{t(`per${info.unit}`)}</T>
                </View>
              </View>
            </Choice>
          ))}
        </View>
      </Section>

      {tool ? (
        <Section title={t('whichTool')}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {Object.entries(TOOL_KINDS).map(([kind, icon]) => {
              const n = toolsFree(kind).length;
              return (
                <Choice key={kind} on={toolKind === kind} disabled={!n} onPress={() => setToolKind(kind)} style={{ flex: 1, alignItems: 'center' }}>
                  <Icon name={icon} size={32} color={C.field} />
                  <T bold>{t(kind)}</T>
                  <T size={14} color={C.soft}>{n ? t('free', { n }) : t('none')}</T>
                </Choice>
              );
            })}
          </View>
        </Section>
      ) : null}

      {service && !tool ? (
        <Section title={t('whichField')}>
          {data.fields.map((f) => (
            <Choice key={f.id} on={fieldId === f.id} onPress={() => setFieldId(f.id)}>
              <T bold>{f.label}</T>
              <T size={14} color={C.soft}>{[data.villages.find((v) => v.id === f.village_id)?.name, `${Number(f.area_acres)} ${t('acre')}`].filter(Boolean).join(', ')}</T>
            </Choice>
          ))}
          {data.fields.length ? null : <T color={C.soft}>{t('noFields')}</T>}
          <Button kind="soft" icon="plus" label={t('addField')} onPress={() => setAddingField(true)} />
        </Section>
      ) : null}

      {service ? (
        <Section title={t(tool ? 'pickupDay' : 'whichDay')}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 16, paddingTop: 8 }}>
            {dayList.map((iso, i) => {
              const p = dayParts(iso, lang);
              return (
                <Choice key={iso} on={day === iso} onPress={() => setDay(iso)} style={{ width: 84, alignItems: 'center', paddingHorizontal: 4 }}>
                  <T size={14} color={C.soft}>{i < 2 ? dateLabel(iso, lang) : p.weekday}</T>
                  <T bold size={24}>{p.day}</T>
                  <T size={14}>{p.month}</T>
                </Choice>
              );
            })}
          </ScrollView>
        </Section>
      ) : null}

      {service && !tool ? (
        <Section title={t('whatTime')}>
          <Choice on={slot === null} onPress={() => setSlot(null)}><T bold>{t('anyTime')}</T></Choice>
          {SLOT_HOURS.map((hour) => {
            const closed = slotOver(hour) || free?.[hour] === 0;
            return (
              <Choice key={hour} on={slot === hour} disabled={closed} onPress={() => setSlot(hour)}>
                <View style={s.row}>
                  <T bold style={{ flex: 1 }}>{t(`slot${hour}`)}</T>
                  <T size={14} color={C.soft}>{closed ? t('full') : free ? t('free', { n: free[hour] }) : ''}</T>
                </View>
              </Choice>
            );
          })}
        </Section>
      ) : null}

      {service && !tool ? (
        <Section title={t('howMuch')}>
          <View style={[s.row, { justifyContent: 'center', gap: 20 }]}>
            <Stepper icon="minus" disabled={work <= STEP[unit]} onPress={() => setAmount(work - STEP[unit])} />
            <View style={{ alignItems: 'center', minWidth: 90 }}><T bold size={32}>{work}</T><T color={C.soft}>{t(unit)}</T></View>
            <Stepper icon="plus" disabled={work >= 100} onPress={() => setAmount(work + STEP[unit])} />
          </View>
        </Section>
      ) : null}

      {tool ? (
        <Section title={t('howManyDays')}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {RETURN_DAYS.map((n) => <Choice key={n} on={days === n} onPress={() => setDays(n)} style={{ flex: 1, alignItems: 'center', paddingHorizontal: 4 }}><T bold size={18}>{n}</T></Choice>)}
          </View>
          <T color={C.soft}>{t('returnBy', { date: dateLabel(addDays(day, days), lang) })}. {t('collect')}</T>
        </Section>
      ) : null}
      {addingField ? <FieldForm field={{}} onClose={() => setAddingField(false)} onSaved={(saved) => setFieldId(saved.id)} /> : null}
    </Page>
  );
}

const Stepper = ({ icon, ...rest }) => (
  <Choice {...rest} style={{ width: 64, height: 64, alignItems: 'center', padding: 0 }}><Icon name={icon} size={30} color={C.field} /></Choice>
);
