'use strict';

/* ==========================================================================
   Constantes e Estado Global
   ========================================================================== */

const LARGE_FILE_WARNING_BYTES = 10 * 1024 * 1024;
const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_CHART_CATEGORIES = 12;
const MAX_SCATTER_POINTS = 2000;
const SEARCH_DEBOUNCE_MS = 150;
const MAX_DATE_ORDER_COLUMNS = 10;
const DATE_ORDER_MIN_RATIO = 0.97;
const DATE_ORDER_MIN_PAIRS = 10;
const EMPTY_TEXT_FILL = 'Não informado';

const SUPPORTED_DELIMITERS = [',', ';', '\t', '|'];

const DELIMITER_LABELS = {
  ',': 'Vírgula (,)',
  ';': 'Ponto e vírgula (;)',
  '\t': 'Tabulação (Tab)',
  '|': 'Pipe (|)'
};

const ENCODING_LABELS = {
  'utf-8': 'UTF-8',
  'iso-8859-1': 'Latin-1 (ISO-8859-1)'
};

const TYPE_LABELS = {
  numero: 'Número',
  texto: 'Texto',
  data: 'Data',
  identificador: 'Identificador'
};

const THEME_STORAGE_KEY = 'csv-analyzer-theme';

const CHART_PALETTE_LIGHT = [
  '#0F5C4D',
  '#C26D1F',
  '#2563EB',
  '#B42318',
  '#15803D',
  '#7C522B',
  '#0E7490',
  '#475569',
  '#A16207',
  '#1E3A8A',
  '#3F6212',
  '#9A3412',
  '#64748B'
];

const CHART_PALETTE_DARK = [
  '#2CC59E',
  '#F59E0B',
  '#60A5FA',
  '#F87171',
  '#4ADE80',
  '#E09F5A',
  '#38BDF8',
  '#94A3B8',
  '#FACC15',
  '#818CF8',
  '#A3E635',
  '#FB923C',
  '#CBD5E1'
];

const numberFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const integerFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
const percentFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' });

const state = {
  fileName: '',
  fileSize: 0,
  rawBuffer: null,
  detectedEncoding: 'utf-8',
  encoding: 'utf-8',
  detectedDelimiter: ',',
  delimiter: ',',
  headers: [],
  rows: [],
  extraColumnLines: [],
  missingColumnLines: [],
  columns: [],
  manualTypes: {},
  alerts: [],
  insights: [],
  dateOrderIssues: [],
  cleaning: {
    removeDuplicates: true,
    collapseSpaces: true,
    unifyCase: true,
    standardizeDates: true,
    standardizeNumbers: true,
    emptyMode: 'keep'
  },
  lastCleaning: null,
  suggestions: [],
  activeSuggestionIndex: 0,
  chartInstance: null,
  currentChartTitle: '',
  table: {
    search: '',
    filter: 'all',
    sortCol: null,
    sortDir: null,
    page: 1,
    pageSize: 25
  }
};

const dom = {};

/* ==========================================================================
   Inicialização e Eventos
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  cacheDomElements();
  initTheme();
  bindEvents();
});

function cacheDomElements() {
  const ids = [
    'topbar-actions', 'btn-trocar-topo', 'btn-tema', 'label-tema',
    'mensagem-erro', 'mensagem-erro-titulo', 'mensagem-erro-texto', 'btn-fechar-erro',
    'secao-upload', 'dropzone', 'input-arquivo',
    'secao-carregando', 'texto-carregando', 'painel-analise',
    'nome-arquivo', 'tamanho-arquivo', 'deteccao-resumo',
    'select-separador', 'select-codificacao',
    'badge-alertas', 'kpi-linhas', 'kpi-linhas-sub',
    'diagnostico-prontidao', 'diagnostico-badge', 'diagnostico-titulo', 'diagnostico-desc',
    'opt-duplicadas', 'opt-espacos', 'opt-maiusculas', 'opt-datas', 'opt-numeros', 'opt-vazios',
    'hint-duplicadas', 'hint-vazios', 'btn-baixar-limpa', 'btn-baixar-relatorio',
    'resumo-limpeza', 'lista-resumo-limpeza',
    'kpi-colunas', 'kpi-colunas-sub',
    'kpi-vazios', 'kpi-vazios-sub',
    'kpi-duplicadas', 'kpi-duplicadas-sub',
    'card-insights', 'lista-insights',
    'status-qualidade-geral', 'lista-alertas', 'grid-colunas',
    'lista-sugestoes-graficos', 'btn-baixar-png', 'chart-tipo', 'chart-eixo-x', 'chart-eixo-y',
    'chart-agregacao', 'grupo-chart-y', 'grupo-chart-agg',
    'label-chart-x', 'label-chart-y', 'chart-aviso', 'grafico-principal',
    'chart-resumo-acessivel',
    'input-busca', 'btn-limpar-busca', 'select-filtro-linhas', 'select-tamanho-pagina',
    'tabela-cabecalho', 'tabela-corpo', 'tabela-info',
    'btn-pag-primeira', 'btn-pag-anterior', 'paginacao-status',
    'btn-pag-proxima', 'btn-pag-ultima', 'toast'
  ];

  ids.forEach((id) => {
    dom[id] = document.getElementById(id);
  });
}

function bindEvents() {
  dom['dropzone'].addEventListener('click', () => dom['input-arquivo'].click());
  dom['dropzone'].addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      dom['input-arquivo'].click();
    }
  });

  ['dragenter', 'dragover'].forEach((evt) => {
    dom['dropzone'].addEventListener(evt, (event) => {
      event.preventDefault();
      dom['dropzone'].classList.add('dropzone--active');
    });
  });

  ['dragleave', 'drop'].forEach((evt) => {
    dom['dropzone'].addEventListener(evt, (event) => {
      event.preventDefault();
      dom['dropzone'].classList.remove('dropzone--active');
    });
  });

  dom['dropzone'].addEventListener('drop', (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (file) handleSelectedFile(file);
  });

  // Permite arrastar e soltar novo arquivo mesmo quando o painel já está aberto
  document.addEventListener('dragover', (event) => event.preventDefault());
  document.addEventListener('drop', (event) => {
    event.preventDefault();
    if (dom['dropzone'].contains(event.target)) return;
    const file = event.dataTransfer?.files?.[0];
    if (file) handleSelectedFile(file);
  });

  document.addEventListener('paste', handleGlobalPaste);

  dom['input-arquivo'].addEventListener('change', (event) => {
    const file = event.target.files?.[0];
    if (file) handleSelectedFile(file);
    event.target.value = '';
  });

  dom['btn-trocar-topo'].addEventListener('click', () => dom['input-arquivo'].click());

  dom['btn-tema'].addEventListener('click', toggleTheme);
  dom['btn-fechar-erro'].addEventListener('click', hideError);

  const cleaningCheckboxes = {
    'opt-duplicadas': 'removeDuplicates',
    'opt-espacos': 'collapseSpaces',
    'opt-maiusculas': 'unifyCase',
    'opt-datas': 'standardizeDates',
    'opt-numeros': 'standardizeNumbers'
  };
  Object.entries(cleaningCheckboxes).forEach(([id, optionKey]) => {
    dom[id].addEventListener('change', (event) => {
      state.cleaning[optionKey] = Boolean(event.target.checked);
    });
  });
  dom['opt-vazios'].addEventListener('change', (event) => {
    state.cleaning.emptyMode = event.target.value;
  });
  dom['btn-baixar-limpa'].addEventListener('click', startCleanedDownload);
  dom['btn-baixar-relatorio'].addEventListener('click', downloadCleaningReport);

  dom['select-separador'].addEventListener('change', (event) => {
    state.delimiter = event.target.value;
    state.manualTypes = {};
    reprocessFromBuffer();
    showToast(`Separador alterado para ${DELIMITER_LABELS[state.delimiter]}.`);
  });

  dom['select-codificacao'].addEventListener('change', (event) => {
    state.encoding = event.target.value;
    state.manualTypes = {};
    reprocessFromBuffer();
    showToast(`Codificação alterada para ${ENCODING_LABELS[state.encoding]}.`);
  });

  dom['chart-tipo'].addEventListener('change', handleChartControlChange);
  dom['chart-eixo-x'].addEventListener('change', handleChartControlChange);
  dom['chart-eixo-y'].addEventListener('change', handleChartControlChange);
  dom['chart-agregacao'].addEventListener('change', handleChartControlChange);
  dom['btn-baixar-png'].addEventListener('click', downloadChartPng);

  let searchTimer = null;
  dom['input-busca'].addEventListener('input', (event) => {
    const value = event.target.value;
    dom['btn-limpar-busca'].hidden = value.length === 0;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.table.search = value;
      state.table.page = 1;
      renderTable();
    }, SEARCH_DEBOUNCE_MS);
  });

  dom['btn-limpar-busca'].addEventListener('click', () => {
    dom['input-busca'].value = '';
    dom['btn-limpar-busca'].hidden = true;
    state.table.search = '';
    state.table.page = 1;
    renderTable();
    dom['input-busca'].focus();
  });

  dom['select-filtro-linhas'].addEventListener('change', (event) => {
    state.table.filter = event.target.value;
    state.table.page = 1;
    renderTable();
  });

  dom['select-tamanho-pagina'].addEventListener('change', (event) => {
    state.table.pageSize = Number(event.target.value);
    state.table.page = 1;
    renderTable();
  });

  dom['btn-pag-primeira'].addEventListener('click', () => goToPage(1));
  dom['btn-pag-anterior'].addEventListener('click', () => goToPage(state.table.page - 1));
  dom['btn-pag-proxima'].addEventListener('click', () => goToPage(state.table.page + 1));
  dom['btn-pag-ultima'].addEventListener('click', () => goToPage(getTotalPages()));
}

/* ==========================================================================
   Leitura de Arquivo e Validação
   ========================================================================== */

