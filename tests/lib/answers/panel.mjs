// Rows for every list of admin.html, and a small database that really changes them: panel.spec.mjs works with it.
import { STORAGE } from './mahallem.mjs';

export const ME = '11111111-1111-4111-8111-111111111111'; // as in fake-supabase.mjs
export const id = (n) => `99999999-9999-4999-8999-${String(n).padStart(12, '0')}`;
export const ago = (days) => new Date(Date.now() - days * 864e5).toISOString(); // a negative number lies ahead
const day = (days) => new Date(Date.now() + days * 864e5).toLocaleDateString('sv');
export const refuse = (message, code = 'P0001', status = 400) => ({ status, json: { code, message } });

const member = (n, first_name, last_name, more) => ({
  id: id(n), first_name, last_name, username: `uye${n}`, email: `uye${n}@example.com`, city: 'Köln', country: 'Almanya', status: 'approved', is_admin: false, is_premium: false, expert_credits: 0, account_role: 'member',
  verification_status: 'not_required', verification_deadline: null, avatar_url: null, created_at: ago(n), ...more,
});
const expert = (n, who, more) => ({
  id: id(n), profile_id: id(who), title: 'Avukat', field: 'Göç hukuku', bio: 'On yıldır oturum ve aile birleşimi davalarına bakıyorum. '.repeat(3), categories: ['legal', 'visa'], languages: ['tr', 'de'],
  website: 'www.example.com', address: 'Domstr. 1, Köln', phone: '+49 221 123456', phone_verified: false, whatsapp_number: '0176 1234567', whatsapp_consent: true, free_consult: true, free_consult_note: '20 dakika, telefonda',
  offers_probono: false, status: 'approved', is_active: true, is_verified: false, created_at: ago(n % 10), ...more,
});
const listing = (n, more) => ({
  id: id(n), created_by: id(2), title: 'Bisiklet', category: 'arac', price: 120, condition: 'iyi', description: 'Az kullanıldı.', city: 'Köln', location: null, delivery: 'elden', photos: [`${STORAGE}listing-photos/${id(2)}/a.jpg`],
  active: true, status: 'aktif', expires_at: ago(-30), created_at: ago(n % 10), ...more,
});

