import {
  EMPTY_TEXT_FILL,
  dom,
  getBaseFileName,
  integerFmt,
  showToast,
  state,
  triggerDownload
} from './state.js';
import {
  collapseWhitespace,
  formatPlainNumber,
  parseNumberValue,
  toIsoDateTime
} from './parser.js';
import { evaluateReadiness } from './analyzer.js';

export function renderCleaningSection() {
  const dupCount = state.rows.filter((r) => r.isDuplicate).length;
  const emptyCount = state.columns.reduce((acc, col) => acc + col.empty, 0);

  dom['hint-duplicadas'].textContent = dupCount > 0
    ? `${integerFmt.format(dupCount)} linha(s) duplicada(s) encontrada(s) neste arquivo.`
    : 'Nenhuma duplicada exata encontrada neste arquivo.';
  dom['hint-vazios'].textContent = emptyCount > 0
    ? `${integerFmt.format(emptyCount)} célula(s) vazia(s) neste arquivo.`
    : 'Nenhuma célula vazia neste arquivo.';

  renderReadinessDiagnosis();

  state.lastCleaning = null;
  dom['resumo-limpeza'].hidden = true;
  dom['lista-resumo-limpeza'].textContent = '';
}

export function renderReadinessDiagnosis() {
  const box = dom['diagnostico-prontidao'];
  if (!box) return;

  const diagnosis = evaluateReadiness();
  box.className = `readiness-box readiness-box--${diagnosis.status}`;
  dom['diagnostico-badge'].textContent = diagnosis.badge;
  dom['diagnostico-titulo'].textContent = diagnosis.title;
  dom['diagnostico-desc'].textContent = diagnosis.description;
}

function buildCaseMap(col, options) {
  const variantsByKey = new Map();
  for (const row of state.rows) {
    let value = row.cells[col.index];
    if (value === '') continue;
    if (options.collapseSpaces) value = collapseWhitespace(value);
    const key = value.toLowerCase();
    if (!variantsByKey.has(key)) variantsByKey.set(key, new Map());
    const variants = variantsByKey.get(key);
    variants.set(value, (variants.get(value) || 0) + 1);
  }

  const caseMap = new Map();
  for (const [key, variants] of variantsByKey) {
    if (variants.size < 2) continue;
    let best = null;
    let bestCount = -1;
    for (const [variant, count] of variants) {
      if (count > bestCount) {
        best = variant;
        bestCount = count;
      }
    }
    caseMap.set(key, best);
  }
  return caseMap;
}

function buildColumnCleanPlan(col, options) {
  const plan = { col, caseMap: null, fillValue: null };

  if (col.type === 'texto' && options.unifyCase) {
    const caseMap = buildCaseMap(col, options);
    if (caseMap.size > 0) plan.caseMap = caseMap;
  }

  if (options.emptyMode === 'fill') {
    if (col.type === 'texto') {
      plan.fillValue = EMPTY_TEXT_FILL;
    } else if (col.type === 'numero' && col.stats.validCount > 0) {
      const plain = formatPlainNumber(col.stats.median);
      plan.fillValue = options.standardizeNumbers || col.numberLocale !== 'br'
        ? plain
        : plain.replace('.', ',');
    }
  }
  return plan;
}

function createCleaningReport() {
  return {
    rowsBefore: state.rows.length,
    rowsAfter: 0,
    duplicatesExact: 0,
    duplicatesRevealed: 0,
    rowsRemovedForEmpty: 0,
    spacesFixed: 0,
    caseUnified: 0,
    datesStandardized: 0,
    numbersStandardized: 0,
    emptiesFilled: 0,
    emptiesRemaining: 0,
    malformedKept: 0,
    columns: { spaces: new Set(), cases: new Set(), dates: new Set(), numbers: new Set(), filled: new Set() }
  };
}

