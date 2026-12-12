# 3. Guia passo a passo: Painel de Adesões ao SISAN no Power BI Desktop

Tempo estimado: 6 a 10 horas, divididas em 4 sessões (ETL, modelo, DAX, layout).
Antes de começar, leia `01_levantamento_painel_original.md` (o que vamos copiar) e `02_fontes_de_dados.md` (de onde vem cada número).

---

## Etapa 0: Preparar o arquivo

1. Abra o Power BI Desktop → **Arquivo → Opções e configurações → Opções**:
   - *Arquivo atual → Carregamento de dados*: **desmarque** "Detectar automaticamente novos relacionamentos" e "Data/hora automática". Você vai criar tudo na mão, que é o que se aprende e o que entrevistador pergunta.
   - *Arquivo atual → Configurações regionais*: Português (Brasil).
2. **Exibição → Temas → Procurar temas** → `tema/tema_sisan.json`.
3. **Exibição → Configurações da página → Tamanho**: 16:9 (1280 × 720).
4. Salve como `Painel SISAN.pbix` na raiz desta pasta.

---

## Etapa 1: Power Query (ETL)

Arquivo de apoio: `power-query/power_query_todas_as_consultas.pq`.

### 1.1 Parâmetro de pasta
**Página Inicial → Transformar dados → Gerenciar parâmetros → Novo**
- Nome: `PastaDados` · Tipo: Texto · Valor: `E:\CURSOS\painel-sisan-powerbi\dados\` (com a barra no final)

> Qlik ↔ Power BI: é o seu `lib://` (conexão de pasta) ou uma variável `SET vPasta = ...` no script.

### 1.2 Consultas
Para cada consulta (`fato_adesao` primeiro, depois `dim_municipio`, `dim_resolucao`, `dim_uf`): **Nova fonte → Consulta nula → Editor Avançado** → cole o bloco → renomeie a consulta.

Prefere aprender clicando? Faça `fato_adesao` pela interface (**Nova fonte → Texto/CSV**, delimitador ponto e vírgula, origem 65001: Unicode UTF-8) e só depois abra o Editor Avançado para ver o M que a interface escreveu. Cada clique vira uma linha do `let ... in`.

### 1.3 A mesclagem que cria a "situação"
Em `dim_municipio`, a coluna `situacao` (Aderido / Não aderido) vem de **Mesclar consultas** com `fato_adesao` (Junção externa esquerda). Faça pela interface uma vez:
1. Selecione `dim_municipio` → **Mesclar consultas** → tabela `fato_adesao` → clique em `cod_ibge` nas duas → *Externa esquerda*.
2. Expanda só `data_adesao`.
3. **Adicionar coluna → Coluna condicional**: se `data_adesao` = null → "Não aderido", senão "Aderido".
4. Remova `data_adesao`.

### 1.4 Tabela de tradução Qlik → Power Query

| Script Qlik | Power Query (M) |
|---|---|
| `LOAD ... FROM [x.csv] (txt, utf8, delimiter is ';', embedded labels)` | `Csv.Document(File.Contents(...), [Delimiter=";", Encoding=65001])` + `Table.PromoteHeaders` |
| `Num#()`, `Date#()` no LOAD | `Table.TransformColumnTypes` (a etapa "Tipo Alterado") |
| `MAPPING LOAD` + `ApplyMap('Map', chave, 'padrão')` | Mesclar consultas (externa esquerda) + coluna condicional para o padrão |
| `LEFT JOIN (Tabela) LOAD ...` | Mesclar consultas + Expandir |
| `WHERE situacao = 'Aderido'` | `Table.SelectRows(..., each [situacao] = "Aderido")` |
| `RESIDENT Tabela` | Clicar com o botão direito na consulta → **Referência** |
| `DROP FIELD x;` | `Table.RemoveColumns` |
| `CONCATENATE LOAD` | `Table.Combine` (Acrescentar consultas) |
| `Qualify` / renomear para evitar chave sintética | No Power BI não há associação por nome: os relacionamentos são explícitos |
| `STORE ... INTO x.qvd` | Não existe igual no Desktop. O mais próximo é Dataflow ou modelo semântico publicado |

### 1.5 Desligar carga do que não vai para o modelo
`dim_uf` é opcional. Se não usar, clique com o botão direito → desmarque **Habilitar carga**. O exercício extra do PDF também deve ficar sem carga.

**Fechar e aplicar.**

---

## Etapa 2: Modelo estrela

