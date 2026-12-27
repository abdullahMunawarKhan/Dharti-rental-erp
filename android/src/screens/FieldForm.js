import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { api } from '../api';
import { useApp } from '../app-context';
import { errorKey } from '../i18n';
import { Button, C, Choice, Field, Page, Section, T } from '../ui';

const CROPS = ['soybean', 'wheat', 'other'];

export default function FieldForm({ field, onClose, onSaved }) {
  const { t, data, reload, toast } = useApp();
  const editing = Boolean(field.id);
  const [label, setLabel] = useState(field.label ?? '');
  const [villageId, setVillageId] = useState(field.village_id ?? data.farmer.village_id ?? null);
  const [search, setSearch] = useState('');
  const [picking, setPicking] = useState(!villageId);
  const [unit, setUnit] = useState('acre');
  const [area, setArea] = useState(field.area_acres ? String(Number(field.area_acres)) : '');
  const [crop, setCrop] = useState(field.crop ?? null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const village = data.villages.find((v) => v.id === villageId);
  const found = data.villages.filter((v) => v.name.toLowerCase().includes(search.trim().toLowerCase()));
  const bigha = Boolean(village?.bigha_to_acre); // a bigha differs by village: offer it only where its size is known
  const usedUnit = bigha ? unit : 'acre';

  useEffect(() => setError(''), [label, villageId, area]); // the missing part was filled in

  async function save() {
    const size = Number(area.replace(',', '.'));
    if (!label.trim()) return setError('needFieldName');
    if (!villageId) return setError('needVillage');
    if (!(size > 0)) return setError('needArea');
    setBusy('save');
    setError('');
    try {
      const body = { label: label.trim(), village_id: villageId, crop, [usedUnit === 'bigha' ? 'original_bigha' : 'area_acres']: size };
      const saved = await api(editing ? 'PATCH' : 'POST', `/farmer/fields${editing ? `/${field.id}` : ''}`, body);
      await reload();
      toast(t('saved'));
      onSaved?.(saved);
      onClose();
    } catch (e) {
      setError(errorKey(e));
      setBusy('');
    }
    return undefined;
  }

  async function remove() {
    setBusy('delete');
    try {
      await api('DELETE', `/farmer/fields/${field.id}`);
      await reload();
      onClose();
    } catch (e) {
      setError(e.status === 409 ? 'fieldInUse' : errorKey(e));
      setBusy('');
    }
  }

  return (
    <Page visible title={t(editing ? 'editField' : 'addField')} closeLabel={t('back')} onClose={onClose}
      footer={(
        <>
          {error ? <T bold color={C.red} accessibilityLiveRegion="polite">{t(error)}</T> : null}
          <Button label={t('save')} busy={busy === 'save'} disabled={Boolean(busy)} onPress={save} />
        </>
      )}>
      <Field label={t('fieldName')} placeholder={t('fieldNameEg')} value={label} onChangeText={setLabel} maxLength={80} />
      <Section title={t('village')}>
        {picking ? (
          <>
            <Field label={t('findVillage')} value={search} onChangeText={setSearch} autoCorrect={false} />
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {found.map((v) => (
                <Choice key={v.id} on={v.id === villageId} onPress={() => { setVillageId(v.id); setPicking(false); }} style={{ paddingRight: 30 }}><T>{v.name}</T></Choice>
              ))}
            </View>
          </>
        ) : (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Choice on style={{ flex: 1 }}><T bold>{village?.name}</T></Choice>
            <Button kind="soft" label={t('change')} onPress={() => setPicking(true)} />
          </View>
        )}
      </Section>
      <Section title={t('area')}>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}><Field label={t(usedUnit)} value={area} onChangeText={setArea} keyboardType="decimal-pad" maxLength={6} /></View>
          {bigha ? ['acre', 'bigha'].map((key) => <Choice key={key} on={usedUnit === key} onPress={() => setUnit(key)} style={{ paddingRight: 28 }}><T bold>{t(key)}</T></Choice>) : null}
        </View>
      </Section>
      <Section title={t('crop')}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {CROPS.map((key) => <Choice key={key} on={crop === key} onPress={() => setCrop(crop === key ? null : key)} style={{ flex: 1 }}><T bold style={{ textAlign: 'center' }}>{t(key)}</T></Choice>)}
        </View>
      </Section>
      {editing ? <Button kind="danger" icon="trash-can-outline" label={t('deleteField')} busy={busy === 'delete'} disabled={Boolean(busy)} onPress={remove} /> : null}
    </Page>
  );
}
