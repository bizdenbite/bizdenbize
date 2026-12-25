// Sample rows of the tax pages: packages with their two prices, orders in different states, advisers with free times.
// The SQL of these tables and functions stands only in the live database (LIVE_ONLY in files.test.mjs).
const id = (i) => `3333333${i}-3333-4333-8333-33333333333${i}`; // as in fake-supabase.mjs
const at = (days, hour) => `${new Date(Date.now() + days * 864e5).toISOString().slice(0, 10)}T${hour}:00:00+00:00`;

export const rpc = {
  bb_tax_advisors: ({ mode, text }) => (mode === 'empty' ? [] : [0, 1].map((i) => ({
    expert_id: id(i), display_name: text('display_name'), title: text('title'), bio: text('bio'), avg_response_hours: 4 + i, price_cents: 14900,
  }))),
  bb_tax_slots: ({ mode }) => (mode === 'empty' ? [] : [at(2, '09'), at(2, '10'), at(3, '09')].map((slot_start) => ({ slot_start }))),
  bb_create_tax_order: () => id(1),
  bb_tax_order_set_status: () => null,
};

export function value(col, i, table, { mode, text }) {
  // Saved answers with foreign text in every kind of field; the last four open the questions about the spouse and the church
  if (table === 'tax_returns' && col === 'data' && mode === 'attack') {
    const fields = 'federal_state church_member church_tax_paid has_children gross_income_brutto wage_tax_paid_lohnsteuer commute_distance_km working_days spouse_gross_income_brutto spouse_working_days arrival_date_germany family_support_turkey support_payments_eur'.split(' ');
    return { ...Object.fromEntries(fields.map((c) => [c, text(c)])), marital_status: 'married', spouse_lives_in_germany: true, joint_assessment: true, church_consent_at: at(-1, '09') };
  }
  if (table === 'tax_packages') {
    if (col === 'slug') return ['standart', 'uzun', 'ilk'][i];
    if (col === 'track') return 'self';
    if (col === 'bb_price_cents') return [4900, 6900, 2950][i];
    if (col === 'advisor_price_cents') return [14900, 24900, 9900][i];
    if (col === 'duration_minutes') return [60, 90, 30][i];
    if (/^(duration|content|outcome)_/.test(col)) return text(col);
  }
  if (table === 'tax_orders') {
    if (col === 'status') return ['paid', 'requested', 'waitlist'][i];
    if (col === 'bb_price_cents') return 4900;
    if (col === 'advisor_price_cents') return [14900, 14900, null][i];
    if (/_paid_at$/.test(col)) return i ? null : at(-1, '09');
    if (col === 'summary_text') return text(col);
    if (col === 'meet_url' && mode !== 'attack') return i ? null : 'https://meet.google.com/abc-defg-hij';
  }
  if (table === 'advisor_availability') {
    if (col === 'weekday') return i + 1;
    if (col === 'start_time') return '09:00:00';
    if (col === 'end_time') return '12:00:00';
  }
  return undefined;
}
