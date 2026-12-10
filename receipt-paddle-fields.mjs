function groupReceiptRows(boxes) {
  const rows = [];
  for (const [value, score, x, top, , bottom, clipped] of boxes.sort((a, b) => a[3] - b[3])) {
    const text = value.trim();
    if (!text || score < 0.72) continue;
    const y = (top + bottom) / 2;
    const height = bottom - top;
    const row = rows.find(item => Math.abs(item.y - y) <= Math.max(4, Math.min(item.height, height) * 0.55));
    const part = { text, score, x, clipped };
    if (row) row.parts.push(part);
    else rows.push({ y, height, parts: [part] });
  }
  return rows.sort((a, b) => a.y - b.y).map(row => {
    const parts = row.parts.sort((a, b) => a.x - b.x);
    return { text: parts.map(part => part.text).join(' '), score: Math.min(...parts.map(part => part.score)), parts };
  });
}

function receiptDate(rows, today) {
  const found = new Map();
  const label = /\b(?:datum|date|aankoopdatum|transaction date)\b/i;
  for (const [index, row] of rows.entries()) {
    if (/\b(?:geldig|valid|vervaldatum|expir\w*|best before|retour|tel|telefon|phone)\b/i.test(row.text)) continue;
    const datedLine = label.test(row.text) || /(?:datum|date)\s*:?\s*$/i.test(rows[index - 1]?.text || '');
    const timeOnLine = /\b\d{1,2}\s*:\s*\d{2}\b/.test(row.text);
    const candidates = row.parts.filter(part => !part.clipped);
    if (candidates.length === row.parts.length) candidates.push(row);
    for (const candidate of candidates) {
      if (candidate.score < (datedLine || timeOnLine ? .82 : .90)) continue;
      const { text } = candidate;
      const iso = text.match(/(?<!\d)(20\d{2})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})(?!\d)/);
      const separated = text.match(/(?<!\d)(\d{1,2})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(20\d{2}|\d{2})(?!\d)/);
      const spaced = (datedLine || timeOnLine) && text.match(/(?<!\d)(\d{1,2})\s+(\d{1,2})\s+(20\d{2}|\d{2})(?!\d)/);
      const local = separated || spaced;
      if (!iso && !local) continue;
      const [year, month, day] = iso ? iso.slice(1) : [local[3].padStart(4, '20'), local[2], local[1]];
      const value = [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-');
      const timestamp = Date.parse(value);
      if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== value || value > today) continue;
      const rank = datedLine ? 3 : timeOnLine ? 2 : 1;
      const entry = found.get(value) || { rank: 0, rows: new Set(), stronglyLabeled: false };
      entry.rank = Math.max(entry.rank, rank);
      entry.rows.add(index);
      entry.stronglyLabeled ||= datedLine && candidate.score >= .95;
      found.set(value, entry);
    }
  }
  const candidates = [...found].filter(([, entry]) => entry.rank >= 2 || entry.rows.size >= 2);
  const confirmed = candidates.filter(([, entry]) => entry.rows.size >= 2);
  const best = confirmed.length ? confirmed : candidates;
  if (best.length !== 1) return { value: '', verified: false };
  const [value, entry] = best[0];
  return { value, verified: entry.rows.size >= 2 || entry.stronglyLabeled };
}

export function readPaddleReceipt(boxes, today = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Brussels', year: 'numeric', month: '2-digit', day: '2-digit'
}).format(), footer = []) {
  const rows = groupReceiptRows(boxes);
  const header = rows.slice(0, 11);
  const registry = { '0460370809': 'HEMA', '0437177416': 'Zeeman' };
  let description = '';
  for (const row of header) {
    const vat = row.score >= .85 && row.text.match(/\bBE\s*(0(?:[\s.-]*\d){9})\b/i);
    if (vat && registry[vat[1].replace(/\D/g, '')]) {
      description = registry[vat[1].replace(/\D/g, '')];
      break;
    }
  }
  if (!description) {
    const normalize = value => value.toLocaleUpperCase('nl-BE').replace(/\s+/g, ' ').trim();
    const candidates = header.slice(0, 4).filter(row => row.score >= .90 &&
      /^[\p{L}\s&.'’-]{3,80}$/u.test(row.text) && /\p{L}{3}/u.test(row.text) &&
      !/\b(?:ticket|factuur|receipt|omschrijving|welcome|welkom)\b|(?:straat|steenweg|laan|plein|baan|rue|street)$/iu.test(row.text));
    const matching = candidates.filter(row =>
      /^(?:HEMA|ZEEMAN|DELHAIZE|ALDI|LIDL|COLRUYT|CARREFOUR|THAI WOK)(?:\s|$)/i.test(row.text) ||
      rows.some(other => other !== row && other.score >= .87 && normalize(other.text) === normalize(row.text)));
    const verified = new Map(matching.map(row => [normalize(row.text), row.text]));
    if (verified.size === 1) description = verified.values().next().value;
    if (!verified.size && candidates.length === 1 && candidates[0] === header[0] && candidates[0].score >= .95 &&
        header.slice(1, 4).some(row => /(?:straat|steenweg|laan|plein|baan|rue|street|chaussée).{0,35}\d/i.test(row.text))) {
      description = candidates[0].text;
    }
  }

  const totalLabel = /^(?:totaal(?:bedrag)?|eindtotaal|(?:grand\s+)?total(?:\s+ttc)?|te\s+betalen|amount\s+due|[àa]\s+payer|tl)(?=\s|[:€]|$)/i;
  const cardLabel = /^(?:betaa[l1i]\s*automaat|bancontact|card payment)(?=\s|[:(]|$)/i;
  const totals = new Set();
  const card = new Set();
  for (const [index, row] of rows.entries()) {
    if (row.score < .88) continue;
    const total = totalLabel.test(row.text);
    if ((!total && !cardLabel.test(row.text)) || /\b(?:btw|tva|tax|wisselgeld|cash)\b|[$£]/i.test(row.text)) continue;
    const next = rows[index + 1];
    const money = row.text.match(/\b\d+(?:[. ]\d{3})*[,\.]\s*\d{2}\b/g) ||
      (next?.score >= .9 && /^€?\s*\d+[,.]\s*\d{2}(?:\s*€)?$/.test(next.text) ? next.text.match(/\d+[,.]\s*\d{2}/g) : null);
    if (money?.length !== 1) continue;
    const raw = money[0];
    const separator = Math.max(raw.lastIndexOf(','), raw.lastIndexOf('.'));
    const amount = Number(raw.slice(0, separator).replace(/\D/g, '') + '.' + raw.slice(separator + 1).trim());
    if (amount > 0) (total ? totals : card).add(amount.toFixed(2));
  }
  const [soleTotal] = totals;
  const [soleCard] = card;
  const amount = totals.size === 1 && (!card.size || (card.size === 1 && soleCard === soleTotal))
    ? soleTotal : totals.size === 0 && card.size === 1 ? soleCard : '';

  const fullDate = receiptDate(rows, today);
  const footerRows = groupReceiptRows(footer);
  const footerDate = receiptDate(footerRows, today);
  const date = fullDate.value && footerDate.value && fullDate.value !== footerDate.value
    ? '' : fullDate.value || footerDate.value;
  return { fields: { description, amount, date }, dateVerified: Boolean(date && (fullDate.verified || footerDate.verified)), rows, footerRows };
}
