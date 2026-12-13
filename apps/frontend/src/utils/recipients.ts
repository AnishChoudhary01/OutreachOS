const emailPattern = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
/** Small RFC-style CSV reader supporting quoted commas, escaped quotes and embedded newlines. */
export function parseCsv(text: string) {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false; let malformed = false;
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '"') { if (quoted && source[i + 1] === '"') { cell += '"'; i++; } else if (!quoted && cell.trim()) { malformed = true; cell += ch; } else quoted = !quoted; }
    else if (ch === ',' && !quoted) { row.push(cell.trim()); cell = ''; }
    else if ((ch === '\n' || ch === '\r') && !quoted) { row.push(cell.trim()); if (row.some(Boolean)) rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  row.push(cell.trim()); if (row.some(Boolean)) rows.push(row);
  return { rows, malformed: malformed || quoted };
}
export function parseRecipients(text: string) {
  const csv = parseCsv(text); const header = csv.rows[0] || [];
  const column = header.findIndex((cell) => ['email', 'emailaddress', 'recipient', 'recipientemail'].includes(cell.toLowerCase().replace(/[ _-]/g, '')));
  const cells = column >= 0 ? csv.rows.slice(1).map((row) => row[column] || '') : csv.rows.flat();
  const missing = column >= 0 ? csv.rows.slice(1).flatMap((row, i) => !row[column]?.trim() ? [`Missing email in row ${i + 2}`] : []) : [];
  const values = cells.flatMap((cell) => cell.split(/[;\s]+/)).map((value) => value.trim().toLowerCase()).filter(Boolean);
  const valid: string[] = []; const invalid: string[] = [...missing]; const seen = new Set<string>(); let duplicates = 0;
  for (const value of values) { if (seen.has(value)) { if (emailPattern.test(value)) duplicates++; continue; } seen.add(value); if (emailPattern.test(value)) valid.push(value); else invalid.push(value); }
  return { valid, invalid, duplicates, malformed: csv.malformed };
}
