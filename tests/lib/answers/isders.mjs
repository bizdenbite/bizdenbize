// Sample rows of the listing pages (is-guc, nachhilfe, ev-takasi).
const when = (days) => new Date(Date.now() + days * 864e5).toISOString();
const day = (days) => when(days).slice(0, 10);
const OWN = new Set(['jobs', 'tutors', 'seeker_requests', 'swap_offers']);

export function value(col, i, table, { mode, text }) {
  if (OWN.has(table)) { // the three states of an own entry: online, waiting, over
    if (col === 'status') return ['approved', 'pending', 'approved'][i];
    if (col === 'expires_at') return when([50, 40, -2][i]);
  }
  if (table === 'jobs') {
    if (col === 'listing_type') return ['is_ilani', 'hizmet', 'is_ariyorum'][i];
    if (col === 'is_featured') return i === 0;
  }
  if (table === 'tutors') {
    if (col === 'levels') return ['Gymnasium', text('levels')];
    if (col === 'price_type') return i ? 'paid' : 'free';
    if (col === 'format') return ['online', 'inperson', 'both'][i];
    if (col === 'review_count') return i ? 0 : 12;
  }
  if (table === 'swap_offers' && col === 'listing_kind') return 'offer';
  if (table === 'swap_offers' && mode !== 'attack') {
    if (col === 'country') return ['de', null, 'tr'][i];
    if (col === 'home_type') return 'Daire';
    if (col === 'rooms') return '2+1';
    if (col === 'family_size') return ['👤 1-2 kişi', '👨‍👩‍👧 Familie (3–5)', '👨‍👩‍👧 Aile (3-5)'][i]; // the second one was saved in German mode
    if (col === 'suggested_duration') return '1week';
    if (col === 'availability_type') return i === 1 ? 'anytime' : 'window';
    if (col === 'available_from') return [day(20), null, day(-10)][i];
    if (col === 'available_to') return [day(40), null, day(30)][i];
  }
  if (table === 'swap_bookings') {
    if (col === 'status') return ['requested', 'accepted', 'completed'][i];
    if (/_confirmed_at$/.test(col)) return null;
  }
  return undefined;
}
