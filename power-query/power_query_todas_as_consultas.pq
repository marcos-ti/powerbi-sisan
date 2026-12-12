// =============================================================================
// Power Query (M): todas as consultas do projeto
// Como usar: Página Inicial → Transformar dados → Nova fonte → Consulta nula
//            → Editor Avançado → cole UM bloco por consulta (o nome está em cada
//            cabeçalho). Crie primeiro o parâmetro PastaDados.
// =============================================================================


// -----------------------------------------------------------------------------
// PARÂMETRO: PastaDados  (Gerenciar parâmetros → Novo parâmetro, Tipo = Texto)
// Valor atual: a pasta "dados" do projeto, COM a barra no final.
// -----------------------------------------------------------------------------
"E:\CURSOS\painel-sisan-powerbi\dados\" meta [IsParameterQuery = true, Type = "Text", IsParameterQueryRequired = true]


// -----------------------------------------------------------------------------
// CONSULTA: fato_adesao
// Qlik equivalente: LOAD ... FROM [lib://Dados/fato_adesao.csv] (txt, utf8, delimiter is ';', embedded labels);
// -----------------------------------------------------------------------------
let
    Fonte = Csv.Document(
        File.Contents(PastaDados & "fato_adesao.csv"),
        [Delimiter = ";", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]
    ),
    Cabecalhos = Table.PromoteHeaders(Fonte, [PromoteAllScalars = true]),
    Tipos = Table.TransformColumnTypes(
        Cabecalhos,
        {
            {"cod_ibge", type text},          // texto: é chave, não número para somar
            {"data_adesao", type date},
            {"ano_adesao", Int64.Type},
            {"resolucao_num", Int64.Type},
            {"id_resolucao", type text},
            {"resolucao", type text}
        },
        "en-US"                               // datas estão em ISO (aaaa-mm-dd)
    ),
    // a dim_resolucao já guarda o rótulo; no fato fica só a chave
    SemRotulo = Table.RemoveColumns(Tipos, {"resolucao"})
in
    SemRotulo


// -----------------------------------------------------------------------------
// CONSULTA: dim_municipio
// Aqui está o "pulo do gato": a situação (Aderido/Não aderido) é calculada no
// ETL com uma MESCLAGEM (merge) com o fato, igual ao ApplyMap do Qlik:
//   MapAdesao: MAPPING LOAD cod_ibge, 'Aderido' FROM fato_adesao.csv ...;
//   ... ApplyMap('MapAdesao', cod_ibge, 'Não aderido') as situacao
// -----------------------------------------------------------------------------
let
    Fonte = Csv.Document(
        File.Contents(PastaDados & "dim_municipio.csv"),
        [Delimiter = ";", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]
    ),
    Cabecalhos = Table.PromoteHeaders(Fonte, [PromoteAllScalars = true]),
    Tipos = Table.TransformColumnTypes(
        Cabecalhos,
        {
            {"cod_ibge", type text}, {"municipio", type text}, {"uf", type text},
            {"uf_nome", type text}, {"cod_uf", Int64.Type}, {"regiao", type text},
            {"regiao_ordem", Int64.Type}, {"populacao_2022", Int64.Type},
            {"faixa_porte", type text}, {"faixa_porte_ordem", Int64.Type},
            {"capital", type text}, {"semiarido", type text}, {"amazonia_legal", type text},
            {"regiao_metropolitana", type text}, {"pertence_rm", type text}, {"local_mapa", type text},
            {"latitude", type number}, {"longitude", type number}   // centroides IBGE (aproximação)
        },
        "en-US"                               // o CSV usa ponto decimal em latitude/longitude
    ),
    // Mesclar consultas (Junção Externa Esquerda) com fato_adesao pela chave cod_ibge
    Mescla = Table.NestedJoin(Tipos, {"cod_ibge"}, fato_adesao, {"cod_ibge"}, "adesao", JoinKind.LeftOuter),
    Expandida = Table.ExpandTableColumn(Mescla, "adesao", {"data_adesao"}, {"data_adesao_ref"}),
    Situacao = Table.AddColumn(
        Expandida, "situacao",
        each if [data_adesao_ref] = null then "Não aderido" else "Aderido",
        type text
    ),
    // a data fica no fato; aqui só precisamos da situação
    Final = Table.RemoveColumns(Situacao, {"data_adesao_ref"})
in
    Final


// -----------------------------------------------------------------------------
// CONSULTA: dim_resolucao
// -----------------------------------------------------------------------------
let
    Fonte = Csv.Document(
        File.Contents(PastaDados & "dim_resolucao.csv"),
        [Delimiter = ";", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]
    ),
    Cabecalhos = Table.PromoteHeaders(Fonte, [PromoteAllScalars = true]),
    Tipos = Table.TransformColumnTypes(
        Cabecalhos,
        {
            {"id_resolucao", type text}, {"resolucao", type text}, {"resolucao_num", Int64.Type},
            {"data_resolucao", type date}, {"ano", Int64.Type}, {"ordem", Int64.Type}
        },
        "en-US"
    )
in
    Tipos


// -----------------------------------------------------------------------------
// CONSULTA: dim_uf  (opcional; útil para o mapa por UF)
// Desmarque "Habilitar carga" se não for usar.
// -----------------------------------------------------------------------------
let
    Fonte = Csv.Document(
        File.Contents(PastaDados & "dim_uf.csv"),
        [Delimiter = ";", Encoding = 65001, QuoteStyle = QuoteStyle.Csv]
    ),
    Cabecalhos = Table.PromoteHeaders(Fonte, [PromoteAllScalars = true]),
    Tipos = Table.TransformColumnTypes(
        Cabecalhos,
        {
            {"uf", type text}, {"uf_nome", type text}, {"cod_uf", Int64.Type},
            {"regiao", type text}, {"regiao_ordem", Int64.Type}, {"local_mapa_uf", type text}
        }
    )
in
    Tipos


// -----------------------------------------------------------------------------
// EXERCÍCIO EXTRA (opcional): ler a lista DIRETO DO PDF do MDS
// Bom para aprender o conector de PDF, mas o trecho desalinhado do PR (ver
// docs/02_fontes_de_dados.md) mostra por que o CSV conferido é a fonte oficial
// do modelo. Compare as contagens das duas consultas.
// -----------------------------------------------------------------------------
let
    Fonte = Pdf.Tables(
        File.Contents(PastaDados & "brutos\mds_municipios_aderidos_sisan_2568.pdf"),
        [Implementation = "1.3"]
    ),
    SoTabelas = Table.SelectRows(Fonte, each [Kind] = "Table"),
    Combinadas = Table.Combine(SoTabelas[Data]),
    // A partir daqui depende de como o conector "enxergou" as colunas:
    // promova cabeçalhos, filtre as linhas de cabeçalho repetidas de cada página,
    // separe "Nº 4 - 07/05/2024" com Dividir Coluna por Delimitador " - " e
    // compare Table.RowCount com 2.568.
    Resultado = Combinadas
in
    Resultado
