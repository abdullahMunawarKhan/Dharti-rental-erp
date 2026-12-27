import AsyncStorage from '@react-native-async-storage/async-storage';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Pressable, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { api, loadAll } from './src/api';
import { AppContext } from './src/app-context';
import CrashScreen from './src/CrashScreen';
import { translator } from './src/i18n';
import Account from './src/screens/Account';
import Bills from './src/screens/Bills';
import Book from './src/screens/Book';
import Bookings from './src/screens/Bookings';
import FieldForm from './src/screens/FieldForm';
import Home from './src/screens/Home';
import Login from './src/screens/Login';
import PhoneDraft from './src/screens/PhoneDraft';
import { supabase } from './src/supabase';
import { Button, C, Empty, Icon, T } from './src/ui';

const TABS = [
  ['home', 'home-variant', Home],
  ['bookings', 'calendar-check', Bookings],
  ['bills', 'notebook-outline', Bills],
  ['profile', 'account-circle-outline', Account],
];
const LIVE_TABLES = ['bookings', 'booking_changes', 'invoices', 'payments', 'tools'];
const cacheKey = (userId) => `data:${userId}`;

export default function App() {
  const [session, setSession] = useState(undefined); // undefined = still reading it from the phone
  const [lang, setLang] = useState('hi');
  const t = useMemo(() => translator(lang), [lang]);

  useEffect(() => {
    AsyncStorage.getItem('lang').then((saved) => saved && setLang(saved));
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next));
    return () => data.subscription.unsubscribe();
  }, []);

  const chooseLang = useCallback((next) => {
    setLang(next);
    AsyncStorage.setItem('lang', next);
  }, []);

  return (
    <SafeAreaProvider>
      <StatusBar style={session ? 'dark' : 'light'} />
      <CrashScreen>
        {session === undefined ? <Splash />
          : session ? <Main key={session.user.id} userId={session.user.id} lang={lang} setLang={chooseLang} t={t} />
            : <Login lang={lang} setLang={chooseLang} t={t} />}
      </CrashScreen>
    </SafeAreaProvider>
  );
}

const Splash = () => (
  <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.ground }}>
    <ActivityIndicator size="large" color={C.field} />
  </View>
);

function Main({ userId, lang, setLang, t }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [tab, setTab] = useState('home');
  const [booking, setBooking] = useState(null); // null = closed, {} = new, { editing | copy: booking }
  const [field, setField] = useState(null); // null = closed, {} = new, a field row = edit
  const [message, setMessage] = useState('');
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const turn = ++latest.current;
    try {
      const fresh = await loadAll(userId);
      if (turn !== latest.current) return; // a newer reload is on its way
      setData(fresh);
      setFailed(false);
      AsyncStorage.setItem(cacheKey(userId), JSON.stringify(fresh));
    } catch {
      if (turn === latest.current) setFailed(true);
    }
  }, [userId]);

  // Show the last saved copy at once (village internet is slow), then the fresh data.
  useEffect(() => {
    AsyncStorage.getItem(cacheKey(userId)).then((saved) => saved && setData((now) => now ?? JSON.parse(saved)));
    reload();
  }, [reload, userId]);

  // Live updates. Rows often change in groups, so wait a moment and reload once.
  useEffect(() => {
    let timer;
    const soon = () => { clearTimeout(timer); timer = setTimeout(reload, 400); };
    // A new name each time: an old channel with the same name may still be closing, and reusing it throws.
    const channel = supabase.channel(`farmer-${userId}-${Date.now()}`);
    LIVE_TABLES.forEach((table) => channel.on('postgres_changes', { event: '*', schema: 'public', table }, soon));
    channel.subscribe((status) => status === 'SUBSCRIBED' && soon()); // also catches up after a lost connection
    const app = AppState.addEventListener('change', (state) => state === 'active' && soon());
    return () => { clearTimeout(timer); app.remove(); supabase.removeChannel(channel); };
  }, [reload, userId]);

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (tab === 'home') return false;
      setTab('home');
      return true;
    });
    return () => back.remove();
  }, [tab]);

  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(() => setMessage(''), 3500);
    return () => clearTimeout(timer);
  }, [message]);

  const changeLang = (next) => {
    setLang(next);
    api('PATCH', '/farmer/profile', { preferred_lang: next }).catch(() => {}); // only a preference; the phone keeps it too
  };
  const logout = async () => {
    await AsyncStorage.removeItem(cacheKey(userId));
    await supabase.auth.signOut({ scope: 'local' });
  };

  if (!data) {
    if (!failed) return <Splash />;
    return (
      <SafeAreaView style={{ flex: 1, justifyContent: 'center', backgroundColor: C.ground, padding: 16 }}>
        <Empty icon="wifi-off" title={t('loadFailed')}>
          <Button label={t('retry')} onPress={() => { setFailed(false); reload(); }} style={{ marginTop: 16, alignSelf: 'stretch' }} />
          <Button kind="plain" label={t('logout')} onPress={logout} />
        </Empty>
      </SafeAreaView>
    );
  }
  if (!data.farmer) {
    return (
      <SafeAreaView style={{ flex: 1, justifyContent: 'center', backgroundColor: C.ground, padding: 16 }}>
        <Empty icon="account-alert-outline" title={t('onlyFarmers')}>
          <Button label={t('logout')} onPress={logout} style={{ marginTop: 16, alignSelf: 'stretch' }} />
        </Empty>
      </SafeAreaView>
    );
  }

  const Screen = TABS.find(([key]) => key === tab)[2];
  const waiting = data.bookings.filter((b) => b.status === 'awaiting_farmer').length;
  const context = { lang, t, data, reload, toast: setMessage, openBooking: (prefill = {}) => setBooking(prefill), openField: (row = {}) => setField(row), setLang: changeLang, logout, goTo: setTab };

  return (
    <AppContext.Provider value={context}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.ground }} edges={['top', 'left', 'right']}>
        {failed ? (
          <Pressable onPress={reload} style={{ backgroundColor: C.sunSoft, paddingHorizontal: 16, paddingVertical: 8 }}>
            <T size={14} color={C.sunInk}>{t('offline')}</T>
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }}><Screen /></View>
        <SafeAreaView edges={['bottom']} style={{ flexDirection: 'row', backgroundColor: C.card, borderTopWidth: 1, borderColor: C.line }}>
          {TABS.map(([key, icon]) => {
            const on = key === tab;
            return (
              <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(key)}
                style={{ flex: 1, alignItems: 'center', paddingVertical: 8, minHeight: 60 }}>
                <View style={{ paddingHorizontal: 18, paddingVertical: 2, borderRadius: 14, backgroundColor: on ? C.leaf : 'transparent' }}>
                  <Icon name={icon} size={26} color={on ? C.field : C.soft} />
                  {key === 'bookings' && waiting ? <View style={{ position: 'absolute', top: 0, right: 12, width: 12, height: 12, borderRadius: 6, backgroundColor: C.sun }} /> : null}
                </View>
                <T size={14} bold={on} color={on ? C.field : C.soft}>{t(key)}</T>
              </Pressable>
            );
          })}
        </SafeAreaView>
        <PhoneDraft busy={Boolean(booking || field)} />
        {booking ? <Book start={booking} onClose={() => setBooking(null)} /> : null}
        {field ? <FieldForm field={field} onClose={() => setField(null)} /> : null}
        {message ? (
          <View accessibilityLiveRegion="polite" pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, bottom: 110, backgroundColor: C.ink, borderRadius: 14, padding: 14 }}>
            <T color="#fff">{message}</T>
          </View>
        ) : null}
      </SafeAreaView>
    </AppContext.Provider>
  );
}
