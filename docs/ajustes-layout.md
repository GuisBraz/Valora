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
