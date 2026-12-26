// Fake Supabase for the offline tests: every request of a page is answered with invented rows,
// so a test can never reach the real database, send mail or spend money.
//
// mode  normal  harmless sample rows
//       attack  every free text and every address carries a script; it must never run
//               (not in the member's own profile: nobody attacks himself)
//       long    words without a space: a link in every longer text, a very long German word and the long name of an authority in titles and names
//       empty   no rows
//       error   every request fails with 500

//
// Answers of single database functions stand in lib/answers/*.mjs, one file per group of pages.
import fs from 'node:fs';

const folder = new URL('./answers/', import.meta.url);
const more = await Promise.all(fs.readdirSync(folder).map((f) => import(new URL(f, folder))));
const RPC = Object.assign({}, ...more.map((m) => m.rpc || {})); // name: ({ text, url, mode, row, body }) => answer
const VALUE = more.map((m) => m.value).filter(Boolean); // (column, i, table, { text, url, mode }) => value, or undefined for the usual one

export const ME = '11111111-1111-4111-8111-111111111111';
export const OTHER = '22222222-2222-4222-8222-222222222222';

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const DAY = 864e5;
const future = (d) => new Date(Date.now() + d * DAY).toISOString();
const past = (d) => new Date(Date.now() - d * DAY).toISOString();

export const user = {
  id: ME, aud: 'authenticated', role: 'authenticated', email: 'test@example.com',
  email_confirmed_at: '2026-06-01T10:00:00Z', phone: '', created_at: '2026-06-01T10:00:00Z',
  app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { first_name: 'Test', last_name: 'Uye' }, identities: [],
};
const exp = Math.floor(Date.now() / 1000) + 86400 * 300;
export const session = {
  access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, role: 'authenticated', aud: 'authenticated', email: user.email, exp })}.sig`,
  refresh_token: 'r', expires_in: 86400 * 300, expires_at: exp, token_type: 'bearer', user,
};

const over = Math.floor(Date.now() / 1000) - 600;
export const expiredSession = { ...session, expires_at: over, access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: ME, role: 'authenticated', aud: 'authenticated', email: user.email, exp: over })}.sig` };

// Columns a member can fill with any text
const FREE_TEXT = new Set(('title name first_name last_name full_name user_name author_name author_note description body content bio expert_bio '
  + 'city location company message text comment review question answer expert_response abibot_answer organizer_name venue contact_name contact '
  + 'contact_info excerpt topic host_name subject note notes specialty profession job_title address offer_city offer_destination destination '
  + 'guest_message last_message last_message_preview rating_comment response street about neighborhood district title_tr title_de description_tr '
  + 'description_de badge name_tr name_de event_note agenda target_audience skills experience availability salary subjects level org original_name '
  + 'link_label reason details summary caption insurance parent_name').split(' '));
const IS_URL = /(_url|^url|^link|website|^image|^photo|^avatar|^logo)$/;

// One text that breaks out of HTML text, of an attribute and of an onclick="f('…')"
const attackText = (c) => `q');__x('${c}');//" data-xq="${c}" q2="<img src=x onerror="__x('${c}')">`;
const attackUrl = (c) => `javascript:__x('${c}')//');__x('${c}');//" data-xq="${c}" q="`;
const LINK_IN = new Set(('bio content description body message text comment review question answer expert_response abibot_answer venue contact contact_info excerpt note notes about '
  + 'guest_message last_message last_message_preview rating_comment response agenda target_audience event_note experience reason details summary description_tr description_de caution free_consult_note meeting_note organizer_info price_text review_note admin_note').split(' '));
const longText = (c) => `Örnek ${LINK_IN.has(c) ? `https://www.instagram.com/${'bizdenbize'.repeat(8)}` : 'Donaudampfschifffahrtsgesellschaft, Bundesministerium für Familie, Senioren, Frauen und Jugend'}`;
const freeText = (c, mode) => (mode === 'attack' ? attackText(c) : mode === 'long' ? longText(c) : `Örnek ${c}`);

