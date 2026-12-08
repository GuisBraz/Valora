// 2.4: combustível, fatura, aplicação, Outros, regras em lote, faturas do cartão e relatório por banco.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../web/js/store.js';

const mes = store.mesAtual();
const dia = n => `${mes}-${String(n).padStart(2, '0')}`;
const lanc = (id, data, descricao, valor, tipo, conta, extra = {}) => ({ idExterno: 'pluggy-' + id, data, descricao, valor, tipo, conta, ...extra });
const cat = id => store.dados().transacoes.find(x => x.id === 'of-pluggy-' + id).categoria;

function base() {
  store.apagarTudo();
  store.salvarCategoria('saida', '', { nome: 'Gasolina', cor: '#257de0', orcamento: 200 });
  store.salvarCategoria('saida', '', { nome: 'APM - Seguros', cor: '#f47230', orcamento: 0 });
  store.migrar();
}

test('combustível vai para Gasolina, mesmo com a regra antiga de posto', () => {
  base();
  store.importarTransacoes([
    lanc('g1', dia(2), 'Tne Combustiveis Refin', 120, 'saida', 'Cartão Nubank'),
    lanc('g2', dia(2), 'AUTO POSTO SAO JOSE', 80, 'saida', 'Cartão Nubank'),
    lanc('g3', dia(2), 'IMPOSTO DE RENDA', 50, 'saida', 'Itaú'),
  ]);
  assert.equal(cat('g1'), 'Gasolina');
  assert.equal(cat('g2'), 'Gasolina');
  assert.notEqual(cat('g3'), 'Gasolina');
});

test('pagamento de fatura sai da conta mas não é custo; aplicação vai para a reserva; resto vira Outros', () => {
  base();
  store.importarTransacoes([
    lanc('f1', dia(4), 'Pagamento de fatura', 900, 'saida', 'Nubank'),
    lanc('f2', dia(4), 'Pagamento recebido', 900, 'entrada', 'Cartão Nubank'),
    lanc('a1', dia(6), 'Aplicação RDB', 300, 'saida', 'Nubank'),
    lanc('o1', dia(6), 'LOJA QUALQUER', 40, 'saida', 'Itaú'),
  ]);
  const f1 = store.dados().transacoes.find(x => x.id === 'of-pluggy-f1');
  assert.equal(f1.categoria, store.NAO_CONTAR);
  assert.ok(store.ehPagamentoFatura(f1));
  assert.equal(cat('f2'), store.NAO_CONTAR);
  assert.equal(cat('a1'), store.CATEGORIA_RESERVA);
  assert.equal(cat('o1'), 'Outros gastos');
  assert.equal(store.resumo(mes).saidas, 40); // a aplicação vai para "Guardado", não é saída
  assert.equal(store.resumo(mes).guardado, 300);
});

test('regras em lote acham a categoria (com traço diferente) e reclassificam o que estava em Outros', () => {
  base();
  store.importarTransacoes([lanc('l1', dia(3), 'APM BRASIL ASSOC BENEFICIOS PR', 142, 'saida', 'Nubank')]);
  assert.equal(cat('l1'), 'Outros gastos');
  const r = store.adicionarRegrasEmLote('APM BRASIL -> APM – Seguros\nFULANO -> Categoria que não existe\nsem seta');
  assert.equal(r.criadas, 1);
  assert.deepEqual(r.erros, ['FULANO -> Categoria que não existe', 'sem seta']);
  assert.equal(cat('l1'), 'APM - Seguros');
});

test('fatura do cartão: pelo fechamento, com o nome do mês das compras e filtro no relatório', () => {
  base();
  const prox = store.somarMes(mes, 1), ant = store.somarMes(mes, -1);
  store.salvarConexao({ nome: 'Nubank', itemId: 'x', contas: [{ nome: 'Cartão Nubank', cartao: true, saldo: 500, limite: 1000, disponivel: 500,
    fechamento: `${mes}-05`, vencimento: `${mes}-12`, faturas: [{ id: 'bill-1', vencimento: `${prox}-12`, total: 260 }],
  }] });
  store.importarTransacoes([
    lanc('c1', dia(3), 'MERCADO', 100, 'saida', 'Cartão Nubank'),                       // antes do fechamento (dia 5)
    lanc('c2', dia(8), 'FARMACIA', 60, 'saida', 'Cartão Nubank'),                      // depois: fatura seguinte
    lanc('c3', dia(1), 'PARCELA 2/3', 200, 'saida', 'Cartão Nubank', { faturaId: 'bill-1' }), // o banco diz qual fatura
    lanc('c4', dia(4), 'PENDENTE', 10, 'saida', 'Cartão Nubank', { pendente: true }),
  ]);
  assert.equal(store.mesDaFatura(`${mes}-05`), ant); // fecha no começo do mês: é a fatura do mês anterior
  const aberta = store.faturasDoMes(ant).find(f => f.conta === 'Cartão Nubank');
  assert.ok(aberta.aberta);
  assert.deepEqual(aberta.itens.map(t => t.id), ['of-pluggy-c4', 'of-pluggy-c1']);
  assert.equal(aberta.totalBanco, 500);
  assert.equal(aberta.pendentes, 1);
  assert.equal(aberta.totalPendentes, 10);
  const seguinte = store.faturasDoMes(mes).find(f => f.conta === 'Cartão Nubank');
  assert.equal(seguinte.fechamento, `${prox}-05`);
  assert.deepEqual(seguinte.itens.map(t => t.id).sort(), ['of-pluggy-c2', 'of-pluggy-c3']);
  assert.equal(seguinte.total, 260);
  assert.equal(seguinte.totalBanco, 260);
  assert.equal(store.faturasDoCartao('Cartão Nubank').length, 2);
  const rel = store.relatorio({ de: `${mes}-01`, ate: `${mes}-02`, bancos: ['Nubank'], fatura: `Cartão Nubank|${prox}-05` });
  assert.equal(rel.lancamentos, 2);
  assert.equal(rel.total, -260);
  assert.equal(rel.fatura.chave, `${prox}-05`);
});

