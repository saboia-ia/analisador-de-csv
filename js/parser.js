import { SUPPORTED_DELIMITERS } from './state.js';

export function looksLikeBinary(buffer) {
  const sample = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 4096));
  let nullBytes = 0;
  for (let i = 0; i < sample.length; i += 1) {
    if (sample[i] === 0) nullBytes += 1;
  }
  return nullBytes > 2;
}

export function detectEncoding(buffer) {
  const bytes = new Uint8Array(buffer);

  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    return 'utf-8';
  }

  try {
    new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return 'utf-8';
  } catch {
    return 'iso-8859-1';
  }
}

export function decodeBuffer(buffer, encoding) {
  const decoder = new TextDecoder(encoding, { fatal: false });
  let text = decoder.decode(buffer);
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  return text;
}

export function detectDelimiter(text) {
  const sampleLines = text
    .split(/\r\n|\n|\r/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(0, 30);

  if (sampleLines.length === 0) return ',';

  let bestDelimiter = ',';
  let bestScore = -1;

  for (const candidate of SUPPORTED_DELIMITERS) {
    const counts = sampleLines.map((line) => countDelimiterOutsideQuotes(line, candidate));
    const nonZeroCounts = counts.filter((count) => count > 0);

    if (nonZeroCounts.length === 0) continue;

    const modeInfo = findMode(nonZeroCounts);
    const consistency = counts.filter((c) => c === modeInfo.value).length / counts.length;
    const headerBonus = counts[0] === modeInfo.value ? 1.25 : 0.85;
    const score = consistency * headerBonus * Math.log2(modeInfo.value + 2);

    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = candidate;
    }
  }

  return bestDelimiter;
}

export function countDelimiterOutsideQuotes(line, delimiter) {
  let count = 0;
  let insideQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (insideQuotes && line[i + 1] === '"') {
        i += 1;
      } else {
        insideQuotes = !insideQuotes;
      }
    } else if (!insideQuotes && char === delimiter) {
      count += 1;
    }
  }

  return count;
}

export function findMode(values) {
  const freq = new Map();
  let bestVal = values[0];
  let bestCount = 0;

  for (const val of values) {
    const next = (freq.get(val) || 0) + 1;
    freq.set(val, next);
    if (next > bestCount) {
      bestCount = next;
      bestVal = val;
    }
  }

  return { value: bestVal, count: bestCount };
}