// Everything that has a list on the page, in the order the database gives it
export function rows() {
  const profiles = [
    { ...member(1, 'Test', 'Uye', { is_admin: true }), id: ME, email: 'test@example.com' },
    member(2, 'Ayşe', 'Yılmaz', { is_premium: true, expert_credits: 3 }), member(3, 'Mehmet', 'Öztürk', { status: 'pending', city: 'Gießen', email: null }), member(4, 'Işık', 'Demir', { status: 'banned' }),
    member(5, 'Zeynep', '', { status: 'pending' }), member(6, 'Can', 'Kaya', { status: 'deactivated' }), member(7, 'Elif', 'Şahin', { account_role: 'expert', verification_status: 'verified' }),
    member(8, 'Okan', 'Aydın', { account_role: 'expert', verification_status: 'pending_verification', verification_deadline: ago(-5) }), member(9, 'Derya', 'Aksoy', { account_role: 'business', verification_status: 'pending_verification' }),
  ];
  return {
    profiles,
    signup_answers: [{ user_id: id(3), challenges: 'Dil ve iş bulmak', reason: 'Aynı yoldan geçenlerle konuşmak', source: 'Instagram', created_at: ago(3) }],
    experts: [expert(21, 8, { status: 'pending', is_active: false }), expert(22, 7, { categories: ['tax'] }), expert(23, 2, { is_active: false, title: 'Psikolog' }), expert(24, 6, { status: 'rejected', is_active: false })],
    experts_public: [{ id: id(22), rating: 4.8, review_count: 5, response_count: 12 }],
    verification_documents: [
      { id: id(31), profile_id: id(8), doc_type: 'zulassung', original_name: 'ruhsat.pdf', storage_path: `${id(8)}/ruhsat.pdf`, status: 'submitted', submitted_at: ago(2) },
      { id: id(32), profile_id: id(9), doc_type: 'gewerbe', original_name: 'gewerbe.jpg', storage_path: `${id(9)}/gewerbe.jpg`, status: 'submitted', submitted_at: ago(1) },
      { id: id(33), profile_id: id(7), doc_type: 'diplom', original_name: 'diploma.pdf', storage_path: `${id(7)}/diploma.pdf`, status: 'accepted', submitted_at: ago(20) },
    ],
    events: [
      {
        id: id(41), created_by: id(2), status: 'pending', title: 'Çay buluşması', category: 'genel', event_type: 'external', price: 5, capacity: 30, event_date: day(9), event_note: '19:00', venue: 'Salon', city: 'Köln', description: 'Tanışma akşamı.',
        target_audience: 'Yeni gelenler', agenda: 'Çay ve sohbet', organizer_name: 'Dernek', organizer_info: 'Köln Kültür Derneği', contact_info: 'dernek@example.com', registration_url: 'www.example.com/kayit', link_url: null, link_label: null, created_at: ago(1),
      },
      { id: id(42), created_by: id(7), status: 'approved', title: 'Yürüyüş', category: 'spor', event_type: 'hosted_free', event_date: day(4), event_note: '10:00', city: 'Bonn', description: 'Ren kıyısında.', created_at: ago(3) },
      { id: id(43), created_by: null, status: 'rejected', title: 'Reklam günü', event_date: null, created_at: ago(5) },
    ],
    event_meeting_links: [{ event_id: id(41), meeting_url: 'https://meet.example.com/abc' }],
    webinars: [
      { id: id(51), created_by: id(7), status: 'pending', title: 'Vergi beyannamesi', topic: '💶 Vergi', description: 'Adım adım.', host_name: 'Elif Şahin', host_type: 'community', kind: 'upcoming', price: 'free', price_val: 0, event_date: day(6), event_time: '19:00:00', duration: '60 dakika', capacity: 100, language: 'tr', is_featured: false, recording_url: null, created_at: ago(1) },
      { id: id(52), created_by: id(7), status: 'approved', title: 'Kira hakları', topic: '⚖️ Hukuk', host_name: 'Elif Şahin', host_type: 'bizdenbize', kind: 'recorded', price: 'free', event_date: day(-9), event_time: null, is_featured: true, recording_url: 'https://youtu.be/abc', created_at: ago(9) },
    ],
    webinar_links: [{ webinar_id: id(51), meeting_link: 'https://zoom.example.com/j/1' }],
    businesses: [
      { id: id(61), owner_id: null, created_by: id(2), status: 'pending', name: 'Lezzet Lokantası', category: 'restoran', description: 'Ev yemekleri.', address: 'Weidengasse 1', city: 'Köln', phone: '0221 98765', email: 'lezzet@example.com', website: 'lezzet.example.com', hours: '10–22', languages: ['tr'], image_url: `${STORAGE}post-images/${id(2)}/l.jpg`, logo_url: null, is_verified: false, claim_status: null, claim_user: null, created_at: ago(1) },
      { id: id(62), owner_id: null, created_by: null, status: 'approved', name: 'Usta Oto', category: 'usta', city: 'Bonn', source: 'public', source_name: 'Rehber', source_url: 'https://example.com', is_verified: false, claim_status: 'pending', claim_user: id(9), claimed_at: ago(2), created_at: ago(40) },
      { id: id(63), owner_id: id(7), created_by: null, status: 'approved', name: 'Kuaför Deniz', category: 'berber', city: 'Köln', is_verified: true, claim_status: null, claim_user: null, created_at: ago(50) },
    ],
    jobs: [
      { id: id(71), author_id: id(2), status: 'pending', listing_type: 'is_ilani', title: 'Garson aranıyor', company: 'Lezzet Lokantası', contact_name: 'Ali Bey', category: 'gastronomi', worktype: 'onsite', city: 'Köln', country: 'Almanya', salary: '14 €/saat', description: 'Akşam vardiyası.', website: 'www.example.com', email: 'is@example.com', whatsapp: '0176 1234567', created_at: ago(1) },
      { id: id(72), author_id: id(7), status: 'approved', listing_type: 'hizmet', title: 'Taşınma yardımı', city: 'Bonn', created_at: ago(8) },
    ],
    classified_listings: [listing(81), listing(82, { title: 'Dolap', category: 'mobilya', active: false, photos: [] }), listing(83, { title: 'Telefon', category: 'elektronik', status: 'satildi', price: null }), listing(84, { title: 'Mont', category: 'giyim', expires_at: ago(3) })],
    emlak_listings: [listing(91, { title: 'İki odalı ev', tip: 'kiralik', price: 850, nebenkosten: 150, kaution: 1700, rooms: 2, size_sqm: 58, floor: 3, furnished: true, available_from: day(20), category: undefined, condition: undefined, delivery: undefined })],
    swap_offers: [
      { id: id(101), user_id: id(2), status: 'pending', city: 'Köln', country: 'Almanya', destination: 'İzmir', description: 'Yazın iki hafta.', listing_kind: 'offer', availability_type: 'window', available_from: day(30), available_to: day(44), home_type: 'Daire', rooms: '3', family_size: 4, suggested_duration: '2weeks', active: true, created_at: ago(2) },
      { id: id(102), user_id: id(7), status: 'approved', city: 'Bonn', destination: 'Antalya', listing_kind: 'seeking', availability_type: 'anytime', active: true, created_at: ago(9) },
    ],
    swap_reviews: [{ id: id(111), reviewer_id: id(2), reviewee_id: id(7), booking_id: id(112), rating: 4, comment: 'Ev tertemizdi.', created_at: ago(4) }],
    doctors: [
      { id: id(121), created_by: id(2), active: false, name: 'Dr. Aylin Kurt', specialty: 'Kadın Doğum', city: 'Köln', country: 'Almanya', languages: ['tr', 'de'], address: 'Ringstr. 5', phone: '0221 555666', insurance: 'Her İkisi', description: 'Türkçe konuşuyor.' },
      { id: id(122), created_by: null, active: true, name: 'Dr. Levent Er', specialty: 'Allgemeinmedizin', city: 'Bonn', languages: ['tr'] },
    ],
    tutors: [
      { id: id(131), user_id: id(2), status: 'pending', active: true, name: 'Ayşe Yılmaz', contact: 'ayse@example.com', subject: 'Matematik', levels: ['Gymnasium'], city: 'Köln', format: 'both', price_type: '15-25', price_label: '15–25 €', description: 'Lise öğretmeniyim.', created_at: ago(1) },
      { id: id(132), user_id: id(7), status: 'approved', active: true, name: 'Elif Şahin', subject: 'Almanca', city: 'Bonn', format: 'online', price_label: 'Ücretsiz', created_at: ago(6) },
    ],
    seeker_requests: [{ id: id(141), user_id: id(2), active: true, parent_name: 'Ayşe Yılmaz', contact: null, subject: 'Fizik', level: 'Realschule', city: 'Köln', budget: '20 €', description: 'Haftada bir.', created_at: ago(2) }],
    suggestions: [
      { id: id(151), submitted_by: id(2), status: 'new', title: 'Oturum izni', url: 'https://www.bamf.de/tr/oturum', description: 'Türkçe bilgi sayfası', country: 'de', category: 'driving', resource_type: 'video', source_page: 'library', created_at: ago(1) },
      { id: id(152), submitted_by: null, status: 'new', title: 'Dil kursu', url: 'www.example.com/kurs', description: null, category: 'diploma', resource_type: 'link', source_page: 'ogrenim', created_at: ago(2) },
      { id: id(153), submitted_by: null, status: 'done', title: 'Eski öneri', url: 'https://example.com', category: 'tax', source_page: 'library', created_at: ago(30) },
    ],
    contact_messages: [
      { id: id(161), name: 'Burak', email: 'burak@example.com', subject: 'teknik', message: 'Fotoğraf yükleyemiyorum.\nTelefonum eski.', status: 'new', created_at: ago(0.2) },
      { id: id(162), name: 'Selin', email: 'selin@example.com', subject: 'paket', message: 'Paket almak istiyorum.', status: 'answered', created_at: ago(4) },
    ],
    resources: [
      { id: 1, title: 'Anmeldung', source: 'Bund.de', url: 'https://verwaltung.bund.de/a', description: 'Adres kaydı.', category: 'housing', type: 'link', lang: ['DE'], is_official: true, is_published: true, last_verified: null, caution: 'Bağlantı henüz test edilmedi.' },
      { id: 2, title: 'Entgeltatlas', source: 'Bundesagentur für Arbeit', url: 'https://web.arbeitsagentur.de/entgeltatlas/', description: 'Maaş karşılaştırması.', category: 'employment', type: 'guide', lang: ['DE', 'EN'], is_official: true, is_published: false, last_verified: day(-90), caution: 'Ücret değişebilir.' },
    ],
    notifications: [{ id: id(171), user_id: ME, type: 'announcement', title: 'Bakım', body: 'Bu gece kısa bir ara var.', link: null, created_at: ago(3) }],
    community_news: [
      { id: 1, kind: 'news', title_tr: 'Yeni oturum kuralı', title_de: 'Neue Regel', summary_tr: 'Kısa özet', summary_de: null, url: 'https://example.com/haber', starts_at: ago(2), expires_at: ago(-5), pinned: true, sponsored: false, created_at: ago(2) },
      { id: 2, kind: 'business', title_tr: 'Lezzet Lokantası', title_de: null, starts_at: ago(-2), expires_at: ago(-9), pinned: false, sponsored: true, created_at: ago(1) },
      { id: 3, kind: 'petition', title_tr: 'Eski dilekçe', title_de: null, starts_at: ago(30), expires_at: ago(3), pinned: false, sponsored: false, created_at: ago(30) },
    ],
    reports: [
      { id: id(181), created_at: ago(1), status: 'open', reason: 'scam', details: 'Para istedi.', target_type: 'post', target_id: id(182), target_user: id(4), target_name: 'Işık Demir', target_text: 'Kapora gönderin', reporter_id: id(2), reporter_name: 'Ayşe Yılmaz', target_post: null },
      { id: id(183), created_at: ago(2), status: 'open', reason: 'harassment', details: null, target_type: 'comment', target_id: id(184), target_user: id(6), target_name: 'Can Kaya', target_text: 'Kötü bir yorum', reporter_id: id(7), reporter_name: 'Elif Şahin', target_post: id(185) },
      { id: id(186), created_at: ago(3), status: 'open', reason: 'fake', details: null, target_type: 'expert', target_id: id(22), target_user: id(7), target_name: 'Elif Şahin', target_text: 'Avukat', reporter_id: id(2), reporter_name: 'Ayşe Yılmaz', target_post: null },
      { id: id(187), created_at: ago(9), status: 'reviewed', reason: 'spam', details: null, target_type: 'listing', target_id: id(81), target_user: id(2), target_name: 'Ayşe Yılmaz', target_text: 'Bisiklet', reporter_id: null, reporter_name: '', target_post: null },
    ],
    deletion_requests: [
      { id: id(191), user_id: id(2), reason: 'Artık kullanmıyorum', status: 'pending', created_at: ago(3), reviewed_at: null },
      { id: id(192), user_id: id(7), reason: null, status: 'rejected', created_at: ago(20), reviewed_at: ago(19) },
    ],
    moderation_actions: [
      { id: id(201), user_id: id(4), action: 'ban', reason_code: 'scam', reason_text: 'Kapora istedi.', legal_basis: 'terms', admin_notes: 'İki şikayet', automated: false, created_by: ME, created_at: ago(1), target_type: null, target_id: null, target_text: null },
      { id: id(202), user_id: id(6), action: 'remove_content', reason_code: 'rules_violation', reason_text: 'Hakaret', legal_basis: 'terms', admin_notes: null, automated: false, created_by: ME, created_at: ago(2), target_type: 'comment', target_id: id(203), target_text: 'Kötü bir yorum' },
    ],
    expert_reviews: [],
    client_errors: [{ page: '/mahallem.html', message: 'x is not defined', place: '/mahallem.html:120', browser: 'Safari 17', count: 7, last_seen: ago(0.5) }],
    files: [{ bucket: 'avatars', path: `${id(2)}/a.jpg`, user_id: id(2) }, { bucket: 'listing-photos', path: `${id(2)}/a.jpg`, user_id: id(2) }, { bucket: 'avatars', path: `${id(7)}/b.jpg`, user_id: id(7) }],
  };
}

