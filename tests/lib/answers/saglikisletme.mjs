// Sample rows of saglik.html, business.html and business-detail.html:
// an own business that waits for approval, one with a confirmed owner, one from a public source that nobody owns yet;
// a doctor for each kind of insurance, the second one without a phone number.
const id = (i) => `3333333${i}-3333-4333-8333-33333333333${i}`; // as in fake-supabase.mjs

export function value(col, i, table, { mode, text }) {
  const attack = mode === 'attack';
  if (table === 'businesses') {
    if (col === 'status') return ['pending', 'approved', 'approved'][i];
    if (col === 'owner_id' && i === 2) return null;
    if (col === 'is_verified' || col === 'is_featured') return i === 1;
    if (col === 'claim_status') return null;
    if (col === 'hours') return attack ? text(col) : 'Pzt–Cmt 09:00–19:00';
    if (attack) return col === 'category' ? ['market', text(col), 'saglik'][i] : undefined;
    if (col === 'category') return ['market', 'restoran', 'saglik'][i];
    if (col === 'source') return [null, null, 'public'][i];
    if (col === 'phone') return ['+49 221 123456', '0211 / 98 76 54', null][i];
    if (col === 'website') return ['www.example.com', 'https://example.com/tr/', null][i];
  }
  if (table === 'business_rating_summary') {
    if (col === 'business_id') return id(i);
    if (col === 'review_count') return [0, 12, 1][i];
    if (col === 'avg_rating') return [null, 4.3333, 5][i];
  }
  if (table === 'doctors_public' && !attack) {
    if (col === 'specialty') return ['Allgemeinmedizin', 'Kadın Doğum', 'Psychiatrie und Psychotherapie'][i];
    if (col === 'insurance') return ['GKV (Yasal Sigorta)', 'Her İkisi', 'PKV (Özel Sigorta)'][i];
    if (col === 'phone') return ['069 123456', null, '+49 30 654321'][i];
  }
  return undefined;
}
