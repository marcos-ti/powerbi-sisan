# 2. Fontes de dados

Tudo aqui é público. Nada foi inventado. Onde algo é aproximação ou difere do painel original, está marcado com ⚠.

## 2.1 Arquivos usados

| Tabela no Power BI | Arquivo tratado | Origem | Data/versão |
|---|---|---|---|
| `fato_adesao` | `dados/fato_adesao.csv` (2.568 linhas) | MDS/CAISAN: **PDF "Municípios aderidos ao SISAN"** (arquivo `adesoes-2568-1.pdf` no gov.br/mds), cópia em `dados/brutos/mds_municipios_aderidos_sisan_2568.pdf` | PDF baixado em 11/12/2026; última resolução: nº 30, 03/11/2026 |
| `dim_municipio` | `dados/dim_municipio.csv` (5.571 linhas) | IBGE: API de Localidades `servicodados.ibge.gov.br/api/v1/localidades/municipios` | consultada em 12/12/2026 |
| `dim_municipio[populacao_2022]` | idem | IBGE/SIDRA, **tabela 4709**, variável 93 (população residente, Censo 2022) | Censo 2022 |
| `dim_municipio[semiarido]` | idem | IBGE/SUDENE: `lista_municipios_Semiarido_2022.xlsx` (geoftp IBGE) | delimitação 2022 (1.477 municípios) |
| `dim_municipio[regiao_metropolitana]` | idem | IBGE: `Composicao_RM_2025.xlsx` (geoftp IBGE) | 2025 |
| `dim_municipio[amazonia_legal]` | idem | IBGE: `Municipios_da_Amazonia_Legal_2024.ods` (geoftp IBGE) | 2024 (773 municípios) |
| `dim_municipio[capital]` | idem | Lista das 27 capitais, cruzada por nome + UF com o IBGE | — |
| `dim_resolucao` | `dados/dim_resolucao.csv` (76 linhas) | Derivada do PDF do MDS | — |
| `dim_uf` | `dados/dim_uf.csv` (27 linhas) | Derivada do IBGE | — |
| `dCalendario` | criada em DAX | — | — |

Links das pastas do IBGE:
- Semiárido: <https://geoftp.ibge.gov.br/organizacao_do_territorio/estrutura_territorial/semiarido_brasileiro/Situacao_2022/>
- Regiões Metropolitanas: <https://geoftp.ibge.gov.br/organizacao_do_territorio/estrutura_territorial/municipios_por_regioes_metropolitanas/Situacao_2020a2029/>
- Amazônia Legal: <https://geoftp.ibge.gov.br/organizacao_do_territorio/estrutura_territorial/amazonia_legal/2024/>
- População: <https://apisidra.ibge.gov.br/values/t/4709/n6/all/v/93/p/2022>

## 2.2 É a mesma base do painel Qlik?

**Não exatamente, e é melhor dizer isso no portfólio.**

- ✔ **Adesões (aderido/não, data e nº da resolução):** é a mesma informação que o MDS publica, vinda da lista oficial em PDF. O total (2.568) bate com o nome do arquivo do MDS.
- ⚠ **A data de corte pode ser diferente.** O app Qlik é atualizado a cada resolução, e a lista em PDF é um retrato. Se o painel oficial mostrar outro total, a diferença vem da data.
- ⚠ **Em processo, suspensos e "próxima resolução"** não são públicos. Esses KPIs ficam fora, ou entram como cartão explicativo.
- ⚠ **Regiões Metropolitanas:** usei a composição IBGE 2025 e só as categorias "Região Metropolitana …" (ficam fora RIDEs, colares, entornos e áreas de expansão). O painel do MDS pode ter usado outra versão ou outra regra, então os números por RM podem diferir um pouco.
- ⚠ **Faixas de porte populacional:** usei os cortes da MUNIC/IBGE (até 5 mil, 5–10 mil, 10–20 mil, 20–50 mil, 50–100 mil, 100–500 mil, mais de 500 mil) com população do Censo 2022. Confira se o app usa os mesmos cortes.
- ✖ **CADInsan, CadÚnico, Sisvan, MUNIC e PresSisan** ficaram fora da v1 (ver "Próximos passos" no README).

