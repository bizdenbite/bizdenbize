// Answers for gruppe.html and gundem.html: rows as their tables hold them.
export const value = (column, i, table) => {
  if (table === 'community_news' && column === 'kind') return ['news', 'petition', 'announcement'][i];
  if (table === 'group_posts' && column === 'parent_id') return null; // a post, not an answer to one
  if (/^group_(posts|members)$/.test(table) && column === 'id') return i + 1;
  return undefined;
};
