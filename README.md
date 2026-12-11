# Adesão dos municípios ao SISAN: painel em Power BI

Painel em Power BI sobre a adesão dos municípios brasileiros ao **SISAN** (Sistema Nacional de Segurança Alimentar e Nutricional), feito com dados públicos do MDS e do IBGE.

No MDS eu mantenho painéis sobre esse mesmo tema em Qlik Sense. Este projeto refaz o trabalho em Power BI, da preparação dos dados até o relatório.

![Página Visão geral](prints/01-visao-geral.jpg)

## Perguntas que o painel responde

- Quantos municípios já aderiram ao SISAN, e que percentual isso representa?
- Quais estados e regiões estão mais e menos avançados?
- Como as adesões evoluíram ano a ano?
- Quanta população vive em municípios com adesão?
- Quais municípios ainda não aderiram?

## Principais resultados

- **2.568 de 5.571 municípios** aderiram ao SISAN (46,1%). Eles somam **139 milhões de habitantes**, 68,7% da população (Censo 2022).
- **Três em cada quatro adesões** aconteceram de 2024 em diante: 1.946 das 2.568. Até 2023, eram 622 municípios.
- **Roraima e Sergipe** têm 100% dos municípios com adesão. **Goiás** (6,9%), **Rio Grande do Norte** (10,8%) e **São Paulo** (14,9%) estão no fim da lista.
- O **Nordeste** reúne 47% dos municípios com adesão (1.204).
- **Minas Gerais** (578) e **São Paulo** (549) são os estados com mais municípios ainda sem adesão.

## Páginas

**1. Visão geral:** indicadores principais, adesões por ano com o total acumulado, percentual de adesão por UF e distribuição por região. Filtros por região, UF e ano.

**2. Municípios:** situação de cada município (aderido ou não), com data e número da resolução de adesão, população e mapa. Filtros por UF, situação e município, com busca por nome.

![Página Municípios](prints/02-municipios.jpg)

## Dados

| Arquivo | Conteúdo | Linhas |
|---|---|---|
| `dados/adesoes_sisan.csv` | Um município com adesão por linha: código IBGE, UF, nome, resolução e data | 2.568 |
| `dados/municipios_ibge.csv` | Todos os municípios do Brasil: código IBGE, nome, UF, região e população de 2022 | 5.571 |
| `dados/municipios_aderidos_sisan.pdf` | Lista original publicada pelo MDS | – |

**Fontes**
- Municípios com adesão: [lista publicada pelo MDS](https://www.gov.br/mds/pt-br/Sisan/adesoes-2568-1.pdf), baixada em 11/12/2026.
- Lista de municípios: API de localidades do IBGE.
- População: IBGE, Censo 2022 (SIDRA, tabela 4709).

### Preparação e qualidade dos dados

A lista do MDS só existe em PDF. O script `scripts/preparar_dados.js` extrai a tabela do PDF e liga cada adesão ao código IBGE do município. Na conferência apareceram dois casos:

- **Bom Jesus do Araguaia (MT)** vinha com o código IBGE errado na lista do MDS (5101837). Foi corrigido para **5101852**.
- **Boa Esperança do Norte (MT)** não tem população no Censo 2022 porque foi criado depois dele. Fica sem população no painel.

Depois da correção, as 2.568 adesões ligam a um município do IBGE.

## Modelo de dados

Modelo em estrela, com relacionamentos 1 → muitos e filtro em direção única.

![Modelo de dados](prints/03-modelo.jpg)

- `fato_adesao`: uma linha por adesão.
- `dim_municipio`: todos os municípios, com a coluna calculada `Situação` (Aderido / Não aderido) e a coluna `Local` para o mapa.
- `dCalendario`: tabela de datas criada em DAX e marcada como tabela de datas.
- `_Medidas`: tabela só para guardar as medidas.

## Medidas DAX principais

```DAX
Municípios aderidos = DISTINCTCOUNT ( fato_adesao[cod_ibge] )

% de adesão = DIVIDE ( [Municípios aderidos], [Total de municípios] )

Aderidos (acumulado) =
CALCULATE (
    [Municípios aderidos],
    FILTER (
        ALL ( dCalendario[Date] ),
        dCalendario[Date] <= MAX ( dCalendario[Date] )
    )
)

População coberta =
SUMX (
    FILTER ( dim_municipio, NOT ISEMPTY ( RELATEDTABLE ( fato_adesao ) ) ),
    dim_municipio[populacao_2022]
)
```

Também estão no modelo: `Total de municípios`, `Municípios sem adesão`, `% de adesão (acumulado)`, `População total`, `% da população coberta`, `Adesões no ano anterior` e `Variação anual %`.

## Como abrir

1. Baixe o repositório e abra `Painel SISAN.pbix` no **Power BI Desktop**.
2. Se o mapa aparecer desativado: Arquivo > Opções e configurações > Opções > Global > Segurança > marque **"Usar visuais de Mapa e Mapa Preenchido"** e reinicie o Power BI.

O mapa usa o visual Mapa (Bing) e mostra uma amostra quando todos os 5.571 municípios estão na tela. Com uma UF filtrada, todos os municípios dela aparecem.

## Ferramentas

Power BI Desktop (Power Query, modelagem, DAX) · JavaScript (Node.js) para extrair o PDF.

---

**Marcos Faria**, Analista de BI
