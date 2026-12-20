import {
  dom,
  integerFmt,
  normalizeSearchText,
  showToast,
  state
} from './state.js';
import { parseDateValue, parseNumberValue } from './parser.js';

let cachedKey = '';
let cachedRowsRef = null;
let cachedResult = [];

export function invalidateTableCache() {
  cachedKey = '';
  cachedRowsRef = null;
  cachedResult = [];
}

export function getProcessedTableRows() {
  const { search, filter, sortCol, sortDir } = state.table;
  const colType = sortCol !== null ? state.columns[sortCol]?.type || '' : '';
  const key = `${filter}\x1F${search}\x1F${sortCol}\x1F${sortDir}\x1F${colType}`;

  if (cachedRowsRef === state.rows && cachedKey === key) {
    return cachedResult;
  }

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

  cachedRowsRef = state.rows;
  cachedKey = key;
  cachedResult = list;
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

export function renderTable() {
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

export function toggleSort(colIndex) {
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

export function getTotalPages() {
  const totalRows = getProcessedTableRows().length;
  return Math.max(1, Math.ceil(totalRows / state.table.pageSize));
}

export function goToPage(pageNumber) {
  const totalPages = getTotalPages();
  state.table.page = Math.min(Math.max(1, pageNumber), totalPages);
  renderTable();
}

export function jumpToTableFilter(filterType) {
  state.table.filter = filterType;
  state.table.search = '';
  state.table.page = 1;
  dom['select-filtro-linhas'].value = filterType;
  dom['input-busca'].value = '';
  dom['btn-limpar-busca'].hidden = true;
  renderTable();
  document.getElementById('secao-tabela')?.scrollIntoView?.({ behavior: 'smooth' });
}

export function filterTableByCategory(categoryValue) {
  state.table.filter = 'all';
  state.table.search = categoryValue;
  state.table.page = 1;
  dom['select-filtro-linhas'].value = 'all';
  dom['input-busca'].value = categoryValue;
  dom['btn-limpar-busca'].hidden = categoryValue.length === 0;
  renderTable();
  document.getElementById('secao-tabela')?.scrollIntoView?.({ behavior: 'smooth' });
  showToast(`Tabela filtrada por "${categoryValue}".`);
}