test('período da fatura informado à mão: início e fim; o próximo só pede o fim', () => {
  base();
  store.importarTransacoes([
    lanc('m1', '2026-11-07', 'LOJA A', 10, 'saida', 'Cartão Santander'),
    lanc('m2', '2026-11-09', 'LOJA B', 20, 'saida', 'Cartão Santander'),
    lanc('m3', '2026-12-08', 'LOJA C', 30, 'saida', 'Cartão Santander'),
    lanc('m4', '2026-12-09', 'LOJA D', 40, 'saida', 'Cartão Santander'),
  ]);
  assert.equal(store.faturasDoCartao('Cartão Santander')[0].fechamento, '2026-12-31', 'sem datas: mês do calendário');
  assert.match(store.salvarPeriodoFatura('Cartão Santander', { fim: '2026-12-08' }), /início/);
  assert.equal(store.salvarPeriodoFatura('Cartão Santander', { inicio: '2026-11-09', fim: '2026-12-08', vencimento: '2026-12-15' }), null);
  let fats = store.faturasDoCartao('Cartão Santander');
  const nov = fats.find(f => f.fechamento === '2026-12-08');
  assert.ok(nov.manual);
  assert.equal(nov.mes, '2026-11');
  assert.equal(nov.vencimento, '2026-12-15');
  assert.deepEqual(nov.itens.map(t => t.id).sort(), ['of-pluggy-m2', 'of-pluggy-m3']);
  const aberta = fats.find(f => f.estimada);
  assert.deepEqual(aberta.itens.map(t => t.id), ['of-pluggy-m4']);
  assert.equal(aberta.inicio, '2026-12-09');
  // próximo mês: só o fechamento
  assert.equal(store.salvarPeriodoFatura('Cartão Santander', { fim: '2027-01-07' }), null);
  fats = store.faturasDoCartao('Cartão Santander');
  const dez = fats.find(f => f.fechamento === '2027-01-07');
  assert.equal(dez.inicio, '2026-12-09');
  assert.deepEqual(dez.itens.map(t => t.id), ['of-pluggy-m4']);
  const rel = store.relatorio({ de: '2026-01-01', ate: '2026-01-02', bancos: ['Santander'], fatura: 'Cartão Santander|2026-12-08' });
  assert.equal(rel.total, -50);
  store.removerPeriodoFatura('Cartão Santander', '2026-12-08');
  assert.equal(store.periodosFatura('Cartão Santander')[0].inicio, '2026-12-09');
});

test('relatório junta conta, poupança e cartão do mesmo banco, com subtotal', () => {
  base();
  store.salvarConexao({ nome: 'Itaú', itemId: 'i' });
  store.importarTransacoes([
    lanc('r1', dia(2), 'PIX RECEBIDO', 100, 'entrada', 'Itaú'),
    lanc('r2', dia(3), 'RENDIMENTO', 5, 'entrada', 'Itaú Poupança'),
    lanc('r3', dia(4), 'LOJA', 30, 'saida', 'Cartão Santander'),
  ]);
  assert.deepEqual(store.bancosDisponiveis(), ['Itaú', 'Santander']);
  const so = store.relatorio({ de: `${mes}-01`, ate: `${mes}-28`, bancos: ['Itaú'] });
  assert.equal(so.linhas.length, 2);
  assert.equal(so.total, 105);
  const todos = store.relatorio({ de: `${mes}-01`, ate: `${mes}-28`, bancos: [] });
  assert.equal(todos.lancamentos, 3);
  assert.equal(todos.destaques.length, 2);
  assert.equal(todos.linhas[todos.destaques[0]][6], 105);
});

test('planilha no formato pedido: R$, data dd/mm/aaaa e VALOR TOTAL ao lado', async () => {
  const store = await import('../web/js/store.js');
  const csv = store.paraCSV({ colunas: ['Data', 'Descrição', 'Valor'], linhas: [['2026-11-04', 'LOJA', -54.6], ['2026-11-05', 'OUTRA', -2922.16]], numericas: [2], lado: [['VALOR TOTAL:', -2976.76], ['FATURA:', 'novembro'], ['CARTÃO:', 'Cartão X']] });
  const l = csv.replace('﻿', '').split('\r\n');
  assert.equal(l[0], '"Data";"Descrição";"Valor";"";"";""');
  assert.equal(l[1], '"04/11/2026";"LOJA";"-R$ 54,60";"";"VALOR TOTAL:";"-R$ 2.976,76"');
  assert.equal(l[2], '"05/11/2026";"OUTRA";"-R$ 2.922,16";"";"FATURA:";"novembro"');
  assert.equal(l[3], '"";"";"";"";"CARTÃO:";"Cartão X"');
  assert.equal(store.moedaPlanilha(1234567.8), 'R$ 1.234.567,80');
});
