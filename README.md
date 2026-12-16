# Analisador de CSV

Aplicação web **100% client-side** em HTML5, CSS3 e JavaScript puro para inspecionar, diagnosticar qualidade, gerar gráficos interativos e limpar qualquer arquivo CSV direto no navegador — sem backend, sem banco de dados e sem envio de arquivos para servidores externos.

- **Repositório:** [github.com/saboia-ia/analisador-de-csv](https://github.com/saboia-ia/analisador-de-csv)
- **Demo (GitHub Pages):** [saboia-ia.github.io/analisador-de-csv](https://saboia-ia.github.io/analisador-de-csv/)

---

## Principais Funcionalidades

- **Upload flexível e colagem (`Ctrl+V`):** envie por clique, arrastar e soltar (limite de **10 MB**), ou cole dados copiados diretamente do Excel / Google Sheets com `Ctrl+V` (tratando a primeira linha como cabeçalho, sem interferir em campos de texto).
- **Botão "Usar exemplo":** carrega `pedidos.csv` em um clique para demonstração imediata com valores brasileiros, vazios, outliers e duplicadas.
- **Detecção automática com ajuste manual:**
  - Separadores: vírgula (`,`), ponto e vírgula (`;`), tabulação (`Tab`) e pipe (`|`).
  - Codificações: `UTF-8` e `Latin-1 (ISO-8859-1)`.
- **Inferência de tipos (padrão BR e internacional):** detecta automaticamente **Número**, **Texto**, **Data** e **Identificador** sem depender de nomes, quantidade ou ordem das colunas, permitindo alteração manual por coluna.
- **Resumo geral (KPIs) e resumo automático por regras:** total de linhas, colunas, células vazias e duplicadas, acompanhado de 3 a 4 frases geradas por regras determinísticas (sem IA e sem API) destacando maiores valores, categoria mais frequente, células vazias e linhas duplicadas (ignorando identificadores e desconsiderando duplicadas nos cálculos).
- **Estatísticas específicas por tipo de coluna:**
  - *Número:* mínimo, máximo, média, mediana, soma, desvio padrão, Q1/Q3 e outliers (IQR).
  - *Texto:* valores únicos, mais frequente, tamanho médio/máximo e ranking Top 3.
  - *Data:* mais antiga, mais recente, intervalo em dias, datas únicas e mês pico.
  - *Identificador:* total de únicos, taxa de unicidade, IDs repetidos e primeira/última linha.
- **Alertas de qualidade:** destaca células vazias, linhas duplicadas exatas, valores atípicos via **IQR** (com exemplos mais distantes dos limites primeiro e aviso sobre falsos alertas por grupos misturados), formatos misturados/inválidos e linhas com colunas a mais ou a menos.
- **Gráficos interativos (Chart.js) com download PNG:** sugere gráficos automaticamente e permite alternar entre barras verticais, barras horizontais, linha, pizza, rosca, histograma e dispersão, escolher colunas e agregação, e baixar em **PNG** com fundo sólido e título.
- **Prévia da tabela:** busca global instantânea, filtro rápido (todas, duplicadas, vazios, colunas divergentes), ordenação tipada por cabeçalho e paginação configurável (10, 25, 50 ou 100 registros).
- **Exportação sem duplicadas:** baixa o CSV limpo mantendo o separador atual e com BOM UTF-8 para abertura correta de acentos no Excel.
- **Tema claro e escuro:** alternância no cabeçalho com detecção da preferência do sistema, persistência em `localStorage` e adaptação automática das cores dos gráficos.

---

## Como Executar Localmente

Para que o botão **Usar exemplo** (`pedidos.csv`) funcione sem restrições de CORS de arquivos abertos via `file://`, inicie um servidor HTTP estático na pasta do projeto:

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
├── index.html          # Estrutura HTML5 semântica e acessível
├── style.css           # Design system responsivo (mobile-first) com tema claro e escuro
├── script.js           # Engine de leitura, detecção, estatísticas, alertas, gráficos e tabela
├── pedidos.csv         # Conjunto de dados de exemplo (formato brasileiro)
├── scripts/
│   └── publish.ps1     # Script auxiliar para conectar e publicar no GitHub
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
- **Limite de arquivo:** até **10 MB** por arquivo para garantir fluidez no navegador.

---

## Autor

Desenvolvido por **Guilherme Saboia** ([@saboia-ia](https://github.com/saboia-ia)).

## Licença

Distribuído sob a licença **MIT**. Consulte o arquivo [LICENSE](./LICENSE) para mais informações.
