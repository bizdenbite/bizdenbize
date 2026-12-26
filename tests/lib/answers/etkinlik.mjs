// Sample rows of events.html, event-detail.html and webinar.html:
// an own event with a link, one with places that this member is registered for, a paid one; two coming webinars and a recorded one.
const id = (i) => `3333333${i}-3333-4333-8333-33333333333${i}`; // as in fake-supabase.mjs
const day = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);

export function value(col, i, table, { mode, text, url }) {
  const attack = mode === 'attack';
  if (table === 'events') {
    if (col === 'event_type') return ['external', 'hosted_free', attack ? text(col) : 'hosted_paid'][i];
    if (col === 'category' && !attack) return ['muzik', 'is', 'spor'][i];
    if (col === 'event_note' && !attack) return '19:00';
    if (col === 'capacity') return [null, 50, 20][i];
    if (col === 'price') return [null, null, 12.5][i];
  }
  if (table === 'webinars') {
    if (col === 'kind') return [attack ? text(col) : 'upcoming', 'upcoming', 'recorded'][i];
    if (col === 'event_date') return day([3, 4, -30][i]);
    if (col === 'event_time') return attack && i === 1 ? text(col) : '19:00:00';
    if (col === 'price') return attack && i === 2 ? text(col) : 'free';
    if (col === 'price_val') return 0;
    if (col === 'duration') return attack ? text(col) : '60 dakika';
    if (col === 'topic' && !attack) return ['⚖️ Hukuk', '💼 Kariyer', '🏥 Sağlık'][i];
    if (col === 'host_type') return ['community', 'bizdenbize', attack ? text(col) : 'community'][i];
    if (col === 'is_featured') return i === 1;
  }
  if (table === 'event_reg_counts') return col === 'event_id' ? id(i) : [0, 48, 3][i];
  if (table === 'webinar_reg_counts') return col === 'webinar_id' ? id(i) : [2, 5, 40][i];
  if (table === 'event_registrations' && col === 'event_id') return id(1);
  if (table === 'webinar_registrations' && col === 'webinar_id') return id(1);
  if (table === 'webinar_links' && col === 'meeting_link') return url(col);
  return undefined;
}
