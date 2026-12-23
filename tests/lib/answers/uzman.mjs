// Sample rows of the expert pages: an expert who shows a WhatsApp number and offers a free first talk.
export function value(col, i, table, { mode, text }) {
  if (!/^experts/.test(table)) return undefined;
  if (col === 'whatsapp_number') return mode === 'attack' ? text(col) : '+49 151 2345678';
  if (col === 'free_consult') return true;
  return undefined;
}
