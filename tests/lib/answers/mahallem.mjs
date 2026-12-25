// Answers for mahallem.html: the posts of the feed.
import fs from 'node:fs';

const ME = '11111111-1111-4111-8111-111111111111', OTHER = '22222222-2222-4222-8222-222222222222'; // as in fake-supabase.mjs
const { live } = JSON.parse(fs.readFileSync(new URL('../../../sandbox/config.json', import.meta.url), 'utf8')); // never write the live id into this folder
export const STORAGE = `https://${live.ref}.supabase.co/storage/v1/object/public/`; // the page shows only pictures from there
const id = (n) => `5555555${n}-5555-4555-8555-55555555555${n}`;
const when = (hours) => new Date(Date.now() - hours * 36e5).toISOString();

export const rpc = {
  bb_group_counts: () => [{ group_id: 1, n: 12 }, { group_id: 2, n: 3 }],
  // Three posts: my own, one with a photo that I liked and saved, one of a member who is no longer here
  bb_feed: ({ mode, body, text, url }) => {
    if (mode === 'empty') return [];
    const attack = mode === 'attack';
    const author = { first_name: text('first_name'), last_name: text('last_name'), avatar_url: attack ? url('avatar_url') : null };
    const comment = (n, who) => ({ id: id(n), content: text('comment'), created_at: when(1), author: who });
    const post = (n, more) => ({
      id: id(n), author, content: text('content'), city: text('city'), country: 'de', tags: attack ? [text('tags')] : ['ornek'], category: 'tax', likes_count: 0, comments_count: 0,
      image_urls: attack ? [url('photo_url')] : [], liked: false, saved: false, last_comments: [], ...more,
    });
    return [
      post(1, { author_id: ME, created_at: when(2), comments_count: 3, last_comments: [comment(6, author), comment(7, null)] }),
      post(2, { author_id: OTHER, created_at: when(30), category: 'housing', likes_count: 4, liked: true, saved: true, ...(attack ? {} : { image_urls: [`${STORAGE}post-images/${OTHER}/a.jpg`] }) }),
      post(3, { author_id: OTHER, created_at: when(500), category: attack ? text('category') : 'visa', author: null }),
    ].filter((p) => !body.p_post || p.id === body.p_post);
  },
};