### 2.1 Tabela de calendário e tabela de medidas
- **Modelagem → Nova tabela** → cole `dCalendario` de `dax/medidas.dax`.
- Selecione `dCalendario` → **Ferramentas de tabela → Marcar como tabela de datas** → coluna `Data`.
- Classifique `Mes Nome` pela coluna `Mes` (**Ferramentas de coluna → Classificar por coluna**).
- **Página Inicial → Inserir dados** → nome `_Medidas` → Carregar. Depois de criar a 1ª medida nela, apague `Coluna1`.

### 2.2 Relacionamentos (Exibição de modelo)

```
                 dCalendario (Data)
                       │ 1
                       │
                       ▼ *
dim_municipio ──1───*► fato_adesao ◄──*───1── dim_resolucao
 (cod_ibge)              (cod_ibge, data_adesao, id_resolucao)   (id_resolucao)
```

| De (lado 1) | Para (lado *) | Direção do filtro |
|---|---|---|
| `dim_municipio[cod_ibge]` | `fato_adesao[cod_ibge]` | Única |
| `dCalendario[Data]` | `fato_adesao[data_adesao]` | Única |
| `dim_resolucao[id_resolucao]` | `fato_adesao[id_resolucao]` | Única |

> ⚠ **Pegadinha:** cada município aparece **uma vez só** no fato, então o Power BI vai sugerir cardinalidade **1:1** e filtro **bidirecional**. Troque para **Muitos para um (\*:1)** com filtro **Único**. Assim o desenho fica de estrela "de livro", e o fato pode receber, no futuro, histórico de suspensões e readesões sem você redesenhar o modelo.

> Qlik ↔ Power BI: no Qlik, tabelas se ligam **sozinhas** pelo nome do campo (modelo associativo) e a seleção se propaga em **todas** as direções. No Power BI, o filtro anda **do lado 1 para o lado \***, na direção da seta. É por isso que a `situacao` foi para a dimensão: se ela estivesse só no fato, um filtro "Não aderido" não teria linha nenhuma para filtrar.

### 2.3 Acabamento do modelo
- **Ocultar** do relatório as chaves do fato (`fato_adesao[cod_ibge]`, `[data_adesao]`, `[id_resolucao]`) e as colunas de ordem. O usuário filtra pelas dimensões.
- `dim_municipio[faixa_porte]` → classificar por `faixa_porte_ordem`. `dim_municipio[regiao]` → classificar por `regiao_ordem`. `dim_resolucao[resolucao]` → classificar por `ordem`.
- **Categoria de dados:** `dim_municipio[local_mapa]` = *Local*; `dim_municipio[uf_nome]` = *Estado ou Província*; `dim_municipio[municipio]` = *Cidade*.
- `populacao_2022`: formato número inteiro com separador de milhar e **Resumir por: Não resumir** (você vai usar medida).
- Crie uma **hierarquia** em `dim_municipio`: Região → UF → Município (botão direito em `regiao` → Criar hierarquia).

---

## Etapa 3: Medidas DAX (comparando com o Set Analysis)

Arquivo de apoio: `dax/medidas.dax`, com todas as medidas e o equivalente Qlik comentado em cima de cada uma.
Crie na tabela `_Medidas`, na ordem do arquivo, e formate: contagens `#,0`, percentuais `0,0%`.

### 3.1 O mapa mental: Set Analysis ↔ CALCULATE

