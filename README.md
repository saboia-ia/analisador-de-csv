# Analisador de CSV

Aplicação web **100% client-side** em HTML5, CSS3 e JavaScript puro para inspecionar, diagnosticar qualidade, gerar gráficos interativos e limpar qualquer arquivo CSV direto no navegador — sem backend, sem banco de dados e sem envio de arquivos para servidores externos.

- **Repositório:** [github.com/saboia-ia/analisador-de-csv](https://github.com/saboia-ia/analisador-de-csv)
- **Demo (GitHub Pages):** [saboia-ia.github.io/analisador-de-csv](https://saboia-ia.github.io/analisador-de-csv/)

---

## Principais Funcionalidades

- **Upload flexível e colagem (`Ctrl+V`):** envie por clique, arrastar e soltar (limite de **25 MB**), ou cole dados copiados diretamente do Excel / Google Sheets com `Ctrl+V` (tratando a primeira linha como cabeçalho, sem interferir em campos de texto).
- **Detecção automática com ajuste manual:**
  - Separadores: vírgula (`,`), ponto e vírgula (`;`), tabulação (`Tab`) e pipe (`|`).
  - Codificações: `UTF-8` e `Latin-1 (ISO-8859-1)`.
- **Inferência de tipos (padrão BR e internacional):** detecta automaticamente **Número**, **Texto**, **Data** e **Identificador** sem depender de nomes, quantidade ou ordem das colunas, permitindo alteração manual por coluna.
- **Resumo geral (KPIs), insights e tempo entre datas:** total de linhas, colunas, células vazias e duplicadas, resumo com 3 a 4 frases geradas por regras (sem IA e sem API) e cálculo automático de **tempo entre datas** (média, mediana, mínimo e máximo em dias) quando há duas ou mais colunas de data cronológicas.
- **Estatísticas específicas por tipo de coluna:**
  - *Número:* mínimo, máximo, média, mediana, soma, desvio padrão, Q1/Q3 e outliers (IQR).
  - *Texto:* valores únicos, mais frequente, tamanho médio/máximo e ranking Top 3 **clicável para filtrar a tabela**.
  - *Data:* mais antiga, mais recente, intervalo em dias, datas únicas e mês pico.
  - *Identificador:* total de únicos, taxa de unicidade, IDs repetidos e primeira/última linha.
- **Qualidade, prontidão e planilha pronta:** exibe o diagnóstico automático (se a planilha já está pronta, pode ser preparada em 1 clique ou exige revisão manual), cards de alertas acionáveis (vazios, duplicadas, outliers IQR, formatos misturados, datas fora de ordem e colunas divergentes com atalhos diretos para a tabela) e gera uma **cópia ajustada** do CSV (o original nunca é alterado) com opções marcáveis: remover duplicadas, remover espaços extras, unificar maiúsculas/minúsculas, padronizar datas (`AAAA-MM-DD`) e números (ponto decimal, sem milhar) e tratar células vazias (manter, remover linhas ou preencher). Ao gerar, exibe o resumo das alterações com opção de baixar o **relatório (.txt)**.
- **Gráficos interativos (Chart.js) com download PNG:** sugere gráficos automaticamente e permite alternar entre barras verticais, barras horizontais, linha, pizza, rosca, histograma e dispersão, escolher colunas e agregação, e baixar em **PNG** com fundo sólido e título.
- **Prévia da tabela:** busca global instantânea, filtro rápido (todas, duplicadas, vazios, colunas divergentes), ordenação tipada por cabeçalho e paginação configurável (10, 25, 50 ou 100 registros).
- **Exportação com BOM UTF-8:** o CSV gerado na seção de planilha pronta preserva o separador atual e inclui BOM UTF-8 para abertura correta de acentos no Excel.
- **Tema claro e escuro:** alternância no cabeçalho com detecção da preferência do sistema, persistência em `localStorage` e adaptação automática das cores dos gráficos.

---

## Como Executar Localmente

Inicie um servidor HTTP estático na pasta do projeto (necessário para carregar os módulos JavaScript ES):

```bash
# Clonar o repositório
git clone https://github.com/saboia-ia/analisador-de-csv.git
cd analisador-de-csv

# Servir localmente com Python 3
python -m http.server 8000

# Ou com Node.js
npx serve .
```

Acesse `http://localhost:8000` no navegador.

---

## Publicação no GitHub Pages

O projeto está estruturado na raiz para publicação estática imediata:

1. Acesse **Settings → Pages** no repositório [saboia-ia/analisador-de-csv](https://github.com/saboia-ia/analisador-de-csv).
2. Em **Build and deployment**, selecione **Deploy from a branch**.
3. Escolha a branch `main` e a pasta `/ (root)` e clique em **Save**.
4. A aplicação ficará disponível em `https://saboia-ia.github.io/analisador-de-csv/`.

---

## Estrutura do Projeto

```text
.
├── index.html          # Estrutura HTML5 semântica e acessível (com SRI nos CDNs)
├── style.css           # Design system responsivo (mobile-first) com tema claro e escuro
├── js/
│   ├── main.js         # Bootstrap, eventos, upload, colagem Ctrl+V e reprocessamento
│   ├── state.js        # Constantes, estado global, cache DOM e utilitários
│   ├── parser.js       # Detecção de encoding/separador e parsers BR/internacional
│   ├── analyzer.js     # Estatísticas, alertas, tempo entre datas, insights e prontidão
│   ├── cleaner.js      # Motor de limpeza da planilha pronta e relatório .txt
│   ├── charts.js       # Sugestões, renderização Chart.js e exportação PNG
│   ├── table.js        # Tabela paginada com cache de busca/filtro/ordenação
│   ├── render.js       # Renderização dos KPIs, alertas, intervalos e cards de coluna
│   └── theme.js        # Tema claro/escuro e cores dinâmicas dos gráficos
├── .gitignore          # Regras de arquivos ignorados no versionamento
├── LICENSE             # Licença MIT
└── README.md           # Documentação do projeto
```

---

## Tecnologias e Dependências

- **HTML5, CSS3 e JavaScript (ES6+)** — arquitetura zero-build, pronta para hospedagem estática.
- **[PapaParse 5.4.1](https://www.papaparse.com/)** — parse e exportação de CSV via CDN (versão fixada).
- **[Chart.js 4.4.7](https://www.chartjs.org/)** — gráficos responsivos e interativos via CDN (versão fixada).

---

## Privacidade e Segurança

- **Processamento 100% local:** nenhum dado do CSV é enviado para servidores externos ou APIs.
- **Proteção contra XSS:** todos os dados lidos do CSV são renderizados como texto puro (`textContent`), sem injeção em HTML.
- **Sem segredos no código:** o projeto não utiliza chaves de API, tokens ou variáveis sensíveis.
- **Limite de arquivo:** até **25 MB** por arquivo para garantir fluidez no navegador.

---

## Autor

Desenvolvido por **Guilherme Saboia** ([@saboia-ia](https://github.com/saboia-ia)).

## Licença

Distribuído sob a licença **MIT**. Consulte o arquivo [LICENSE](./LICENSE) para mais informações.