// The same rows, but every free text and every address carries a script
export function attackRows({ text, url }) {
  const kept = /^(id|type|.*_id|.*_at|.*_by|owner|author|claim_user|target_user|status|claim_status|kind|event_date|available_from|available_to|last_verified|verification_deadline|account_role|verification_status|target_type|target_post|rating|action|bucket|last_seen)$/;
  const change = (row) => Object.fromEntries(Object.entries(row).map(([column, v]) => [column, kept.test(column) || v === null || /^(number|boolean|undefined)$/.test(typeof v) ? v
    : Array.isArray(v) ? v.map(() => (column === 'photos' ? url(column) : text(column))) : /(_url|_link|^url|^link|^website)$/.test(column) ? url(column) : text(column)]));
  return Object.fromEntries(Object.entries(rows()).map(([table, list]) => [table, list.map(change)]));
}

// ── The database ──
// tables: { events: [rows] … }, they are really changed. functions: { bb_admin_notify: (body) => answer } come before the ones below.
// → (method, name, query, body) => { status, json, count }
export function database(tables, functions = {}) {
  const all = (name) => (tables[name] ||= []);
  const person = (user) => all('profiles').find((p) => p.id === user) || {};
  const remove = (name, list) => { tables[name] = all(name).filter((r) => !list.includes(r)); };
  const own = {
    bb_is_admin: () => true,
    bb_admin_counts: () => ({
      members: all('profiles').filter((p) => p.status === 'approved').length, new_members_7d: 2, open_reports: all('reports').filter((r) => r.status === 'open').length, open_contact: all('contact_messages').filter((m) => m.status === 'new').length,
      open_deletions: all('deletion_requests').filter((d) => d.status === 'pending').length, open_documents: all('verification_documents').filter((d) => d.status === 'submitted').length, open_suggestions: all('suggestions').filter((s) => s.status === 'new').length,
      open_submissions: 1, open_questions: 4, errors_7d: 7, pending_claims: all('businesses').filter((b) => b.claim_status === 'pending').length, pending_doctors: all('doctors').filter((d) => !d.active).length,
      ...Object.fromEntries('experts businesses events webinars jobs tutors'.split(' ').map((t) => [`pending_${t}`, all(t).filter((r) => r.status === 'pending').length])), pending_swaps: all('swap_offers').filter((r) => r.status === 'pending').length,
    }),
    bb_admin_errors: () => all('client_errors'),
    bb_admin_documents: ({ p_status }) => all('verification_documents').filter((d) => p_status === 'all' || d.status === p_status).map(({ profile_id, submitted_at, ...d }) => {
      const { first_name, last_name, email, account_role, verification_deadline } = person(profile_id);
      return { ...d, user_id: profile_id, first_name, last_name, email, account_role, created_at: submitted_at, verification_deadline };
    }),
    bb_admin_decide_document: ({ p_id, p_accept }) => { all('verification_documents').find((d) => d.id === p_id).status = p_accept ? 'accepted' : 'rejected'; return null; },
    bb_admin_reports: ({ p_status }) => all('reports').filter((r) => p_status === 'all' || (r.status === 'open') === (p_status === 'open')),
    bb_admin_remove_content: ({ p_type, p_id, p_reason }) => {
      const table = { listing: 'classified_listings', emlak: 'emlak_listings', job: 'jobs', tutor: 'tutors', seeker: 'seeker_requests', swap: 'swap_offers', event: 'events', webinar: 'webinars', business: 'businesses', doctor: 'doctors' }[p_type];
      const row = table && all(table).find((r) => r.id === p_id);
      if (table && !row) return refuse('Bu içerik zaten yok.');
      if (row) remove(table, [row]);
      all('reports').forEach((r) => { if (r.target_id === p_id) r.status = 'resolved'; });
      all('moderation_actions').unshift({ id: id(999), action: 'remove_content', reason_code: 'rules_violation', reason_text: p_reason, legal_basis: 'terms', created_by: ME, created_at: ago(0), target_type: p_type, target_id: p_id });
      return (row && row.photos) || [];
    },
    bb_admin_decide_claim: ({ p_business, p_accept }) => {
      const b = all('businesses').find((x) => x.id === p_business);
      Object.assign(b, p_accept ? { owner_id: b.claim_user, is_verified: true, claim_status: 'verified' } : { claim_status: null }, { claim_user: null });
      return null;
    },
    bb_admin_notify: ({ p_user }) => (p_user ? 1 : 5),
    bb_search_members: ({ p_text }) => all('profiles').filter((p) => p.id !== ME && `${p.first_name} ${p.last_name}`.toLowerCase().includes(p_text.toLowerCase())).map(({ id: user, first_name, last_name, username, avatar_url, city, country }) => ({ id: user, first_name, last_name, username, avatar_url, city, country })),
    admin_user_email: ({ p_user_id }) => person(p_user_id).email || (person(p_user_id).id ? 'gizli@example.com' : null),
    bb_admin_user_files: ({ p_user }) => all('files').filter((f) => f.user_id === p_user).map(({ bucket, path }) => ({ bucket, path })),
    bb_admin_forget_user: () => 2,
    record_user_deletion: () => null,
    bb_admin_try_delete: () => null, // the table that stands in the way, or nothing
    admin_delete_user: ({ p_user_id }) => { remove('profiles', [person(p_user_id)]); remove('deletion_requests', all('deletion_requests').filter((d) => d.user_id === p_user_id)); return null; },
  };
  const fits = (row, column, rule) => {
    const [, not, how, value] = /^(not\.)?(\w+)\.([^]*)$/.exec(rule), v = row[column] ?? null;
    const yes = {
      eq: () => String(v) === value, neq: () => v !== null && String(v) !== value, is: () => String(v) === value, gt: () => v !== null && v > value, in: () => value.slice(1, -1).split(',').includes(String(v)),
      imatch: () => v !== null && new RegExp(value.replace(/^"|"$/g, ''), 'iu').test(v),
    }[how]();
    return not ? !yes : yes;
  };
  const either = (row, list) => list.slice(1, -1).match(/(?:"[^"]*"|[^",])+/g).some((r) => fits(row, r.split('.')[0], r.slice(r.indexOf('.') + 1)));

  return async (method, name, query, body) => {
    if (name.startsWith('rpc/')) {
      const f = functions[name.slice(4)] || own[name.slice(4)], got = f ? await f(body || {}) : null;
      return got && got.status && got.json ? got : { json: got };
    }
    if (method === 'POST') {
      const row = { id: id(900 + all(name).length), created_at: ago(0), ...body };
      all(name).unshift(row);
      return { status: 201, json: [row] };
    }
    const chosen = all(name).filter((row) => [...query].every(([column, rule]) => /^(select|order|limit|offset)$/.test(column) || (column === 'or' ? either(row, rule) : fits(row, column, rule))));
    if (method === 'PATCH') chosen.forEach((row) => Object.assign(row, body));
    if (method === 'DELETE') remove(name, chosen);
    const select = query.get('select') || '*', from = Number(query.get('offset')) || 0;
    const part = chosen.slice(from, from + (Number(query.get('limit')) || Infinity)).map((row) => {
      if (select.includes('profiles!')) return { ...row, profiles: person(row.profile_id) }; // joined with the member
      return select === '*' ? { ...row } : Object.fromEntries(select.split(',').map((c) => [c, row[c] ?? null]));
    });
    return { json: part, count: chosen.length };
  };
}

// For the general tests: a request for deletion that waits for an answer
export const value = (col, i, table) => (table === 'deletion_requests' && col === 'status' ? 'pending' : undefined);
