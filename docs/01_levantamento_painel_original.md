# 1. Levantamento do painel original (Qlik Sense)

Painel analisado: <https://paineis.mds.gov.br/public/extensions/painel_adesoes_sisan/painel_adesoes_sisan.html>
Data da análise: 12/12/2026.

**Como fiz:** li o HTML, o CSS e os JavaScripts públicos do mashup (`sisan-config.js`, `sisan-objetos.js`, `sisan-downloads.js`, `sisan-pergunta.js`, `sisan-pergunta-catalogo.js`). Não tive acesso ao app `.qvf` nem ao script de carga. Por isso:

- **Confirmado:** a estrutura das páginas, os títulos, os IDs dos objetos e os **nomes dos campos** (aliases do script de carga), que estão citados no JS.
- **Reconstruído:** as expressões Set Analysis deste documento. Escrevi com os nomes de campo reais (`Adesao`, `CodMun`, `UFB`, `Gregiao`, `Habitantes`, `Ano`…), mas não vi as expressões originais. Confira com o seu app e troque pelo que você escreveu de verdade.

---

## 1.1 Arquitetura do mashup

| Peça | O que faz |
|---|---|
| `painel_adesoes_sisan.html` | Página inicial: boas-vindas, 3 cards de navegação e o "Pergunte ao painel" |
| `sisan-config.js` | Conexão com o Qlik (virtual proxy `/public`), ID do app e paleta usada no Excel exportado |
| `sisan-objetos.js` | Mapa `div → objeto Qlik` (cerca de 100 objetos), com *lazy load* por `IntersectionObserver` |
| `sisan-downloads.js` + `sisan-exportacao.js` + `sisan-xlsx.js` | Botões "Baixar dados": exportação `.xlsx` padronizada, com linha "Total Brasil" |
| `sisan-pergunta*.js` | "Pergunte ao painel": interpreta a pergunta em português e monta um hipercubo de sessão com Set Analysis `{1<...>}` |
| `app.clearAll(true)` | O painel sempre abre sem seleções (Brasil inteiro) |

Equivalentes no Power BI:

| Qlik mashup | Power BI |
|---|---|
| `app.getObject(div, id)` em HTML/Bootstrap | Páginas do relatório (ou Power BI Embedded, se quiser um portal) |
| Botões "Baixar dados" (.xlsx) | "Exportar dados" nativo de cada visual (… → Exportar dados) |
| `clearAll` ao abrir | Salvar o .pbix sem filtros aplicados, mais o botão "Redefinir para o padrão" |
| "Pergunte ao painel" | Visual **P e R (Q&A)** ou Copilot, conforme a licença/versão |
| `CurrentSelections` | Visual de cartão com medida `Filtros ativos` (ver DAX) ou o painel de filtros |

---

## 1.2 Página "Monitoramento das Adesões Municipais"

### KPIs

| Objeto (div) | Título | Lógica provável (Qlik) | Dá para reproduzir com dado público? |
|---|---|---|---|
| `QV_municipios_totais` | Total de municípios no país | `Count({1} DISTINCT CodMun)` | **Sim** (IBGE: 5.571) |
| `QV_com_adesao` | Total de Municípios Aderidos ao SISAN | `Count({<Adesao={'Sim'}>} DISTINCT CodMun)` | **Sim** (2.568) |
| `QV_sem` | Total de municípios Sem Adesão | `Count({<Adesao={'Não'}>} DISTINCT CodMun)` | **Sim** (3.003) |
| `QV_em_processo_de_adesao` | Em Processo de Adesão | `Count({<EmProcesso={'Sim'}>} DISTINCT CodMun)` | **Não**: controle interno da CAISAN, não publicado |
| `QV_suspensa` | Com Adesão Suspensa | `Count({<Suspensos={'Sim'}>} DISTINCT CodMun)` | **Não**: idem |
| `QV_proxima` | Previsão para próxima resolução | Texto/data vindo de variável ou planilha | **Não**: no lugar, uso "Data da última resolução" |

### Gráficos

| Objeto | Título | Tipo | Dimensão / medida |
|---|---|---|---|
| `QV_barras_ano` | Evolução das adesões ao Sisan | Barras (provavelmente com linha de acumulado) | `Ano` / `Count(DISTINCT CodMun)` |
| `QV_resolucoes_ano_filtro` + `QV_resolucoes_ano` | Resoluções de adesões por ano | Filtro de ano e tabela | `Ano`, `Resolucao` / nº de municípios |

### Mapa

| Objeto | Título | Detalhe |
|---|---|---|
| `QV_mapa_checkbox` | Visualização das adesões no mapa | Pontos/áreas por município, **verde = aderido, vermelho = não aderido** |

### Filtros do mapa ("Filtrar no mapa")

