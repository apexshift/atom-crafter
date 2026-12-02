const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

export const WIRED_RULES = ['max-lines'];

export function filesForRule(entries, rule) {
  const files = [];
  for (const entry of entries) {
    if (entry && entry.rule === rule && typeof entry.file === 'string') files.push(entry.file);
  }
  return files;
}

export function utcToday(now = new Date()) {
  return now.toISOString().slice(0, 10);
}

function isIsoDate(value) {
  const match = typeof value === 'string' ? ISO_DATE.exec(value) : null;
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function label(entry, index) {
  if (entry && typeof entry.file === 'string' && entry.file) {
    const rule = typeof entry.rule === 'string' && entry.rule ? entry.rule : '(no rule)';
    return `${entry.file} ${rule}`;
  }
  return `entry ${index}`;
}

export function checkExemptions(entries, { maxCount, today }) {
  if (!Array.isArray(entries)) {
    return { ok: false, lines: ['exemptions.json must be an array of { file, rule, reason, issue, expiry }.'] };
  }
  if (!Number.isInteger(maxCount) || maxCount < 0) {
    return { ok: false, lines: ['scripts/exemptions-ratchet.baseline.json needs an integer "maxCount" of 0 or more.'] };
  }
  if (!isIsoDate(today)) {
    return { ok: false, lines: [`exemptions ratchet: "${today}" is not a calendar date.`] };
  }

  const lines = [];
  const seen = new Set();
  for (const [index, entry] of entries.entries()) {
    const where = label(entry, index);
    if (!entry || typeof entry !== 'object') {
      lines.push(`exemptions.json: ${where} must be an object with file, rule, reason, issue, and expiry.`);
      continue;
    }
    if (typeof entry.file !== 'string' || entry.file === '' || entry.file.includes('\\') || entry.file.startsWith('/') || entry.file.split('/').includes('..')) {
      lines.push(`exemptions.json: ${where} needs a repo-relative file path.`);
    }
    if (typeof entry.rule !== 'string' || entry.rule === '') {
      lines.push(`exemptions.json: ${where} needs a rule name.`);
    } else if (!WIRED_RULES.includes(entry.rule)) {
      lines.push(
        `exemptions.json: ${where} is not applied by eslint.config.js. Wire "${entry.rule}" there, or delete the entry.`,
      );
    }
    if (typeof entry.reason !== 'string' || entry.reason.trim() === '') {
      lines.push(`exemptions.json: ${where} needs a reason.`);
    }
    if (!Number.isInteger(entry.issue) || entry.issue < 1) {
      lines.push(`exemptions.json: ${where} needs an issue number.`);
    }
    if (!isIsoDate(entry.expiry)) {
      lines.push(`exemptions.json: ${where} needs an expiry of YYYY-MM-DD.`);
    } else if (entry.expiry < today) {
      lines.push(`exemptions.json: ${where} expired on ${entry.expiry}. Split the file and delete the entry.`);
    }
    if (typeof entry.file === 'string' && typeof entry.rule === 'string') {
      const key = `${entry.rule}\0${entry.file}`;
      if (seen.has(key)) lines.push(`exemptions.json: ${where} is listed twice. Keep one entry.`);
      seen.add(key);
    }
  }

  if (entries.length > maxCount) {
    lines.push(
      `exemptions ratchet: ${entries.length} entries, baseline is ${maxCount}. Delete the new entry. Raising "maxCount" in scripts/exemptions-ratchet.baseline.json is a reviewed change.`,
    );
  }

  if (lines.length > 0) return { ok: false, lines };

  if (entries.length < maxCount) {
    return {
      ok: true,
      lines: [
        `exemptions ratchet: ${entries.length} entries, baseline is ${maxCount}. Lower "maxCount" in scripts/exemptions-ratchet.baseline.json to ${entries.length}.`,
      ],
    };
  }
  return { ok: true, lines: [`exemptions ratchet: ${entries.length} entries, matching baseline.`] };
}