| Ideia | Qlik (Set Analysis) | DAX |
|---|---|---|
| Função de agregação | `Count(DISTINCT CodMun)` | `DISTINCTCOUNT(fato_adesao[cod_ibge])` ou `COUNTROWS(dim_municipio)` |
| Mudar o contexto | `{< ... >}` dentro da agregação | `CALCULATE([medida], filtros...)` |
| Ignorar **todas** as seleções | `{1}` | `REMOVEFILTERS()` / `ALL()` |
| Ignorar a seleção de **um** campo | `{<UFB=>}` | `REMOVEFILTERS(dim_municipio[uf])` |
| Forçar um valor (substitui a seleção) | `{<Adesao={'Sim'}>}` | `CALCULATE(..., dim_municipio[situacao] = "Aderido")` |
| Intersectar com a seleção | `{<Adesao*={'Sim'}>}` | `CALCULATE(..., KEEPFILTERS(dim_municipio[situacao] = "Aderido"))` |
| Excluir valores | `{<Adesao-={'Não'}>}` ou `{<Adesao={"*"}-{'Não'}>}` | `CALCULATE(..., dim_municipio[situacao] <> "Não aderido")` |
| Busca numérica | `{<Ano={">=2024"}>}` | `CALCULATE(..., dCalendario[Ano] >= 2024)` |
| Expansão de dólar | `{<Ano={$(=Max(Ano)-1)}>}` | `VAR` + `CALCULATE` ou `SAMEPERIODLASTYEAR` |
| Seleções atuais | `$` (padrão) | contexto de filtro (padrão) |
| Total do gráfico | `Count(TOTAL DISTINCT CodMun)` | `CALCULATE(..., ALLSELECTED(dim_municipio))` |
| Agregação aninhada | `Aggr(..., UFB)` | `SUMX` / `AVERAGEX` / `FILTER` sobre `VALUES(dim_municipio[uf])` |
| `Only(Campo)` | `Only(Mun)` | `SELECTEDVALUE(dim_municipio[municipio])` |
| `GetFieldSelections` | `GetFieldSelections(UFB)` | `CONCATENATEX(VALUES(dim_municipio[uf]), dim_municipio[uf], ", ")` + `ISFILTERED` |
| `Above()` / acumulado | `RangeSum(Above(...))` | `CALCULATE(..., REMOVEFILTERS(dCalendario), dCalendario[Data] <= MAX(...))` |
| `Rank()` | `Rank(expr)` | `RANKX(ALL(dim_municipio[uf]), [medida])` |
| Variável de expressão | `vPctAdesao` com `$(vPctAdesao)` | Medida reutilizável `[% de adesão]` |

### 3.2 As medidas do painel, lado a lado

| KPI / visual | Qlik (reconstruído) | DAX |
|---|---|---|
| Total de municípios | `Count({1} DISTINCT CodMun)` | `COUNTROWS(dim_municipio)` |
| Aderidos | `Count({<Adesao={'Sim'}>} DISTINCT CodMun)` | `DISTINCTCOUNT(fato_adesao[cod_ibge])` |
| Sem adesão | `Count({<Adesao={'Não'}>} DISTINCT CodMun)` | `[Total de municípios] - [Municípios aderidos]` |
| % de adesão | `Count({<Adesao={'Sim'}>} DISTINCT CodMun)/Count(DISTINCT CodMun)` | `DIVIDE([Municípios aderidos], [Total de municípios])` |
| População aderida | `Sum({<Adesao={'Sim'}>} Habitantes)` | `SUMX(fato_adesao, RELATED(dim_municipio[populacao_2022]))` |
| Acumulado no gráfico | `RangeSum(Above(Count(DISTINCT CodMun),0,RowNo()))` | `[Aderidos (acumulado)]` |
| % aderidos por UF (`QV_tabela_plotar`) | dimensão `UFB`, medida `%` | matriz com `uf` + `[% de adesão]` |
| UFs com 100% | `Sum(Aggr(If(...=1,1),UFB))` | `COUNTROWS(FILTER(VALUES(dim_municipio[uf]), [% de adesão] = 1))` |
| Cor do mapa | `If(Adesao='Sim', verde, vermelho)` | `[Cor da situação]` (formatação condicional por valor de campo) |

### 3.3 Por que `[Municípios aderidos]` conta o fato e não a dimensão?
Porque o fato tem a **data**. Contando o fato, o mesmo cartão responde a filtro de Ano e de Resolução. A versão `[Municípios aderidos (via dimensão)]` está no arquivo para você **comparar**: coloque as duas numa tabela com `dCalendario[Ano]` e veja que só a primeira muda por ano. Esse é o exercício que mais ensina o que é **contexto de filtro**.

### 3.4 Teste cada medida
Crie uma página rascunho "Testes" com cartões e confira contra a tabela **2.4 Números de conferência** em `02_fontes_de_dados.md` (5.571 / 2.568 / 3.003 / 46,1% / 68,7%). Depois oculte ou exclua a página.

---

## Etapa 4: Layout das páginas

Grade sugerida: margens de 16 px, cartões de 200 × 110 px, títulos na cor `#164E84`. Cabeçalho: retângulo azul `#164E84` com o título em branco. (A faixa "Brasil Sem Fome" do original é **imagem institucional do governo**, então não reutilize no portfólio. Use um cabeçalho seu.)

### Página 1: Monitoramento das Adesões

