import {
  DELIMITER_LABELS,
  ENCODING_LABELS,
  LARGE_FILE_WARNING_BYTES,
  MAX_FILE_SIZE_BYTES,
  SEARCH_DEBOUNCE_MS,
  cacheDomElements,
  dom,
  formatBytes,
  hideError,
  setLoading,
  showError,
  showToast,
  state
} from './state.js';
import {
  decodeBuffer,
  detectDelimiter,
  detectEncoding,
  looksLikeBinary,
  normalizeHeaders
} from './parser.js';
import { analyzeAllColumns } from './analyzer.js';
import { downloadCleaningReport, startCleanedDownload } from './cleaner.js';
import {
  downloadChartPng,
  generateChartSuggestions,
  handleChartControlChange,
  renderChart
} from './charts.js';
import {
  getTotalPages,
  goToPage,
  invalidateTableCache,
  renderTable
} from './table.js';
import { initTheme, toggleTheme } from './theme.js';
import { renderAll } from './render.js';

if (typeof document !== 'undefined') {
  document.addEventListener('DOMContentLoaded', () => {
    cacheDomElements();
    initTheme();
    bindEvents();
  });
}

export function bindEvents() {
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
  dom['btn-tema'].addEventListener('click', () => toggleTheme(renderChart));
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

export async function handleSelectedFile(file) {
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

function isEditableElement(el) {
  if (!el || typeof el !== 'object') return false;
  const tag = String(el.tagName || '').toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return typeof el.closest === 'function' && Boolean(el.closest('input, textarea, select, [contenteditable="true"]'));
}

export function handleGlobalPaste(event) {
  if (isEditableElement(event.target) || isEditableElement(document.activeElement)) {
    return;
  }

  const pastedText = event.clipboardData?.getData('text/plain') || '';
  if (!pastedText.trim()) return;

  const nonEmptyLines = pastedText
    .split(/\r\n|\n|\r/)
    .filter((line) => line.trim().length > 0);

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

export function initializeDataset(buffer, fileName, fileSize) {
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

export function reprocessFromBuffer() {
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

  invalidateTableCache();
  analyzeAllColumns(generateChartSuggestions);
  renderAll();
  setLoading(false);
}
