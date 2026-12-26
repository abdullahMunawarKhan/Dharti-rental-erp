// Dates are always shown and compared in India time, whatever the phone's own time zone is.
const IST_MS = 5.5 * 3600 * 1000;
const DAY_MS = 24 * 3600 * 1000;
const MONTHS = {
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};
const DAYS = {
  hi: ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'],
  en: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
};

const ist = (value) => new Date(new Date(value).getTime() + IST_MS); // read with getUTC*()

/** 'YYYY-MM-DD' in India, `offset` days from now. */
export const dayISO = (offset = 0) => new Date(Date.now() + IST_MS + offset * DAY_MS).toISOString().slice(0, 10);
export const isoOf = (instant) => ist(instant).toISOString().slice(0, 10);
export const hourOf = (instant) => ist(instant).getUTCHours();
export const atHour = (iso, hour) => new Date(`${iso}T${String(hour).padStart(2, '0')}:00:00+05:30`);
export const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

export function dayParts(iso, lang) {
  const d = new Date(`${String(iso).slice(0, 10)}T00:00:00Z`);
  return { weekday: DAYS[lang][d.getUTCDay()], day: d.getUTCDate(), month: MONTHS[lang][d.getUTCMonth()] };
}

export function dateLabel(iso, lang) {
  if (iso === dayISO(0)) return lang === 'hi' ? 'आज' : 'Today';
  if (iso === dayISO(1)) return lang === 'hi' ? 'कल' : 'Tomorrow';
  const p = dayParts(iso, lang);
  return `${p.weekday}, ${p.day} ${p.month}`;
}

export function timeLabel(instant, lang) {
  const d = ist(instant);
  const h = d.getUTCHours();
  const clock = `${h % 12 || 12}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
  if (lang === 'en') return `${clock} ${h < 12 ? 'AM' : 'PM'}`;
  return `${h < 4 ? 'रात' : h < 12 ? 'सुबह' : h < 16 ? 'दोपहर' : h < 20 ? 'शाम' : 'रात'} ${clock}`;
}

/** Integer paise -> '₹1,20,500' (Indian grouping). */
export function rupees(paise) {
  const whole = Math.round(Number(paise) || 0) / 100;
  const [int, dec] = Math.abs(whole).toFixed(whole % 1 ? 2 : 0).split('.');
  const grouped = int.length > 3 ? `${int.slice(0, -3).replace(/\B(?=(\d{2})+$)/g, ',')},${int.slice(-3)}` : int;
  return `${whole < 0 ? '-' : ''}₹${grouped}${dec ? `.${dec}` : ''}`;
}

/** '9000000201', '+91 90000 00201' -> last 10 digits, or '' */
export function phoneKey(text) {
  const digits = String(text ?? '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : '';
}