async function handleSelectedFile(file) {
  hideError();

  if (!file) return;

  if (file.size === 0) {
    showError('Arquivo vazio', 'O arquivo selecionado não contém dados (0 bytes). Escolha um CSV válido.');
    return;
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    showError(
      'Arquivo acima do limite de 25 MB',
      `O arquivo "${file.name}" tem ${formatBytes(file.size)}. Envie um arquivo de até 25 MB para processamento no navegador.`
    );
    return;
  }

  const isLargeFile = file.size > LARGE_FILE_WARNING_BYTES;
  setLoading(
    true,
    isLargeFile
      ? `Lendo "${file.name}" (${formatBytes(file.size)}). Arquivos grandes podem levar alguns segundos…`
      : `Lendo "${file.name}"…`
  );

  try {
    if (isLargeFile) await new Promise((resolve) => setTimeout(resolve, 50));
    const buffer = await file.arrayBuffer();
    if (looksLikeBinary(buffer)) {
      setLoading(false);
      showError(
        'Formato de arquivo não suportado',
        `O arquivo "${file.name}" parece ser binário (como Excel .xlsx, PDF ou imagem). Exporte ou salve como CSV antes de enviar.`
      );
      return;
    }

    initializeDataset(buffer, file.name, file.size);
    showToast(`Arquivo "${file.name}" analisado com sucesso.`);
  } catch (err) {
    setLoading(false);
    showError('Falha ao ler o arquivo', 'Não foi possível abrir o arquivo selecionado. Verifique permissões e tente novamente.');
    console.error(err);
  }
}

function looksLikeBinary(buffer) {
  const sample = new Uint8Array(buffer, 0, Math.min(buffer.byteLength, 4096));
  let nullBytes = 0;
  for (let i = 0; i < sample.length; i += 1) {
    if (sample[i] === 0) nullBytes += 1;
  }
  return nullBytes > 2;
}

function isEditableElement(el) {
  if (!el || typeof el !== 'object') return false;
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return typeof el.closest === 'function' && Boolean(el.closest('input, textarea, select, [contenteditable="true"]'));
}

function handleGlobalPaste(event) {
  if (isEditableElement(event.target) || isEditableElement(document.activeElement)) {
    return;
  }

  const pastedText = event.clipboardData?.getData('text/plain') || '';
  if (!pastedText.trim()) return;

  const nonEmptyLines = pastedText
    .split(/\r\n|\n|\r/)
    .filter((line) => line.trim().length > 0);

  // Ignora colagens acidentais de texto simples de uma linha sem tabulação
  if (nonEmptyLines.length < 2 && !pastedText.includes('\t')) {
    return;
  }

  event.preventDefault();
  hideError();

  const encoded = new TextEncoder().encode(pastedText);
  if (encoded.byteLength > MAX_FILE_SIZE_BYTES) {
    showError(
      'Dados colados acima do limite de 25 MB',
      `O conteúdo colado tem ${formatBytes(encoded.byteLength)}. Cole no máximo 25 MB por vez.`
    );
    return;
  }

  setLoading(true, 'Analisando dados colados da área de transferência…');

  try {
    const buffer = encoded.buffer.slice(encoded.byteOffset, encoded.byteOffset + encoded.byteLength);
    initializeDataset(buffer, 'dados-colados.csv', encoded.byteLength);
    showToast('Dados colados do Excel/Sheets analisados com sucesso.');
  } catch (err) {
    setLoading(false);
    showError('Não foi possível analisar os dados colados', 'Verifique se os dados copiados têm cabeçalho na primeira linha e tente novamente.');
    console.error(err);
  }
}

/* ==========================================================================
   Detecção de Codificação e Separador
   ========================================================================== */

