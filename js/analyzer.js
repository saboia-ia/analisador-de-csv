import {
  DATE_INTERVAL_MIN_PAIRS,
  DATE_INTERVAL_MIN_RATIO,
  DATE_ORDER_MIN_PAIRS,
  DATE_ORDER_MIN_RATIO,
  MAX_DATE_INTERVAL_CARDS,
  MAX_DATE_ORDER_COLUMNS,
  TYPE_LABELS,
  formatYearMonth,
  integerFmt,
  numberFmt,
  percentFmt,
  state
} from './state.js';
import {
  collapseWhitespace,
  formatPlainNumber,
  inferColumnProfile,
  parseDateValue,
  parseNumberValue,
  toIsoDateTime
} from './parser.js';

export function analyzeAllColumns(generateSuggestionsFn) {
  state.columns = state.headers.map((name, colIndex) => {
    const values = state.rows.map((row) => row.cells[colIndex]);
    const inferred = inferColumnProfile(values);
    const manualType = state.manualTypes[colIndex];
    const activeType = manualType || inferred.type;

    return buildColumnStats({
      index: colIndex,
      name,
      values,
      detectedType: inferred.type,
      type: activeType,
      isManual: Boolean(manualType),
      numberLocale: inferred.numberLocale,
      dateOrder: inferred.dateOrder
    });
  });

  state.alerts = buildQualityAlerts();
  state.dateIntervals = computeDateIntervals();
  state.insights = buildRuleBasedInsights();
  state.suggestions = typeof generateSuggestionsFn === 'function' ? generateSuggestionsFn() : [];
  state.activeSuggestionIndex = 0;
}

export function buildColumnStats(config) {
  const { index, name, values, detectedType, type, isManual, numberLocale, dateOrder } = config;
  const total = values.length;
  const nonEmpty = values.filter((v) => v !== '');
  const empty = total - nonEmpty.length;
  const emptyPct = total > 0 ? (empty / total) * 100 : 0;

  const freqMap = new Map();
  for (const val of nonEmpty) {
    freqMap.set(val, (freqMap.get(val) || 0) + 1);
  }
  const uniqueCount = freqMap.size;
  const uniquePct = nonEmpty.length > 0 ? (uniqueCount / nonEmpty.length) * 100 : 0;

  const base = {
    index,
    name,
    detectedType,
    type,
    isManual,
    numberLocale,
    dateOrder,
    total,
    filled: nonEmpty.length,
    empty,
    emptyPct,
    uniqueCount,
    uniquePct,
    invalidCount: 0,
    invalidSamples: [],
    mixedFormatNote: '',
    stats: {}
  };

  if (type === 'numero') {
    const parsedNums = [];
    const formatsFound = new Set();

    for (const raw of nonEmpty) {
      const parsed = parseNumberValue(raw, numberLocale);
      if (parsed === null) {
        base.invalidCount += 1;
        if (base.invalidSamples.length < 3) base.invalidSamples.push(raw);
      } else {
        parsedNums.push(parsed.value);
        if (parsed.format !== 'plain') formatsFound.add(parsed.format);
      }
    }

    if (formatsFound.has('br') && formatsFound.has('intl')) {
      base.mixedFormatNote = 'Mistura de padrão brasileiro (1.234,56) e internacional (1,234.56)';
    }

    base.stats = computeNumericStats(parsedNums);
  } else if (type === 'data') {
    const parsedDates = [];
    const formatsFound = new Set();

    for (const raw of nonEmpty) {
      const parsed = parseDateValue(raw, dateOrder);
      if (parsed === null) {
        base.invalidCount += 1;
        if (base.invalidSamples.length < 3) base.invalidSamples.push(raw);
      } else {
        parsedDates.push(parsed);
        formatsFound.add(parsed.format);
      }
    }

    if (formatsFound.size > 1) {
      const labels = Array.from(formatsFound).map((f) =>
        (f === 'iso' ? 'ISO (AAAA-MM-DD)' : f === 'dmy' ? 'BR (DD/MM/AAAA)' : 'US (MM/DD/AAAA)')
      );
      base.mixedFormatNote = `Mistura de formatos de data: ${labels.join(' e ')}`;
    }

    base.stats = computeDateStats(parsedDates);
  } else if (type === 'identificador') {
    let repeatedValues = 0;
    for (const count of freqMap.values()) {
      if (count > 1) repeatedValues += 1;
    }

    base.stats = {
      repeatedValues,
      firstValue: nonEmpty[0] || '—',
      lastValue: nonEmpty[nonEmpty.length - 1] || '—'
    };
  } else {
    base.stats = computeTextStats(nonEmpty, freqMap);
  }

  return base;
}