const FIXED = {
  country: 'de', language: 'tr', lang: 'tr', email: 'ornek@example.com', phone: '+49 30 000', whatsapp: '+4930000', tip: 'kiralik',
  type: 'general', kind: 'webinar', host_type: 'expert', category: 'Genel', media_type: 'text', post_type: 'general', event_type: 'internal',
  currency: 'EUR', account_role: 'member', verification_status: 'not_required', role: 'member', condition: 'used', delivery: 'elden',
  job_type: 'full', doc_type: 'other', storage_path: `${ME}/a.pdf`, data: {}, plan: 'free', hidden_reason: null, source: 'Kaynak',
  youtube_id: 'dQw4w9WgXcQ', event_time: '19:00', claim_status: 'pending',
};
// Meant as a choice or a contact, but the database takes any text. In attack mode the third row (or a contact) carries the script.
const CONTACT = new Set(['email', 'phone', 'whatsapp', 'source']);
const CHOICE = new Set('category language type kind tip country condition delivery job_type currency event_type post_type host_type'.split(' '));
const STATUS = {
  profiles: 'approved', profiles_public: 'approved', experts: 'approved', businesses: 'approved', events: 'approved', events_public: 'approved', webinars: 'approved',
  blog_submissions: 'new', contact_messages: 'new', suggestions: 'new', expert_reviews: 'pending', emlak_listings: 'aktif',
  swap_bookings: 'requested', verification_documents: 'submitted', reports: 'open', tax_orders: 'paid',
};
const NUMERIC_ID = new Set('blog_posts blog_comments resources campaigns community_groups community_news tax_facts blog_submissions videos'.split(' '));

function value(col, i, mode, table) {
  for (const own of VALUE) { const v = own(col, i, table, { mode, text: (c) => freeText(c, mode), url: (c) => (mode === 'attack' ? attackUrl(c) : 'https://example.com/a.png') }); if (v !== undefined) return v; }
  if (table === 'resources') {
    if (col === 'category') return 'tax';
    if (col === 'type') return 'link';
    if (col === 'lang') return ['tr', 'de'];
    if (col === 'url' && i === 1 && mode !== 'attack') return '/form-rehberi.html'; // the library also lists our own guides
  }
  if (col === 'slug') return `ornek-${i}`;
  if (col === 'id') return NUMERIC_ID.has(table) ? i + 1 : `3333333${i}-3333-4333-8333-33333333333${i}`;
  if (col === 'status') return STATUS[table] || 'active';
  if (mode === 'attack' && (CONTACT.has(col) || (CHOICE.has(col) && i === 2))) return attackText(col);
  if (col in FIXED) return FIXED[col];
  if (FREE_TEXT.has(col)) return freeText(col, mode);
  if (IS_URL.test(col)) return mode === 'attack' ? attackUrl(col) : 'https://example.com/a.png';
  if (/^(photos|images|photo_urls|media|image_urls)$/.test(col)) return mode === 'attack' ? [attackUrl('photo_url'), attackUrl('photo_url')] : [];
  if (/^(categories|category_ids)$/.test(col)) return mode === 'attack' ? ['legal', attackText('categories')] : ['legal'];
  if (col === 'languages') return ['tr', 'de'];
  if (/^(tags|interests|countries)$/.test(col)) return mode === 'attack' ? [attackText(col)] : ['ornek'];
  if (col === 'event_date' || col === 'check_in') return future(3 + i).slice(0, 10);
  if (col === 'check_out') return future(9 + i).slice(0, 10);
  if (col === 'available_from') return future(5).slice(0, 10);
  if (col === 'last_verified') return past(30).slice(0, 10);
  if (col === 'starts_at') return past(2);
  if (/(expires|deadline|end|valid_until|slot_start)/.test(col)) return future(20);
  if (/(_at|date)$/.test(col)) return past(i + 1);
  if (/^(is_read|is_hidden|is_deleted|deleted|hidden|is_blocked|is_vertical)$/.test(col)) return false;
  if (/^(is_|has_|active|verified|featured|sponsored|pinned|furnished|show_|allow_|onboarding)/.test(col)) return true;
  if (col === 'tax_year') return 2025;
  if (/(count|price|amount|rating|family_size|capacity|points|credits|hours|size|rooms|sort|limit|used|fee|kaution|nebenkosten|total|duration|minutes|year|quantity|sqm|_eur|_cents|score|num|age)/.test(col)) return col.includes('rating') ? 4 : 10 + i;
  if (/^(user_id|profile_id|author_id|created_by|owner_id|sender_id|host_user_id)$/.test(col)) return i === 0 ? ME : OTHER;
  if (/_id$/.test(col)) return i % 2 ? ME : OTHER;
  return freeText(col, mode); // a column nobody listed above: a later upload may bring a new text field, so attack it too
}

