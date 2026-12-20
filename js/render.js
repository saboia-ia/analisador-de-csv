import {
  DELIMITER_LABELS,
  ENCODING_LABELS,
  TYPE_LABELS,
  dateFmt,
  dom,
  integerFmt,
  numberFmt,
  percentFmt,
  formatBytes,
  showToast,
  state
} from './state.js';
import { analyzeAllColumns } from './analyzer.js';
import { renderCleaningSection } from './cleaner.js';
import { generateChartSuggestions, renderChartSection } from './charts.js';
import {
  filterTableByCategory,
  invalidateTableCache,
  jumpToTableFilter,
  renderTable
} from './table.js';

export function renderAll() {
  dom['secao-upload'].hidden = true;
  dom['painel-analise'].hidden = false;
  dom['topbar-actions'].hidden = false;

  renderFileBar();
  renderKpis();
  renderInsights();
  renderDateIntervals();
  renderQualityAlerts();
  renderCleaningSection();
  renderColumnsGrid();
  renderChartSection();
  renderTable();
}

export function renderFileBar() {
  dom['nome-arquivo'].textContent = state.fileName;
  dom['tamanho-arquivo'].textContent = formatBytes(state.fileSize);
  dom['select-separador'].value = state.delimiter;
  dom['select-codificacao'].value = state.encoding;

  const sepNote = state.delimiter === state.detectedDelimiter ? 'automático' : 'manual';
  const encNote = state.encoding === state.detectedEncoding ? 'automática' : 'manual';
  dom['deteccao-resumo'].textContent =
    `Separador: ${DELIMITER_LABELS[state.delimiter]} (${sepNote}) • Codificação: ${ENCODING_LABELS[state.encoding]} (${encNote})`;
}

export function renderKpis() {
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
  dom['kpi-colunas-sub'].textContent = countByType();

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

export function renderInsights() {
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

export function renderDateIntervals() {
  const card = dom['card-intervalos-datas'];
  const grid = dom['grid-intervalos-datas'];
  if (!card || !grid) return;

  grid.textContent = '';

  if (!state.dateIntervals || state.dateIntervals.length === 0) {
    card.hidden = true;
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const item of state.dateIntervals) {
    const box = document.createElement('div');
    box.className = 'interval-item';

    const title = document.createElement('p');
    title.className = 'interval-item__title';
    title.textContent = `${item.earlier} → ${item.later}`;

    const dl = document.createElement('dl');
    dl.className = 'interval-item__metrics';

    const pairs = [
      ['Média', `${numberFmt.format(item.meanDays)} dia(s)`],
      ['Mediana', `${numberFmt.format(item.medianDays)} dia(s)`],
      ['Mín / Máx', `${numberFmt.format(item.minDays)} / ${numberFmt.format(item.maxDays)} dia(s)`]
    ];

    for (const [label, value] of pairs) {
      const metric = document.createElement('div');
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = value;
      metric.append(dt, dd);
      dl.appendChild(metric);
    }

    const foot = document.createElement('p');
    foot.className = 'interval-item__foot';
    foot.textContent = item.negativeCount > 0
      ? `Base: ${integerFmt.format(item.validPairs)} pares válidos (${integerFmt.format(item.negativeCount)} fora de ordem ignorados)`
      : `Base: ${integerFmt.format(item.validPairs)} pares válidos`;

    box.append(title, dl, foot);
    fragment.appendChild(box);
  }

  grid.appendChild(fragment);
  card.hidden = false;
}

export function renderQualityAlerts() {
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

export function renderColumnsGrid() {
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
      invalidateTableCache();
      analyzeAllColumns(generateChartSuggestions);
      renderKpis();
      renderInsights();
      renderDateIntervals();
      renderQualityAlerts();
      renderCleaningSection();
      renderColumnsGrid();
      renderChartSection();
      renderTable();
      showToast(`Coluna "${col.name}" definida como ${TYPE_LABELS[event.target.value]}.`);
    });

    top.append(titleWrap, select);
    card.appendChild(top);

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

    // Top 3 valores clicáveis para filtrar a tabela
    if (col.type === 'texto' && col.stats.topValues && col.stats.topValues.length > 0) {
      const topBox = document.createElement('div');
      topBox.className = 'top-values';

      const topTitle = document.createElement('p');
      topTitle.className = 'top-values__title';
      topTitle.textContent = 'Valores mais frequentes (clique para filtrar)';
      topBox.appendChild(topTitle);

      for (const entry of col.stats.topValues) {
        const rowBtn = document.createElement('button');
        rowBtn.type = 'button';
        rowBtn.className = 'freq-row freq-row--btn';
        rowBtn.setAttribute('aria-label', `Filtrar tabela por ${entry.label}`);
        rowBtn.addEventListener('click', () => filterTableByCategory(entry.label));

        const lbl = document.createElement('span');
        lbl.className = 'freq-row__label';
        lbl.textContent = entry.label;
        lbl.title = entry.label;

        const val = document.createElement('span');
        val.className = 'freq-row__val';
        val.textContent = `${integerFmt.format(entry.count)} (${percentFmt.format(entry.pct)}%)`;

        const track = document.createElement('span');
        track.className = 'freq-row__track';
        track.setAttribute('aria-hidden', 'true');
        const trackFill = document.createElement('span');
        trackFill.className = 'freq-row__fill';
        trackFill.style.width = `${entry.pct.toFixed(1)}%`;
        track.appendChild(trackFill);

        rowBtn.append(lbl, val, track);
        topBox.appendChild(rowBtn);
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

  return [
    ['Únicos', integerFmt.format(col.uniqueCount)],
    ['Mais comum', col.stats.mostFrequent ? `${col.stats.mostFrequent[0]} (${col.stats.mostFrequent[1]})` : '—'],
    ['Tam. médio', `${numberFmt.format(col.stats.avgLength)} car.`],
    ['Tam. máximo', `${integerFmt.format(col.stats.maxLength)} car.`]
  ];
}