function cleanCell(value, plan, options, report) {
  if (value === '') return '';

  const { col } = plan;
  let out = value;

  if (options.collapseSpaces && col.type !== 'identificador') {
    const collapsed = collapseWhitespace(out);
    if (collapsed !== out) {
      out = collapsed;
      report.spacesFixed += 1;
      report.columns.spaces.add(col.name);
    }
  }

  if (plan.caseMap) {
    const canonical = plan.caseMap.get(out.toLowerCase());
    if (canonical !== undefined && canonical !== out) {
      out = canonical;
      report.caseUnified += 1;
      report.columns.cases.add(col.name);
    }
  }

  if (col.type === 'data' && options.standardizeDates) {
    const iso = toIsoDateTime(out, col.dateOrder);
    if (iso !== null && iso !== out) {
      out = iso;
      report.datesStandardized += 1;
      report.columns.dates.add(col.name);
    }
  }

  if (col.type === 'numero' && options.standardizeNumbers) {
    const parsed = parseNumberValue(out, col.numberLocale);
    if (parsed !== null) {
      const plain = formatPlainNumber(parsed.value);
      if (plain !== out) {
        out = plain;
        report.numbersStandardized += 1;
        report.columns.numbers.add(col.name);
      }
    }
  }

  return out;
}

export function buildCleanedDataset(options) {
  const report = createCleaningReport();
  const plans = state.columns.map((col) => buildColumnCleanPlan(col, options));
  const rows = [];
  const seenKeys = new Set();

  for (const row of state.rows) {
    const cells = row.cells.map((value, i) => cleanCell(value, plans[i], options, report));

    if (options.removeDuplicates) {
      const key = cells.join('\x1F');
      if (seenKeys.has(key)) {
        if (row.isDuplicate) report.duplicatesExact += 1;
        else report.duplicatesRevealed += 1;
        continue;
      }
      seenKeys.add(key);
    }

    if (options.emptyMode === 'remove' && cells.some((c) => c === '')) {
      report.rowsRemovedForEmpty += 1;
      continue;
    }

    if (options.emptyMode === 'fill') {
      for (let i = 0; i < cells.length; i += 1) {
        if (cells[i] === '' && plans[i].fillValue !== null) {
          cells[i] = plans[i].fillValue;
          report.emptiesFilled += 1;
          report.columns.filled.add(plans[i].col.name);
        }
      }
    }

    report.emptiesRemaining += cells.filter((c) => c === '').length;
    if (row.isMalformed) report.malformedKept += 1;
    rows.push(cells);
  }

  report.rowsAfter = rows.length;
  return { headers: state.headers, rows, report };
}

function collectPendingItems() {
  const invalidCells = state.columns.reduce((acc, col) => acc + col.invalidCount, 0);
  const outliers = state.columns.reduce(
    (acc, col) => acc + (col.type === 'numero' && col.stats.outliers ? col.stats.outliers.length : 0),
    0
  );
  const dateOrder = state.dateOrderIssues.reduce((acc, issue) => acc + issue.count, 0);
  return { invalidCells, outliers, dateOrder };
}

function describeCleaning(report, options) {
  const items = [];
  const names = (set) => Array.from(set).map((n) => `"${n}"`).join(', ');

  items.push(`Linhas: ${integerFmt.format(report.rowsBefore)} → ${integerFmt.format(report.rowsAfter)}.`);

  const dupTotal = report.duplicatesExact + report.duplicatesRevealed;
  if (options.removeDuplicates && dupTotal > 0) {
    const extra = report.duplicatesRevealed > 0
      ? ` (${integerFmt.format(report.duplicatesRevealed)} só ficaram iguais depois da padronização)`
      : '';
    items.push(`${integerFmt.format(dupTotal)} linha(s) duplicada(s) removida(s)${extra}.`);
  }
  if (report.spacesFixed > 0) {
    items.push(`${integerFmt.format(report.spacesFixed)} célula(s) com espaços extras corrigida(s) em ${names(report.columns.spaces)}.`);
  }
  if (report.caseUnified > 0) {
    items.push(`${integerFmt.format(report.caseUnified)} célula(s) com maiúsculas/minúsculas unificadas em ${names(report.columns.cases)}.`);
  }
  if (report.datesStandardized > 0) {
    items.push(`${integerFmt.format(report.datesStandardized)} data(s) padronizada(s) para AAAA-MM-DD em ${names(report.columns.dates)}.`);
  }
  if (report.numbersStandardized > 0) {
    items.push(`${integerFmt.format(report.numbersStandardized)} número(s) padronizado(s) (ponto decimal, sem milhar) em ${names(report.columns.numbers)}.`);
  }
  if (options.emptyMode === 'remove' && report.rowsRemovedForEmpty > 0) {
    items.push(`${integerFmt.format(report.rowsRemovedForEmpty)} linha(s) removida(s) por terem células vazias.`);
  }
  if (options.emptyMode === 'fill' && report.emptiesFilled > 0) {
    items.push(`${integerFmt.format(report.emptiesFilled)} célula(s) vazia(s) preenchida(s) em ${names(report.columns.filled)} (números pela mediana, textos com "${EMPTY_TEXT_FILL}").`);
  }
  if (report.emptiesRemaining > 0) {
    items.push(`${integerFmt.format(report.emptiesRemaining)} célula(s) continuam vazias na planilha pronta.`);
  }
  if (report.malformedKept > 0) {
    items.push(`${integerFmt.format(report.malformedKept)} linha(s) com número de colunas diferente foram mantidas; confira o separador.`);
  }
  return items;
}

