# Como abrir o painel pronto (Projeto do Power BI, .pbip)

## Abrir
1. Dê dois cliques em **`Painel SISAN.pbip`** (ou, no Power BI Desktop, **Arquivo → Abrir** e escolha o `.pbip`).
2. Vai aparecer a faixa amarela *"Algumas das tabelas estão incompletas ou não têm dados"*. Clique em **Atualizar agora**.
   O `.pbip` guarda o modelo e as páginas, mas **não guarda os dados**: eles são lidos dos CSVs de `..\dados\` nessa atualização (leva cerca de 1 minuto).
3. Confira os KPIs: **5.571 · 2.568 · 3.003 · 46,1% · 68,7% · 03/11/2026**.

Testado em 12/12/2026 no Power BI Desktop **2.159 (outubro/2026)**: abriu, carregou os dados e as 3 páginas apareceram.
- **Não precisa ativar nenhum recurso em versão prévia.** Nessa versão, o formato de projeto (.pbip) e o formato de relatório PBIR já abrem direto.
- Em versões **mais antigas** (antes de 2025), pode ser preciso ligar em **Arquivo → Opções e configurações → Opções → Recursos de visualização prévia**: *"Salvar como projeto do Power BI (.pbip)"*, *"Armazenar modelo semântico usando o formato TMDL"* e *"Armazenar relatórios usando o formato de metadados avançado (PBIR)"*. Depois reinicie o Desktop.

## O mapa do Azure (página Municípios) pede login
Na página 1, o mapa é um **"mapa de pontos"** (gráfico de dispersão com longitude × latitude) que **funciona sem login**.
O visual **Mapa do Azure**, na página Municípios, só aparece se você **entrar** no Power BI Desktop (botão *Entrar*, no canto superior direito) com uma conta Power BI (conta de trabalho ou escola). Sem login, ele mostra *"Para exibir os visuais do Azure Mapas, entre"* e o Desktop pode abrir a janela de e-mail. Pode clicar em **Cancelar**: o resto do relatório funciona.
- ⚠ Os pontos são o **centroide** do território de cada município (malha do IBGE), não a sede. É uma aproximação, boa para visualizar.
- Se o mapa do Azure não aparecer nem com login: **Arquivo → Opções → Segurança → "Usar visuais de Mapa e Mapa Preenchido"** precisa estar ligado.

## Erro de caminho dos CSVs
Mensagem típica: *"Não foi possível encontrar o arquivo …\dados\fato_adesao.csv"* ou *DataSource.NotFound*.
1. **Página Inicial → Transformar dados → Editar parâmetros**.
2. Em **PastaDados**, coloque o caminho da pasta `dados` **com a barra `\` no final**. Ex.: `D:\Projetos\painel-sisan-powerbi\dados\`
3. **OK → Aplicar alterações** (ou **Atualizar**).

Se você mudou a pasta do projeto de lugar, também dá para regenerar o .pbip já com o caminho novo:
```powershell
$env:PASTA_DADOS = "D:\Projetos\painel-sisan-powerbi\dados\"; node scripts/gerar_pbip.js
```

## Salvar como .pbix
Depois de atualizar os dados: **Arquivo → Salvar como → Procurar** → em *Tipo*, escolha **Arquivos do Power BI (*.pbix)** → salve, por exemplo, como `Painel SISAN.pbix` na raiz do projeto.
O `.pbix` leva os dados junto (≈ 1 MB) e abre em qualquer Desktop sem precisar dos CSVs. O `.pbip` continua sendo a versão "legível" para o GitHub: o DAX fica em `Painel SISAN.SemanticModel/definition/tables/_Medidas.tmdl`.

> ⚠ Se você abrir o `.pbip`, mexer e **salvar**, o Desktop grava as mudanças nos arquivos da pasta `pbip/`. Rodar `node scripts/gerar_pbip.js` de novo **apaga** essas mudanças e recria o projeto do zero. Quando começar a mexer, salve uma cópia (ou o .pbix) antes de regenerar.

## O que tem dentro

| Pasta/arquivo | Conteúdo |
|---|---|
| `Painel SISAN.SemanticModel/definition/` | Modelo em **TMDL**: `tables/*.tmdl` (Power Query de cada tabela, colunas, dCalendario), `relationships.tmdl`, `expressions.tmdl` (parâmetro PastaDados) |
| `tables/_Medidas.tmdl` | As 43 medidas de `dax/medidas.dax`, em pastas. O comentário Qlik virou a **descrição** da medida: passe o mouse sobre ela no painel Dados |
| `Painel SISAN.Report/definition/pages/` | As 3 páginas em **PBIR** (um `visual.json` por visual) |
| `Painel SISAN.Report/StaticResources/` | Tema base do Power BI + `tema_sisan.json` |

Modelo: `fato_adesao` → `dim_municipio`, `dCalendario` e `dim_resolucao`, todas **muitos-para-um** com **filtro único**. `dCalendario` está marcada como tabela de datas.

## Ideias para ir mexendo (aprendizado)
1. Abra **Exibição de modelo** e veja as 3 relações e as setas de filtro.
2. Abra **Exibição TMDL** (ícone à esquerda) e compare com `dax/medidas.dax`.
3. Na página Monitoramento, selecione "Não aderido" no filtro **Situação** e veja o cartão "Municípios aderidos" ir para vazio. Depois crie um cartão com `[Municípios aderidos (via dimensão)]` e compare (seção 3.3 do guia).
4. Exercícios que deixei para você fazer na mão: **linha de referência** com `[% de adesão (Brasil)]` no gráfico de barras por UF, **barras de dados** na matriz por UF, a página **"Ficha do município"** com detalhamento (drill-through) e um **indicador (bookmark)** para esconder os filtros.
