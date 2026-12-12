// Prepara os dados do projeto Power BI SISAN
// uso: node scripts/extrair_pdf_mds.js <texto_do_pdf.txt> <pasta_saida>
// <texto_do_pdf.txt> é o PDF do MDS convertido em texto (ex.: pdftotext -layout)
const fs = require('fs');
const path = require('path');
const [, , txtPath, outDir] = process.argv;

const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()
  .replace(/[’'`´]/g, "'").replace(/-/g, ' ').replace(/\s+/g, ' ').trim();

async function getJson(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(url + ' -> ' + r.status);
  return r.json();
}

(async () => {
  // 1) Adesões a partir do texto do PDF
  const txt = fs.readFileSync(txtPath, 'utf8');
  const re = /^\s*(\d{7})\s+([A-Z]{2})\s+(.+?)(?:\s*\([A-Z]{2}\))?\s+N\S*\s*(\d+)\s*-\s*(\d{2})\/(\d{2})\/(\d{4})/;
  const ades = [];
  for (const line of txt.split(/\r?\n/)) {
    const m = line.match(re);
    if (m) ades.push({ cod_pdf: +m[1], uf: m[2], municipio: m[3].trim(), resolucao: +m[4], data: `${m[7]}-${m[6]}-${m[5]}` });
  }

  // 2) Municípios do IBGE
  const mun = await getJson('https://servicodados.ibge.gov.br/api/v1/localidades/municipios');
  const dim = mun.map(x => ({
    cod_ibge: x.id, municipio: x.nome,
    uf: x.microrregiao?.mesorregiao?.UF?.sigla ?? x['regiao-imediata']?.['regiao-intermediaria']?.UF?.sigla,
    regiao: x.microrregiao?.mesorregiao?.UF?.regiao?.nome ?? x['regiao-imediata']?.['regiao-intermediaria']?.UF?.regiao?.nome,
  }));

  // 3) População Censo 2022 (SIDRA tabela 4709, variável 93)
  const pop = await getJson('https://apisidra.ibge.gov.br/values/t/4709/n6/all/v/93/p/all');
  const popBy = {};
  for (const r of pop.slice(1)) popBy[r.D1C] = +r.V || null;
  dim.forEach(d => d.populacao_2022 = popBy[String(d.cod_ibge)] ?? '');

  // 4) Liga adesão ao código IBGE por nome + UF
  const byKey = {};
  dim.forEach(d => byKey[d.uf + '|' + norm(d.municipio)] = d.cod_ibge);
  const semMatch = [], divergentes = [];
  const codSet = new Set(dim.map(d => d.cod_ibge));
  ades.forEach(a => {
    const porNome = byKey[a.uf + '|' + norm(a.municipio)];
    a.cod_ibge = porNome ?? (codSet.has(a.cod_pdf) ? a.cod_pdf : '');
    if (!a.cod_ibge) semMatch.push(a.uf + ' ' + a.municipio);
    else if (porNome && porNome !== a.cod_pdf) divergentes.push(`${a.uf} ${a.municipio}: pdf ${a.cod_pdf} nome ${porNome}`);
  });
  const dup = Object.entries(ades.reduce((o, a) => (o[a.cod_ibge] = (o[a.cod_ibge] || 0) + 1, o), {})).filter(([, n]) => n > 1);

  const csv = (rows, cols) => '﻿' + [cols.join(';'), ...rows.map(r => cols.map(c => {
    const v = String(r[c] ?? '');
    return /[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }).join(';'))].join('\r\n');

  fs.writeFileSync(path.join(outDir, 'adesoes_sisan.csv'), csv(ades, ['cod_ibge', 'uf', 'municipio', 'resolucao', 'data']));
  fs.writeFileSync(path.join(outDir, 'municipios_ibge.csv'), csv(dim, ['cod_ibge', 'municipio', 'uf', 'regiao', 'populacao_2022']));

  const anos = {};
  ades.forEach(a => { const y = a.data.slice(0, 4); anos[y] = (anos[y] || 0) + 1; });
  console.log(JSON.stringify({ adesoes: ades.length, municipios: dim.length, semPop: dim.filter(d => d.populacao_2022 === '').map(d => d.municipio + ' ' + d.uf), semMatch, divergentes, dup, anos }, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