function describePending() {
  const { invalidCells, outliers, dateOrder } = collectPendingItems();
  const items = [];
  if (invalidCells > 0) items.push(`${integerFmt.format(invalidCells)} valor(es) fora do padrão da coluna foram mantidos como estavam.`);
  if (outliers > 0) items.push(`${integerFmt.format(outliers)} valor(es) atípico(s) (IQR) não foram alterados.`);
  if (dateOrder > 0) items.push(`${integerFmt.format(dateOrder)} data(s) fora de ordem não foram alteradas.`);
  return items;
}

function renderCleaningSummary(report, options) {
  const list = dom['lista-resumo-limpeza'];
  list.textContent = '';

  const fragment = document.createDocumentFragment();
  for (const text of describeCleaning(report, options)) {
    const li = document.createElement('li');
    li.textContent = text;
    fragment.appendChild(li);
  }
  for (const text of describePending()) {
    const li = document.createElement('li');
    li.className = 'clean-summary__pending';
    li.textContent = `Apenas sinalizado: ${text}`;
    fragment.appendChild(li);
  }
  list.appendChild(fragment);
  dom['resumo-limpeza'].hidden = false;
}

export function downloadCleanedCsv() {
  if (!state.rows.length || typeof Papa === 'undefined') return;

  const options = { ...state.cleaning };
  const cleaned = buildCleanedDataset(options);
  const csvOutput = Papa.unparse(
    { fields: cleaned.headers, data: cleaned.rows },
    { delimiter: state.delimiter, newline: '\r\n' }
  );

  const blob = new Blob(['\uFEFF', csvOutput], { type: 'text/csv;charset=utf-8;' });
  const downloadName = `${getBaseFileName()}-pronta.csv`;
  triggerDownload(blob, downloadName);

  state.lastCleaning = { report: cleaned.report, options, downloadName };
  renderCleaningSummary(cleaned.report, options);
  showToast(`Planilha pronta "${downloadName}" gerada com ${integerFmt.format(cleaned.report.rowsAfter)} linhas.`);
}

export function startCleanedDownload() {
  const button = dom['btn-baixar-limpa'];
  const originalLabel = button.textContent;
  button.disabled = true;
  button.textContent = 'Preparando planilha…';

  setTimeout(() => {
    try {
      downloadCleanedCsv();
    } catch (err) {
      showToast('Não foi possível gerar a planilha pronta.');
      console.error(err);
    } finally {
      button.disabled = false;
      button.textContent = originalLabel;
    }
  }, 30);
}

export function buildCleaningReportText() {
  if (!state.lastCleaning) return '';

  const { report, options, downloadName } = state.lastCleaning;
  const lines = [
    'RELATÓRIO DE LIMPEZA — Analisador de CSV',
    '',
    `Arquivo original: ${state.fileName}`,
    `Planilha pronta: ${downloadName}`,
    `Gerado em: ${new Date().toLocaleString('pt-BR')}`,
    '',
    'AJUSTES APLICADOS',
    ...describeCleaning(report, options).map((t) => `- ${t}`),
    '',
    'APENAS SINALIZADO (NÃO ALTERADO)',
    ...(describePending().length > 0 ? describePending().map((t) => `- ${t}`) : ['- Nada pendente.']),
    '',
    'O arquivo original não foi modificado.'
  ];
  return lines.join('\r\n');
}

export function downloadCleaningReport() {
  const text = buildCleaningReportText();
  if (!text) return;

  const blob = new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8;' });
  const downloadName = `${getBaseFileName()}-relatorio-limpeza.txt`;
  triggerDownload(blob, downloadName);
  showToast(`Relatório "${downloadName}" baixado.`);
}
