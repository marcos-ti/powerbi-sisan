// Gera site/dados.json (versão web do painel) a partir dos CSVs de dados/.
// uso: node scripts/gerar_site.js
// Cada município vira uma linha compacta; a página (site/index.html) faz todos os cálculos no navegador.
const fs = require("fs");
const path = require("path");

const raiz = path.join(__dirname, "..");
const lerCsv = (arq) => {
  const txt = fs.readFileSync(path.join(raiz, "dados", arq), "utf8").replace(/^﻿/, "");
  const [cab, ...linhas] = txt.split(/\r?\n/).filter(Boolean);
  const col = cab.split(";");
  return linhas.map((l) => Object.fromEntries(l.split(";").map((v, i) => [col[i], v])));
};

const municipios = lerCsv("dim_municipio.csv");
const fato = new Map(lerCsv("fato_adesao.csv").map((f) => [f.cod_ibge, f]));

const sim = (v) => (v === "Sim" ? 1 : 0);
const num = (v) => (v === "" ? null : Number(v));

const linhas = municipios.map((m) => {
  const f = fato.get(m.cod_ibge);
  return [
    m.municipio, m.uf, m.uf_nome, m.regiao, Number(m.regiao_ordem),
    num(m.populacao_2022), m.faixa_porte, Number(m.faixa_porte_ordem),
    sim(m.capital), sim(m.semiarido), sim(m.amazonia_legal), sim(m.pertence_rm),
    num(m.latitude), num(m.longitude),
    f ? f.data_adesao : "", f ? f.resolucao : "",
  ];
});

const saida = {
  campos: ["municipio", "uf", "uf_nome", "regiao", "regiao_ordem", "populacao_2022", "faixa_porte",
    "faixa_porte_ordem", "capital", "semiarido", "amazonia_legal", "pertence_rm", "latitude", "longitude",
    "data_adesao", "resolucao"],
  fonte: "MDS (lista de municípios aderidos ao SISAN) e IBGE (localidades, Censo 2022, malha municipal)",
  municipios: linhas,
};

fs.mkdirSync(path.join(raiz, "site"), { recursive: true });
fs.writeFileSync(path.join(raiz, "site", "dados.json"), JSON.stringify(saida));
const aderidos = linhas.filter((l) => l[14]).length;
console.log(`site/dados.json: ${linhas.length} municípios, ${aderidos} aderidos`);