export function computeNumericStats(values) {
  if (values.length === 0) {
    return { validCount: 0, outliers: [] };
  }

  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sum / count;
  const variance = sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / count;
  const stdDev = Math.sqrt(variance);

  const min = sorted[0];
  const max = sorted[count - 1];
  const q1 = calculateQuantile(sorted, 0.25);
  const median = calculateQuantile(sorted, 0.5);
  const q3 = calculateQuantile(sorted, 0.75);
  const iqr = q3 - q1;

  const lowerFence = q1 - 1.5 * iqr;
  const upperFence = q3 + 1.5 * iqr;

  const outliers = count >= 4 && iqr > 0
    ? sorted
        .filter((v) => v < lowerFence || v > upperFence)
        .sort((a, b) => {
          const distA = a > upperFence ? a - upperFence : lowerFence - a;
          const distB = b > upperFence ? b - upperFence : lowerFence - b;
          return distB - distA;
        })
    : [];

  return {
    validCount: count,
    min,
    max,
    sum,
    mean,
    median,
    stdDev,
    q1,
    q3,
    iqr,
    lowerFence,
    upperFence,
    outliers
  };
}

export function calculateQuantile(sorted, p) {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function computeDateStats(parsedDates) {
  if (parsedDates.length === 0) {
    return { validCount: 0 };
  }

  const sorted = [...parsedDates].sort((a, b) => a.timestamp - b.timestamp);
  const minDate = sorted[0].date;
  const maxDate = sorted[sorted.length - 1].date;
  const spanDays = Math.round((maxDate.getTime() - minDate.getTime()) / 86400000);

  const monthCounts = new Map();
  const uniqueDays = new Set();

  for (const item of sorted) {
    const ym = `${item.date.getUTCFullYear()}-${String(item.date.getUTCMonth() + 1).padStart(2, '0')}`;
    monthCounts.set(ym, (monthCounts.get(ym) || 0) + 1);
    uniqueDays.add(item.timestamp);
  }

  let topMonthKey = '';
  let topMonthCount = 0;
  for (const [ym, count] of monthCounts.entries()) {
    if (count > topMonthCount) {
      topMonthCount = count;
      topMonthKey = ym;
    }
  }

  return {
    validCount: sorted.length,
    minDate,
    maxDate,
    spanDays,
    uniqueDays: uniqueDays.size,
    topMonth: topMonthKey ? `${formatYearMonth(topMonthKey)} (${integerFmt.format(topMonthCount)})` : '—'
  };
}

export function computeTextStats(nonEmpty, freqMap) {
  if (nonEmpty.length === 0) {
    return { topValues: [], avgLength: 0, maxLength: 0 };
  }

  const entries = Array.from(freqMap.entries()).sort((a, b) => b[1] - a[1]);
  const totalLen = nonEmpty.reduce((acc, v) => acc + v.length, 0);
  const maxLength = nonEmpty.reduce((max, v) => Math.max(max, v.length), 0);

  const topValues = entries.slice(0, 3).map(([label, count]) => ({
    label,
    count,
    pct: (count / nonEmpty.length) * 100
  }));

  return {
    mostFrequent: entries[0],
    leastFrequent: entries[entries.length - 1],
    avgLength: totalLen / nonEmpty.length,
    maxLength,
    topValues
  };
}

export function buildQualityAlerts() {
  const alerts = [];

  // 1. Células vazias
  const colsWithEmpty = state.columns.filter((col) => col.empty > 0);
  const totalEmpty = colsWithEmpty.reduce((acc, col) => acc + col.empty, 0);
  if (totalEmpty > 0) {
    const totalCells = state.rows.length * state.headers.length;
    const pct = totalCells > 0 ? (totalEmpty / totalCells) * 100 : 0;
    alerts.push({
      severity: pct >= 10 ? 'danger' : 'warn',
      title: 'Células vazias detectadas',
      tag: `${integerFmt.format(totalEmpty)} vazio(s)`,
      description: `${percentFmt.format(pct)}% das células estão em branco em ${colsWithEmpty.length} coluna(s).`,
      details: colsWithEmpty.map((c) => `"${c.name}": ${integerFmt.format(c.empty)} vazio(s) (${percentFmt.format(c.emptyPct)}%)`),
      actionLabel: 'Ver vazios na tabela',
      tableFilter: 'empty'
    });
  }

  // 2. Linhas duplicadas
  const duplicateLines = state.rows.filter((r) => r.isDuplicate).map((r) => r.lineNumber);
  if (duplicateLines.length > 0) {
    const preview = duplicateLines.slice(0, 8).join(', ');
    const more = duplicateLines.length > 8 ? ` e mais ${duplicateLines.length - 8}` : '';
    alerts.push({
      severity: 'warn',
      title: 'Linhas duplicadas exatas',
      tag: `${integerFmt.format(duplicateLines.length)} duplicada(s)`,
      description: 'Registros idênticos podem distorcer somas, médias e contagens. Eles podem ser removidos abaixo ao gerar a planilha pronta.',
      details: [`Linhas do CSV: ${preview}${more}`],
      actionLabel: 'Ver duplicadas na tabela',
      tableFilter: 'duplicates'
    });
  }

  // 3. Valores atípicos (IQR)
  const outlierDetails = [];
  let totalOutliers = 0;
  for (const col of state.columns) {
    if (col.type !== 'numero' || !col.stats.outliers || col.stats.outliers.length === 0) continue;
    totalOutliers += col.stats.outliers.length;
    const samples = col.stats.outliers.slice(0, 4).map((v) => numberFmt.format(v)).join(', ');
    outlierDetails.push(
      `"${col.name}": ${integerFmt.format(col.stats.outliers.length)} atípico(s) fora de [${numberFmt.format(col.stats.lowerFence)} ; ${numberFmt.format(col.stats.upperFence)}] — ex.: ${samples}`
    );
  }

  if (totalOutliers > 0) {
    alerts.push({
      severity: 'info',
      title: 'Valores atípicos (método IQR)',
      tag: `${integerFmt.format(totalOutliers)} outlier(s)`,
      description: 'Valores muito abaixo de Q1 - 1,5×IQR ou acima de Q3 + 1,5×IQR (exemplos mais distantes dos limites primeiro). Grupos diferentes misturados na mesma tabela (como produtos ou categorias distintas) podem gerar falsos alertas.',
      details: outlierDetails
    });
  }

  // 4. Formatos misturados / valores incompatíveis com o tipo
  const mixedDetails = [];
  for (const col of state.columns) {
    if (col.invalidCount > 0) {
      const sampleText = col.invalidSamples.map((s) => `"${s}"`).join(', ');
      mixedDetails.push(
        `"${col.name}" (${TYPE_LABELS[col.type]}): ${integerFmt.format(col.invalidCount)} valor(es) fora do padrão — ex.: ${sampleText}`
      );
    }
    if (col.mixedFormatNote) {
      mixedDetails.push(`"${col.name}": ${col.mixedFormatNote}`);
    }
  }

  if (mixedDetails.length > 0) {
    alerts.push({
      severity: 'warn',
      title: 'Formatos misturados ou valores inválidos',
      tag: `${mixedDetails.length} ocorrência(s)`,
      description: 'Foram encontrados padrões diferentes na mesma coluna ou valores que não correspondem ao tipo selecionado.',
      details: mixedDetails,
      actionLabel: 'Ver colunas e tipos',
      sectionId: 'secao-colunas'
    });
  }

  // 5. Linhas com colunas a mais ou a menos
  const malformedTotal = state.extraColumnLines.length + state.missingColumnLines.length;
  if (malformedTotal > 0) {
    const details = [];
    if (state.extraColumnLines.length > 0) {
      const sample = state.extraColumnLines.slice(0, 8).join(', ');
      const suffix = state.extraColumnLines.length > 8 ? ` (+${state.extraColumnLines.length - 8})` : '';
      details.push(`${integerFmt.format(state.extraColumnLines.length)} linha(s) com colunas a mais: linhas ${sample}${suffix}`);
    }
    if (state.missingColumnLines.length > 0) {
      const sample = state.missingColumnLines.slice(0, 8).join(', ');
      const suffix = state.missingColumnLines.length > 8 ? ` (+${state.missingColumnLines.length - 8})` : '';
      details.push(`${integerFmt.format(state.missingColumnLines.length)} linha(s) com colunas a menos: linhas ${sample}${suffix}`);
    }

    alerts.push({
      severity: 'danger',
      title: 'Linhas com colunas a mais ou a menos',
      tag: `${integerFmt.format(malformedTotal)} linha(s)`,
      description: `O cabeçalho define ${state.headers.length} coluna(s), mas algumas linhas têm quantidade diferente. Confira também se o separador está correto.`,
      details,
      actionLabel: 'Ver linhas na tabela',
      tableFilter: 'malformed'
    });
  }

  // 6. Datas fora de ordem
  state.dateOrderIssues = detectDateOrderIssues();
  if (state.dateOrderIssues.length > 0) {
    const totalViolations = state.dateOrderIssues.reduce((acc, issue) => acc + issue.count, 0);
    alerts.push({
      severity: 'warn',
      title: 'Datas fora de ordem',
      tag: `${integerFmt.format(totalViolations)} ocorrência(s)`,
      description: 'Em colunas de data que quase sempre seguem uma ordem (ex.: compra antes da entrega), algumas linhas fogem do padrão. Podem ser erros de digitação ou casos reais; o app apenas sinaliza e não corrige.',
      details: state.dateOrderIssues.map((issue) => {
        const lines = issue.lines.join(', ');
        return `"${issue.later}" anterior a "${issue.earlier}": ${integerFmt.format(issue.count)} linha(s) de ${integerFmt.format(issue.total)} — ex.: linhas ${lines}`;
      })
    });
  }

  return alerts;
}

function buildDateSeries(dateCols, rows) {
  return dateCols.map((col) => {
    const timestamps = new Float64Array(rows.length);
    for (let i = 0; i < rows.length; i += 1) {
      const raw = rows[i].cells[col.index];
      const parsed = raw ? parseDateValue(raw, col.dateOrder) : null;
      timestamps[i] = parsed ? parsed.timestamp : NaN;
    }
    return timestamps;
  });
}

export function detectDateOrderIssues() {
  const dateCols = state.columns
    .filter((c) => c.type === 'data' && c.stats.validCount > 0)
    .slice(0, MAX_DATE_ORDER_COLUMNS);
  if (dateCols.length < 2) return [];

  const series = buildDateSeries(dateCols, state.rows);
  const issues = [];

  for (let i = 0; i < dateCols.length; i += 1) {
    for (let j = i + 1; j < dateCols.length; j += 1) {
      const issue = comparePairOrder(series[i], series[j]);
      if (issue) {
        issues.push({ earlier: dateCols[i].name, later: dateCols[j].name, ...issue });
      }
    }
  }
  return issues;
}

function comparePairOrder(earlierSeries, laterSeries) {
  let ok = 0;
  let bad = 0;
  const lines = [];

  for (let r = 0; r < earlierSeries.length; r += 1) {
    const a = earlierSeries[r];
    const b = laterSeries[r];
    if (Number.isNaN(a) || Number.isNaN(b)) continue;
    if (a <= b) {
      ok += 1;
    } else {
      bad += 1;
      if (lines.length < 5) lines.push(state.rows[r].lineNumber);
    }
  }

  const total = ok + bad;
  if (bad === 0 || total < DATE_ORDER_MIN_PAIRS || ok / total < DATE_ORDER_MIN_RATIO) return null;
  return { count: bad, total, lines };
}

export function computeDateIntervals() {
  const dateCols = state.columns
    .filter((c) => c.type === 'data' && c.stats.validCount > 0)
    .slice(0, MAX_DATE_ORDER_COLUMNS);
  if (dateCols.length < 2) return [];

  const uniqueRows = state.rows.filter((r) => !r.isDuplicate);
  if (uniqueRows.length < DATE_INTERVAL_MIN_PAIRS) return [];

  const series = buildDateSeries(dateCols, uniqueRows);
  const intervals = [];

  for (let i = 0; i < dateCols.length; i += 1) {
    for (let j = i + 1; j < dateCols.length; j += 1) {
      const result = evaluateDateIntervalPair(dateCols[i].name, dateCols[j].name, series[i], series[j]);
      if (result) intervals.push(result);
    }
  }

  // Prioriza etapas consecutivas e o ciclo total (primeiro -> último)
  intervals.sort((a, b) => b.validPairs - a.validPairs || b.meanDays - a.meanDays);
  return intervals.slice(0, MAX_DATE_INTERVAL_CARDS);
}

function evaluateDateIntervalPair(colA, colB, seriesA, seriesB) {
  let forwardOk = 0;
  let reverseOk = 0;

  for (let r = 0; r < seriesA.length; r += 1) {
    const a = seriesA[r];
    const b = seriesB[r];
    if (Number.isNaN(a) || Number.isNaN(b)) continue;
    if (b >= a) forwardOk += 1;
    if (a >= b) reverseOk += 1;
  }

  let totalBoth = 0;
  for (let r = 0; r < seriesA.length; r += 1) {
    if (!Number.isNaN(seriesA[r]) && !Number.isNaN(seriesB[r])) totalBoth += 1;
  }
  if (totalBoth < DATE_INTERVAL_MIN_PAIRS) return null;

  const isForward = forwardOk >= reverseOk;
  const ratio = (isForward ? forwardOk : reverseOk) / totalBoth;
  if (ratio < DATE_INTERVAL_MIN_RATIO) return null;

  const earlierName = isForward ? colA : colB;
  const laterName = isForward ? colB : colA;
  const earlierSeries = isForward ? seriesA : seriesB;
  const laterSeries = isForward ? seriesB : seriesA;

  const diffs = [];
  let sum = 0;
  let negativeCount = 0;

  for (let r = 0; r < earlierSeries.length; r += 1) {
    const a = earlierSeries[r];
    const b = laterSeries[r];
    if (Number.isNaN(a) || Number.isNaN(b)) continue;
    const days = (b - a) / 86400000;
    if (days < 0) {
      negativeCount += 1;
      continue;
    }
    diffs.push(days);
    sum += days;
  }

  if (diffs.length < DATE_INTERVAL_MIN_PAIRS) return null;

  diffs.sort((a, b) => a - b);
  const meanDays = sum / diffs.length;
  const medianDays = calculateQuantile(diffs, 0.5);
  const minDays = diffs[0];
  const maxDays = diffs[diffs.length - 1];

  // Omite pares com intervalo quase sempre zero (colunas idênticas)
  if (maxDays === 0) return null;

  return {
    earlier: earlierName,
    later: laterName,
    validPairs: diffs.length,
    negativeCount,
    meanDays,
    medianDays,
    minDays,
    maxDays
  };
}

export function buildRuleBasedInsights() {
  const uniqueRows = state.rows.filter((r) => !r.isDuplicate);
  if (uniqueRows.length === 0) return [];

  const nonIdColumns = state.columns.filter((c) => c.type !== 'identificador');
  const sentences = [];
  let usedCategoryIndex = null;

  const numericCols = nonIdColumns.filter((c) => c.type === 'numero');
  const numericSummary = pickBestNumericInsight(numericCols, nonIdColumns, uniqueRows);
  if (numericSummary) {
    sentences.push(numericSummary.text);
    usedCategoryIndex = numericSummary.usedCategoryIndex;
  }

  const textCols = nonIdColumns.filter((c) => c.type === 'texto');
  const categorySentence = pickBestCategoryInsight(textCols, uniqueRows, usedCategoryIndex);
  if (categorySentence) {
    sentences.push(categorySentence);
  }

  const emptySentence = buildEmptyCellsInsight();
  if (emptySentence) {
    sentences.push(emptySentence);
  }

  const dupSentence = buildDuplicatesInsight();
  if (dupSentence) {
    sentences.push(dupSentence);
  }

  return sentences.slice(0, 4);
}

function pickBestNumericInsight(numericCols, nonIdColumns, uniqueRows) {
  for (const numCol of numericCols) {
    const validPairs = [];
    for (const row of uniqueRows) {
      const parsed = parseNumberValue(row.cells[numCol.index], numCol.numberLocale);
      if (parsed !== null) {
        validPairs.push({ value: parsed.value, row });
      }
    }
    if (validPairs.length < 2) continue;

    let maxVal = -Infinity;
    let minVal = Infinity;
    let sum = 0;
    for (const item of validPairs) {
      if (item.value > maxVal) maxVal = item.value;
      if (item.value < minVal) minVal = item.value;
      sum += item.value;
    }
    const mean = sum / validPairs.length;

    let leaderPart = '';
    let usedCategoryIndex = null;
    const catCols = nonIdColumns
      .filter((c) => c.type === 'texto' && c.uniqueCount >= 2 && c.uniqueCount <= 30)
      .sort((a, b) => a.uniqueCount - b.uniqueCount);

    for (const catCol of catCols) {
      const totalsByCat = new Map();
      let positiveTotal = 0;
      for (const item of validPairs) {
        const catVal = item.row.cells[catCol.index];
        if (!catVal) continue;
        totalsByCat.set(catVal, (totalsByCat.get(catVal) || 0) + item.value);
        if (item.value > 0) positiveTotal += item.value;
      }

      if (totalsByCat.size >= 2 && totalsByCat.size <= 30) {
        const sortedCats = Array.from(totalsByCat.entries()).sort((a, b) => b[1] - a[1]);
        const [topCat, topSum] = sortedCats[0];
        const shareText = positiveTotal > 0 && topSum > 0
          ? `, ${percentFmt.format((topSum / positiveTotal) * 100)}% do total com "${catCol.name}" preenchida`
          : '';
        leaderPart = `, com "${topCat}" liderando a soma em "${catCol.name}" (${numberFmt.format(topSum)}${shareText})`;
        usedCategoryIndex = catCol.index;
        break;
      }
    }

    const text = maxVal === minVal
      ? `Na coluna "${numCol.name}", todos os ${integerFmt.format(validPairs.length)} registros únicos válidos têm valor ${numberFmt.format(maxVal)}.`
      : `Na coluna "${numCol.name}", o maior valor chega a ${numberFmt.format(maxVal)} (média de ${numberFmt.format(mean)})${leaderPart}.`;

    return { text, usedCategoryIndex };
  }

  return null;
}

function pickBestCategoryInsight(textCols, uniqueRows, avoidColIndex) {
  const candidates = [];

  for (const col of textCols) {
    const freq = new Map();
    let filled = 0;
    for (const row of uniqueRows) {
      const val = row.cells[col.index];
      if (!val) continue;
      filled += 1;
      freq.set(val, (freq.get(val) || 0) + 1);
    }

    if (filled < 2 || freq.size < 2 || freq.size > 40) continue;

    const sorted = Array.from(freq.entries()).sort((a, b) => b[1] - a[1]);
    const [topLabel, topCount] = sorted[0];
    if (topCount < 2) continue;

    candidates.push({
      col,
      topLabel,
      topCount,
      filled,
      pct: (topCount / filled) * 100
    });
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const aAvoid = a.col.index === avoidColIndex ? 1 : 0;
    const bAvoid = b.col.index === avoidColIndex ? 1 : 0;
    if (aAvoid !== bAvoid) return aAvoid - bAvoid;
    return b.pct - a.pct;
  });

  const best = candidates[0];
  return `Em "${best.col.name}", a categoria mais frequente é "${best.topLabel}", presente em ${integerFmt.format(best.topCount)} de ${integerFmt.format(best.filled)} registros preenchidos (${percentFmt.format(best.pct)}%).`;
}

