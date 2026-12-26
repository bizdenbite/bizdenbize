// Sample rows of the second-hand and housing pages (classifieds, emlak, listing-detail, emlak-detail):
// an own listing that ends soon, one with photos, one that is sold and has no price.
import { STORAGE } from './mahallem.mjs';

const TABLES = new Set(['classified_listings', 'emlak_listings']);
const when = (days) => new Date(Date.now() + days * 864e5).toISOString();
export const photo = (name, member = '22222222-2222-4222-8222-222222222222') => `${STORAGE}listing-photos/${member}/${name}.jpg`;

export function value(col, i, table, { mode }) {
  if (!TABLES.has(table)) return undefined;
  if (col === 'expires_at') return when([3, 40, -2][i]);
  if (mode === 'attack') return undefined;
  if (col === 'status') return i < 2 ? 'aktif' : table === 'emlak_listings' ? 'dolu' : 'satildi';
  if (col === 'category') return ['arac', 'mobilya', 'giyim'][i];
  if (col === 'condition') return ['sifir', 'iyi', 'orta'][i];
  if (col === 'tip') return ['kiralik', 'satilik', 'sublet'][i];
  if (col === 'price') return [850, 1200.5, null][i];
  if (col === 'rooms') return '2+1';
  if (col === 'size_sqm') return [65, 120.5, null][i];
  if (col === 'photos') return i === 1 ? [photo('a'), photo('b')] : [];
  return undefined;
}
