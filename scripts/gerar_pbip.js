// gerar_pbip.js
// -----------------------------------------------------------------------------
// Gera o projeto Power BI (.pbip) do Painel de Adesões ao SISAN em pbip/:
//   - Modelo semântico em TMDL (tabelas por Power Query lendo dados/*.csv,
//     relações *:1 com filtro único, dCalendario e TODAS as medidas de
//     dax/medidas.dax, com o comentário Qlik virando a descrição da medida)
//   - Relatório em PBIR (3 páginas com visuais e o tema tema/tema_sisan.json)
//
// Uso (na pasta do projeto):  node scripts/gerar_pbip.js
// Opcional: PASTA_DADOS="D:\outra\pasta\dados\" node scripts/gerar_pbip.js
// -----------------------------------------------------------------------------
"use strict";
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const RAIZ = path.join(__dirname, "..");
const SAIDA = path.join(RAIZ, "pbip");
const NOME = "Painel SISAN";
const MODELO = path.join(SAIDA, `${NOME}.SemanticModel`);
const RELATORIO = path.join(SAIDA, `${NOME}.Report`);
const PASTA_DADOS = process.env.PASTA_DADOS || path.join(RAIZ, "dados").replace(/\//g, "\\") + "\\";
const TEMA_BASE_DIR = "C:/Program Files/Microsoft Power BI Desktop/bin/WebView2Resources/minerva/sharedresources/BaseThemes";
const TEMA_BASE = "CY24SU10"; // tema base estável, presente no Desktop desde 2024

const V = { visual: "2.10.0", page: "2.1.0", report: "3.3.0" }; // versões dos schemas PBIR
const T = "\t";

// GUID determinístico (mesmo nome → mesmo id), para o Git não mudar a cada geração
function guid(semente) {
  const h = crypto.createHash("sha1").update("sisan:" + semente).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const idCurto = (semente) => crypto.createHash("sha1").update("v:" + semente).digest("hex").slice(0, 20);

function gravar(arq, conteudo) {
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  fs.writeFileSync(arq, typeof conteudo === "string" ? conteudo : JSON.stringify(conteudo, null, 2) + "\n", "utf8");
}
const q = (nome) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(nome) ? nome : `'${nome.replace(/'/g, "''")}'`);
const recuar = (texto, n) => texto.split(/\r?\n/).filter((l) => l.trim() !== "").map((l) => T.repeat(n) + l).join("\n");

// =============================================================================
// 1. MODELO SEMÂNTICO (TMDL)
// =============================================================================

// ---- 1.1 Medidas lidas de dax/medidas.dax ----
function lerMedidas() {
  const linhas = fs.readFileSync(path.join(RAIZ, "dax", "medidas.dax"), "utf8").split(/\r?\n/);
  const medidas = [];
  let pasta = "", comentarios = [], atual = null, calendario = null;
  const inicio = /^([^\s/\[\]()"][^=\[\]"]*?) =\s*(.*)$/;
  let sobras = [];
  const fechar = () => {
    if (!atual) return;
    // tira comentários do fim da expressão (pertencem à próxima medida)
    sobras = [];
    while (atual.expr.length && /^\s*\/\//.test(atual.expr[atual.expr.length - 1])) sobras.unshift(atual.expr.pop().replace(/^\s*\/\/\s?/, ""));
    atual.expr = atual.expr.join("\n").trim();
    if (atual.nome === "dCalendario") calendario = atual.expr; else medidas.push(atual);
    atual = null;
  };
  for (const l of linhas) {
    const secao = l.match(/^\/\/ (\d+)\. (.+)$/);
    if (secao) { fechar(); pasta = `${secao[1]}. ${secao[2].replace(/\s*\(.*\)\s*$/, "").trim()}`; comentarios = []; continue; }
    if (/^\/\/ [-=]{5,}/.test(l)) { fechar(); comentarios = []; continue; }
    if (l.trim() === "") { fechar(); comentarios = []; continue; }
    if (/^\s*\/\//.test(l) && !atual) { comentarios.push(l.replace(/^\s*\/\/\s?/, "")); continue; }
    const m = !/^(VAR|RETURN)\b/.test(l) ? l.match(inicio) : null;
    if (m && !/^\s/.test(l)) {
      fechar();
      if (!comentarios.length) comentarios = sobras;
      sobras = [];
      atual = { nome: m[1].trim(), expr: m[2] ? [m[2]] : [], descricao: comentarios.filter((c) => !/^TABELA/.test(c)), pasta };
      comentarios = [];
      continue;
    }
    if (atual) {
      if (/^\/\//.test(l) && atual.expr.length) { atual.expr.push(l); continue; }
      atual.expr.push(l);
    }
  }
  fechar();
  return { medidas, calendario };
}

function formatoDaMedida(nome) {
  if (/^Data /.test(nome)) return "dd/mm/yyyy";
  if (/^(Cor |Texto |Título |Filtros |Recorte |Município selecionado|Nota |UF com |Resolução de)/.test(nome)) return null;
  if (/^(Ranking|UFs com)/.test(nome)) return "0";
  if (/%|p\.p\./.test(nome)) return "0.0%";
  return "#,0";
}

// ---- 1.2 Tabelas importadas por Power Query ----
const csvM = (arquivo, tipos, cultura, passosExtras = "", ultimo = "Tipos") => `let
    Fonte = Csv.Document(File.Contents(PastaDados & "${arquivo}"), [Delimiter = ";", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]),
    Cabecalhos = Table.PromoteHeaders(Fonte, [PromoteAllScalars = true]),
    Tipos = Table.TransformColumnTypes(Cabecalhos, {${tipos.map(([c, t]) => `{"${c}", ${t}}`).join(", ")}}${cultura ? `, "${cultura}"` : ""})${passosExtras}
in
    ${ultimo}`;

const TM = { string: "type text", int64: "Int64.Type", double: "type number", dateTime: "type date" };

const TABELAS = [
  {
    nome: "fato_adesao",
    colunas: [
      { n: "cod_ibge", t: "string", oculta: true },
      { n: "data_adesao", t: "dateTime", fmt: "dd/mm/yyyy" },
      { n: "ano_adesao", t: "int64", resumo: "none", oculta: true },
      { n: "resolucao_num", t: "int64", resumo: "none", oculta: true },
      { n: "id_resolucao", t: "string", oculta: true },
    ],
    m(cols) {
      return csvM("fato_adesao.csv", [...cols.map((c) => [c.n, TM[c.t]]), ["resolucao", "type text"]], "en-US",
        `,\n    SemRotulo = Table.RemoveColumns(Tipos, {"resolucao"})`, "SemRotulo");
    },
  },
  {
    nome: "dim_municipio",
    colunas: [
      { n: "cod_ibge", t: "string" },
      { n: "municipio", t: "string", cat: "City" },
      { n: "uf", t: "string" },
      { n: "uf_nome", t: "string", cat: "StateOrProvince" },
      { n: "cod_uf", t: "int64", resumo: "none", oculta: true },
      { n: "regiao", t: "string", ordenar: "regiao_ordem" },
      { n: "regiao_ordem", t: "int64", resumo: "none", oculta: true },
      { n: "populacao_2022", t: "int64", resumo: "none", fmt: "#,0" },
      { n: "faixa_porte", t: "string", ordenar: "faixa_porte_ordem" },
      { n: "faixa_porte_ordem", t: "int64", resumo: "none", oculta: true },
      { n: "capital", t: "string" },
      { n: "semiarido", t: "string" },
      { n: "amazonia_legal", t: "string" },
      { n: "regiao_metropolitana", t: "string" },
      { n: "pertence_rm", t: "string" },
      { n: "local_mapa", t: "string", cat: "Place" },
      { n: "latitude", t: "double", cat: "Latitude", resumo: "none" },
      { n: "longitude", t: "double", cat: "Longitude", resumo: "none" },
      { n: "situacao", t: "string", derivada: true },
    ],
    m(cols) {
      const extra = `,
    // Mesclagem com o fato = ApplyMap do Qlik: quem tem linha no fato é "Aderido"
    Mescla = Table.NestedJoin(Tipos, {"cod_ibge"}, fato_adesao, {"cod_ibge"}, "adesao", JoinKind.LeftOuter),
    Expandida = Table.ExpandTableColumn(Mescla, "adesao", {"data_adesao"}, {"data_adesao_ref"}),
    Situacao = Table.AddColumn(Expandida, "situacao", each if [data_adesao_ref] = null then "Não aderido" else "Aderido", type text),
    Final = Table.RemoveColumns(Situacao, {"data_adesao_ref"})`;
      // en-US: latitude/longitude usam ponto decimal no CSV
      return csvM("dim_municipio.csv", cols.filter((c) => !c.derivada).map((c) => [c.n, TM[c.t]]), "en-US", extra, "Final");
    },
  },
  {
    nome: "dim_resolucao",
    colunas: [
      { n: "id_resolucao", t: "string", oculta: true },
      { n: "resolucao", t: "string", ordenar: "ordem" },
      { n: "resolucao_num", t: "int64", resumo: "none" },
      { n: "data_resolucao", t: "dateTime", fmt: "dd/mm/yyyy" },
      { n: "ano", t: "int64", resumo: "none" },
      { n: "ordem", t: "int64", resumo: "none", oculta: true },
    ],
    m(cols) { return csvM("dim_resolucao.csv", cols.map((c) => [c.n, TM[c.t]]), "en-US"); },
  },
];

function tmdlColuna(tabela, c, calculada) {
  const p = [];
  p.push(`${T}column ${q(c.n)}`);
  p.push(`${T}${T}dataType: ${c.t}`);
  if (c.oculta) p.push(`${T}${T}isHidden`);
  if (c.chave) p.push(`${T}${T}isKey`);
  if (c.fmt) p.push(`${T}${T}formatString: ${c.fmt}`);
  if (c.cat) p.push(`${T}${T}dataCategory: ${c.cat}`);
  p.push(`${T}${T}lineageTag: ${guid(tabela + "." + c.n)}`);
  p.push(`${T}${T}summarizeBy: ${c.resumo || (c.t === "string" || c.t === "dateTime" ? "none" : "sum")}`);
  if (calculada) p.push(`${T}${T}isNameInferred`);
  p.push(`${T}${T}sourceColumn: ${calculada ? `[${c.n}]` : c.n}`);
  if (c.ordenar) p.push(`${T}${T}sortByColumn: ${q(c.ordenar)}`);
  p.push("");
  p.push(`${T}${T}annotation SummarizationSetBy = Automatic`);
  return p.join("\n");
}

function gerarModelo() {
  const { medidas, calendario } = lerMedidas();
  if (!calendario) throw new Error("dCalendario não encontrada em dax/medidas.dax");
  const D = path.join(MODELO, "definition");

  gravar(path.join(MODELO, "definition.pbism"), {
    $schema: "https://developer.microsoft.com/json-schemas/fabric/item/semanticModel/definitionProperties/1.0.0/schema.json",
    version: "4.2",
    settings: {},
  });
  gravar(path.join(MODELO, ".platform"), {
    $schema: "https://developer.microsoft.com/json-schemas/fabric/gitIntegration/platformProperties/2.0.0/schema.json",
    metadata: { type: "SemanticModel", displayName: NOME },
    config: { version: "2.0", logicalId: guid("modelo-logico") },
  });

  gravar(path.join(D, "database.tmdl"), `database\n${T}compatibilityLevel: 1600\n`);

  const nomesTabelas = [...TABELAS.map((t) => t.nome), "dCalendario", "_Medidas"];
  gravar(path.join(D, "model.tmdl"), [
    "model Model",
    `${T}culture: pt-BR`,
    `${T}defaultPowerBIDataSourceVersion: powerBI_V3`,
    `${T}sourceQueryCulture: pt-BR`,
    `${T}dataAccessOptions`,
    `${T}${T}legacyRedirects`,
    `${T}${T}returnErrorValuesAsNull`,
    "",
    `annotation PBI_QueryOrder = ${JSON.stringify(["PastaDados", ...TABELAS.map((t) => t.nome), "_Medidas"])}`,
    "",
    "annotation __PBI_TimeIntelligenceEnabled = 0",
    "",
    'annotation PBI_ProTooling = ["DevMode"]',
    "",
    ...nomesTabelas.map((n) => `ref table ${q(n)}`),
    "",
  ].join("\n"));

  gravar(path.join(D, "expressions.tmdl"), [
    `/// Pasta com os CSVs tratados (com a barra \\ no final). Troque em Transformar dados → Gerenciar parâmetros.`,
    `expression PastaDados = "${PASTA_DADOS}" meta [IsParameterQuery = true, Type = "Text", IsParameterQueryRequired = true]`,
    `${T}lineageTag: ${guid("PastaDados")}`,
    "",
    `${T}annotation PBI_ResultType = Text`,
    "",
  ].join("\n"));

  // tabelas importadas
  for (const t of TABELAS) {
    gravar(path.join(D, "tables", `${t.nome}.tmdl`), [
      `table ${q(t.nome)}`,
      `${T}lineageTag: ${guid("tabela:" + t.nome)}`,
      "",
      ...t.colunas.map((c) => tmdlColuna(t.nome, c) + "\n"),
      `${T}partition ${q(t.nome)} = m`,
      `${T}${T}mode: import`,
      `${T}${T}source =`,
      recuar(t.m(t.colunas), 4),
      "",
      `${T}annotation PBI_ResultType = Table`,
      "",
    ].join("\n"));
  }

  // dCalendario (tabela calculada, marcada como tabela de datas)
  const colsCal = [
    { n: "Data", t: "dateTime", fmt: "dd/mm/yyyy", chave: true },
    { n: "Ano", t: "int64", resumo: "none" },
    { n: "Mes", t: "int64", resumo: "none", oculta: true },
    { n: "Mes Nome", t: "string", ordenar: "Mes" },
    { n: "Ano-Mes", t: "string" },
    { n: "Trimestre", t: "string" },
  ];
  gravar(path.join(D, "tables", "dCalendario.tmdl"), [
    "table dCalendario",
    `${T}dataCategory: Time`,
    `${T}lineageTag: ${guid("tabela:dCalendario")}`,
    "",
    ...colsCal.map((c) => tmdlColuna("dCalendario", c, true) + "\n"),
    `${T}partition dCalendario = calculated`,
    `${T}${T}mode: import`,
    `${T}${T}source =`,
    recuar(calendario, 4),
    "",
  ].join("\n"));

  // _Medidas: tabela "vazia" só para guardar as medidas
  const blocos = medidas.map((m) => {
    const fmt = formatoDaMedida(m.nome);
    const desc = m.descricao.map((d) => `${T}/// ${d}`.trimEnd());
    const umaLinha = !m.expr.includes("\n");
    return [
      ...desc,
      umaLinha ? `${T}measure ${q(m.nome)} = ${m.expr}` : `${T}measure ${q(m.nome)} =\n${recuar(m.expr, 3)}`,
      ...(fmt ? [`${T}${T}formatString: ${fmt}`] : []),
      `${T}${T}displayFolder: ${m.pasta}`,
      `${T}${T}lineageTag: ${guid("medida:" + m.nome)}`,
      "",
    ].join("\n");
  });
  gravar(path.join(D, "tables", "_Medidas.tmdl"), [
    "table _Medidas",
    `${T}lineageTag: ${guid("tabela:_Medidas")}`,
    "",
    ...blocos,
    tmdlColuna("_Medidas", { n: "Coluna", t: "string", oculta: true }) + "\n",
    `${T}partition _Medidas = m`,
    `${T}${T}mode: import`,
    `${T}${T}source =`,
    recuar(`let\n    Fonte = #table(type table [Coluna = text], {})\nin\n    Fonte`, 4),
    "",
    `${T}annotation PBI_ResultType = Table`,
    "",
  ].join("\n"));

  // relações: todas muitos-para-um, filtro em direção única (padrão do TMDL)
  const rel = [
    ["fato_adesao.cod_ibge", "dim_municipio.cod_ibge"],
    ["fato_adesao.data_adesao", "dCalendario.Data"],
    ["fato_adesao.id_resolucao", "dim_resolucao.id_resolucao"],
  ];
  gravar(path.join(D, "relationships.tmdl"), rel.map(([de, para]) => [
    `relationship ${guid("rel:" + de)}`,
    `${T}fromColumn: ${de.split(".").map(q).join(".")}`,
    `${T}toColumn: ${para.split(".").map(q).join(".")}`,
    "",
  ].join("\n")).join("\n"));

  return medidas;
}

// =============================================================================
// 2. RELATÓRIO (PBIR)
// =============================================================================
const SCH = "https://developer.microsoft.com/json-schemas/fabric/item/report/definition";
const lit = (v) => ({ expr: { Literal: { Value: v } } });
const txt = (s) => lit(`'${String(s).replace(/'/g, "''")}'`);
const num = (n) => lit(`${n}D`);
const bool = (b) => lit(b ? "true" : "false");
const cor = (hex) => ({ solid: { color: txt(hex) } });

const M = (p) => ({ Measure: { Expression: { SourceRef: { Entity: "_Medidas" } }, Property: p } });
const C = (t, p) => ({ Column: { Expression: { SourceRef: { Entity: t } }, Property: p } });
const Media = (t, p) => ({ Aggregation: { Expression: C(t, p), Function: 1 } });
function proj(campo, rotulo) {
  const ent = (campo.Measure || campo.Column || campo.Aggregation.Expression.Column).Expression.SourceRef.Entity;
  const prop = (campo.Measure || campo.Column || campo.Aggregation.Expression.Column).Property;
  const ref = campo.Aggregation ? `Avg(${ent}.${prop})` : `${ent}.${prop}`;
  return { field: campo, queryRef: ref, nativeQueryRef: campo.Aggregation ? `Média de ${prop}` : prop, ...(rotulo ? { displayName: rotulo } : {}) };
}
const papeis = (obj) => Object.fromEntries(Object.entries(obj).map(([papel, lista]) => [papel, { projections: lista.map((x) => (Array.isArray(x) ? proj(...x) : proj(x))) }]));

function container(titulo, extra = {}) {
  const o = {
    title: [{ properties: { show: bool(!!titulo), ...(titulo ? { text: txt(titulo) } : {}) } }],
  };
  return Object.assign(o, extra);
}

function visual(pagina, nome, pos, def) {
  const z = (pagina.visuais.length + 1) * 1000;
  pagina.visuais.push({
    $schema: `${SCH}/visualContainer/${V.visual}/schema.json`,
    name: idCurto(pagina.nome + ":" + nome),
    position: { x: pos[0], y: pos[1], z, height: pos[3], width: pos[2], tabOrder: z },
    visual: def,
  });
}

// ---- tipos de visual ----
const cartao = (titulo, medida, tamanho = 28) => ({
  visualType: "card",
  query: { queryState: papeis({ Values: [M(medida)] }) },
  objects: {
    labels: [{ properties: { fontSize: num(tamanho), color: cor("#1351B4") } }],
    categoryLabels: [{ properties: { show: bool(false) } }],
  },
  visualContainerObjects: container(titulo),
  drillFilterOtherVisuals: true,
});
const cartaoTexto = (medida, tamanho = 10, titulo = null) => ({
  visualType: "card",
  query: { queryState: papeis({ Values: [M(medida)] }) },
  objects: {
    labels: [{ properties: { fontSize: num(tamanho), color: cor("#164E84") } }],
    categoryLabels: [{ properties: { show: bool(false) } }],
    wordWrap: [{ properties: { show: bool(true) } }],
  },
  visualContainerObjects: container(titulo, { dropShadow: [{ properties: { show: bool(false) } }] }),
});
const segmentacao = (tabela, coluna, rotulo) => ({
  visualType: "slicer",
  query: { queryState: papeis({ Values: [[C(tabela, coluna), rotulo]] }) },
  objects: {
    data: [{ properties: { mode: txt("Dropdown") } }],
    header: [{ properties: { show: bool(true), text: txt(rotulo) } }],
  },
  visualContainerObjects: container(null, { dropShadow: [{ properties: { show: bool(false) } }] }),
});
const caixaTexto = (texto, tamanho, corTexto, corFundo) => ({
  visualType: "textbox",
  objects: {
    general: [{
      properties: {
        paragraphs: [{ textRuns: [{ value: texto, textStyle: { fontWeight: "bold", fontSize: `${tamanho}pt`, color: corTexto } }] }],
      },
    }],
  },
  visualContainerObjects: {
    background: [{ properties: { show: bool(true), color: cor(corFundo), transparency: num(0) } }],
    dropShadow: [{ properties: { show: bool(false) } }],
  },
});
const navegador = () => ({
  visualType: "pageNavigator",
  visualContainerObjects: { dropShadow: [{ properties: { show: bool(false) } }], background: [{ properties: { show: bool(false) } }] },
});
const matriz = (titulo, linhas, valores, ordenarPor) => ({
  visualType: "pivotTable",
  query: {
    queryState: papeis({ Rows: linhas, Values: valores }),
    ...(ordenarPor ? { sortDefinition: { sort: [{ field: ordenarPor, direction: "Descending" }], isDefaultSort: false } } : {}),
  },
  objects: {
    columnHeaders: [{ properties: { fontColor: cor("#FFFFFF"), backColor: cor("#882255"), wordWrap: bool(true) } }],
    total: [{ properties: { backColor: cor("#88CCEE"), fontColor: cor("#000000") } }],
  },
  visualContainerObjects: container(titulo),
});

// "Mapa" de pontos com gráfico de dispersão: longitude × latitude dos centroides do IBGE.
// Não depende do Azure Mapas (que pede login numa conta Power BI), então abre em qualquer Desktop.
const mapaPontos = (titulo) => ({
  visualType: "scatterChart",
  query: {
    queryState: papeis({
      Category: [[C("dim_municipio", "local_mapa"), "Município"]],
      Series: [[C("dim_municipio", "situacao"), "Situação"]],
      X: [[Media("dim_municipio", "longitude"), "Longitude"]],
      Y: [[Media("dim_municipio", "latitude"), "Latitude"]],
    }),
  },
  objects: {
    categoryAxis: [{ properties: { show: bool(false) } }],
    valueAxis: [{ properties: { show: bool(false) } }],
    bubbles: [{ properties: { bubbleSize: num(-10) } }], // pontos pequenos para não esconder os vizinhos
    legend: [{ properties: { show: bool(true), position: txt("Top") } }],
  },
  visualContainerObjects: container(titulo),
});

// Mapa do Azure: mapa de verdade, mas só aparece com login numa conta Power BI.
const mapaAzure = (titulo) => ({
  visualType: "azureMap",
  query: {
    queryState: papeis({
      Category: [[C("dim_municipio", "local_mapa"), "Município"]],
      Series: [[C("dim_municipio", "situacao"), "Situação"]],
      Y: [[Media("dim_municipio", "latitude"), "Latitude"]],
      X: [[Media("dim_municipio", "longitude"), "Longitude"]],
    }),
  },
  visualContainerObjects: container(titulo),
});

function cabecalho(pagina, titulo) {
  visual(pagina, "cabecalho", [0, 0, 1280, 56], caixaTexto(`Painel de Adesões ao SISAN · ${titulo}`, 18, "#FFFFFF", "#164E84"));
  visual(pagina, "navegador", [790, 10, 474, 36], navegador());
}

// ---- páginas ----
function paginaMonitoramento() {
  const p = { nome: "monitoramento", titulo: "Monitoramento das Adesões", visuais: [] };
  cabecalho(p, "Monitoramento das Adesões Municipais");
  const kpis = [
    ["Total de municípios no país", "Total de municípios"],
    ["Municípios aderidos ao SISAN", "Municípios aderidos"],
    ["Municípios sem adesão", "Municípios sem adesão"],
    ["% de municípios aderidos", "% de adesão"],
    ["% da população em municípios aderidos", "% da população em municípios aderidos"],
    ["Data da última resolução", "Data da última resolução"],
  ];
  kpis.forEach(([t, m], i) => visual(p, "kpi" + i, [16 + i * 208, 64, 200, 96], cartao(t, m, 26)));

  visual(p, "evolucao", [16, 168, 600, 270], {
    visualType: "lineClusteredColumnComboChart",
    query: {
      queryState: papeis({
        Category: [[C("dCalendario", "Ano"), "Ano"]],
        Y: [[M("Adesões no período"), "Adesões no ano"]],
        Y2: [[M("Aderidos (acumulado)"), "Acumulado"]],
      }),
      sortDefinition: { sort: [{ field: C("dCalendario", "Ano"), direction: "Ascending" }], isDefaultSort: false },
    },
    objects: {
      categoryAxis: [{ properties: { axisType: txt("Categorical"), showAxisTitle: bool(false) } }],
      // rótulos sem "Mil" (unidade de exibição 1 = nenhuma)
      labels: [{ properties: { show: bool(true), fontSize: num(8), labelDisplayUnits: num(1) } }],
      valueAxis: [{ properties: { labelDisplayUnits: num(1), secLabelDisplayUnits: num(1) } }],
      // colunas usam a 1ª cor do tema (verde); a linha do acumulado vai em azul-escuro
      dataPoint: [{ properties: { fill: cor("#164E84") }, selector: { metadata: "_Medidas.Aderidos (acumulado)" } }],
    },
    visualContainerObjects: container("Evolução das adesões ao Sisan"),
  });

  visual(p, "resolucoes", [16, 446, 600, 170], matriz("Resoluções de adesão por ano",
    [[C("dim_resolucao", "ano"), "Ano"], [C("dim_resolucao", "resolucao"), "Resolução"]],
    [[M("Municípios aderidos"), "Municípios"]]));

  visual(p, "mapa", [624, 168, 640, 448], mapaPontos("Situação de adesão dos municípios (verde: aderido · vermelho: não aderido)"));

  const filtros = [
    ["dim_municipio", "situacao", "Situação"], ["dim_municipio", "regiao", "Região"], ["dim_municipio", "uf", "UF"],
    ["dim_municipio", "municipio", "Município"], ["dCalendario", "Ano", "Ano de adesão"], ["dim_municipio", "capital", "Capital"],
    ["dim_municipio", "pertence_rm", "Região Metropolitana"], ["dim_municipio", "semiarido", "Semiárido"], ["dim_municipio", "amazonia_legal", "Amazônia Legal"],
  ];
  filtros.forEach(([t, c, r], i) => visual(p, "filtro" + i, [16 + i * 139, 624, 131, 56], segmentacao(t, c, r)));
  visual(p, "filtros_ativos", [16, 684, 820, 32], cartaoTexto("Filtros ativos", 10));
  visual(p, "nota", [844, 684, 420, 32], cartaoTexto("Nota dados internos", 8));
  return p;
}

function paginaPerfil() {
  const p = { nome: "perfil", titulo: "Perfil dos Aderidos", visuais: [] };
  cabecalho(p, "Perfil dos Municípios Aderidos");

  visual(p, "pct_uf", [16, 64, 420, 640], matriz("Percentual de municípios aderidos por UF",
    [[C("dim_municipio", "uf_nome"), "UF"]],
    [[M("Municípios aderidos"), "Aderidos"], [M("Total de municípios"), "Total"], [M("% de adesão"), "% aderidos"], [M("Ranking da UF (% adesão)"), "Ranking"]],
    M("% de adesão")));

  visual(p, "barras_uf", [444, 64, 400, 330], {
    visualType: "clusteredBarChart",
    query: {
      queryState: papeis({ Category: [[C("dim_municipio", "uf"), "UF"]], Y: [[M("% de adesão"), "% aderidos"]] }),
      sortDefinition: { sort: [{ field: M("% de adesão"), direction: "Descending" }], isDefaultSort: false },
    },
    objects: {
      dataPoint: [{
        properties: { fill: { solid: { color: { expr: M("Cor do % de adesão") } } } },
        selector: { data: [{ dataViewWildcard: { matchingOption: 1 } }] },
      }],
      labels: [{ properties: { show: bool(true), fontSize: num(7) } }],
      categoryAxis: [{ properties: { fontSize: num(7), showAxisTitle: bool(false) } }],
      valueAxis: [{ properties: { show: bool(false) } }],
    },
    visualContainerObjects: container("% de adesão por UF (verde ≥ 75% · azul ≥ 50% · amarelo ≥ 25%)"),
  });

  const destaques = [
    ["UFs com 100% de adesão", "UFs com 100% de adesão"], ["UF com maior % de adesão", "UF com maior % de adesão"],
    ["Capitais aderidas", "Capitais aderidas"], ["Aderidos no Semiárido", "Aderidos no Semiárido"],
  ];
  destaques.forEach(([t, m], i) => visual(p, "destaque" + i, [852 + (i % 2) * 210, 64 + Math.floor(i / 2) * 84, 202, 76], cartao(t, m, 20)));

  const valoresComSem = [[M("Municípios aderidos"), "Com adesão"], [M("Municípios sem adesão"), "Sem adesão"], [M("Total de municípios"), "Total"], [M("% de adesão"), "% aderidos"]];
  visual(p, "regiao", [852, 236, 412, 158], matriz("Municípios com e sem adesão por Grande Região",
    [[C("dim_municipio", "regiao"), "Região"]], [...valoresComSem, [M("% do total de aderidos"), "% do total"]]));

  visual(p, "porte", [444, 402, 400, 302], {
    visualType: "hundredPercentStackedColumnChart",
    query: {
      queryState: papeis({
        Category: [[C("dim_municipio", "faixa_porte"), "Porte populacional"]],
        Series: [[C("dim_municipio", "situacao"), "Situação"]],
        Y: [[M("Total de municípios"), "Municípios"]],
      }),
      sortDefinition: { sort: [{ field: C("dim_municipio", "faixa_porte"), direction: "Ascending" }], isDefaultSort: false },
    },
    objects: {
      labels: [{ properties: { show: bool(true), fontSize: num(7) } }],
      categoryAxis: [{ properties: { fontSize: num(7), showAxisTitle: bool(false) } }],
    },
    visualContainerObjects: container("Com e sem adesão por faixa de porte populacional (Censo 2022)"),
  });

  visual(p, "rm", [852, 402, 412, 150], matriz("Com e sem adesão segundo Região Metropolitana",
    [[C("dim_municipio", "pertence_rm"), "Pertence a RM?"], [C("dim_municipio", "regiao_metropolitana"), "Região Metropolitana"]], valoresComSem));

  visual(p, "populacao", [852, 560, 412, 144], matriz("Perfil da população nos municípios com e sem adesão",
    [[C("dim_municipio", "situacao"), "Situação"]],
    [[M("População total"), "População (Censo 2022)"], [M("Total de municípios"), "Municípios"]]));
  return p;
}

function paginaMunicipios() {
  const p = { nome: "municipios", titulo: "Municípios", visuais: [] };
  cabecalho(p, "Municípios");
  const filtros = [
    ["dim_municipio", "regiao", "Região"], ["dim_municipio", "uf", "UF"], ["dim_municipio", "municipio", "Município"],
    ["dim_municipio", "situacao", "Situação"], ["dim_municipio", "faixa_porte", "Porte populacional"], ["dim_resolucao", "ano", "Ano da resolução"],
  ];
  filtros.forEach(([t, c, r], i) => visual(p, "filtro" + i, [16 + i * 210, 64, 202, 56], segmentacao(t, c, r)));
  visual(p, "resumo", [16, 128, 1248, 32], cartaoTexto("Texto resumo", 12));
  visual(p, "tabela", [16, 168, 816, 536], {
    visualType: "tableEx",
    query: {
      queryState: papeis({
        Values: [
          [C("dim_municipio", "uf"), "UF"], [C("dim_municipio", "municipio"), "Município"], [C("dim_municipio", "situacao"), "Situação"],
          [M("Resolução de adesão"), "Resolução"], [M("Data de adesão"), "Data de adesão"],
          [C("dim_municipio", "populacao_2022"), "População 2022"], [C("dim_municipio", "faixa_porte"), "Porte"],
          [C("dim_municipio", "capital"), "Capital"], [C("dim_municipio", "semiarido"), "Semiárido"],
          [C("dim_municipio", "amazonia_legal"), "Amazônia Legal"], [C("dim_municipio", "regiao_metropolitana"), "Região Metropolitana"],
        ],
      }),
      sortDefinition: { sort: [{ field: C("dim_municipio", "uf"), direction: "Ascending" }, { field: C("dim_municipio", "municipio"), direction: "Ascending" }], isDefaultSort: false },
    },
    objects: {
      columnHeaders: [{ properties: { fontColor: cor("#FFFFFF"), backColor: cor("#882255") } }],
      total: [{ properties: { totals: bool(false) } }],
      values: [{
        properties: { fontColor: { solid: { color: { expr: M("Cor da situação") } } } },
        selector: { data: [{ dataViewWildcard: { matchingOption: 1 } }], metadata: "dim_municipio.situacao" },
      }],
    },
    visualContainerObjects: container("Situação de adesão dos municípios"),
  });
  visual(p, "mapa_azure", [840, 168, 424, 536], mapaAzure("Mapa do Azure (aparece com login na conta Power BI)"));
  return p;
}

function gerarRelatorio() {
  const D = path.join(RELATORIO, "definition");
  gravar(path.join(RELATORIO, "definition.pbir"), {
    $schema: "https://developer.microsoft.com/json-schemas/fabric/item/report/definitionProperties/2.0.0/schema.json",
    version: "4.0",
    datasetReference: { byPath: { path: `../${NOME}.SemanticModel` } },
  });
  gravar(path.join(RELATORIO, ".platform"), {
    $schema: "https://developer.microsoft.com/json-schemas/fabric/gitIntegration/platformProperties/2.0.0/schema.json",
    metadata: { type: "Report", displayName: NOME },
    config: { version: "2.0", logicalId: guid("relatorio-logico") },
  });

  // temas: base (copiado do Desktop instalado) + personalizado (tema/tema_sisan.json)
  const RES = path.join(RELATORIO, "StaticResources");
  const base = path.join(TEMA_BASE_DIR, `${TEMA_BASE}.json`);
  if (!fs.existsSync(base)) throw new Error("Tema base não encontrado: " + base);
  gravar(path.join(RES, "SharedResources", "BaseThemes", `${TEMA_BASE}.json`), fs.readFileSync(base, "utf8"));
  gravar(path.join(RES, "RegisteredResources", "tema_sisan.json"), fs.readFileSync(path.join(RAIZ, "tema", "tema_sisan.json"), "utf8"));

  gravar(path.join(D, "version.json"), { $schema: `${SCH}/versionMetadata/1.0.0/schema.json`, version: "2.0.0" });
  gravar(path.join(D, "report.json"), {
    $schema: `${SCH}/report/${V.report}/schema.json`,
    themeCollection: {
      baseTheme: { name: TEMA_BASE, reportVersionAtImport: V, type: "SharedResources" },
      customTheme: { name: "tema_sisan.json", reportVersionAtImport: V, type: "RegisteredResources" },
    },
    resourcePackages: [
      { name: "SharedResources", type: "SharedResources", items: [{ name: TEMA_BASE, path: `BaseThemes/${TEMA_BASE}.json`, type: "BaseTheme" }] },
      { name: "RegisteredResources", type: "RegisteredResources", items: [{ name: "tema_sisan.json", path: "tema_sisan.json", type: "CustomTheme" }] },
    ],
    settings: {
      useStylableVisualContainerHeader: true,
      defaultDrillFilterOtherVisuals: true,
      allowChangeFilterTypes: true,
      useEnhancedTooltips: true,
      useDefaultAggregateDisplayName: true,
    },
  });

  const paginas = [paginaMonitoramento(), paginaPerfil(), paginaMunicipios()];
  gravar(path.join(D, "pages", "pages.json"), {
    $schema: `${SCH}/pagesMetadata/1.1.0/schema.json`,
    pageOrder: paginas.map((p) => p.nome),
    activePageName: paginas[0].nome,
  });
  for (const p of paginas) {
    gravar(path.join(D, "pages", p.nome, "page.json"), {
      $schema: `${SCH}/page/${V.page}/schema.json`,
      name: p.nome,
      displayName: p.titulo,
      displayOption: "FitToPage",
      height: 720,
      width: 1280,
    });
    for (const v of p.visuais) gravar(path.join(D, "pages", p.nome, "visuals", v.name, "visual.json"), v);
  }
  return paginas;
}

// =============================================================================
fs.rmSync(path.join(SAIDA, `${NOME}.SemanticModel`), { recursive: true, force: true });
fs.rmSync(path.join(SAIDA, `${NOME}.Report`), { recursive: true, force: true });
gravar(path.join(SAIDA, `${NOME}.pbip`), {
  $schema: "https://developer.microsoft.com/json-schemas/fabric/pbip/pbipProperties/1.0.0/schema.json",
  version: "1.0",
  artifacts: [{ report: { path: `${NOME}.Report` } }],
  settings: { enableAutoRecovery: true },
});
gravar(path.join(SAIDA, ".gitignore"), "**/.pbi/localSettings.json\n**/.pbi/cache.abf\n");
const medidas = gerarModelo();
const paginas = gerarRelatorio();
console.log(`Projeto gerado em ${SAIDA}`);
console.log(`  Medidas: ${medidas.length}`);
console.log(`  Páginas: ${paginas.map((p) => `${p.titulo} (${p.visuais.length} visuais)`).join(", ")}`);
console.log(`  PastaDados: ${PASTA_DADOS}`);