function detectEncoding(buffer) {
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

function decodeBuffer(buffer, encoding) {
  const decoder = new TextDecoder(encoding, { fatal: false });
  let text = decoder.decode(buffer);
  if (text.charCodeAt(0) === 0xfeff) {
    text = text.slice(1);
  }
  return text;
}

function detectDelimiter(text) {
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

function countDelimiterOutsideQuotes(line, delimiter) {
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

function findMode(values) {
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

/* ==========================================================================
   Pipeline de Parse e Análise
   ========================================================================== */

function initializeDataset(buffer, fileName, fileSize) {
  state.rawBuffer = buffer;
  state.fileName = fileName;
  state.fileSize = fileSize;
  state.manualTypes = {};
  state.detectedEncoding = detectEncoding(buffer);
  state.encoding = state.detectedEncoding;

  const decodedText = decodeBuffer(buffer, state.encoding);
  state.detectedDelimiter = detectDelimiter(decodedText);
  state.delimiter = state.detectedDelimiter;

  reprocessFromBuffer();
}

function reprocessFromBuffer() {
  if (!state.rawBuffer) return;

  if (typeof Papa === 'undefined') {
    setLoading(false);
    showError('Dependência indisponível', 'A biblioteca PapaParse não pôde ser carregada. Verifique sua conexão com a internet e recarregue a página.');
    return;
  }

  const text = decodeBuffer(state.rawBuffer, state.encoding);
  const parsed = Papa.parse(text, {
    delimiter: state.delimiter,
    header: false,
    skipEmptyLines: 'greedy'
  });

  const rawRows = parsed.data || [];
  if (rawRows.length === 0) {
    setLoading(false);
    showError('Arquivo sem conteúdo utilizável', 'Nenhuma linha preenchida foi encontrada no CSV.');
    return;
  }

  const rawHeaders = rawRows[0];
  const headers = normalizeHeaders(rawHeaders);
  const expectedCols = headers.length;

  const rows = [];
  const extraColumnLines = [];
  const missingColumnLines = [];
  const seenRowKeys = new Set();

  for (let i = 1; i < rawRows.length; i += 1) {
    const rawRow = rawRows[i];
    const lineNumber = i + 1;
    const rawCount = rawRow.length;

    let isMalformed = false;
    if (rawCount > expectedCols) {
      extraColumnLines.push(lineNumber);
      isMalformed = true;
    } else if (rawCount < expectedCols) {
      missingColumnLines.push(lineNumber);
      isMalformed = true;
    }

    const cells = new Array(expectedCols);
    let hasEmpty = false;

    for (let colIdx = 0; colIdx < expectedCols; colIdx += 1) {
      const cell = rawRow[colIdx] !== undefined && rawRow[colIdx] !== null ? String(rawRow[colIdx]).trim() : '';
      cells[colIdx] = cell;
      if (cell === '') hasEmpty = true;
    }

    const rowKey = cells.join('\x1F');
    const isDuplicate = seenRowKeys.has(rowKey);
    if (!isDuplicate) seenRowKeys.add(rowKey);

    rows.push({
      index: i - 1,
      lineNumber,
      cells,
      rawCount,
      isDuplicate,
      hasEmpty,
      isMalformed
    });
  }

  if (rows.length === 0) {
    setLoading(false);
    showError('Apenas cabeçalho encontrado', 'O arquivo contém cabeçalho, mas não possui linhas de dados para analisar.');
    return;
  }

  state.headers = headers;
  state.rows = rows;
  state.extraColumnLines = extraColumnLines;
  state.missingColumnLines = missingColumnLines;
  state.table = {
    search: '',
    filter: 'all',
    sortCol: null,
    sortDir: null,
    page: 1,
    pageSize: Number(dom['select-tamanho-pagina'].value) || 25
  };

  dom['input-busca'].value = '';
  dom['btn-limpar-busca'].hidden = true;
  dom['select-filtro-linhas'].value = 'all';

  analyzeAllColumns();
  renderAll();
  setLoading(false);
}

function normalizeHeaders(rawHeaders) {
  const seen = new Map();
  return rawHeaders.map((header, idx) => {
    const base = String(header ?? '').trim() || `Coluna ${idx + 1}`;
    const count = seen.get(base) || 0;
    seen.set(base, count + 1);
    return count === 0 ? base : `${base} (${count + 1})`;
  });
}

/* ==========================================================================
   Inferência de Tipos (BR e Internacional) e Parsing
   ========================================================================== */

function analyzeAllColumns() {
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
  state.insights = buildRuleBasedInsights();
  state.suggestions = generateChartSuggestions();
  state.activeSuggestionIndex = 0;
}

function inferColumnProfile(values) {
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

  const isId = looksLikeIdentifier(nonEmpty, numericMatches, numericRatio);
  if (isId) {
    return { type: 'identificador', numberLocale, dateOrder: 'dmy' };
  }

  if (numericRatio >= 0.8) {
    return { type: 'numero', numberLocale, dateOrder: 'dmy' };
  }

  return { type: 'texto', numberLocale, dateOrder: 'dmy' };
}

function detectNumberLocale(nonEmpty) {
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

function stripNumberDecorators(raw) {
  let cleaned = String(raw).trim();
  if (!cleaned) return '';

  // Trata notação contábil negativa: (123,45)
  let isNegative = false;
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    isNegative = true;
    cleaned = cleaned.slice(1, -1).trim();
  }

  // Remove prefixos/sufixos monetários ou percentuais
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

function parseNumberValue(raw, localeHint = 'br') {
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

function evaluateDateColumn(nonEmpty) {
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

function parseDateValue(raw, preferredOrder = 'dmy') {
  const value = String(raw).trim();
  if (!value) return null;

  // ISO: YYYY-MM-DD ou YYYY/MM/DD (com hora opcional)
  const isoMatch = value.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const date = buildValidUtcDate(year, month, day);
    if (!date) return null;
    return { date, timestamp: date.getTime(), format: 'iso' };
  }

  // BR (DD/MM/YYYY) ou US (MM/DD/YYYY)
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

function buildValidUtcDate(year, month, day) {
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

function looksLikeIdentifier(nonEmpty, numericMatches, numericRatio) {
  const uniqueSet = new Set(nonEmpty);
  const uniqueRatio = uniqueSet.size / nonEmpty.length;
  const highUniqueness = nonEmpty.length >= 10
    ? uniqueRatio >= 0.92
    : uniqueSet.size >= 4 && uniqueRatio >= 0.8;

  if (!highUniqueness) return false;

  // Caso 1: Inteiros positivos sem decimais e sem símbolo monetário (ex.: 1001..1200 ou 00123)
  if (numericRatio >= 0.95) {
    const valid = numericMatches.filter((m) => m !== null);
    const allPureIntegers = valid.every((m) => !m.hasDecimal && !m.hasCurrency && m.value >= 0);
    if (!allPureIntegers) return false;

    const hasLeadingZeros = valid.some((m) => m.hasLeadingZero);
    if (hasLeadingZeros) return true;

    // Verifica se os valores inteiros seguem progressão/código (ex.: diferença mediana pequena ou intervalo denso)
    const uniqueNums = Array.from(new Set(valid.map((m) => m.value))).sort((a, b) => a - b);
    if (uniqueNums.length < 4) return false;
    const span = uniqueNums[uniqueNums.length - 1] - uniqueNums[0];
    const density = uniqueNums.length / (span + 1);
    return density >= 0.5 || uniqueNums[0] >= 1000;
  }

  // Caso 2: Códigos alfanuméricos estruturados / UUID / CPF / SKU (sem espaços)
  const codePattern = /^[A-Za-z0-9._:/-]+$/;
  const hasDigit = /\d/;
  const codeLikeCount = nonEmpty.filter((v) => codePattern.test(v) && hasDigit.test(v) && v.length >= 3 && v.length <= 48).length;

  return codeLikeCount / nonEmpty.length >= 0.9;
}

/* ==========================================================================
   Estatísticas por Tipo de Coluna e Alertas de Qualidade
   ========================================================================== */

function buildColumnStats(config) {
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
      const labels = Array.from(formatsFound).map((f) => (f === 'iso' ? 'ISO (AAAA-MM-DD)' : f === 'dmy' ? 'BR (DD/MM/AAAA)' : 'US (MM/DD/AAAA)'));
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
    // Texto
    base.stats = computeTextStats(nonEmpty, freqMap);
  }

  return base;
}

function computeNumericStats(values) {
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

function calculateQuantile(sorted, p) {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function computeDateStats(parsedDates) {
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

function computeTextStats(nonEmpty, freqMap) {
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

function buildQualityAlerts() {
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

function detectDateOrderIssues() {
  const dateCols = state.columns
    .filter((c) => c.type === 'data' && c.stats.validCount > 0)
    .slice(0, MAX_DATE_ORDER_COLUMNS);
  if (dateCols.length < 2) return [];

  const series = dateCols.map((col) => {
    const timestamps = new Float64Array(state.rows.length);
    state.rows.forEach((row, i) => {
      const raw = row.cells[col.index];
      const parsed = raw ? parseDateValue(raw, col.dateOrder) : null;
      timestamps[i] = parsed ? parsed.timestamp : NaN;
    });
    return timestamps;
  });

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

/* ==========================================================================
   Renderização Geral
   ========================================================================== */

function renderAll() {
  dom['secao-upload'].hidden = true;
  dom['painel-analise'].hidden = false;
  dom['topbar-actions'].hidden = false;

  renderFileBar();
  renderKpis();
  renderInsights();
  renderQualityAlerts();
  renderCleaningSection();
  renderColumnsGrid();
  renderChartSection();
  renderTable();
}

function renderFileBar() {
  dom['nome-arquivo'].textContent = state.fileName;
  dom['tamanho-arquivo'].textContent = formatBytes(state.fileSize);
  dom['select-separador'].value = state.delimiter;
  dom['select-codificacao'].value = state.encoding;

  const sepNote = state.delimiter === state.detectedDelimiter ? 'automático' : 'manual';
  const encNote = state.encoding === state.detectedEncoding ? 'automática' : 'manual';
  dom['deteccao-resumo'].textContent =
    `Separador: ${DELIMITER_LABELS[state.delimiter]} (${sepNote}) • Codificação: ${ENCODING_LABELS[state.encoding]} (${encNote})`;
}

function renderKpis() {
  const rowCount = state.rows.length;
  const colCount = state.headers.length;
  const totalCells = rowCount * colCount;
  const totalEmpty = state.columns.reduce((acc, col) => acc + col.empty, 0);
  const emptyPct = totalCells > 0 ? (totalEmpty / totalCells) * 100 : 0;
  const dupCount = state.rows.filter((r) => r.isDuplicate).length;
  const dupPct = rowCount > 0 ? (dupCount / rowCount) * 100 : 0;

  dom['kpi-linhas'].textContent = integerFmt.format(rowCount);
  dom['kpi-linhas-sub'].textContent = `${integerFmt.format(rowCount - dupCount)} única(s)`;

  dom['kpi-colunas'].textContent = integerFmt.format(colCount);
  const typeSummary = countByType();
  dom['kpi-colunas-sub'].textContent = typeSummary;

  dom['kpi-vazios'].textContent = integerFmt.format(totalEmpty);
  dom['kpi-vazios-sub'].textContent = `${percentFmt.format(emptyPct)}% de ${integerFmt.format(totalCells)} células`;
  setCardTone(dom['kpi-vazios'].closest('.kpi-card'), totalEmpty > 0 ? 'warn' : 'ok');

  dom['kpi-duplicadas'].textContent = integerFmt.format(dupCount);
  dom['kpi-duplicadas-sub'].textContent = dupCount > 0
    ? `${percentFmt.format(dupPct)}% das linhas`
    : 'nenhuma cópia exata';
  setCardTone(dom['kpi-duplicadas'].closest('.kpi-card'), dupCount > 0 ? 'warn' : 'ok');
}

function countByType() {
  const counts = { numero: 0, texto: 0, data: 0, identificador: 0 };
  state.columns.forEach((c) => {
    counts[c.type] = (counts[c.type] || 0) + 1;
  });
  return Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([type, n]) => `${n} ${TYPE_LABELS[type].toLowerCase()}`)
    .join(' • ');
}

function setCardTone(card, tone) {
  if (!card) return;
  card.classList.remove('kpi-card--ok', 'kpi-card--warn', 'kpi-card--danger');
  card.classList.add(`kpi-card--${tone}`);
}

function buildRuleBasedInsights() {
  const uniqueRows = state.rows.filter((r) => !r.isDuplicate);
  if (uniqueRows.length === 0) return [];

  const nonIdColumns = state.columns.filter((c) => c.type !== 'identificador');
  const sentences = [];
  let usedCategoryIndex = null;

  // 1. Maiores valores (colunas numéricas não-identificador, sobre linhas únicas)
  const numericCols = nonIdColumns.filter((c) => c.type === 'numero');
  const numericSummary = pickBestNumericInsight(numericCols, nonIdColumns, uniqueRows);
  if (numericSummary) {
    sentences.push(numericSummary.text);
    usedCategoryIndex = numericSummary.usedCategoryIndex;
  }

  // 2. Categoria mais frequente (colunas de texto não-identificador, sobre linhas únicas)
  const textCols = nonIdColumns.filter((c) => c.type === 'texto');
  const categorySentence = pickBestCategoryInsight(textCols, uniqueRows, usedCategoryIndex);
  if (categorySentence) {
    sentences.push(categorySentence);
  }

  // 3. Células vazias (mesmo percentual do cartão principal)
  const emptySentence = buildEmptyCellsInsight();
  if (emptySentence) {
    sentences.push(emptySentence);
  }

  // 4. Linhas duplicadas (sobre o total do arquivo)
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

    // Procura a coluna categórica mais compacta (texto, 2..30 únicos) para apontar quem lidera os maiores valores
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
      pct: (topCount / filled) * 100,
      uniqueCount: freq.size
    });
  }

  if (candidates.length === 0) return null;

  // Prefere uma coluna categórica diferente da já usada nos maiores valores para enriquecer o resumo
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

function renderInsights() {
  const card = dom['card-insights'];
  const list = dom['lista-insights'];
  if (!card || !list) return;

  list.textContent = '';

  if (!state.insights || state.insights.length === 0) {
    card.hidden = true;
    return;
  }

  for (const sentence of state.insights) {
    const li = document.createElement('li');
    li.textContent = sentence;
    list.appendChild(li);
  }

  card.hidden = false;
}

function renderQualityAlerts() {
  const container = dom['lista-alertas'];
  const badge = dom['badge-alertas'];
  const pill = dom['status-qualidade-geral'];

  container.textContent = '';

  const alertCount = state.alerts.length;
  badge.textContent = String(alertCount);
  badge.className = 'nav-count';

  if (alertCount === 0) {
    badge.classList.add('nav-count--ok');
    pill.className = 'quality-pill quality-pill--ok';
    pill.textContent = 'Nenhum problema de qualidade encontrado';

    const okCard = document.createElement('article');
    okCard.className = 'quality-card quality-card--ok';
    okCard.innerHTML = `
      <div class="quality-card__head">
        <h3 class="quality-card__title">Base consistente</h3>
        <span class="severity-tag severity-tag--ok">Tudo certo</span>
      </div>
      <p class="quality-card__desc">Não foram encontrados vazios, duplicadas, outliers (IQR), formatos misturados nem linhas com colunas divergentes.</p>
    `;
    container.appendChild(okCard);
    return;
  }

  const hasDanger = state.alerts.some((a) => a.severity === 'danger');
  badge.classList.add(hasDanger ? 'nav-count--danger' : 'nav-count--warn');
  pill.className = `quality-pill ${hasDanger ? 'quality-pill--danger' : 'quality-pill--warn'}`;
  pill.textContent = `${alertCount} alerta(s) de qualidade encontrado(s)`;

  for (const alert of state.alerts) {
    const card = document.createElement('article');
    card.className = `quality-card quality-card--${alert.severity}`;

    const head = document.createElement('div');
    head.className = 'quality-card__head';

    const title = document.createElement('h3');
    title.className = 'quality-card__title';
    title.textContent = alert.title;

    const tag = document.createElement('span');
    tag.className = `severity-tag severity-tag--${alert.severity}`;
    tag.textContent = alert.tag;

    head.append(title, tag);

    const desc = document.createElement('p');
    desc.className = 'quality-card__desc';
    desc.textContent = alert.description;

    card.append(head, desc);

    if (alert.details && alert.details.length > 0) {
      const list = document.createElement('ul');
      list.className = 'quality-card__list';
      for (const detail of alert.details) {
        const li = document.createElement('li');
        li.textContent = detail;
        list.appendChild(li);
      }
      card.appendChild(list);
    }

    if (alert.actionLabel) {
      const actionWrap = document.createElement('div');
      actionWrap.className = 'quality-card__action';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn--ghost btn--sm';
      btn.textContent = alert.actionLabel;
      btn.addEventListener('click', () => {
        if (alert.tableFilter) {
          jumpToTableFilter(alert.tableFilter);
        } else if (alert.sectionId) {
          document.getElementById(alert.sectionId)?.scrollIntoView?.({ behavior: 'smooth' });
        }
      });
      actionWrap.appendChild(btn);
      card.appendChild(actionWrap);
    }

    container.appendChild(card);
  }
}

function renderColumnsGrid() {
  const grid = dom['grid-colunas'];
  grid.textContent = '';

  for (const col of state.columns) {
    const card = document.createElement('article');
    card.className = 'col-card';

    const top = document.createElement('div');
    top.className = 'col-card__top';

    const titleWrap = document.createElement('div');
    const nameEl = document.createElement('h3');
    nameEl.className = 'col-card__name';
    nameEl.textContent = col.name;

    const meta = document.createElement('div');
    meta.className = 'col-card__meta';

    const typeBadge = document.createElement('span');
    typeBadge.className = `type-badge type-badge--${col.type}`;
    typeBadge.textContent = TYPE_LABELS[col.type];

    const origin = document.createElement('span');
    origin.textContent = col.isManual ? 'ajustado manualmente' : 'detectado automaticamente';

    meta.append(typeBadge, origin);
    titleWrap.append(nameEl, meta);

    const select = document.createElement('select');
    select.id = `col-type-${col.index}`;
    select.name = `col-type-${col.index}`;
    select.className = 'col-card__type-select';
    select.setAttribute('aria-label', `Alterar tipo da coluna ${col.name}`);

    Object.entries(TYPE_LABELS).forEach(([value, label]) => {
      const opt = document.createElement('option');
      opt.value = value;
      opt.textContent = label;
      if (value === col.type) opt.selected = true;
      select.appendChild(opt);
    });

    select.addEventListener('change', (event) => {
      state.manualTypes[col.index] = event.target.value;
      analyzeAllColumns();
      renderKpis();
      renderInsights();
      renderQualityAlerts();
      renderCleaningSection();
      renderColumnsGrid();
      renderChartSection();
      renderTable();
      showToast(`Coluna "${col.name}" definida como ${TYPE_LABELS[event.target.value]}.`);
    });

    top.append(titleWrap, select);
    card.appendChild(top);

    // Barra de preenchimento
    const filledPct = col.total > 0 ? (col.filled / col.total) * 100 : 0;
    const comp = document.createElement('div');
    comp.className = 'col-card__completeness';

    const compRow = document.createElement('div');
    compRow.className = 'completeness-row';
    const leftText = document.createElement('span');
    leftText.textContent = `Preenchidos: ${integerFmt.format(col.filled)} (${percentFmt.format(filledPct)}%)`;
    const rightText = document.createElement('span');
    rightText.textContent = `Vazios: ${integerFmt.format(col.empty)}`;
    compRow.append(leftText, rightText);

    const bar = document.createElement('div');
    bar.className = 'completeness-bar';
    const fill = document.createElement('div');
    fill.className = 'completeness-bar__fill';
    fill.style.width = `${filledPct.toFixed(1)}%`;
    bar.appendChild(fill);

    comp.append(compRow, bar);
    card.appendChild(comp);

    // Estatísticas específicas do tipo
    const dl = document.createElement('dl');
    dl.className = 'stats-list';
    const metrics = getColumnMetricsList(col);
    for (const [label, value] of metrics) {
      const item = document.createElement('div');
      item.className = 'stats-item';
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value;
      item.append(dt, dd);
      dl.appendChild(item);
    }
    card.appendChild(dl);

    // Top 3 valores para colunas de texto
    if (col.type === 'texto' && col.stats.topValues && col.stats.topValues.length > 0) {
      const topBox = document.createElement('div');
      topBox.className = 'top-values';

      const topTitle = document.createElement('p');
      topTitle.className = 'top-values__title';
      topTitle.textContent = 'Valores mais frequentes';
      topBox.appendChild(topTitle);

      for (const entry of col.stats.topValues) {
        const row = document.createElement('div');
        row.className = 'freq-row';

        const lbl = document.createElement('span');
        lbl.className = 'freq-row__label';
        lbl.textContent = entry.label;
        lbl.title = entry.label;

        const val = document.createElement('span');
        val.className = 'freq-row__val';
        val.textContent = `${integerFmt.format(entry.count)} (${percentFmt.format(entry.pct)}%)`;

        const track = document.createElement('div');
        track.className = 'freq-row__track';
        const trackFill = document.createElement('div');
        trackFill.className = 'freq-row__fill';
        trackFill.style.width = `${entry.pct.toFixed(1)}%`;
        track.appendChild(trackFill);

        row.append(lbl, val, track);
        topBox.appendChild(row);
      }

      card.appendChild(topBox);
    }

    grid.appendChild(card);
  }
}

function getColumnMetricsList(col) {
  if (col.type === 'numero') {
    if (!col.stats.validCount) {
      return [
        ['Válidos', '0'],
        ['Inválidos', integerFmt.format(col.invalidCount)]
      ];
    }
    return [
      ['Mínimo', numberFmt.format(col.stats.min)],
      ['Máximo', numberFmt.format(col.stats.max)],
      ['Média', numberFmt.format(col.stats.mean)],
      ['Mediana', numberFmt.format(col.stats.median)],
      ['Soma', numberFmt.format(col.stats.sum)],
      ['Desvio padrão', numberFmt.format(col.stats.stdDev)],
      ['Q1 / Q3', `${numberFmt.format(col.stats.q1)} / ${numberFmt.format(col.stats.q3)}`],
      ['Outliers (IQR)', integerFmt.format(col.stats.outliers.length)]
    ];
  }

  if (col.type === 'data') {
    if (!col.stats.validCount) {
      return [
        ['Datas válidas', '0'],
        ['Inválidas', integerFmt.format(col.invalidCount)]
      ];
    }
    return [
      ['Mais antiga', dateFmt.format(col.stats.minDate)],
      ['Mais recente', dateFmt.format(col.stats.maxDate)],
      ['Intervalo', `${integerFmt.format(col.stats.spanDays)} dia(s)`],
      ['Datas únicas', integerFmt.format(col.stats.uniqueDays)],
      ['Mês pico', col.stats.topMonth],
      ['Inválidas', integerFmt.format(col.invalidCount)]
    ];
  }

  if (col.type === 'identificador') {
    return [
      ['Únicos', integerFmt.format(col.uniqueCount)],
      ['Unicidade', `${percentFmt.format(col.uniquePct)}%`],
      ['IDs repetidos', integerFmt.format(col.stats.repeatedValues)],
      ['Primeira / Última linha', `${col.stats.firstValue} → ${col.stats.lastValue}`]
    ];
  }

  // Texto
  return [
    ['Únicos', integerFmt.format(col.uniqueCount)],
    ['Mais comum', col.stats.mostFrequent ? `${col.stats.mostFrequent[0]} (${col.stats.mostFrequent[1]})` : '—'],
    ['Tam. médio', `${numberFmt.format(col.stats.avgLength)} car.`],
    ['Tam. máximo', `${integerFmt.format(col.stats.maxLength)} car.`]
  ];
}

/* ==========================================================================
   Gráficos Sugeridos e Personalizáveis (Chart.js)
   ========================================================================== */

function generateChartSuggestions() {
  const suggestions = [];
  const textCols = state.columns
    .filter((c) => c.type === 'texto' && c.uniqueCount > 1 && c.uniqueCount <= 40)
    .sort((a, b) => a.uniqueCount - b.uniqueCount);
  const numCols = state.columns.filter((c) => c.type === 'numero' && c.stats.validCount > 0);
  const dateCols = state.columns.filter((c) => c.type === 'data' && c.stats.validCount > 0);

  if (textCols.length > 0 && numCols.length > 0) {
    suggestions.push({
      label: `Soma de ${numCols[0].name} por ${textCols[0].name}`,
      type: 'bar',
      xCol: textCols[0].index,
      yCol: String(numCols[0].index),
      agg: 'sum'
    });
  }

  if (dateCols.length > 0 && numCols.length > 0) {
    suggestions.push({
      label: `Evolução de ${numCols[0].name} por ${dateCols[0].name}`,
      type: 'line',
      xCol: dateCols[0].index,
      yCol: String(numCols[0].index),
      agg: 'sum'
    });
  }

  if (textCols.length > 0) {
    const preferredCat = textCols.find((c) => c.uniqueCount <= 8) || textCols[0];
    suggestions.push({
      label: `Contagem por ${preferredCat.name}`,
      type: preferredCat.uniqueCount <= 6 ? 'doughnut' : 'horizontalBar',
      xCol: preferredCat.index,
      yCol: '__count__',
      agg: 'count'
    });
  }

  if (numCols.length > 0) {
    suggestions.push({
      label: `Distribuição de ${numCols[0].name}`,
      type: 'histogram',
      xCol: numCols[0].index,
      yCol: '__count__',
      agg: 'count'
    });
  }

  if (numCols.length >= 2) {
    suggestions.push({
      label: `${numCols[0].name} × ${numCols[1].name}`,
      type: 'scatter',
      xCol: numCols[0].index,
      yCol: String(numCols[1].index),
      agg: 'sum'
    });
  }

  if (dateCols.length > 0 && numCols.length === 0) {
    suggestions.push({
      label: `Registros ao longo de ${dateCols[0].name}`,
      type: 'line',
      xCol: dateCols[0].index,
      yCol: '__count__',
      agg: 'count'
    });
  }

  if (suggestions.length === 0 && state.columns.length > 0) {
    suggestions.push({
      label: `Contagem por ${state.columns[0].name}`,
      type: 'bar',
      xCol: 0,
      yCol: '__count__',
      agg: 'count'
    });
  }

  return suggestions.slice(0, 5);
}

function renderChartSection() {
  populateChartSelects();
  renderSuggestionChips();

  if (state.suggestions.length > 0) {
    applyChartSuggestion(0);
  } else {
    renderChart();
  }
}

function populateChartSelects() {
  const selectX = dom['chart-eixo-x'];
  const selectY = dom['chart-eixo-y'];

  selectX.textContent = '';
  selectY.textContent = '';

  const countOpt = document.createElement('option');
  countOpt.value = '__count__';
  countOpt.textContent = 'Contagem de registros';
  selectY.appendChild(countOpt);

  for (const col of state.columns) {
    const optX = document.createElement('option');
    optX.value = String(col.index);
    optX.textContent = `${col.name} (${TYPE_LABELS[col.type]})`;
    selectX.appendChild(optX);

    if (col.type === 'numero') {
      const optY = document.createElement('option');
      optY.value = String(col.index);
      optY.textContent = `${col.name} (Número)`;
      selectY.appendChild(optY);
    }
  }
}

function renderSuggestionChips() {
  const container = dom['lista-sugestoes-graficos'];
  container.textContent = '';

  state.suggestions.forEach((suggestion, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `chip ${idx === state.activeSuggestionIndex ? 'chip--active' : ''}`;
    btn.textContent = suggestion.label;
    btn.addEventListener('click', () => applyChartSuggestion(idx));
    container.appendChild(btn);
  });
}

function applyChartSuggestion(index) {
  const suggestion = state.suggestions[index];
  if (!suggestion) return;

  state.activeSuggestionIndex = index;
  dom['chart-tipo'].value = suggestion.type;
  dom['chart-eixo-x'].value = String(suggestion.xCol);
  dom['chart-eixo-y'].value = suggestion.yCol;
  dom['chart-agregacao'].value = suggestion.agg;

  updateChartControlVisibility();
  updateActiveChipStyles(index);
  renderChart();
}

function updateActiveChipStyles(activeIdx) {
  const chips = dom['lista-sugestoes-graficos'].querySelectorAll('.chip');
  chips.forEach((chip, i) => {
    chip.classList.toggle('chip--active', i === activeIdx);
  });
}

function handleChartControlChange(event) {
  state.activeSuggestionIndex = -1;
  updateActiveChipStyles(-1);

  if (event?.target === dom['chart-tipo']) {
    const chartType = dom['chart-tipo'].value;
    const numCols = state.columns.filter((c) => c.type === 'numero' && c.stats.validCount > 0);
    if (chartType === 'histogram' && numCols.length > 0) {
      const currentX = state.columns[Number(dom['chart-eixo-x'].value)];
      if (!currentX || currentX.type !== 'numero') {
        dom['chart-eixo-x'].value = String(numCols[0].index);
      }
    } else if (chartType === 'scatter' && numCols.length >= 2) {
      const currentX = state.columns[Number(dom['chart-eixo-x'].value)];
      const currentY = dom['chart-eixo-y'].value !== '__count__' ? state.columns[Number(dom['chart-eixo-y'].value)] : null;
      if (!currentX || currentX.type !== 'numero') {
        dom['chart-eixo-x'].value = String(numCols[0].index);
      }
      if (!currentY || currentY.type !== 'numero' || currentY.index === Number(dom['chart-eixo-x'].value)) {
        const otherNum = numCols.find((c) => c.index !== Number(dom['chart-eixo-x'].value)) || numCols[0];
        dom['chart-eixo-y'].value = String(otherNum.index);
      }
    }
  }

  updateChartControlVisibility();
  renderChart();
}

function updateChartControlVisibility() {
  const chartType = dom['chart-tipo'].value;
  const yVal = dom['chart-eixo-y'].value;

  const isHistogram = chartType === 'histogram';
  const isScatter = chartType === 'scatter';

  dom['grupo-chart-y'].hidden = isHistogram;
  dom['grupo-chart-agg'].hidden = isHistogram || isScatter || yVal === '__count__';

  if (isHistogram) {
    dom['label-chart-x'].textContent = 'Coluna numérica';
  } else if (isScatter) {
    dom['label-chart-x'].textContent = 'Eixo X (Numérico)';
    dom['label-chart-y'].textContent = 'Eixo Y (Numérico)';
  } else {
    dom['label-chart-x'].textContent = 'Eixo X / Categoria';
    dom['label-chart-y'].textContent = 'Eixo Y / Valor';
  }
}

function renderChart() {
  if (typeof Chart === 'undefined') {
    showChartNotice('A biblioteca Chart.js não pôde ser carregada. Verifique sua conexão com a internet.');
    return;
  }

  hideChartNotice();

  if (state.chartInstance) {
    state.chartInstance.destroy();
    state.chartInstance = null;
  }
  state.currentChartTitle = '';
  if (dom['btn-baixar-png']) dom['btn-baixar-png'].disabled = true;

  const chartType = dom['chart-tipo'].value;
  const xIndex = Number(dom['chart-eixo-x'].value);
  const ySelection = dom['chart-eixo-y'].value;
  const agg = dom['chart-agregacao'].value;

  const xCol = state.columns[xIndex];
  if (!xCol) return;

  if (chartType === 'histogram') {
    renderHistogramChart(xCol);
    return;
  }

  if (chartType === 'scatter') {
    const yCol = ySelection !== '__count__' ? state.columns[Number(ySelection)] : null;
    renderScatterChart(xCol, yCol);
    return;
  }

  renderAggregatedChart(chartType, xCol, ySelection, agg);
}

function renderHistogramChart(col) {
  if (col.type !== 'numero' || !col.stats.validCount) {
    showChartNotice(`O histograma precisa de uma coluna do tipo Número com valores válidos. "${col.name}" é do tipo ${TYPE_LABELS[col.type]}.`);
    dom['chart-resumo-acessivel'].textContent = '';
    return;
  }

  const values = [];
  for (const row of state.rows) {
    const parsed = parseNumberValue(row.cells[col.index], col.numberLocale);
    if (parsed !== null) values.push(parsed.value);
  }

  const min = col.stats.min;
  const max = col.stats.max;

  if (min === max) {
    const title = `Distribuição de ${col.name}`;
    buildChartInstance('bar', [numberFmt.format(min)], [values.length], title, false);
    dom['chart-resumo-acessivel'].textContent = `Todos os ${integerFmt.format(values.length)} registros têm valor ${numberFmt.format(min)}.`;
    return;
  }

  const binCount = Math.min(16, Math.max(5, Math.ceil(Math.log2(values.length) + 1)));
  const binWidth = (max - min) / binCount;
  const bins = new Array(binCount).fill(0);

  for (const v of values) {
    const idx = Math.min(binCount - 1, Math.floor((v - min) / binWidth));
    bins[idx] += 1;
  }

  const labels = bins.map((_, i) => {
    const start = min + i * binWidth;
    const end = start + binWidth;
    return `${numberFmt.format(start)} – ${numberFmt.format(end)}`;
  });

  buildChartInstance('bar', labels, bins, `Distribuição de ${col.name}`, false);
  dom['chart-resumo-acessivel'].textContent =
    `Histograma da coluna "${col.name}" dividido em ${binCount} faixas (${integerFmt.format(values.length)} valores válidos).`;
}

function renderScatterChart(xCol, yCol) {
  if (xCol.type !== 'numero' || !yCol || yCol.type !== 'numero') {
    showChartNotice('O gráfico de dispersão exige duas colunas do tipo Número nos eixos X e Y.');
    dom['chart-resumo-acessivel'].textContent = '';
    return;
  }

  const points = [];
  for (const row of state.rows) {
    const px = parseNumberValue(row.cells[xCol.index], xCol.numberLocale);
    const py = parseNumberValue(row.cells[yCol.index], yCol.numberLocale);
    if (px !== null && py !== null) {
      points.push({ x: px.value, y: py.value });
    }
    if (points.length >= MAX_SCATTER_POINTS) break;
  }

  if (points.length === 0) {
    showChartNotice('Não há pares numéricos válidos suficientes para desenhar a dispersão.');
    return;
  }

  const themeColors = getChartThemeColors();
  const ctx = dom['grafico-principal'].getContext('2d');
  const title = `Dispersão: ${xCol.name} × ${yCol.name}`;
  state.currentChartTitle = title;
  if (dom['btn-baixar-png']) dom['btn-baixar-png'].disabled = false;

  state.chartInstance = new Chart(ctx, {
    type: 'scatter',
    data: {
      datasets: [{
        label: `${xCol.name} × ${yCol.name}`,
        data: points,
        backgroundColor: themeColors.accentFill,
        borderColor: themeColors.accent,
        pointRadius: 4
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: true, position: 'top', labels: { color: themeColors.text } },
        tooltip: {
          callbacks: {
            label: (ctxItem) => `${xCol.name}: ${numberFmt.format(ctxItem.parsed.x)} | ${yCol.name}: ${numberFmt.format(ctxItem.parsed.y)}`
          }
        }
      },
      scales: {
        x: {
          title: { display: true, text: xCol.name, color: themeColors.text },
          ticks: { color: themeColors.muted },
          grid: { color: themeColors.grid }
        },
        y: {
          title: { display: true, text: yCol.name, color: themeColors.text },
          ticks: { color: themeColors.muted },
          grid: { color: themeColors.grid }
        }
      }
    }
  });

  dom['chart-resumo-acessivel'].textContent =
    `Gráfico de dispersão comparando "${xCol.name}" (eixo X) e "${yCol.name}" (eixo Y) com ${integerFmt.format(points.length)} pontos válidos.`;
}

function renderAggregatedChart(chartType, xCol, ySelection, agg) {
  const isCountMode = ySelection === '__count__';
  const yCol = isCountMode ? null : state.columns[Number(ySelection)];

  const groups = new Map();

  for (const row of state.rows) {
    const rawX = row.cells[xCol.index];
    if (rawX === '') continue;

    let groupKey = rawX;
    let sortKey = rawX;

    if (xCol.type === 'data') {
      const parsedDate = parseDateValue(rawX, xCol.dateOrder);
      if (!parsedDate) continue;
      // Se intervalo > 60 dias, agrupa por Mês/Ano; senão por dia exato
      if (xCol.stats.spanDays > 60) {
        const ym = `${parsedDate.date.getUTCFullYear()}-${String(parsedDate.date.getUTCMonth() + 1).padStart(2, '0')}`;
        groupKey = formatYearMonth(ym);
        sortKey = ym;
      } else {
        groupKey = dateFmt.format(parsedDate.date);
        sortKey = parsedDate.timestamp;
      }
    }

    let yNum = 1;
    if (!isCountMode && yCol) {
      const parsedY = parseNumberValue(row.cells[yCol.index], yCol.numberLocale);
      if (parsedY === null) continue;
      yNum = parsedY.value;
    }

    if (!groups.has(groupKey)) {
      groups.set(groupKey, { label: groupKey, sortKey, values: [] });
    }
    groups.get(groupKey).values.push(yNum);
  }

  let items = Array.from(groups.values()).map((g) => ({
    label: g.label,
    sortKey: g.sortKey,
    value: aggregateValues(g.values, isCountMode ? 'count' : agg)
  }));

  if (items.length === 0) {
    showChartNotice('Não há dados válidos suficientes para montar o gráfico com essa combinação de colunas.');
    dom['chart-resumo-acessivel'].textContent = '';
    return;
  }

  if (xCol.type === 'data') {
    items.sort((a, b) => (a.sortKey > b.sortKey ? 1 : a.sortKey < b.sortKey ? -1 : 0));
  } else {
    items.sort((a, b) => b.value - a.value);
    if (items.length > MAX_CHART_CATEGORIES) {
      const top = items.slice(0, MAX_CHART_CATEGORIES);
      const rest = items.slice(MAX_CHART_CATEGORIES);
      if (isCountMode || agg === 'sum') {
        const restSum = rest.reduce((acc, item) => acc + item.value, 0);
        top.push({ label: `Outros (${rest.length})`, value: restSum });
      }
      items = top;
    }
  }

  const labels = items.map((i) => i.label);
  const data = items.map((i) => i.value);
  const aggLabels = { sum: 'Soma', avg: 'Média', count: 'Contagem', min: 'Mínimo', max: 'Máximo' };
  const seriesLabel = isCountMode
    ? `Contagem por ${xCol.name}`
    : `${aggLabels[agg]} de ${yCol.name} por ${xCol.name}`;

  const isHorizontal = chartType === 'horizontalBar';
  const actualType = isHorizontal ? 'bar' : chartType;

  buildChartInstance(actualType, labels, data, seriesLabel, isHorizontal);

  dom['chart-resumo-acessivel'].textContent =
    `${seriesLabel} (${integerFmt.format(labels.length)} categoria(s) exibida(s)).`;
}

function aggregateValues(values, agg) {
  if (agg === 'count') return values.length;
  if (agg === 'sum') return values.reduce((a, b) => a + b, 0);
  if (agg === 'avg') return values.reduce((a, b) => a + b, 0) / values.length;
  if (agg === 'min') return Math.min(...values);
  if (agg === 'max') return Math.max(...values);
  return values.length;
}

function buildChartInstance(chartType, labels, data, seriesLabel, isHorizontal) {
  const ctx = dom['grafico-principal'].getContext('2d');
  const isCircular = chartType === 'pie' || chartType === 'doughnut';
  const isLine = chartType === 'line';
  const themeColors = getChartThemeColors();

  state.currentChartTitle = seriesLabel;
  if (dom['btn-baixar-png']) dom['btn-baixar-png'].disabled = false;

  const bgColors = isCircular
    ? labels.map((_, i) => themeColors.palette[i % themeColors.palette.length])
    : isLine
      ? themeColors.lineFill
      : themeColors.barFill;

  const borderColors = isCircular
    ? themeColors.surface
    : themeColors.accent;

  state.chartInstance = new Chart(ctx, {
    type: chartType,
    data: {
      labels,
      datasets: [{
        label: seriesLabel,
        data,
        backgroundColor: bgColors,
        borderColor: borderColors,
        borderWidth: isCircular ? 2 : isLine ? 2.5 : 1,
        fill: isLine,
        tension: isLine ? 0.25 : 0,
        borderRadius: chartType === 'bar' ? 4 : 0
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      indexAxis: isHorizontal ? 'y' : 'x',
      plugins: {
        legend: {
          display: isCircular,
          position: 'bottom',
          labels: { color: themeColors.text }
        },
        tooltip: {
          callbacks: {
            label: (ctxItem) => {
              const rawVal = isCircular
                ? ctxItem.parsed
                : isHorizontal
                  ? ctxItem.parsed.x
                  : ctxItem.parsed.y;
              return `${ctxItem.label}: ${numberFmt.format(rawVal)}`;
            }
          }
        }
      },
      scales: isCircular ? {} : {
        x: {
          ticks: { color: themeColors.muted },
          grid: { display: isHorizontal, color: themeColors.grid }
        },
        y: {
          beginAtZero: true,
          ticks: { color: themeColors.muted },
          grid: { display: !isHorizontal, color: themeColors.grid }
        }
      }
    }
  });
}

function showChartNotice(message) {
  dom['chart-aviso'].textContent = message;
  dom['chart-aviso'].hidden = false;
}

function hideChartNotice() {
  dom['chart-aviso'].textContent = '';
  dom['chart-aviso'].hidden = true;
}

function downloadChartPng() {
  const sourceCanvas = dom['grafico-principal'];
  if (!state.chartInstance || !sourceCanvas || !sourceCanvas.width || !sourceCanvas.height) {
    showToast('Nenhum gráfico disponível para exportar.');
    return;
  }

  const themeColors = getChartThemeColors();
  const dpr = Math.max(1, window.devicePixelRatio || 1);
  const padX = Math.round(28 * dpr);
  const padBottom = Math.round(24 * dpr);
  const headerHeight = Math.round(76 * dpr);

  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = sourceCanvas.width + padX * 2;
  exportCanvas.height = sourceCanvas.height + headerHeight + padBottom;

  const ctx = exportCanvas.getContext('2d');
  ctx.fillStyle = themeColors.surface;
  ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);

  const title = state.currentChartTitle || 'Gráfico do CSV';
  const subtitle = state.fileName ? `Fonte: ${state.fileName}` : '';

  ctx.textBaseline = 'top';
  ctx.fillStyle = themeColors.text;
  ctx.font = `700 ${Math.round(18 * dpr)}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.fillText(title, padX, Math.round(20 * dpr), exportCanvas.width - padX * 2);

  if (subtitle) {
    ctx.fillStyle = themeColors.muted;
    ctx.font = `500 ${Math.round(12 * dpr)}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
    ctx.fillText(subtitle, padX, Math.round(46 * dpr), exportCanvas.width - padX * 2);
  }

  ctx.drawImage(sourceCanvas, padX, headerHeight);

  const slug = slugifyFilename(title);
  const downloadName = `grafico-${slug}.png`;

  const link = document.createElement('a');
  link.href = exportCanvas.toDataURL('image/png');
  link.download = downloadName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  showToast(`Gráfico salvo como "${downloadName}".`);
}

function slugifyFilename(text) {
  return String(text || 'grafico')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'grafico';
}

/* ==========================================================================
   Tabela Interativa (Busca, Filtro, Ordenação Tipada e Paginação)
   ========================================================================== */

function getProcessedTableRows() {
  const { search, filter, sortCol, sortDir } = state.table;
  const query = normalizeSearchText(search);

  let list = state.rows;

  if (filter === 'duplicates') {
    list = list.filter((r) => r.isDuplicate);
  } else if (filter === 'empty') {
    list = list.filter((r) => r.hasEmpty);
  } else if (filter === 'malformed') {
    list = list.filter((r) => r.isMalformed);
  }

  if (query) {
    list = list.filter((row) =>
      row.cells.some((cell) => normalizeSearchText(cell).includes(query))
    );
  }

  if (sortCol !== null && sortDir) {
    const col = state.columns[sortCol];
    const dir = sortDir === 'ascending' ? 1 : -1;
    list = [...list].sort((a, b) => compareCells(a.cells[sortCol], b.cells[sortCol], col) * dir);
  }

  return list;
}

function compareCells(rawA, rawB, col) {
  const emptyA = rawA === '';
  const emptyB = rawB === '';
  if (emptyA && emptyB) return 0;
  if (emptyA) return 1;
  if (emptyB) return -1;

  if (col.type === 'numero') {
    const numA = parseNumberValue(rawA, col.numberLocale);
    const numB = parseNumberValue(rawB, col.numberLocale);
    if (numA !== null && numB !== null) return numA.value - numB.value;
  }

  if (col.type === 'data') {
    const dateA = parseDateValue(rawA, col.dateOrder);
    const dateB = parseDateValue(rawB, col.dateOrder);
    if (dateA !== null && dateB !== null) return dateA.timestamp - dateB.timestamp;
  }

  return rawA.localeCompare(rawB, 'pt-BR', { numeric: true, sensitivity: 'base' });
}

function renderTable() {
  const rows = getProcessedTableRows();
  const totalRows = rows.length;
  const totalPages = Math.max(1, Math.ceil(totalRows / state.table.pageSize));

  if (state.table.page > totalPages) state.table.page = totalPages;

  const startIdx = (state.table.page - 1) * state.table.pageSize;
  const endIdx = Math.min(startIdx + state.table.pageSize, totalRows);
  const pageRows = rows.slice(startIdx, endIdx);

  renderTableHead();
  renderTableBody(pageRows);

  dom['tabela-info'].textContent = totalRows > 0
    ? `Mostrando ${integerFmt.format(startIdx + 1)}–${integerFmt.format(endIdx)} de ${integerFmt.format(totalRows)} registro(s)`
    : 'Nenhum registro encontrado para o filtro atual';

  dom['paginacao-status'].textContent = `Página ${integerFmt.format(state.table.page)} de ${integerFmt.format(totalPages)}`;
  dom['btn-pag-primeira'].disabled = state.table.page <= 1;
  dom['btn-pag-anterior'].disabled = state.table.page <= 1;
  dom['btn-pag-proxima'].disabled = state.table.page >= totalPages;
  dom['btn-pag-ultima'].disabled = state.table.page >= totalPages;
}

function renderTableHead() {
  const thead = dom['tabela-cabecalho'];
  thead.textContent = '';

  const tr = document.createElement('tr');

  const thNum = document.createElement('th');
  thNum.scope = 'col';
  thNum.className = 'th-index';
  thNum.textContent = 'Linha';
  tr.appendChild(thNum);

  state.columns.forEach((col) => {
    const th = document.createElement('th');
    th.scope = 'col';

    const isSorted = state.table.sortCol === col.index;
    const ariaSort = isSorted ? state.table.sortDir : 'none';
    th.setAttribute('aria-sort', ariaSort);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'th-sort-btn';
    btn.addEventListener('click', () => toggleSort(col.index));

    const label = document.createElement('span');
    label.textContent = col.name;

    const indicator = document.createElement('span');
    indicator.className = 'sort-indicator';
    indicator.setAttribute('aria-hidden', 'true');
    indicator.textContent = isSorted
      ? (state.table.sortDir === 'ascending' ? '▲' : '▼')
      : '⇅';

    btn.append(label, indicator);
    th.appendChild(btn);
    tr.appendChild(th);
  });

  thead.appendChild(tr);
}

function renderTableBody(pageRows) {
  const tbody = dom['tabela-corpo'];
  tbody.textContent = '';

  if (pageRows.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = state.headers.length + 1;
    td.className = 'table-empty';
    td.textContent = 'Nenhuma linha corresponde aos critérios de busca ou filtro.';
    tr.appendChild(td);
    tbody.appendChild(tr);
    return;
  }

  const fragment = document.createDocumentFragment();

  for (const row of pageRows) {
    const tr = document.createElement('tr');
    if (row.isMalformed) tr.classList.add('row--malformed');
    else if (row.isDuplicate) tr.classList.add('row--duplicate');

    const tdLine = document.createElement('td');
    tdLine.className = 'cell--mono';
    tdLine.textContent = String(row.lineNumber);

    if (row.isDuplicate) {
      const flag = document.createElement('span');
      flag.className = 'row-flag row-flag--dup';
      flag.textContent = 'DUP';
      flag.title = 'Linha duplicada exata';
      tdLine.appendChild(flag);
    }
    if (row.isMalformed) {
      const flag = document.createElement('span');
      flag.className = 'row-flag row-flag--err';
      flag.textContent = `${row.rawCount}/${state.headers.length}`;
      flag.title = `Linha com ${row.rawCount} coluna(s) (esperado: ${state.headers.length})`;
      tdLine.appendChild(flag);
    }

    tr.appendChild(tdLine);

    row.cells.forEach((cellValue, colIdx) => {
      const td = document.createElement('td');
      const colType = state.columns[colIdx]?.type;

      if (cellValue === '') {
        td.className = 'cell--empty';
        td.textContent = '—';
      } else {
        if (colType === 'numero' || colType === 'identificador' || colType === 'data') {
          td.className = 'cell--mono';
        }
        td.textContent = cellValue;
        td.title = cellValue;
      }

      tr.appendChild(td);
    });

    fragment.appendChild(tr);
  }

  tbody.appendChild(fragment);
}

function toggleSort(colIndex) {
  if (state.table.sortCol !== colIndex) {
    state.table.sortCol = colIndex;
    state.table.sortDir = 'ascending';
  } else if (state.table.sortDir === 'ascending') {
    state.table.sortDir = 'descending';
  } else {
    state.table.sortCol = null;
    state.table.sortDir = null;
  }
  state.table.page = 1;
  renderTable();
}

function getTotalPages() {
  const totalRows = getProcessedTableRows().length;
  return Math.max(1, Math.ceil(totalRows / state.table.pageSize));
}

function goToPage(pageNumber) {
  const totalPages = getTotalPages();
  state.table.page = Math.min(Math.max(1, pageNumber), totalPages);
  renderTable();
}

/* ==========================================================================
   Exportação CSV sem Duplicadas
   ========================================================================== */

function exportDeduplicatedCsv() {
  if (!state.rows.length || typeof Papa === 'undefined') return;

  const uniqueRows = state.rows.filter((r) => !r.isDuplicate).map((r) => r.cells);
  const removedCount = state.rows.length - uniqueRows.length;

  const csvOutput = Papa.unparse(
    {
      fields: state.headers,
      data: uniqueRows
    },
    {
      delimiter: state.delimiter,
      newline: '\r\n'
    }
  );

  // Inclui BOM UTF-8 para abrir corretamente com acentos no Excel
  const blob = new Blob(['\uFEFF', csvOutput], { type: 'text/csv;charset=utf-8;' });
  const downloadName = `${getBaseFileName()}-sem-duplicadas.csv`;
  triggerDownload(blob, downloadName);

  const msg = removedCount > 0
    ? `Exportado "${downloadName}" com ${integerFmt.format(uniqueRows.length)} linhas (${integerFmt.format(removedCount)} duplicada(s) removida(s)).`
    : `Exportado "${downloadName}" com ${integerFmt.format(uniqueRows.length)} linhas (não havia duplicadas).`;
  showToast(msg);
}

function getBaseFileName() {
  return state.fileName.replace(/\.[^.]+$/, '') || 'dados';
}

function triggerDownload(blob, downloadName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = downloadName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/* ==========================================================================
   Planilha Pronta para Análise (limpeza opcional, sem alterar o original)
   ========================================================================== */

function renderCleaningSection() {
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

function hasQuickAutoFixAvailable(dupCount) {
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

function evaluateReadiness() {
  const whereItems = [];
  let hasCritical = false;
  let hasReview = false;

  const totalCells = state.rows.length * state.headers.length;
  const dupCount = state.rows.filter((r) => r.isDuplicate).length;
  const malformedTotal = state.extraColumnLines.length + state.missingColumnLines.length;

  if (malformedTotal > 0) {
    hasCritical = true;
    const sample = [...state.extraColumnLines, ...state.missingColumnLines].slice(0, 5).join(', ');
    whereItems.push({
      text: `Estrutura do CSV: ${integerFmt.format(malformedTotal)} linha(s) com colunas a mais ou a menos (ex.: linhas ${sample}). Confira o separador antes de usar.`,
      actionLabel: 'Ver linhas na tabela',
      tableFilter: 'malformed'
    });
  }

  const colsWithInvalid = state.columns.filter((c) => c.invalidCount > 0);
  if (colsWithInvalid.length > 0) {
    const highInvalid = colsWithInvalid.some((c) => c.filled > 0 && c.invalidCount / c.filled >= 0.05);
    if (highInvalid) hasCritical = true;
    else hasReview = true;

    const listText = colsWithInvalid
      .slice(0, 3)
      .map((c) => `"${c.name}" (${integerFmt.format(c.invalidCount)})`)
      .join(', ');
    whereItems.push({
      text: `Valores fora do tipo esperado em ${listText}. Verifique se o tipo da coluna está certo ou se há erro de digitação.`,
      actionLabel: 'Ver colunas',
      sectionId: 'secao-colunas'
    });
  }

  if (state.dateOrderIssues.length > 0) {
    hasReview = true;
    const topIssue = state.dateOrderIssues[0];
    const extraCount = state.dateOrderIssues.length - 1;
    const extraSuffix = extraCount > 0 ? ` (+${extraCount} outro(s) par(es) de datas)` : '';
    whereItems.push({
      text: `Datas fora de ordem: "${topIssue.later}" anterior a "${topIssue.earlier}" em ${integerFmt.format(topIssue.count)} linha(s) (ex.: linhas ${topIssue.lines.join(', ')})${extraSuffix}.`,
      actionLabel: 'Ver alertas',
      sectionId: 'secao-qualidade'
    });
  }

  const colsWithEmpty = state.columns
    .filter((c) => c.empty > 0)
    .sort((a, b) => b.empty - a.empty);
  const totalEmpty = colsWithEmpty.reduce((acc, c) => acc + c.empty, 0);
  if (totalEmpty > 0) {
    const emptyPct = totalCells > 0 ? (totalEmpty / totalCells) * 100 : 0;
    if (emptyPct >= 10) hasCritical = true;
    else hasReview = true;

    const colSummary = colsWithEmpty
      .slice(0, 3)
      .map((c) => `"${c.name}" (${integerFmt.format(c.empty)})`)
      .join(', ');
    whereItems.push({
      text: `Células vazias (${percentFmt.format(emptyPct)}% do total) em ${colSummary}. Analise o motivo dos vazios antes de decidir manter, remover ou preencher.`,
      actionLabel: 'Ver vazios na tabela',
      tableFilter: 'empty'
    });
  }

  const colsWithOutliers = state.columns.filter(
    (c) => c.type === 'numero' && c.stats.outliers && c.stats.outliers.length > 0
  );
  if (colsWithOutliers.length > 0) {
    hasReview = true;
    const outSummary = colsWithOutliers
      .slice(0, 3)
      .map((c) => `"${c.name}" (${integerFmt.format(c.stats.outliers.length)})`)
      .join(', ');
    whereItems.push({
      text: `Valores atípicos (IQR) em ${outSummary}. Confira se são extremos reais, mistura de grupos (ex.: produtos) ou erros de digitação.`,
      actionLabel: 'Ver alertas',
      sectionId: 'secao-qualidade'
    });
  }

  if (dupCount > 0) {
    whereItems.push({
      text: `${integerFmt.format(dupCount)} linha(s) duplicada(s) exata(s) — podem ser removidas automaticamente ao baixar a planilha pronta.`,
      actionLabel: 'Ver duplicadas',
      tableFilter: 'duplicates'
    });
  }

  if (hasCritical) {
    return {
      status: 'critical',
      badge: 'Requer análise antes',
      title: 'Faça uma análise antes de preparar e usar esta planilha',
      description: 'Há problemas críticos de estrutura, vazios elevados ou valores inválidos que podem distorcer os resultados se não forem revisados primeiro.',
      whereItems
    };
  }

  if (hasReview) {
    return {
      status: 'review',
      badge: 'Revisar pontos específicos',
      title: 'Pode padronizar a cópia, mas analise os pontos abaixo antes de concluir',
      description: 'A estrutura está íntegra e o app pode aplicar os ajustes seguros, porém existem pontos que dependem da sua decisão de negócio.',
      whereItems
    };
  }

  if (hasQuickAutoFixAvailable(dupCount)) {
    return {
      status: 'auto',
      badge: 'Pode preparar agora',
      title: 'Planilha pode ser preparada automaticamente em 1 clique',
      description: 'Não há bloqueios manuais. Basta clicar em "Baixar planilha pronta (CSV)" para aplicar a padronização segura.',
      whereItems
    };
  }

  return {
    status: 'ready',
    badge: 'Pronta para análise',
    title: 'Planilha pronta para análise',
    description: 'Nenhum problema de qualidade ou ajuste pendente foi encontrado. Você já pode analisar os dados e gráficos diretamente.',
    whereItems: []
  };
}

function renderReadinessDiagnosis() {
  const box = dom['diagnostico-prontidao'];
  if (!box) return;

  const diagnosis = evaluateReadiness();
  box.className = `readiness-box readiness-box--${diagnosis.status}`;
  dom['diagnostico-badge'].textContent = diagnosis.badge;
  dom['diagnostico-titulo'].textContent = diagnosis.title;
  dom['diagnostico-desc'].textContent = diagnosis.description;
}

function jumpToTableFilter(filterType) {
  state.table.filter = filterType;
  state.table.search = '';
  state.table.page = 1;
  dom['select-filtro-linhas'].value = filterType;
  dom['input-busca'].value = '';
  dom['btn-limpar-busca'].hidden = true;
  renderTable();
  document.getElementById('secao-tabela')?.scrollIntoView?.({ behavior: 'smooth' });
}

function collapseWhitespace(value) {
  return value.replace(/\s+/g, ' ').trim();
}

function formatPlainNumber(value) {
  return String(Number(value.toFixed(6)));
}

function toIsoDateTime(raw, preferredOrder) {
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

function buildCleanedDataset(options) {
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

function downloadCleanedCsv() {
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

function startCleanedDownload() {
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

function buildCleaningReportText() {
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

function downloadCleaningReport() {
  const text = buildCleaningReportText();
  if (!text) return;

  const blob = new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8;' });
  const downloadName = `${getBaseFileName()}-relatorio-limpeza.txt`;
  triggerDownload(blob, downloadName);
  showToast(`Relatório "${downloadName}" baixado.`);
}

/* ==========================================================================
   Utilitários de UI e Formatação
   ========================================================================== */

function setLoading(isLoading, message = 'Analisando arquivo CSV…') {
  dom['texto-carregando'].textContent = message;
  dom['secao-carregando'].hidden = !isLoading;
  if (isLoading) {
    dom['secao-upload'].hidden = true;
    dom['painel-analise'].hidden = true;
  }
}

function showError(title, text) {
  dom['mensagem-erro-titulo'].textContent = title;
  dom['mensagem-erro-texto'].textContent = text;
  dom['mensagem-erro'].hidden = false;

  if (!state.rawBuffer) {
    dom['secao-upload'].hidden = false;
  } else {
    dom['painel-analise'].hidden = false;
  }
}

function hideError() {
  dom['mensagem-erro'].hidden = true;
}

let toastTimeout = null;
function showToast(message) {
  dom['toast'].textContent = message;
  dom['toast'].hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    dom['toast'].hidden = true;
  }, 4000);
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatYearMonth(ym) {
  const [year, month] = ym.split('-');
  const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const idx = Number(month) - 1;
  return months[idx] ? `${months[idx]}/${year}` : ym;
}

function normalizeSearchText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/* ==========================================================================
   Tema Claro e Escuro
   ========================================================================== */

function getCurrentTheme() {
  return document.documentElement?.getAttribute?.('data-theme') === 'dark' ? 'dark' : 'light';
}

function initTheme() {
  applyTheme(getCurrentTheme(), false);
}

function toggleTheme() {
  const next = getCurrentTheme() === 'dark' ? 'light' : 'dark';
  applyTheme(next, true);
}

function applyTheme(theme, persist) {
  const isDark = theme === 'dark';
  document.documentElement?.setAttribute?.('data-theme', theme);

  if (dom['btn-tema']) {
    dom['btn-tema'].setAttribute('aria-pressed', String(isDark));
    dom['btn-tema'].setAttribute('aria-label', isDark ? 'Alternar para tema claro' : 'Alternar para tema escuro');
  }
  if (dom['label-tema']) {
    dom['label-tema'].textContent = isDark ? 'Claro' : 'Escuro';
  }

  if (persist) {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignora erro caso armazenamento local esteja desabilitado
    }
  }

  if (state.columns.length > 0 && state.chartInstance) {
    renderChart();
  }
}

function getChartThemeColors() {
  const isDark = getCurrentTheme() === 'dark';
  return isDark
    ? {
        palette: CHART_PALETTE_DARK,
        accent: '#2CC59E',
        accentFill: 'rgba(44, 197, 158, 0.72)',
        barFill: 'rgba(44, 197, 158, 0.85)',
        lineFill: 'rgba(44, 197, 158, 0.16)',
        surface: '#151C24',
        text: '#EEF2F6',
        muted: '#A6B3C2',
        grid: 'rgba(238, 242, 246, 0.1)'
      }
    : {
        palette: CHART_PALETTE_LIGHT,
        accent: '#0F5C4D',
        accentFill: 'rgba(15, 92, 77, 0.72)',
        barFill: 'rgba(15, 92, 77, 0.85)',
        lineFill: 'rgba(15, 92, 77, 0.14)',
        surface: '#FFFFFF',
        text: '#14191F',
        muted: '#4A5562',
        grid: 'rgba(20, 25, 31, 0.08)'
      };
}
