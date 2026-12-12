// preparar_dados.js
// -----------------------------------------------------------------------------
// Gera os CSVs tratados do projeto "Painel de Adesões ao SISAN em Power BI"
// a partir dos arquivos públicos guardados em dados/brutos/.
//
// Uso (na pasta do projeto, com Node 18+):
//   node scripts/preparar_dados.js
//
// Entradas (dados/brutos/):
//   adesoes_sisan_extraido_do_pdf.csv        adesões extraídas do PDF do MDS (2.568 linhas)
//   ibge_localidades_municipios.json         API de localidades do IBGE
//   sidra_4709_pop2022.json                  SIDRA tabela 4709, variável 93 (Censo 2022)
//   lista_municipios_Semiarido_2022.xlsx     IBGE/SUDENE, Semiárido (atualização 2022)
//   Composicao_RM_2025.xlsx                  IBGE, composição das Regiões Metropolitanas 2025
//   Municipios_da_Amazonia_Legal_2024.ods    IBGE, Amazônia Legal 2024
//   ibge_malha_municipios_qualidade_minima.geojson  IBGE API de malhas v3 (centroides p/ o mapa)
//
// Saídas (dados/):
//   dim_municipio.csv, fato_adesao.csv, dim_resolucao.csv, dim_uf.csv
//
// Sem dependências externas: o leitor de .xlsx/.ods abaixo usa só zlib do Node.
// -----------------------------------------------------------------------------
"use strict";
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const RAIZ = path.join(__dirname, "..");
const BRUTOS = path.join(RAIZ, "dados", "brutos");
const SAIDA = path.join(RAIZ, "dados");
const ler = (f) => fs.readFileSync(path.join(BRUTOS, f));

// ---------- leitor mínimo de ZIP (xlsx e ods são arquivos zip) ----------
function lerZip(buf) {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  const total = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const arquivos = {};
  for (let i = 0; i < total; i++) {
    const metodo = buf.readUInt16LE(p + 10);
    const tamComp = buf.readUInt32LE(p + 20);
    const nLen = buf.readUInt16LE(p + 28), xLen = buf.readUInt16LE(p + 30), cLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const nome = buf.slice(p + 46, p + 46 + nLen).toString("utf8");
    const ini = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const dados = buf.slice(ini, ini + tamComp);
    arquivos[nome] = () => (metodo === 0 ? dados : zlib.inflateRawSync(dados)).toString("utf8");
    p += 46 + nLen + xLen + cLen;
  }
  return arquivos;
}
const xmlDec = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