// What select=* returns: the union of the columns the pages read
const ALL_COLUMNS = ('id created_at updated_at user_id author_id created_by owner_id profile_id status title name first_name last_name description body '
  + 'content bio city country location category categories type price price_val photos photo_url image_url image_urls avatar_url cover_url logo_url website '
  + 'phone whatsapp email contact contact_name company active is_active is_published is_verified is_admin is_premium verified featured language languages '
  + 'tags slug excerpt media_type youtube_id audio_url embed_url author_name author_note comment_count likes_count comments_count rsvp_count capacity '
  + 'event_date event_time event_type venue organizer_name registration_url link_url link_label rating review_count read_count is_read link message subject '
  + 'question expert_response abibot_answer rating_comment expert_id business_id event_id post_id sort_order published_at starts_at expires_at title_tr '
  + 'title_de description_tr description_de badge sponsored pinned name_tr name_de join_url member_count tip rooms size_sqm furnished available_from '
  + 'nebenkosten kaution floor delivery condition listing_type offer_type destination offer_city offer_destination check_in check_out points_needed '
  + 'host_user_id guest_user_id guest_message contact_info address postal_code subjects level source url is_official lang last_verified caution fact_key '
  + 'tax_year label_de label_tr value_text value_num verified_by verified_at note reason target_type target_id page text topic host_name host_type '
  + 'duration kind recording_url is_featured doc_type storage_path original_name review_note data amount booking_id job_type salary is_ilani profession '
  + 'response_count avg_response_hours user_name seller_name agenda target_audience event_note currency organizer_type created_by_name '
  + 'verification_status account_role verification_deadline insurance parent_name home_type family_size suggested_duration avg_rating '
  + 'appointment_minutes duration_minutes minutes claim_status listing_id track duration_tr duration_de content_tr content_de outcome_tr outcome_de '
  + 'bb_price_cents advisor_price_cents').split(' ');

function splitSelect(select) {
  const parts = []; let depth = 0; let cur = '';
  for (const ch of select || '*') {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && !depth) { parts.push(cur); cur = ''; } else cur += ch;
  }
  if (cur) parts.push(cur);
  return parts.map((p) => p.trim());
}

function row(table, select, i, mode, filters) {
  if (table === 'profiles' && filters.id === ME) mode = mode === 'attack' ? 'normal' : mode;
  const r = {};
  for (const p of splitSelect(select)) {
    const k = p.indexOf('(');
    if (k > 0) { // joined table: profiles!user_id(first_name,…) or author:profiles(…)
      const head = p.slice(0, k);
      const alias = head.includes(':') ? head.split(':')[0] : head.split('!')[0];
      const target = (head.includes(':') ? head.split(':')[1] : head).split('!')[0];
      r[alias] = row(/_id$|author|user|profile/.test(target) ? 'profiles_public' : target, p.slice(k + 1, -1), i, mode, {});
    } else if (p === '*') {
      for (const c of ALL_COLUMNS) r[c] = value(c, i, mode, table);
    } else {
      const [alias, col] = p.includes(':') ? p.split(':') : [p, p];
      r[alias.split('::')[0]] = value(col.split('::')[0], i, mode, table);
    }
  }
  for (const [k, v] of Object.entries(filters)) {
    if (k in r || !select || select === '*') r[k] = /^\d+$/.test(v) ? +v : v === 'true' ? true : v === 'false' ? false : v;
  }
  if (table === 'profiles' || table === 'profiles_public') {
    if ('status' in r) r.status = 'approved';
    if ('is_admin' in r) r.is_admin = true;
    if (!filters.id && 'id' in r) r.id = i === 0 ? ME : OTHER;
  }
  if (table === 'conversations') { r.participant_1 = ME; r.participant_2 = OTHER; }
  return r;
}