function buildEmptyCellsInsight() {
  const totalCells = state.rows.length * state.headers.length;
  if (totalCells === 0) return null;

  const perCol = state.columns
    .filter((col) => col.empty > 0)
    .map((col) => ({ name: col.name, count: col.empty }));
  const totalEmpty = perCol.reduce((acc, col) => acc + col.count, 0);

  if (totalEmpty === 0) {
    return 'Não há células vazias no arquivo (100% preenchido).';
  }

  perCol.sort((a, b) => b.count - a.count);
  const topColsText = perCol
    .slice(0, 2)
    .map((c) => `"${c.name}" (${integerFmt.format(c.count)})`)
    .join(' e ');
  const pct = (totalEmpty / totalCells) * 100;
  const emptyLabel = totalEmpty === 1 ? 'Foi encontrada 1 célula vazia' : `Foram encontradas ${integerFmt.format(totalEmpty)} células vazias`;

  return `${emptyLabel} (${percentFmt.format(pct)}% do total), concentradas em ${topColsText}.`;
}

function buildDuplicatesInsight() {
  if (state.rows.length < 2) return null;

  const dupCount = state.rows.filter((r) => r.isDuplicate).length;
  if (dupCount === 0) {
    return `Nenhuma linha duplicada exata foi encontrada entre os ${integerFmt.format(state.rows.length)} registros do arquivo.`;
  }

  const pct = (dupCount / state.rows.length) * 100;
  const dupLabel = dupCount === 1 ? '1 linha duplicada exata' : `${integerFmt.format(dupCount)} linhas duplicadas exatas`;
  const verbLabel = dupCount === 1 ? 'desconsiderada' : 'desconsideradas';
  return `O arquivo contém ${dupLabel} (${percentFmt.format(pct)}% do total), ${verbLabel} nos cálculos deste resumo.`;
}