export function normalizeHeaders(rawHeaders) {
  const seen = new Map();
  return rawHeaders.map((header, idx) => {
    const base = String(header ?? '').trim() || `Coluna ${idx + 1}`;
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base} (${count + 1})`;
  });
}

export function inferColumnProfile(values) {
  const nonEmpty = values.filter((v) => v !== '');
  if (nonEmpty.length === 0) {
    return { type: 'texto', numberLocale: 'br', dateOrder: 'dmy' };
  }

  const dateInfo = evaluateDateColumn(nonEmpty);
  if (dateInfo.matchRatio >= 0.8) {
    return { type: 'data', numberLocale: 'br', dateOrder: dateInfo.preferredOrder };
  }

  const numberLocale = detectNumberLocale(nonEmpty);
  const numericMatches = nonEmpty.map((v) => parseNumberValue(v, numberLocale));
  const validNumericCount = numericMatches.filter((m) => m !== null).length;
  const numericRatio = validNumericCount / nonEmpty.length;

  if (looksLikeIdentifier(nonEmpty, numericMatches, numericRatio)) {
    return { type: 'identificador', numberLocale, dateOrder: 'dmy' };
  }

  if (numericRatio >= 0.8) {
    return { type: 'numero', numberLocale, dateOrder: 'dmy' };
  }

  return { type: 'texto', numberLocale, dateOrder: 'dmy' };
}

export function detectNumberLocale(nonEmpty) {
  let brVotes = 0;
  let intlVotes = 0;

  for (const raw of nonEmpty) {
    const cleaned = stripNumberDecorators(raw);
    if (!cleaned) continue;

    if (/^\d{1,3}(\.\d{3})+,\d+$/.test(cleaned) || /^\d+,\d{1,2}$/.test(cleaned)) {
      brVotes += 1;
    } else if (/^\d{1,3}(,\d{3})+\.\d+$/.test(cleaned) || /^\d+\.\d{1,2}$/.test(cleaned)) {
      intlVotes += 1;
    } else if (/^\d+,\d+$/.test(cleaned) && !/^\d{1,3},\d{3}$/.test(cleaned)) {
      brVotes += 1;
    } else if (/^\d+\.\d+$/.test(cleaned) && !/^\d{1,3}\.\d{3}$/.test(cleaned)) {
      intlVotes += 1;
    }
  }

  return intlVotes > brVotes ? 'intl' : 'br';
}

export function stripNumberDecorators(raw) {
  let cleaned = String(raw).trim();
  if (!cleaned) return '';

  let isNegative = false;
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    isNegative = true;
    cleaned = cleaned.slice(1, -1).trim();
  }

  cleaned = cleaned.replace(/^(R\$|US\$|\$|€|£)\s*/i, '').replace(/\s*%$/, '').trim();

  if (cleaned.startsWith('-')) {
    isNegative = !isNegative;
    cleaned = cleaned.slice(1).trim();
  } else if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1).trim();
  }

  if (!cleaned) return '';
  return isNegative ? `-${cleaned}` : cleaned;
}

export function parseNumberValue(raw, localeHint = 'br') {
  const decorated = stripNumberDecorators(raw);
  if (!decorated) return null;

  const isNegative = decorated.startsWith('-');
  const body = isNegative ? decorated.slice(1) : decorated;

  if (!/^[0-9.,]+$/.test(body)) return null;

  const hasDot = body.includes('.');
  const hasComma = body.includes(',');

  let normalized = null;
  let format = 'plain';

  if (hasDot && hasComma) {
    const lastDot = body.lastIndexOf('.');
    const lastComma = body.lastIndexOf(',');
    if (lastComma > lastDot && /^\d{1,3}(\.\d{3})+,\d+$/.test(body)) {
      normalized = body.replace(/\./g, '').replace(',', '.');
      format = 'br';
    } else if (lastDot > lastComma && /^\d{1,3}(,\d{3})+\.\d+$/.test(body)) {
      normalized = body.replace(/,/g, '');
      format = 'intl';
    } else {
      return null;
    }
  } else if (hasComma) {
    if (/^\d{1,3}(,\d{3})+$/.test(body) && localeHint === 'intl') {
      normalized = body.replace(/,/g, '');
      format = 'intl';
    } else if (/^\d+,\d+$/.test(body)) {
      normalized = body.replace(',', '.');
      format = 'br';
    } else {
      return null;
    }
  } else if (hasDot) {
    if (/^\d{1,3}(\.\d{3})+$/.test(body) && (body.split('.').length > 2 || localeHint === 'br')) {
      normalized = body.replace(/\./g, '');
      format = 'br';
    } else if (/^\d+\.\d+$/.test(body)) {
      normalized = body;
      format = 'intl';
    } else {
      return null;
    }
  } else if (/^\d+$/.test(body)) {
    normalized = body;
    format = 'plain';
  } else {
    return null;
  }

  const num = Number(isNegative ? `-${normalized}` : normalized);
  if (!Number.isFinite(num)) return null;

  return {
    value: num,
    format,
    hasDecimal: normalized.includes('.'),
    hasCurrency: /(R\$|US\$|\$|€|£|%)/i.test(raw),
    hasLeadingZero: /^0\d+/.test(body)
  };
}

export function evaluateDateColumn(nonEmpty) {
  let dmyOnly = 0;
  let mdyOnly = 0;

  for (const raw of nonEmpty) {
    const match = raw.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\s+\d{1,2}:\d{2}(?::\d{2})?)?$/);
    if (!match) continue;
    const first = Number(match[1]);
    const second = Number(match[2]);
    if (first > 12 && second <= 12) dmyOnly += 1;
    else if (second > 12 && first <= 12) mdyOnly += 1;
  }

  const preferredOrder = mdyOnly > dmyOnly ? 'mdy' : 'dmy';
  let validCount = 0;

  for (const raw of nonEmpty) {
    if (parseDateValue(raw, preferredOrder)) validCount += 1;
  }

  return {
    preferredOrder,
    matchRatio: validCount / nonEmpty.length
  };
}

export function parseDateValue(raw, preferredOrder = 'dmy') {
  const value = String(raw).trim();
  if (!value) return null;

  const isoMatch = value.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const date = buildValidUtcDate(year, month, day);
    if (!date) return null;
    return { date, timestamp: date.getTime(), format: 'iso' };
  }

  const slashMatch = value.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (slashMatch) {
    const first = Number(slashMatch[1]);
    const second = Number(slashMatch[2]);
    const year = Number(slashMatch[3]);

    let day;
    let month;
    let format = preferredOrder;

    if (first > 12 && second <= 12) {
      day = first;
      month = second;
      format = 'dmy';
    } else if (second > 12 && first <= 12) {
      month = first;
      day = second;
      format = 'mdy';
    } else if (preferredOrder === 'mdy') {
      month = first;
      day = second;
      format = 'mdy';
    } else {
      day = first;
      month = second;
      format = 'dmy';
    }

    const date = buildValidUtcDate(year, month, day);
    if (!date) return null;
    return { date, timestamp: date.getTime(), format };
  }

  return null;
}

export function buildValidUtcDate(year, month, day) {
  if (year < 1900 || year > 2150 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function looksLikeIdentifier(nonEmpty, numericMatches, numericRatio) {
  const uniqueSet = new Set(nonEmpty);
  const uniqueRatio = uniqueSet.size / nonEmpty.length;
  const highUniqueness = nonEmpty.length >= 10
    ? uniqueRatio >= 0.92
    : uniqueSet.size >= 4 && uniqueRatio >= 0.8;

  if (!highUniqueness) return false;

  if (numericRatio >= 0.95) {
    const valid = numericMatches.filter((m) => m !== null);
    const allPureIntegers = valid.every((m) => !m.hasDecimal && !m.hasCurrency && m.value >= 0);
    if (!allPureIntegers) return false;

    const hasLeadingZeros = valid.some((m) => m.hasLeadingZero);
    if (hasLeadingZeros) return true;

    const uniqueNums = Array.from(new Set(valid.map((m) => m.value))).sort((a, b) => a - b);
    if (uniqueNums.length < 4) return false;
    const span = uniqueNums[uniqueNums.length - 1] - uniqueNums[0];
    const density = uniqueNums.length / (span + 1);
    return density >= 0.5 || uniqueNums[0] >= 1000;
  }

  const codePattern = /^[A-Za-z0-9._:/-]+$/;
  const hasDigit = /\d/;
  const codeLikeCount = nonEmpty.filter((v) => codePattern.test(v) && hasDigit.test(v) && v.length >= 3 && v.length <= 48).length;

  return codeLikeCount / nonEmpty.length >= 0.9;
}

export function collapseWhitespace(value) {
  return value.replace(/\s+/g, ' ').trim();
}

export function formatPlainNumber(value) {
  return String(Number(value.toFixed(6)));
}

export function toIsoDateTime(raw, preferredOrder) {
  const parsed = parseDateValue(raw, preferredOrder);
  if (!parsed) return null;

  const d = parsed.date;
  const pad = (n) => String(n).padStart(2, '0');
  let iso = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

  const time = raw.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (time && Number(time[1]) < 24 && Number(time[2]) < 60) {
    iso += ` ${pad(Number(time[1]))}:${time[2]}`;
    if (time[3] !== undefined && Number(time[3]) < 60) iso += `:${time[3]}`;
  }
  return iso;
}