function rpc(name, mode, body) {
  if (name in RPC) return RPC[name]({ mode, body, text: (c) => freeText(c, mode), url: (c) => (mode === 'attack' ? attackUrl(c) : 'https://example.com/a.png'), row: (table, i = 0) => row(table, '*', i, mode, {}) });
  if (/academy_counts/.test(name)) return [];
  if (/is_admin|approved|consume/.test(name)) return true;
  if (/count/.test(name)) return 2;
  if (/tax_slots/.test(name)) return [{ slot: future(3), start_at: future(3), starts_at: future(3) }];
  if (/advisors/.test(name)) return [{ id: OTHER, name: freeText('name', mode), first_name: freeText('first_name', mode), last_name: 'X' }];
  if (/get_admin_user_list/.test(name)) return [0, 1, 2].map((i) => row('profiles', '*', i, mode, {}));
  if (/start_business/.test(name)) return future(7);
  return null;
}

const HEAD = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': 'content-range', 'content-type': 'application/json' };
const reply = (status, data, extra = {}) => ({ status, headers: { ...HEAD, ...extra }, body: JSON.stringify(data) });

// Answer for a request to …supabase.co, or null when it is not one we know
export function answer(req, mode = 'normal') {
  const u = new URL(req.url());
  const method = req.method();
  if (method === 'OPTIONS') return { status: 200, headers: HEAD, body: '' };

  if (u.pathname.startsWith('/rest/v1/')) {
    const table = u.pathname.slice('/rest/v1/'.length);
    if (mode === 'error') return reply(500, { code: 'XX000', message: 'fake failure' });
    if (table.startsWith('rpc/')) {
      let body = {};
      try { body = JSON.parse(req.postData() || '{}'); } catch { /* no parameters */ }
      return reply(200, rpc(table.slice(4), mode, body));
    }
    const single = /pgrst\.object/.test(req.headers().accept || '');
    const select = u.searchParams.get('select') || '*';
    const filters = {};
    for (const [k, v] of u.searchParams) if (v.startsWith('eq.')) filters[k] = v.slice(3);
    if (method !== 'GET' && method !== 'HEAD') {
      let body = {};
      try { body = JSON.parse(req.postData() || '{}'); } catch { /* upload */ }
      const r = { ...row(table, select, 0, 'normal', {}), ...(Array.isArray(body) ? body[0] : body) };
      return reply(method === 'POST' ? 201 : 200, single ? r : [r]);
    }
    const none = (mode === 'empty' && table !== 'profiles') || /^(blocked_users|my_moderation_actions)$/.test(table);
    if (method === 'HEAD') return { status: 200, headers: { ...HEAD, 'content-range': none ? '*/0' : '0-2/3' }, body: '' };
    if (none) return single ? reply(406, { code: 'PGRST116', message: '0 rows', details: 'The result contains 0 rows' }) : reply(200, [], { 'content-range': '*/0' });
    const one = single || 'id' in filters || 'slug' in filters;
    const wanted = /^in\.\((.+)\)$/.exec(u.searchParams.get('id') || ''); // id=in.(a,b): exactly these rows
    const ids = wanted ? wanted[1].split(',').map((x) => x.replace(/"/g, '')).slice(0, 3) : null;
    const n = ids ? ids.length : one ? 1 : Math.min(Number(u.searchParams.get('limit')) || 3, 3);
    const rows = Array.from({ length: n }, (_, i) => row(table, select, one && !/^profiles/.test(table) ? 1 : i, mode, filters));
    if (ids) rows.forEach((r, i) => { r.id = /^\d+$/.test(ids[i]) ? +ids[i] : ids[i]; });
    return reply(200, single ? rows[0] : rows, { 'content-range': `0-${n - 1}/${n}` });
  }
  if (u.pathname.startsWith('/auth/v1/')) {
    if (/\/user$/.test(u.pathname)) return reply(200, user);
    if (/\/(token|signup|verify)$/.test(u.pathname)) return reply(200, session);
    if (/\/logout$/.test(u.pathname)) return { status: 204, headers: HEAD, body: '' };
    return reply(200, {});
  }
  if (u.pathname.startsWith('/storage/v1/')) {
    return /\/object\/list/.test(u.pathname) ? reply(200, []) : reply(200, { Key: 'a/b.png', path: 'a/b.png', Id: '1', signedURL: '/object/sign/a/b.png?token=x' });
  }
  if (u.pathname.startsWith('/functions/v1/')) {
    const t = freeText('answer', mode);
    return reply(200, { ok: true, success: true, answer: t, reply: t, text: t, content: t, translation: 'x', remaining: 3 });
  }
  return null;
}
