import { Pressable, ScrollView, View } from 'react-native';
import { useApp } from '../app-context';
import { Button, C, Card, Choice, Icon, Section, T, s } from '../ui';
import { callOffice } from './BookingCard';

export default function Account() {
  const { t, lang, setLang, data, openField, logout } = useApp();
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 28, paddingBottom: 32 }}>
      <View>
        <T bold size={24}>{data.farmer.name}</T>
        <T color={C.soft}>{data.farmer.phone}</T>
      </View>
      <Section title={t('myFields')}>
        {data.fields.map((f) => (
          <Pressable key={f.id} accessibilityRole="button" accessibilityLabel={`${t('editField')}: ${f.label}`} onPress={() => openField(f)}>
            <Card style={[s.row, { gap: 12 }]}>
              <Icon name="map-marker-radius-outline" size={28} color={C.field} />
              <View style={{ flex: 1 }}>
                <T bold>{f.label}</T>
                <T size={14} color={C.soft}>
                  {[data.villages.find((v) => v.id === f.village_id)?.name, `${Number(f.area_acres)} ${t('acre')}`, f.crop && t(f.crop)].filter(Boolean).join(', ')}
                </T>
              </View>
              <Icon name="pencil" size={22} color={C.soft} />
            </Card>
          </Pressable>
        ))}
        {data.fields.length ? null : <T color={C.soft}>{t('noFields')}</T>}
        <Button kind="soft" icon="plus" label={t('addField')} onPress={() => openField()} />
      </Section>
      <Section title={t('language')}>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {[['hi', 'हिंदी'], ['en', 'English']].map(([key, label]) => (
            <Choice key={key} on={lang === key} onPress={() => setLang(key)} style={{ flex: 1 }}><T bold style={{ textAlign: 'center' }}>{label}</T></Choice>
          ))}
        </View>
      </Section>
      <View style={{ gap: 8 }}>
        {callOffice ? <Button kind="soft" icon="phone" label={t('callOffice')} onPress={callOffice} /> : null}
        <Button kind="danger" icon="logout" label={t('logout')} onPress={logout} />
      </View>
    </ScrollView>
  );
}