function lerXlsx(buf, planilha = 1) {
  const z = lerZip(buf);
  const ss = z["xl/sharedStrings.xml"]
    ? [...z["xl/sharedStrings.xml"]().matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
        xmlDec([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")))
    : [];
  const xml = z[`xl/worksheets/sheet${planilha}.xml`]();
  const col = (ref) => [...ref.replace(/\d+/g, "")].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const linhas = [];
  for (const r of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const linha = [];
    for (const c of r[1].matchAll(/<c r="([A-Z]+\d+)"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const tipo = (c[2].match(/t="(\w+)"/) || [])[1];
      let v = ((c[3] || "").match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      if (tipo === "inlineStr") v = ((c[3] || "").match(/<t[^>]*>([\s\S]*?)<\/t>/) || [])[1];
      if (v === undefined) continue;
      linha[col(c[1])] = tipo === "s" ? ss[+v] : xmlDec(v);
    }
    linhas.push(linha);
  }
  return linhas;
}

// ODS: só precisamos da 1ª coluna (CD_MUN) da 1ª tabela.
function lerOdsPrimeiraColuna(buf) {
  const xml = lerZip(buf)["content.xml"]();
  const tabela = xml.match(/<table:table [\s\S]*?<\/table:table>/)[0];
  return [...tabela.matchAll(/<table:table-row[^>]*>([\s\S]*?)<\/table:table-row>/g)].map((r) => {
    const c = r[1].match(/<table:table-cell[^>]*?(?:\/>|>([\s\S]*?)<\/table:table-cell>)/);
    const t = c && c[1] ? c[1].match(/<text:p>([\s\S]*?)<\/text:p>/) : null;
    return t ? xmlDec(t[1]) : "";
  });
}

// ---------- utilitários ----------
const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[’'`´]/g, "'").replace(/-/g, " ").replace(/\s+/g, " ").trim();
function lerCsv(buf) {
  const [cab, ...linhas] = buf.toString("utf8").replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean).map((l) => l.split(";"));
  return linhas.map((l) => Object.fromEntries(cab.map((c, i) => [c, l[i]])));
}
function gravarCsv(nome, linhas, colunas) {
  const esc = (v) => { v = v == null ? "" : String(v); return /[;"\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const txt = "\uFEFF" + [colunas.join(";"), ...linhas.map((r) => colunas.map((c) => esc(r[c])).join(";"))].join("\r\n") + "\r\n";
  fs.writeFileSync(path.join(SAIDA, nome), txt, "utf8");
  console.log(`  ${nome}: ${linhas.length} linhas`);
}

// ---------- 1. Municípios (IBGE) ----------
const ibge = JSON.parse(ler("ibge_localidades_municipios.json"));
const ufDe = (m) => (m.microrregiao && m.microrregiao.mesorregiao.UF) || m["regiao-imediata"]["regiao-intermediaria"].UF;

// População, Censo 2022 (SIDRA 4709 / v93). Municípios criados depois do Censo ficam vazios.
const pop = {};
JSON.parse(ler("sidra_4709_pop2022.json")).slice(1).forEach((r) => { if (/^\d+$/.test(r.V)) pop[r.D1C] = +r.V; });

// Semiárido (atualização 2022)
const semiarido = new Set(lerXlsx(ler("lista_municipios_Semiarido_2022.xlsx")).slice(1).map((r) => String(r[0]).trim()).filter((c) => /^\d{7}$/.test(c)));

// Amazônia Legal 2024
const amazonia = new Set(lerOdsPrimeiraColuna(ler("Municipios_da_Amazonia_Legal_2024.ods")).filter((c) => /^\d{7}$/.test(c.trim())).map((c) => c.trim()));

// Regiões Metropolitanas 2025: só as linhas cuja categoria é "Região Metropolitana ..."
// (fora: RIDEs, colares, entornos e áreas de expansão). Um município fica com a 1ª RM listada.
const rmLinhas = lerXlsx(ler("Composicao_RM_2025.xlsx"));
const iCat = rmLinhas[0].indexOf("NOME_CATMETROPOL"), iMun = rmLinhas[0].indexOf("COD_MUN");
const rm = {};
rmLinhas.slice(1).forEach((r) => {
  const cat = String(r[iCat] || "").trim();
  if (/^Região Metropolitana/i.test(cat) && !rm[r[iMun]]) rm[String(r[iMun]).trim()] = cat;
});

// Coordenadas para o mapa: CENTROIDE do polígono municipal (malha IBGE, qualidade mínima).
// ⚠ Aproximação: é o centro geométrico do território, não a sede do município.
// Em multipolígonos, usa o maior polígono. Municípios fora da malha ficam sem coordenada.
function centroide(aneis) {
  const r = aneis[0]; let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const f = r[j][0] * r[i][1] - r[i][0] * r[j][1];
    a += f; cx += (r[j][0] + r[i][0]) * f; cy += (r[j][1] + r[i][1]) * f;
  }
  a /= 2;
  return { area: Math.abs(a), lon: cx / (6 * a), lat: cy / (6 * a) };
}
const coords = {};
JSON.parse(ler("ibge_malha_municipios_qualidade_minima.geojson")).features.forEach((f) => {
  const polis = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
  const c = polis.map(centroide).sort((x, y) => y.area - x.area)[0];
  coords[f.properties.codarea] = { lat: c.lat.toFixed(5), lon: c.lon.toFixed(5) };
});

// Capitais das 27 UFs (nome + UF; o código vem do IBGE)
const CAPITAIS = {
  AC: "Rio Branco", AL: "Maceió", AP: "Macapá", AM: "Manaus", BA: "Salvador", CE: "Fortaleza", DF: "Brasília",
  ES: "Vitória", GO: "Goiânia", MA: "São Luís", MT: "Cuiabá", MS: "Campo Grande", MG: "Belo Horizonte", PA: "Belém",
  PB: "João Pessoa", PR: "Curitiba", PE: "Recife", PI: "Teresina", RJ: "Rio de Janeiro", RN: "Natal",
  RS: "Porto Alegre", RO: "Porto Velho", RR: "Boa Vista", SC: "Florianópolis", SP: "São Paulo", SE: "Aracaju", TO: "Palmas",
};

// Faixas de porte populacional (mesmos cortes usados pelo IBGE na MUNIC)
const FAIXAS = [
  [5000, "1. Até 5 mil", 1], [10000, "2. De 5.001 a 10 mil", 2], [20000, "3. De 10.001 a 20 mil", 3],
  [50000, "4. De 20.001 a 50 mil", 4], [100000, "5. De 50.001 a 100 mil", 5], [500000, "6. De 100.001 a 500 mil", 6],
  [Infinity, "7. Mais de 500 mil", 7],
];
const faixa = (p) => (p == null ? ["8. Sem dado (criado após o Censo 2022)", 8] : FAIXAS.find(([lim]) => p <= lim).slice(1));

const ORDEM_REGIAO = { Norte: 1, Nordeste: 2, Sudeste: 3, Sul: 4, "Centro-Oeste": 5 };
const dimMun = ibge.map((m) => {
  const uf = ufDe(m), cod = String(m.id), p = pop[cod] ?? null, [faixaNome, faixaOrdem] = faixa(p);
  return {
    cod_ibge: cod, municipio: m.nome, uf: uf.sigla, uf_nome: uf.nome, cod_uf: uf.id,
    regiao: uf.regiao.nome, regiao_ordem: ORDEM_REGIAO[uf.regiao.nome],
    populacao_2022: p ?? "",
    faixa_porte: faixaNome, faixa_porte_ordem: faixaOrdem,
    capital: norm(CAPITAIS[uf.sigla]) === norm(m.nome) ? "Sim" : "Não",
    semiarido: semiarido.has(cod) ? "Sim" : "Não",
    amazonia_legal: amazonia.has(cod) ? "Sim" : "Não",
    regiao_metropolitana: rm[cod] || "Não pertence a RM",
    pertence_rm: rm[cod] ? "Sim" : "Não",
    local_mapa: `${m.nome}, ${uf.sigla}, Brasil`,
    latitude: coords[cod] ? coords[cod].lat : "",
    longitude: coords[cod] ? coords[cod].lon : "",
  };
}).sort((a, b) => a.cod_ibge.localeCompare(b.cod_ibge));
const codigos = new Set(dimMun.map((d) => d.cod_ibge));

// ---------- 2. Adesões (PDF do MDS já extraído) ----------
// A numeração das resoluções recomeça a cada ano (ex.: "Nº 4" existe em 2024 e em 2025),
// então a chave da resolução é número + data.
const adesoes = lerCsv(ler("adesoes_sisan_extraido_do_pdf.csv"));
const fato = adesoes.map((a) => {
  const n = +a.resolucao, ano = a.data.slice(0, 4);
  return {
    cod_ibge: a.cod_ibge, data_adesao: a.data, ano_adesao: ano,
    resolucao_num: n, id_resolucao: `${a.data}#${n}`,
    resolucao: `Resolução nº ${n}/${ano}`,
  };
});

// dim_resolucao: uma linha por resolução (número + data)
const resol = {};
fato.forEach((f) => {
  resol[f.id_resolucao] = resol[f.id_resolucao] || { id_resolucao: f.id_resolucao, resolucao: f.resolucao, resolucao_num: f.resolucao_num, data_resolucao: f.data_adesao, ano: f.ano_adesao };
});
const dimResol = Object.values(resol).sort((a, b) => a.data_resolucao.localeCompare(b.data_resolucao) || a.resolucao_num - b.resolucao_num);
// Rótulos únicos ("nº 4/2024" pode, em tese, repetir no mesmo ano com datas diferentes)
const rotulos = {};
dimResol.forEach((r) => { rotulos[r.resolucao] = (rotulos[r.resolucao] || 0) + 1; });
dimResol.forEach((r) => { if (rotulos[r.resolucao] > 1) r.resolucao += ` (${r.data_resolucao.split("-").reverse().join("/")})`; });
dimResol.forEach((r, i) => (r.ordem = i + 1));

// dim_uf: total de municípios por UF ajuda no "% de adesão" e no mapa por UF
const ufs = {};
dimMun.forEach((d) => {
  ufs[d.uf] = ufs[d.uf] || { uf: d.uf, uf_nome: d.uf_nome, cod_uf: d.cod_uf, regiao: d.regiao, regiao_ordem: d.regiao_ordem, local_mapa_uf: `${d.uf_nome}, Brasil` };
});

// ---------- 3. Conferências ----------
const problemas = [];
const semDim = fato.filter((f) => !codigos.has(f.cod_ibge));
if (semDim.length) problemas.push(`Adesões sem município no IBGE: ${semDim.map((f) => f.cod_ibge).join(", ")}`);
const dup = fato.length - new Set(fato.map((f) => f.cod_ibge)).size;
if (dup) problemas.push(`Municípios repetidos na lista de adesões: ${dup}`);
const capitais = dimMun.filter((d) => d.capital === "Sim").length;
if (capitais !== 27) problemas.push(`Capitais encontradas: ${capitais} (esperado 27)`);

console.log("Gerando CSVs em dados/:");
gravarCsv("dim_municipio.csv", dimMun, ["cod_ibge", "municipio", "uf", "uf_nome", "cod_uf", "regiao", "regiao_ordem", "populacao_2022", "faixa_porte", "faixa_porte_ordem", "capital", "semiarido", "amazonia_legal", "regiao_metropolitana", "pertence_rm", "local_mapa", "latitude", "longitude"]);
gravarCsv("fato_adesao.csv", fato, ["cod_ibge", "data_adesao", "ano_adesao", "resolucao_num", "id_resolucao", "resolucao"]);
gravarCsv("dim_resolucao.csv", dimResol, ["id_resolucao", "resolucao", "resolucao_num", "data_resolucao", "ano", "ordem"]);
gravarCsv("dim_uf.csv", Object.values(ufs).sort((a, b) => a.cod_uf - b.cod_uf), ["uf", "uf_nome", "cod_uf", "regiao", "regiao_ordem", "local_mapa_uf"]);

console.log("\nResumo:");
console.log(JSON.stringify({
  municipios: dimMun.length, adesoes: fato.length, resolucoes: dimResol.length,
  semiarido: dimMun.filter((d) => d.semiarido === "Sim").length, semiarido_lista: semiarido.size,
  amazonia_legal: dimMun.filter((d) => d.amazonia_legal === "Sim").length, amazonia_lista: amazonia.size,
  em_rm: dimMun.filter((d) => d.pertence_rm === "Sim").length, capitais,
  sem_coordenada: dimMun.filter((d) => d.latitude === "").map((d) => `${d.municipio} (${d.uf})`),
  sem_populacao: dimMun.filter((d) => d.populacao_2022 === "").map((d) => `${d.municipio} (${d.uf})`),
}, null, 1));
if (problemas.length) { console.error("\nATENÇÃO:\n- " + problemas.join("\n- ")); process.exitCode = 1; }
