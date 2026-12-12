# Painel de Adesões ao SISAN: do Qlik Sense ao Power BI

Reconstrução em **Power BI** do *Painel de Adesões ao SISAN* (Sistema Nacional de Segurança Alimentar e Nutricional), que desenvolvi de ponta a ponta em **Qlik Sense** no Ministério do Desenvolvimento e Assistência Social (MDS). O painel original está publicado [aqui](https://paineis.mds.gov.br/public/extensions/painel_adesoes_sisan/painel_adesoes_sisan.html).

O objetivo foi refazer o mesmo produto em outra ferramenta, do ETL ao layout, e documentar a tradução de **Set Analysis (Qlik) → DAX (Power BI)**. Uso **apenas dados públicos** (MDS e IBGE).

**[Ver a versão web do painel](https://marcos-ti.github.io/powerbi-sisan/)**: abre no navegador, sem login. É uma réplica em HTML com os mesmos números, gráficos e filtros do .pbix, gerada a partir dos CSVs por `scripts/gerar_site.js` (código em `site/`).

![Monitoramento das adesões](prints/01-monitoramento.jpg)

## Perguntas que o painel responde

- Quantos municípios aderiram ao SISAN, e quanto da população eles representam?
- Como as adesões evoluíram ano a ano e por resolução?
- Quais estados e regiões estão mais e menos avançados?
- A adesão muda com o porte do município, com a Região Metropolitana, com o Semiárido ou com a Amazônia Legal?
- Qual a situação de um município específico?

## Principais resultados (lista do MDS de 11/12/2026, última resolução de 03/11/2026)

- **2.568 de 5.571 municípios** aderiram (**46,1%**). Eles somam **139,5 milhões de habitantes**, ou **68,7%** da população (Censo 2022).
- **76% das adesões vieram de 2024 em diante** (1.946 das 2.568). Até 2023 eram 622.
- **Roraima e Sergipe** têm 100% dos municípios aderidos. **Paraná** (96,5%), **Maranhão** (94,5%) e **Ceará** (91,8%) vêm logo atrás. **Goiás** (6,9%), **Rio Grande do Norte** (10,8%) e **São Paulo** (14,9%) estão no fim.
- O **Nordeste** concentra 47% das adesões (1.204, 67,1% dos municípios da região). O **Sudeste** tem 25,4%.
- A adesão cresce com o porte: **27%** nos municípios de até 5 mil habitantes e **88%** nos de mais de 500 mil. **25 das 27 capitais** aderiram.
- **Semiárido:** 62,0% aderidos. **Amazônia Legal:** 69,6%.

## Páginas

| Página | Conteúdo | Equivalente no Qlik |
|---|---|---|
| **Monitoramento** | KPIs, evolução anual com acumulado, resoluções por ano, mapa de pontos (verde/vermelho) e filtros territoriais | `monitoramento_das_adesoes.html` |
| **Perfil** | % por UF com ranking e linha de referência Brasil; com/sem adesão por região, RM e porte; perfil da população | `perfil_dos_municipios_aderidos.html` |
| **Municípios** | Lista pesquisável dos 5.571 municípios e mapa do Azure | `indicadores_municipais.html` (parcial) |

![Perfil dos municípios aderidos](prints/02-perfil.jpg)

## Modelo de dados

Estrela com relacionamentos \*:1 e filtro em direção única:

```
dCalendario ─┐
dim_municipio ─► fato_adesao ◄─ dim_resolucao
```

- `fato_adesao`: uma linha por adesão (município, data, resolução).
- `dim_municipio`: os 5.571 municípios do IBGE, com população 2022, porte, capital, Semiárido, Amazônia Legal, Região Metropolitana e `situacao` (Aderido/Não aderido, calculada no Power Query com mesclagem, o equivalente ao `ApplyMap` do Qlik).
- `dim_resolucao`: chave = data + número, porque a numeração das resoluções recomeça a cada ano.
- `dCalendario`: em DAX, marcada como tabela de datas.

![Modelo](prints/03-modelo.jpg)

## Qlik × DAX: exemplos

| | Qlik Sense (Set Analysis) | Power BI (DAX) |
|---|---|---|
| Aderidos | `Count({<Adesao={'Sim'}>} DISTINCT CodMun)` | `DISTINCTCOUNT(fato_adesao[cod_ibge])` |
| Ignorar seleções | `Count({1} DISTINCT CodMun)` | `CALCULATE(COUNTROWS(dim_municipio), REMOVEFILTERS())` |
| Ignorar só a UF | `{<UFB=>}` | `REMOVEFILTERS(dim_municipio[uf])` |
| Intersectar seleção | `{<Adesao*={'Sim'}>}` | `KEEPFILTERS(dim_municipio[situacao] = "Aderido")` |
| Acumulado | `RangeSum(Above(Count(DISTINCT CodMun),0,RowNo()))` | `CALCULATE([Municípios aderidos], REMOVEFILTERS(dCalendario), dCalendario[Data] <= MAX(dCalendario[Data]))` |
| UFs com 100% | `Sum(Aggr(If(... = 1, 1), UFB))` | `COUNTROWS(FILTER(VALUES(dim_municipio[uf]), [% de adesão] = 1))` |
| Seleções atuais | `GetFieldSelections(UFB)` | `CONCATENATEX(VALUES(dim_municipio[uf]), ...)` + `ISFILTERED` |

Todas as medidas, com o equivalente Qlik comentado: [`dax/medidas.dax`](dax/medidas.dax).

## Dados e fontes

| Dado | Fonte |
|---|---|
| Municípios aderidos, data e nº da resolução | MDS/CAISAN: lista "Municípios aderidos ao SISAN" (PDF, 2.568 municípios) |
| Municípios, UF, região | IBGE: API de Localidades |
| População | IBGE: Censo 2022, SIDRA tabela 4709 |
| Semiárido | IBGE/SUDENE: delimitação 2022 |
| Regiões Metropolitanas | IBGE: composição 2025 (só categorias "Região Metropolitana") |
| Amazônia Legal | IBGE: 2024 |

**Tratamento e qualidade:** a lista do MDS só existe em PDF. A extração liga cada adesão ao código IBGE por nome + UF e corrige um código errado no PDF (Bom Jesus do Araguaia/MT). Também confere um trecho do PDF com colunas desalinhadas. Detalhes em [`docs/02_fontes_de_dados.md`](docs/02_fontes_de_dados.md).

**Limitações (diferenças para o painel oficial):**
- "Em processo de adesão", "suspensos" e "previsão da próxima resolução" são controles internos do MDS e **não estão** aqui.
- Os filtros Protocolo Brasil Sem Fome, Alimenta Cidades e territórios prioritários do PPA ficaram fora, porque não há lista aberta tabulada.
- Os indicadores municipais (CADInsan, CadÚnico, Sisvan, MUNIC, PresSisan) ficam para uma próxima versão.
- O retrato é da lista publicada em 11/12/2026. O painel oficial pode estar mais atualizado.

## Como reproduzir

1. Clone o repositório.
2. O jeito mais rápido é abrir **`Painel SISAN.pbix`**, que já vem com os dados. Para ver o projeto em texto, abra `pbip/Painel SISAN.pbip` no Power BI Desktop e clique em **Atualizar agora**. Se o caminho for outro, ajuste o parâmetro `PastaDados` (detalhes em [`pbip/COMO_ABRIR.md`](pbip/COMO_ABRIR.md)).
3. (Opcional) Extraia a lista do PDF do MDS com `scripts/extrair_pdf_mds.js`, regere os CSVs com `node scripts/preparar_dados.js` e o projeto com `node scripts/gerar_pbip.js` (Node 18+, sem dependências).

O projeto está em formato **.pbip** (modelo em TMDL e relatório em PBIR), então dá para ler o DAX e o Power Query direto no GitHub.

Guia completo de construção: [`docs/03_guia_passo_a_passo.md`](docs/03_guia_passo_a_passo.md).

## Estrutura

```
├── dados/            CSVs tratados (fato e dimensões) e brutos/ com os arquivos originais
├── power-query/      Consultas M
├── dax/              Medidas DAX com equivalente Qlik
├── tema/             Tema JSON com a paleta do painel original
├── pbip/             Projeto do Power BI (.pbip: modelo TMDL + relatório PBIR)
├── scripts/          Preparação dos dados e geração do .pbip (Node.js)
├── docs/             Levantamento do painel Qlik, fontes e guia passo a passo
└── prints/           Imagens do relatório
```

## Ferramentas

Power BI Desktop (Power Query, DAX, modelagem estrela) · Node.js (preparação de dados) · Qlik Sense (painel original: script de carga, Set Analysis e mashup em HTML/CSS/JS/Bootstrap).

---

**Marcos Faria**, Analista de BI · [LinkedIn](https://www.linkedin.com/in/marcosavf/) · [GitHub](https://github.com/marcos-ti)