```
┌──────────────────────────────────────────────────────────────────────────┐
│  Painel de Adesões ao SISAN · Monitoramento         [Início][Perfil][Municípios] │
├─────────┬─────────┬─────────┬─────────┬──────────────────────────────────┤
│ Total   │ Aderidos│ Sem     │ % adesão│ Última resolução: 03/11/2026     │
│ 5.571   │ 2.568   │ adesão  │ 46,1%   │ (31 municípios) · [Filtros ativos]│
├─────────┴─────────┴─────────┴─────────┼──────────────────────────────────┤
│ Evolução das adesões ao Sisan          │  Mapa: situação de adesão         │
│ (colunas = adesões no ano,             │  (verde = aderido,                │
│  linha = acumulado)                    │   vermelho = não aderido)         │
├───────────────────────────────────────┤                                   │
│ Resoluções por ano (matriz)            │                                   │
├──────────┬──────────┬──────────┬──────┴───────┬──────────────────────────┤
│ Situação │ Região   │ UF       │ Município    │ Ano · Capital · RM ·      │
│          │          │          │ (busca)      │ Semiárido · Amaz. Legal   │
└──────────┴──────────┴──────────┴──────────────┴──────────────────────────┘
```

| Visual | Tipo | Campos |
|---|---|---|
| 4 KPIs | **Cartão** (ou o novo "Cartão (novo)" com vários valores) | `[Total de municípios]`, `[Municípios aderidos]`, `[Municípios sem adesão]`, `[% de adesão]` |
| Última resolução | Cartão | `[Data da última resolução]` + subtítulo `[Aderidos na última resolução]` |
| Evolução | **Gráfico de colunas e linha** | Eixo X `dCalendario[Ano]` (tipo *Categórico*) · Colunas `[Adesões no período]` · Linha `[Aderidos (acumulado)]` (eixo secundário) · rótulos ligados |
| Resoluções por ano | **Matriz** | Linhas `dim_resolucao[ano]` → `dim_resolucao[resolucao]` · Valores `[Municípios aderidos]` · Botão "+" para expandir |
| Mapa | **Mapa do Azure** (ou "Mapa") | Local `dim_municipio[local_mapa]` · Legenda `dim_municipio[situacao]` · Dicas de ferramenta: `municipio`, `uf`, `[Texto resumo]` · Cores da legenda: Aderido `#0F9B39`, Não aderido `#D62728` |
| Filtros | **Segmentação de dados** (Lista ou Lista suspensa) | `situacao`, `regiao`, `uf`, `municipio` (com pesquisa), `dCalendario[Ano]`, `capital`, `pertence_rm`, `semiarido`, `amazonia_legal` |
| Filtros ativos | Cartão de texto | `[Filtros ativos]` |
| Nota | Caixa de texto pequena | `[Nota dados internos]` (no lugar de "Em processo" / "Suspensa") |

Dicas:
- **Mapa:** o geocodificador acha município por nome, e por isso `local_mapa` tem "Município, UF, Brasil". Mesmo assim, homônimos podem cair no lugar errado; confira alguns (ex.: "Bom Jesus"). Se o Mapa do Azure estiver bloqueado (**Opções → Segurança → Usar Mapa e Mapa Coroplético**), ligue a opção ou use um **Mapa de formas** por UF com `dim_municipio[uf_nome]` e `[% de adesão]`.
- **Filtro de ano nos KPIs:** o filtro de Ano muda os aderidos, mas o total de municípios não. Isso é o desejado: "quantos aderiram em 2024".
- **Painel de filtros recolhível**, que imita o "Filtrar no mapa": ponha as segmentações num grupo, crie um **indicador (bookmark)** "Filtros ocultos" e um botão que alterna entre os dois.
- **Interações:** selecione a matriz de resoluções → **Formatar → Editar interações** → deixe o gráfico de evolução como "Filtrar".

### Página 2: Perfil dos Municípios Aderidos

| Visual | Tipo | Campos |
|---|---|---|
| % de municípios aderidos por UF | **Matriz** (como a `Sisan_tabela_ebia`) | Linhas `uf_nome` · Valores `[Municípios aderidos]`, `[Total de municípios]`, `[% de adesão]` (barras de dados), `[Ranking da UF (% adesão)]` · total = linha "Total Brasil" |
| % por UF (gráfico) | **Barras clusterizadas** | Eixo `uf` · Valor `[% de adesão]` · cores `fx` → `[Cor do % de adesão]` · **Linha de referência** (painel Análise) = `[% de adesão (Brasil)]` |
| Por Grande Região | Matriz | Linhas `regiao` · Valores `[Municípios aderidos]`, `[Municípios sem adesão]`, `[Total de municípios]`, `[% de adesão]`, `[% do total de aderidos]` |
| Região Metropolitana | Matriz | Linhas `pertence_rm` → `regiao_metropolitana` · mesmos valores da linha acima |
| Porte populacional | **Colunas 100% empilhadas** + matriz | Eixo `faixa_porte` · Legenda `situacao` · Valor `[Total de municípios]` |
| Perfil da população | Matriz | Linhas `situacao` · Valores `[População total]` + `% do total` (Mostrar valor como → Porcentagem do total geral) |
| Destaques | Cartões | `[UFs com 100% de adesão]`, `[UF com maior % de adesão]`, `[Capitais aderidas]`, `[Aderidos no Semiárido]` |