export function hasQuickAutoFixAvailable(dupCount) {
  if (dupCount > 0) return true;

  for (const col of state.columns) {
    if (col.type === 'data' && col.stats.validCount > 0) {
      for (const row of state.rows) {
        const raw = row.cells[col.index];
        if (!raw) continue;
        const iso = toIsoDateTime(raw, col.dateOrder);
        if (iso !== null && iso !== raw) return true;
        break;
      }
    }
    if (col.type === 'numero' && col.stats.validCount > 0) {
      for (const row of state.rows) {
        const raw = row.cells[col.index];
        if (!raw) continue;
        const parsed = parseNumberValue(raw, col.numberLocale);
        if (parsed !== null && formatPlainNumber(parsed.value) !== raw) return true;
        break;
      }
    }
    if (col.type === 'texto') {
      const seenByLower = new Map();
      for (const row of state.rows) {
        const raw = row.cells[col.index];
        if (!raw) continue;
        if (collapseWhitespace(raw) !== raw) return true;
        const lower = raw.toLowerCase();
        const prev = seenByLower.get(lower);
        if (prev !== undefined && prev !== raw) return true;
        seenByLower.set(lower, raw);
      }
    }
  }

  return false;
}

export function evaluateReadiness() {
  let hasCritical = false;
  let hasReview = false;

  const totalCells = state.rows.length * state.headers.length;
  const dupCount = state.rows.filter((r) => r.isDuplicate).length;
  const malformedTotal = state.extraColumnLines.length + state.missingColumnLines.length;

  if (malformedTotal > 0) hasCritical = true;

  const colsWithInvalid = state.columns.filter((c) => c.invalidCount > 0);
  if (colsWithInvalid.length > 0) {
    const highInvalid = colsWithInvalid.some((c) => c.filled > 0 && c.invalidCount / c.filled >= 0.05);
    if (highInvalid) hasCritical = true;
    else hasReview = true;
  }

  if (state.dateOrderIssues.length > 0) hasReview = true;

  const totalEmpty = state.columns.reduce((acc, c) => acc + c.empty, 0);
  if (totalEmpty > 0) {
    const emptyPct = totalCells > 0 ? (totalEmpty / totalCells) * 100 : 0;
    if (emptyPct >= 10) hasCritical = true;
    else hasReview = true;
  }

  const hasOutliers = state.columns.some(
    (c) => c.type === 'numero' && c.stats.outliers && c.stats.outliers.length > 0
  );
  if (hasOutliers) hasReview = true;

  if (hasCritical) {
    return {
      status: 'critical',
      badge: 'Requer análise antes',
      title: 'Faça uma análise antes de preparar e usar esta planilha',
      description: 'Há problemas críticos de estrutura, vazios elevados ou valores inválidos que podem distorcer os resultados se não forem revisados primeiro.'
    };
  }

  if (hasReview) {
    return {
      status: 'review',
      badge: 'Revisar pontos específicos',
      title: 'Pode padronizar a cópia, mas analise os pontos abaixo antes de concluir',
      description: 'A estrutura está íntegra e o app pode aplicar os ajustes seguros, porém existem pontos que dependem da sua decisão de negócio.'
    };
  }

  if (hasQuickAutoFixAvailable(dupCount)) {
    return {
      status: 'auto',
      badge: 'Pode preparar agora',
      title: 'Planilha pode ser preparada automaticamente em 1 clique',
      description: 'Não há bloqueios manuais. Basta clicar em "Baixar planilha pronta (CSV)" para aplicar a padronização segura.'
    };
  }

  return {
    status: 'ready',
    badge: 'Pronta para análise',
    title: 'Planilha pronta para análise',
    description: 'Nenhum problema de qualidade ou ajuste pendente foi encontrado. Você já pode analisar os dados e gráficos diretamente.'
  };
}