| Objeto | Campo provável | No Power BI |
|---|---|---|
| `QV_filtro_adesao` | `Adesao` | `dim_municipio[situacao]` ✔ |
| `QV_filtro_com_adesao_regiao` | `Gregiao` | `dim_municipio[regiao]` ✔ |
| `QV_filtro_com_adesao_uf` | `UFB` | `dim_municipio[uf]` ✔ |
| `QV_filtro_municipio` | `Mun` | `dim_municipio[municipio]` ✔ |
| `QV_filtro_com_adesao_ano` | `Ano` | `dCalendario[Ano]` ✔ |
| `QV_filtro_capitais` | `Capital` | `dim_municipio[capital]` ✔ |
| `QV_filtro_regi_metropolitana` | `RM` / `RM_Bi` | `dim_municipio[regiao_metropolitana]` / `[pertence_rm]` ✔ (IBGE 2025) |
| `QV_filtro_semiarido` | `Semiarido_IBGE` | `dim_municipio[semiarido]` ✔ (IBGE/SUDENE 2022) |
| `QV_filtro_am_legal` | Amazônia Legal | `dim_municipio[amazonia_legal]` ✔ (IBGE 2024) |
| `QV_filtro_protocolo_bsf` | `ProtoBrSemF` | ✖ lista de adesão ao Protocolo Brasil Sem Fome não está numa base aberta tabulada |
| `QV_filtro_san_cidades` | `AlimentaCid` | ✖ idem (Alimenta Cidades) |
| `QV_filtro_ppa` | Território prioritário PPA | ✖ idem |

---

## 1.3 Página "Perfil dos Municípios Aderidos"

| Objeto | Título | Tipo | Reproduz? |
|---|---|---|---|
| `QV_tabela_plotar` | Percentual de municípios aderidos por UF | Extensão própria `Sisan_tabela_ebia` (tabela com % e coluna EBIA/PNAD da UF) | **Sim** para o %; EBIA fica como extensão opcional (PNAD/IBGE) |
| `QV_tabela_grande_regiao` | Nº de municípios com e sem adesão por Grande Região | Tabela, total "soma_media" | **Sim** |
| `QV_tabela_metropolitana_regiao` | … segundo pertencimento a Região Metropolitana | Tabela | **Sim** |
| `QV_port_pop` | … segundo faixa de porte populacional | Tabela | **Sim** (Censo 2022) |
| `QV_situacao_pobreza` | … segundo faixa de pessoas no CadÚnico em pobreza | Tabela | ✖ não incluído (CadÚnico mai/2024 não está na base pública que montei) |
| `QV_insan_grave` | … segundo faixa da proporção de famílias em risco de INSAN grave (CADInsan) | Tabela | ✖ CADInsan é base do MDS |
| `QV_pop_brasil` | Perfil da população nos municípios com e sem adesão (Brasil) | Tabela | **Sim** (população Censo 2022) |
| `QV_pop_brasil_filtro*` | Idem, por Região, Estado e Município | Filtros e tabela | **Sim** |

O estilo das tabelas (extensões `Sisan_tabela_*`) aparece em `sisan-config.js`: cabeçalho roxo `#882255`, valores em azul gov.br `#1351B4`, zebra `#F9F9F9`, borda inferior amarela `#F6C23E` e linha "Total Brasil" em azul-claro `#88CCEE`.

---

## 1.4 Página "Relatório de Indicadores Municipais"

É uma ficha por município com cerca de 70 indicadores em blocos. **Essa página não entra na v1 do Power BI**, porque a maioria vem de bases internas ou de cruzamentos que dão muito trabalho para um primeiro projeto. No guia ela vira uma página de **ficha do município (drill-through)** com os campos que temos. O resto fica como "próximos passos".

| Bloco | Exemplos de campos (aliases do Qlik) | Fonte | Na v1? |
|---|---|---|---|
| Localização e adesão | `UFB`, `Mun`, `Gregiao`, `CodMun`, `RM`, população, `Ano`, `Resolucao`, Semiárido, Marajó | IBGE + MDS | ✔ (sem Marajó/PPA/BSF) |
| EBIA (PNAD 2023/2024) | `EbiaPnadUF2023`, `EbiaPnadUF2024` | IBGE/PNAD Contínua (por UF) | Próximo passo |
| CADInsan | `FamCadAtu2024`, `FamInsanGrave`, `PercFamCadRelTot2024` | MDS | ✖ |
| CadÚnico/PBF (mai/2024) | `FamPobCadunico`, `FamPobPBF`, `CobFamPobCadunico` | MDS (VIS DATA) | Próximo passo |
| Sisvan 2024 | `EutrofiaPerc`, `MagrezaPerc`, `ObesidadePerc`… | Ministério da Saúde | Próximo passo |
| MUNIC e PresSisan 2024 | `Press2024`, `Press2024Grau`, `Lei_municipal_…`, `Conselho_…`, `SLIG*`, `SACO*`, `SEQP*` | IBGE MUNIC 2023 + índice do MDS | Próximo passo (MUNIC é pública) |

---

## 1.5 Regras de negócio que valem a pena levar para o Power BI

1. **Unidade de contagem = município distinto** (`Count(DISTINCT CodMun)`), nunca linhas.
2. **Município sem adesão** é quem está no cadastro do IBGE e não está na lista do MDS. Por isso a dimensão de municípios precisa ter os 5.571 e não só os aderidos.
3. **Percentuais e índices são média simples entre municípios** (regra do `sisan-pergunta.js`: `Avg`), e contagens são somadas.
4. **A numeração das resoluções recomeça a cada ano** (existe "Nº 4 – 07/05/2024" e "Nº 4 – 20/03/2025"). Então a chave da resolução é **número + data**, não só o número.
5. **O painel abre sem filtros** (Brasil).
6. **Exportação com linha "Total Brasil"**: no Power BI isso vem do total do próprio visual (matriz/tabela).