> ⚠ Nas matrizes com `situacao` nas colunas, use `[Total de municípios]` (conta a dimensão) e **não** `[Municípios aderidos]`. A coluna "Não aderido" ficaria vazia, porque não aderido não tem linha no fato. É o mesmo cuidado de usar `Count(DISTINCT CodMun)` sobre a tabela certa no Qlik.

### Página 3: Municípios (lista e ficha)

| Visual | Tipo | Campos |
|---|---|---|
| Lista | **Tabela** | `uf`, `municipio`, `situacao`, `dim_resolucao[resolucao]`, `fato_adesao[data_adesao]` (mostre), `populacao_2022`, `faixa_porte`, `semiarido`, `capital` |
| Busca | Segmentação | `municipio` com pesquisa |
| Cor da linha | Formatação condicional | Plano de fundo de `situacao` → `fx` → *Valor do campo* `[Cor da situação]` |

**Ficha do município (detalhamento / drill-through):** crie a página "Ficha do município", arraste `dim_municipio[municipio]` para **Detalhamento**, e monte cartões com UF, região, população, situação, resolução e data, além do texto `[Município selecionado]` no título. Na página 3, clique com o botão direito numa linha → *Detalhamento → Ficha do município*. É o equivalente da página "Relatório de Indicadores Municipais".

### Navegação (os 3 cards da página inicial)
- **Inserir → Botões → Navegador → Navegador de páginas**: cria os botões sozinho.
- Opcional, uma **Página Inicial** igual à do mashup: texto de boas-vindas e 3 "cards" (retângulos com bordas `#0056B3`, `#28A745` e `#CC7430`, as mesmas do HTML), cada um com botão de ação *Navegação de página*.
- "Pergunte ao painel" ↔ visual **P e R (Q&A)**, se estiver disponível na sua versão. Teste "municípios aderidos por região". O Q&A usa os nomes das colunas, então os nomes em português ajudam.

---

## Etapa 5: Acabamento e portfólio

1. **Tooltips de página:** crie uma página tamanho *Dica de ferramenta* com `[Texto resumo]` e `[% da população em municípios aderidos]` e ligue-a às barras por UF.
2. **Acessibilidade** (o mashup tem `sisan-acessibilidade.js`): preencha *Texto alternativo* nos visuais, defina a **ordem de tabulação** (Exibição → Painel de seleção) e não use só a cor para indicar situação, porque a legenda já diz "Aderido / Não aderido".
3. **Desempenho:** Exibição → **Analisador de desempenho** → *Atualizar visuais*. Bom para mostrar na entrevista.
4. Salve **sem filtros aplicados** (como o `app.clearAll(true)` do mashup).
5. Prints de cada página em `prints/` (1280 × 720) para o README.
6. **Publicar:** se você tiver conta Power BI Service, publique no "Meu workspace". "Publicar na Web" deixa o relatório **público**. Os dados são públicos, mas veja se a sua conta/organização permite (contas do MDS: **não** use a conta institucional para portfólio pessoal).
7. Versione no GitHub: o `.pbix` (≈ 0,5 MB) e, de preferência, salve também como **projeto do Power BI (.pbip)** (Arquivo → Salvar como → .pbip). O .pbip guarda modelo e relatório em texto (TMDL/JSON), e o recrutador consegue ver o DAX direto no GitHub.

---

## Checklist final

- [ ] Total 5.571 · Aderidos 2.568 · Sem adesão 3.003 · 46,1% · População 68,7%
- [ ] Gráfico por ano: 2024 = 781, acumulado 2026 = 2.568
- [ ] Filtrar "Nordeste" → 1.204 aderidos de 1.794
- [ ] Selecionar "Não aderido" no filtro de situação → mapa todo vermelho, tabela sem resolução
- [ ] Relacionamentos \*:1, filtro único, sem bidirecional
- [ ] Data/hora automática desligada e `dCalendario` marcada como tabela de datas
- [ ] Chaves ocultas, medidas na `_Medidas`, colunas ordenadas
- [ ] Prints e README atualizados
