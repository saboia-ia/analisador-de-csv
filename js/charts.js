import {
  MAX_CHART_CATEGORIES,
  MAX_SCATTER_POINTS,
  TYPE_LABELS,
  dateFmt,
  dom,
  formatYearMonth,
  integerFmt,
  numberFmt,
  showToast,
  slugifyFilename,
  state
} from './state.js';
import { parseDateValue, parseNumberValue } from './parser.js';
import { getChartThemeColors } from './theme.js';

export function generateChartSuggestions() {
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

export function renderChartSection() {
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

export function handleChartControlChange(event) {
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

export function renderChart() {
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

export function aggregateValues(values, agg) {
  if (agg === 'count') return values.length;
  if (values.length === 0) return 0;

  if (agg === 'sum') {
    let total = 0;
    for (let i = 0; i < values.length; i += 1) total += values[i];
    return total;
  }
  if (agg === 'avg') {
    let total = 0;
    for (let i = 0; i < values.length; i += 1) total += values[i];
    return total / values.length;
  }
  if (agg === 'min') {
    let min = values[0];
    for (let i = 1; i < values.length; i += 1) {
      if (values[i] < min) min = values[i];
    }
    return min;
  }
  if (agg === 'max') {
    let max = values[0];
    for (let i = 1; i < values.length; i += 1) {
      if (values[i] > max) max = values[i];
    }
    return max;
  }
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

  const borderColors = isCircular ? themeColors.surface : themeColors.accent;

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

export function downloadChartPng() {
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
