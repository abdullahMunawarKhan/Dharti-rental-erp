import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { api, serverUrl, setServerUrl } from '../api';
import { phoneKey } from '../format';
import { errorKey } from '../i18n';
import { loginEmail, supabase } from '../supabase';
import { Button, C, Field, Icon, T } from '../ui';

// mode: 'login' (phone + PIN), 'signup' (first time), 'otp' (accounts made on the website have no PIN)
export default function Login({ lang, setLang, t }) {
  const [mode, setMode] = useState('login');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [server, setServer] = useState(null); // null = hidden
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const go = (next) => { setMode(next); setError(''); setPin(''); setCode(''); setCodeSent(false); };

  async function submit() {
    const key = phoneKey(phone);
    if (!key) return setError('badPhone');
    if (mode !== 'otp' && !/^\d{6}$/.test(pin)) return setError('badPin');
    if (mode === 'signup' && !name.trim()) return setError('needName');
    setError('');
    setBusy(true);
    try {
      if (mode === 'otp') setError(await smsLogin(key));
      else {
        if (mode === 'signup') await api('POST', '/auth/farmer-signup', { phone: key, pin, name: name.trim() });
        const { error: failed } = await supabase.auth.signInWithPassword({ email: loginEmail(key), password: pin });
        if (failed) setError(failed.status === 400 ? 'badLogin' : 'errServer');
      }
    } catch (e) {
      setError(e.status === 409 ? 'hasAccount' : errorKey(e));
    } finally {
      setBusy(false);
    }
    return undefined;
  }

  /** Sends the code, or checks it. Returns an error key or ''. */
  async function smsLogin(key) {
    if (!codeSent) {
      const { error: failed } = await supabase.auth.signInWithOtp({ phone: `+91${key}`, options: { shouldCreateUser: false } });
      if (failed) return /not allowed|not found/i.test(failed.message) ? 'noAccount' : 'errOther';
      setCodeSent(true);
      return '';
    }
    const { error: failed } = await supabase.auth.verifyOtp({ phone: `+91${key}`, token: code.trim(), type: 'sms' });
    return failed ? 'badCode' : '';
  }

  const action = mode === 'signup' ? 'signup' : mode === 'otp' && !codeSent ? 'sendCode' : 'login';

  return (
    <View style={{ flex: 1, backgroundColor: C.field }}>
      <SafeAreaView style={{ flex: 1 }} edges={['top', 'left', 'right']}>
        <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ flexGrow: 1 }}>
          <View style={{ padding: 24, paddingBottom: 32, gap: 4 }}>
            <Pressable accessibilityRole="button" onPress={() => setLang(lang === 'hi' ? 'en' : 'hi')} hitSlop={12}
              style={{ alignSelf: 'flex-end', borderWidth: 1.5, borderColor: '#ffffff88', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 8 }}>
              <T bold color="#fff">{lang === 'hi' ? 'English' : 'हिंदी'}</T>
            </Pressable>
            <Icon name="tractor-variant" size={56} color={C.sun} />
            <T bold size={24} color="#fff">{t('appName')}</T>
            <T color="#DCE9DD">{t('tagline')}</T>
          </View>
          <SafeAreaView edges={['bottom']} style={{ flexGrow: 1, backgroundColor: C.ground, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 24, gap: 16 }}>
            <Field label={t('phone')} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" maxLength={16} editable={!codeSent} />
            {mode === 'signup' ? <Field label={t('yourName')} value={name} onChangeText={setName} maxLength={80} autoComplete="name" /> : null}
            {mode !== 'otp' ? (
              <Field label={t(mode === 'signup' ? 'newPin' : 'pin')} value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry maxLength={6} onSubmitEditing={submit} />
            ) : codeSent ? (
              <Field label={t('code')} value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="sms-otp" maxLength={6} autoFocus onSubmitEditing={submit} />
            ) : null}
            {error ? <T bold color={C.red} accessibilityLiveRegion="polite">{t(error)}</T> : null}
            <Button label={t(action)} onPress={submit} busy={busy} />
            <View>
              <Button kind="plain" label={t(mode === 'signup' ? 'toLogin' : 'toSignup')} onPress={() => go(mode === 'signup' ? 'login' : 'signup')} />
              {mode !== 'signup' ? <Button kind="plain" label={t(mode === 'otp' ? 'usePin' : 'useOtp')} onPress={() => go(mode === 'otp' ? 'login' : 'otp')} /> : null}
            </View>
            {server === null ? (
              <Pressable accessibilityRole="button" onPress={async () => setServer(await serverUrl())} hitSlop={10} style={{ alignSelf: 'center', marginTop: 'auto' }}>
                <T size={14} color={C.soft}>{t('serverAddress')}</T>
              </Pressable>
            ) : (
              <View style={{ gap: 8 }}>
                <Field label={t('serverAddress')} value={server} onChangeText={setServer} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
                <Button kind="soft" label={t('save')} onPress={async () => { await setServerUrl(server); setServer(null); }} />
              </View>
            )}
          </SafeAreaView>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}
