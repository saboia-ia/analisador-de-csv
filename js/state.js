export const LARGE_FILE_WARNING_BYTES = 10 * 1024 * 1024;
export const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_CHART_CATEGORIES = 12;
export const MAX_SCATTER_POINTS = 2000;
export const SEARCH_DEBOUNCE_MS = 150;
export const MAX_DATE_ORDER_COLUMNS = 10;
export const DATE_ORDER_MIN_RATIO = 0.97;
export const DATE_ORDER_MIN_PAIRS = 10;
export const DATE_INTERVAL_MIN_RATIO = 0.8;
export const DATE_INTERVAL_MIN_PAIRS = 5;
export const MAX_DATE_INTERVAL_CARDS = 6;
export const EMPTY_TEXT_FILL = 'Não informado';
export const THEME_STORAGE_KEY = 'csv-analyzer-theme';

export const SUPPORTED_DELIMITERS = [',', ';', '\t', '|'];

export const DELIMITER_LABELS = {
  ',': 'Vírgula (,)',
  ';': 'Ponto e vírgula (;)',
  '\t': 'Tabulação (Tab)',
  '|': 'Pipe (|)'
};

export const ENCODING_LABELS = {
  'utf-8': 'UTF-8',
  'iso-8859-1': 'Latin-1 (ISO-8859-1)'
};

export const TYPE_LABELS = {
  numero: 'Número',
  texto: 'Texto',
  data: 'Data',
  identificador: 'Identificador'
};

export const CHART_PALETTE_LIGHT = [
  '#0F5C4D', '#C26D1F', '#2563EB', '#B42318', '#15803D',
  '#7C522B', '#0E7490', '#475569', '#A16207', '#1E3A8A',
  '#3F6212', '#9A3412', '#64748B'
];

export const CHART_PALETTE_DARK = [
  '#2CC59E', '#F59E0B', '#60A5FA', '#F87171', '#4ADE80',
  '#E09F5A', '#38BDF8', '#94A3B8', '#FACC15', '#818CF8',
  '#A3E635', '#FB923C', '#CBD5E1'
];

export const numberFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
export const integerFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });
export const percentFmt = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
export const dateFmt = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC' });

export const state = {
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
  dateIntervals: [],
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

export const dom = {};

export function cacheDomElements() {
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
    'card-intervalos-datas', 'grid-intervalos-datas',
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

export function setLoading(isLoading, message = 'Analisando arquivo CSV…') {
  dom['texto-carregando'].textContent = message;
  dom['secao-carregando'].hidden = !isLoading;
  if (isLoading) {
    dom['secao-upload'].hidden = true;
    dom['painel-analise'].hidden = true;
  }
}

export function showError(title, text) {
  dom['mensagem-erro-titulo'].textContent = title;
  dom['mensagem-erro-texto'].textContent = text;
  dom['mensagem-erro'].hidden = false;

  if (!state.rawBuffer) {
    dom['secao-upload'].hidden = false;
  } else {
    dom['painel-analise'].hidden = false;
  }
}

export function hideError() {
  dom['mensagem-erro'].hidden = true;
}

let toastTimeout = null;
export function showToast(message) {
  dom['toast'].textContent = message;
  dom['toast'].hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => {
    dom['toast'].hidden = true;
  }, 4000);
}

export function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatYearMonth(ym) {
  const [year, month] = ym.split('-');
  const months = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
  const idx = Number(month) - 1;
  return months[idx] ? `${months[idx]}/${year}` : ym;
}

export function normalizeSearchText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export function getBaseFileName() {
  return state.fileName.replace(/\.[^.]+$/, '') || 'dados';
}

export function triggerDownload(blob, downloadName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = downloadName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function slugifyFilename(text) {
  return String(text || 'grafico')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'grafico';
}