## 2.3 Qualidade dos dados (já tratada)

| Caso | Tratamento |
|---|---|
| O PDF tem um trecho do **PR (municípios de I a L)** com colunas desalinhadas no texto extraído | A extração pareia nome e resolução **na ordem** das listas. Conferi a página: 28 nomes e 28 resoluções, de Ivaí a Londrina. Ex.: Londrina → Resolução nº 3, 05/04/2024 |
| **Bom Jesus do Araguaia (MT)** com código IBGE errado no PDF (5101837) | Corrigido para **5101852** (ligação por nome + UF) |
| **Açailândia (MA)** e **Abreulândia (TO)** aparecem sem "(UF)" depois do nome | Tratados na extração (estão no CSV) |
| **Boa Esperança do Norte (MT)** foi criado depois do Censo 2022 | Fica sem população, na faixa "8. Sem dado" |
| Numeração de resolução recomeça a cada ano | Chave `id_resolucao` = data + número |

## 2.4 Números de conferência

Use esta tabela para validar as medidas DAX. Se o seu cartão mostrar outro número, tem filtro ou relacionamento errado.

| Indicador | Valor esperado |
|---|---|
| Total de municípios | **5.571** |
| Municípios aderidos | **2.568** |
| Municípios sem adesão | **3.003** |
| % de adesão | **46,1%** |
| População em municípios aderidos | **139.496.133** (68,7% de 203.080.756) |
| Adesões até 2023 (acumulado) | 622 |
| Adesões em 2024 / 2025 / 2026 | 781 / 679 / 486 |
| Primeira adesão | 2013 (12 municípios) |
| Nº de resoluções distintas | 76 |
| Última resolução | 03/11/2026 (31 municípios) |
| Nordeste | 1.204 de 1.794 (67,1%) |
| Sudeste | 423 de 1.668 (25,4%) |
| UFs com 100% | RR e SE |
| Menores % | DF 0% (1 "município"), GO 6,9%, RN 10,8%, SP 14,9% |
| Capitais aderidas | 25 de 27 |
| Semiárido | 916 de 1.477 (62,0%) |
| Amazônia Legal | 538 de 773 (69,6%) |
| Em Região Metropolitana | 650 de 1.324 (49,1%) |
| Mais de 500 mil hab. | 36 de 41 (87,8%) |

Adesões por ano (para o gráfico de evolução): 2013: 12 · 2014: 77 · 2015: 0 · 2016: 122 · 2017: 64 · 2018: 65 · 2019: 20 · 2020: 83 · 2021: 36 · 2022: 57 · 2023: 86 · 2024: 781 · 2025: 679 · 2026: 486.

> ⚠ 2015 não tem nenhuma adesão na lista. No Qlik o ano simplesmente não aparece no gráfico. No Power BI, com eixo vindo do calendário, ele aparece com valor vazio se você ligar "Mostrar itens sem dados". É uma boa conversa de entrevista: o calendário mostra os "buracos" que a dimensão do fato esconde.

## 2.5 Como atualizar quando o MDS publicar uma lista nova

1. Baixe o PDF novo do gov.br/mds (seção SISAN) para `dados/brutos/`.
2. Converta para texto: `pdftotext -layout arquivo.pdf adesoes.txt` (o `pdftotext` vem com o Git for Windows).
3. Converta e extraia com `node scripts/extrair_pdf_mds.js adesoes.txt <pasta_saida>` para gerar `adesoes_sisan_extraido_do_pdf.csv` e **confira o total** com o número do nome do PDF. Confira também a página do PR que vem desalinhada (seção 2.3), olhando 3 ou 4 municípios no PDF. O CSV de `dados/brutos/` é o que esse script gerou em 11/12/2026, conferido contra o PDF. Renomeie a saída `adesoes_sisan.csv` para `dados/brutos/adesoes_sisan_extraido_do_pdf.csv`.
4. Rode `node scripts/preparar_dados.js` (este projeto) para regerar as dimensões e o fato.
5. No Power BI: **Página Inicial → Atualizar**.
