// Sample rows of "Görüşler" and a small database for them: what a page writes is there when it reads again.
const ME = '11111111-1111-4111-8111-111111111111', OTHER = '22222222-2222-4222-8222-222222222222'; // as in fake-supabase.mjs
const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();

export const VIDEO = 'dQw4w9WgXcQ';
export const post = (n, more) => ({
  id: n, slug: `yazi-${n}`, title: `Yazı ${n}`, excerpt: `Özet ${n}`, body: `Gövde ${n}`, cover_url: null, category: 'Genel', is_published: true, published_at: ago(n), created_at: ago(n), comment_count: 0,
  media_type: 'text', youtube_id: null, audio_url: null, embed_url: null, is_vertical: false, is_welcome: false, duration_seconds: null, tags: [], author_name: 'Ayşe Yılmaz', author_note: null, is_guest: false, ...more,
});
export const comment = (n, more) => ({ id: n, post_id: 1, user_id: OTHER, body: `Yorum ${n}`, status: 'visible', created_at: ago(n), hidden_at: null, ...more });
export const submission = (n, more) => ({
  id: n, user_id: OTHER, status: 'new', title: `Gönderi ${n}`, body: 'Uzun bir metin. '.repeat(20), author_name: 'Mehmet Kaya', author_note: 'Berlin', author_email: 'mehmet@example.com', post_id: null, created_at: ago(n), ...more,
});
export const member = (more) => ({ id: ME, first_name: 'Test', last_name: 'Uye', status: 'approved', is_admin: false, avatar_url: null, ...more });

export const refuse = (message, code = 'P0001', status = 400) => ({ status, json: { code, message } });

// tables: { blog_posts: [row, …], … }  → (method, table, query, body) => { status, json, count }
export function database(tables) {
  const fits = (value, rule) => (rule === 'is.null' ? value == null : rule.startsWith('in.(') ? rule.slice(4, -1).split(',').includes(String(value)) : !rule.startsWith('eq.') || String(value) === rule.slice(3));
  return (method, name, query, body) => {
    const chosen = tables[name].filter((row) => [...query].every(([column, rule]) => !(column in row) || fits(row[column], rule)));
    const taken = name === 'blog_posts' && body && body.slug && tables[name].some((row) => row.slug === body.slug && !(method === 'PATCH' && chosen.includes(row)));
    if (taken) return refuse('duplicate key value violates unique constraint', '23505', 409);
    let rows = chosen;
    if (method === 'POST') {
      rows = [{ ...(name === 'blog_posts' && post(0, { is_published: false, published_at: null, author_name: null, excerpt: null, body: null })), created_at: ago(0), ...body, id: Math.max(0, ...tables[name].map((row) => row.id)) + 1 }];
      tables[name].push(...rows);
    }
    if (method === 'PATCH') chosen.forEach((row) => Object.assign(row, body));
    if (method === 'DELETE') tables[name] = tables[name].filter((row) => !chosen.includes(row));
    const columns = (query.get('select') || '').split(',').filter((c) => c && c !== '*');
    return { status: method === 'POST' ? 201 : 200, count: rows.length, json: rows.map((row) => (columns.length ? Object.fromEntries(columns.map((c) => [c, row[c] ?? null])) : { ...row })) };
  };
}

// The common tests see a text, a video and a recording
export function value(col, i, table, { mode, text }) {
  if (table !== 'blog_posts') return undefined;
  if (col === 'media_type') return ['text', 'video', 'audio'][i % 3];
  if (col === 'youtube_id' && mode === 'attack') return text(col);
  return undefined;
}
