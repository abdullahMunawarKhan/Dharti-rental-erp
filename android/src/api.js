// Reads go straight to Supabase (its rules show a farmer only their own rows).
// Writes go to the FastAPI server, which checks them.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from './supabase';

const DEFAULT_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8000';
const URL_KEY = 'server_url';
const TIMEOUT_MS = 20000;

export async function serverUrl() {
  return (await AsyncStorage.getItem(URL_KEY)) || DEFAULT_URL;
}

export async function setServerUrl(url) {
  const clean = url.trim().replace(/\/+$/, '');
  if (!clean || clean === DEFAULT_URL) await AsyncStorage.removeItem(URL_KEY);
  else await AsyncStorage.setItem(URL_KEY, /^https?:\/\//.test(clean) ? clean : `http://${clean}`);
}

export async function api(method, path, body) {
  const { data } = await supabase.auth.getSession();
  // A fresh connection each time: a reused idle one may be dead, and the request then hangs until the timeout.
  const headers = { 'Content-Type': 'application/json', Connection: 'close' };
  if (data.session) headers.Authorization = `Bearer ${data.session.access_token}`;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS);
  let response;
  let json;
  try {
    response = await fetch((await serverUrl()) + path, {
      method, headers, signal: abort.signal, body: body === undefined ? undefined : JSON.stringify(body),
    });
    json = response.status === 204 ? null : await response.json().catch(() => null);
  } catch {
    throw Object.assign(new Error('Server not reachable'), { status: 0 });
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    const detail = typeof json?.detail === 'string' ? json.detail : `Error ${response.status}`;
    throw Object.assign(new Error(detail), { status: response.status });
  }
  return json;
}

const rows = async (query) => {
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
};

/** Everything the farmer's screens show, in one object. */
export async function loadAll(userId) {
  const [farmers, villages, tools, settings, fields, bookings, changes, bills, invoices, payments] = await Promise.all([
    rows(supabase.from('farmers').select('id, name, phone, village_id, preferred_lang').eq('profile_id', userId)),
    rows(supabase.from('villages').select('id, name, bigha_to_acre').order('name')),
    rows(supabase.from('tools').select('id, name, kind, status').order('name')),
    rows(supabase.from('app_settings').select('key, value_num')),
    rows(supabase.from('farmer_fields').select('*').order('id')),
    rows(supabase.from('bookings').select('*').order('created_at', { ascending: false })),
    rows(supabase.from('booking_changes').select('*').order('created_at', { ascending: false })),
    rows(supabase.from('v_invoice_balances').select('*').order('created_at', { ascending: false })),
    rows(supabase.from('invoices').select('id, description')),
    rows(supabase.from('payments').select('id, invoice_id, amount_paise, paid_at').order('paid_at')),
  ]);
  const farmer = farmers[0] ?? null;
  const mine = (row) => row.farmer_id === farmer?.id;
  return {
    farmer, villages, tools, payments, changes,
    settings: Object.fromEntries(settings.map((s) => [s.key, Number(s.value_num)])),
    fields: fields.filter(mine),
    bookings: bookings.filter(mine),
    bills: bills.filter(mine).map((b) => ({ ...b, description: invoices.find((i) => i.id === b.id)?.description })),
  };
}
