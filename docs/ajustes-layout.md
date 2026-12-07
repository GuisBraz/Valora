# Ajustes de layout

**Aplicado em 2026-12-07 (versão 2.0).** Tudo abaixo está no ar em https://valora-gb.web.app.

## 1. Layout de computador no estilo painel (referência enviada em 2026-12-07)
Visual da referência: sidebar azul-marinho com logo, cartões de resumo no topo (Saldo / Receitas / Despesas com mini gráfico e % vs. mês anterior), gráfico de evolução mensal (barras receitas x despesas + linha de saldo), rosca de distribuição de despesas, transações recentes, resumo por categoria em barras, faixa de dica no rodapé, saudação "Olá, Guilherme!" e filtros de período e categoria no topo.

**Sidebar lateral, retrátil** (pode recolher para só os ícones). Páginas:

1. **Início**: gráficos, resumos e informações rápidas.
2. **Entradas e saídas**: explorar o que ganho x o que gasto.
3. **Custos em categoria**: cartões por categoria de gasto (ex.: Casa, Moto, Boletos, Reserva de emergência, Diversão). Cada uma tem um gasto estimado; ao longo do mês mostra estimado x gasto real e quanto ainda posso gastar nela.
4. **Open Finance**: bancos cadastrados + inclusão de boletos e contas que não estão na fatura.
5. **Relatórios**: exportar para planilha personalizada as faturas de cada banco, gastos gerais etc.
6. **Configurações**: conta, sobre.

### Decisões (respondidas em 2026-12-07)
- **Metas:** fica de fora por enquanto.
- **Reserva de emergência:** o valor estimado é o ideal calculado sobre o salário (percentual do salário, ajustável). Mostra ideal x guardado no mês.
- **Celular:** adaptar tudo para ficar bem visível na tela pequena (Claude decide o formato: abas embaixo ou menu, cartões em coluna, gráficos legíveis).
- **Sem IA em nada:** a "Dica do Valora" sai só de regras fixas (ex.: "Diversão passou 12% do estimado").

### Como ficou
- Computador (≥ 900px): menu lateral azul-marinho retrátil (botão "Recolher"; a escolha fica salva no aparelho), saudação e seletor de mês no topo, botão "+ Novo".
- Celular: barra de baixo (Início, Movimentos, Custos, Bancos, Menu); o Menu abre a lateral como gaveta, com Relatórios e Configurações. Botão + flutuante.
- Custos: cada cartão mostra estimado, gasto real, boletos a pagar, quanto falta e uma barra com o marcador do "ritmo do mês". A reserva usa % do salário (padrão 10%).
- Contas antigas: botão "Incluir categorias sugeridas" (não apaga nada).
- Gráficos em SVG próprio (sem biblioteca), com dica ao passar o mouse/tocar e cores próprias no modo escuro.

## Segunda rodada — **aplicada em 2026-12-07 (versão 2.1)**

### 2. Modo claro / escuro alternável (pedido em 2026-12-07)
- Botão com **sol e lua** no **canto superior direito** do topo para trocar entre claro e escuro.
- Padrão proposto: na primeira vez segue o tema do aparelho; depois que ele escolher, fica salvo neste aparelho.
- No celular o botão fica no canto superior direito do topo azul (ao lado do selo DEMO / bolinha de sincronização).
- Gráficos e cores das categorias trocam junto (já têm as cores próprias do modo escuro).

### 3. Tirar o visual de "cartões colados" (pedido em 2026-12-07)
Hoje cada bloco é um cartão com borda, fundo próprio e sombra, e a página parece um mosaico de caixas. Ele quer o conteúdo **direto na página**, como no Cronograma do Rostag PCP: fundo único, título e filtros no topo, seções separadas por espaço, títulos e linhas finas, sem caixa em volta.
Proposta:
- Sem borda/sombra/fundo de cartão em nenhuma página; seções com título (e ação à direita) e uma linha fina embaixo.
- Indicadores do Início numa faixa só: números lado a lado separados por divisórias verticais; "Ainda posso gastar" como número de destaque (dourado), sem caixa azul.
- Gráficos de evolução e rosca soltos na página, lado a lado no computador.
- Listas (transações, boletos, contas, regras) como linhas de tabela com separador fino, sem moldura.
- Custos por categoria vira uma tabela na página: Categoria | Estimado | Gasto real | Boletos a pagar | Restante | barra com ritmo | situação (no celular, cada categoria vira um bloco de linhas, ainda sem caixa).
- Dica do Valora e alertas como linhas de texto com ícone, sem fundo colorido de caixa.
- Formulários continuam abrindo em painel (é o único "cartão" que fica).

### 4. Observações vistas no print da conta real (para resolver junto)
- A conta real ainda tem as categorias antigas (Gasolina, Saídas, Assinaturas, Moradia). A categoria chamada "Saídas" deixa a dica confusa ("Saídas já usou 97%…"). Sugestão: ao aplicar, oferecer trocar para as sugeridas com destaque, ou ele renomeia.
- Gráfico de evolução mostra meses vazios (Jul–Out) com linha no zero: começar no primeiro mês com lançamento de verdade.
- Dica "dá para gastar R$ 0,40 por dia": quando o valor por dia for muito baixo, trocar o texto por "segure os gastos nessa categoria".

### 5. Estética parecida com o site Faculdade de Bolso (pedido em 2026-12-07)
Referência: https://guisbraz.github.io/Faculdade-de-bolso/ (site dele). O que levar de lá:
- **Fundo "papel"** claro (#F7F9FC) com grade bem suave e desenhos a traço fino, quase apagados, no fundo (lá são fórmulas e peças; aqui seriam temas de finanças: R$, %, gráfico, moedas, calculadora).
- **Tipografia:** títulos em Plus Jakarta Sans bem pesados e com letras juntas (título grande da página com uma palavra em azul, como "Faculdade de **Bolso**"); texto em Inter; rótulos pequenos em JetBrains Mono, maiúsculas e espaçados ("ADICIONADOS RECENTEMENTE", "BEM-VINDO À SUA") e etiquetas tipo "22 aulas".
- **Cores:** tinta azul-marinho (#14254A), azul royal de destaque (#2453C7), celeste (#5AA9E6), dourado (#B7791F) em detalhes, verde #14A38B e vermelho #C93C3C para bom/ruim. Combina com o marinho + dourado do logo do Valora.
- **Detalhes:** traço azul curto embaixo dos títulos de seção; fita diagonal dourada/marinho num canto; botão principal em pílula azul; navegação com o item ativo em pílula azul-clara; ícones de traço fino.
- **Modo escuro** como o de lá: fundo marinho profundo (#0f1a33 aprox.), textos claros, azul mais claro nos destaques.
- Fontes ficariam dentro do próprio site (sem buscar no Google a cada acesso), por privacidade e para funcionar offline.
- Continua valendo o item 3 (conteúdo direto na página, sem mosaico de cartões).
- **Decisão (2026-12-07):** o menu continua **lateral e retrátil**. Do Faculdade de Bolso só vêm ideias: paleta de cores do modo claro, tipografia, rótulos em mono, traços sob os títulos, fundo papel e detalhes. Nada de copiar a estrutura (menu em cima, cartões de acesso rápido).
