import { hourOf } from './format';

export const SERVICES = {
  rotavator: { icon: 'tractor-variant', unit: 'hour', rate: 'rotavator_rate_paise' },
  seed_drill: { icon: 'seed', unit: 'acre', rate: 'seed_drill_rate_paise' },
  harvester: { icon: 'barley', unit: 'acre', rate: 'harvester_rate_paise' },
  straw_reaper: { icon: 'grass', unit: 'acre', rate: 'straw_reaper_rate_paise' },
  small_tool: { icon: 'sprinkler-variant', unit: 'day', rate: 'small_tool_daily_rate_paise' },
};
export const TOOL_KINDS = { sprayer: 'sprinkler-variant', pump: 'water-pump' };
export const SLOT_HOURS = [6, 10, 14]; // must match SLOTS in server/app/routers/farmer_app.py

export const isTool = (service) => service === 'small_tool';
export const isOpen = (b) => ['draft', 'awaiting_farmer', 'confirmed', 'in_progress'].includes(b.status);
export const latestProposal = (b, changes) => changes.find((c) => c.booking_id === b.id && c.kind === 'proposed') ?? null;

/** The slot (its start hour) that a requested time falls in, or null when no time was asked for. */
export const slotOf = (instant) => (instant ? SLOT_HOURS.filter((h) => h <= hourOf(instant)).pop() ?? SLOT_HOURS[0] : null);

/** Where the work is: the saved field, or what the farmer said on the phone. */
export function placeOf(b, { fields, villages }) {
  const field = fields.find((f) => f.id === b.field_id);
  const village = villages.find((v) => v.id === (field?.village_id ?? b.village_id))?.name ?? b.details?.village ?? '';
  return [field?.label, village].filter(Boolean).join(', ');
}

/** How much work: '5 acre', '3 hour', or the size said on the phone. */
export function sizeOf(b, t) {
  if (isTool(b.service)) return '';
  if (Number(b.billing_quantity) > 0) return `${Number(b.billing_quantity)} ${t(SERVICES[b.service].unit)}`;
  if (Number(b.estimated_acres) > 0) return `${Number(b.estimated_acres)} ${t('acre')}`;
  const { field_size: size, field_unit: unit } = b.details ?? {};
  return Number(size) > 0 ? `${Number(size)} ${t(unit)}` : '';
}
