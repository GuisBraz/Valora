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
  assert.equal(store.resumo(mes).saidas, 340);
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

test('fatura do cartão: itens pela fatura do banco ou pelo fechamento', () => {
  base();
  const prox = store.somarMes(mes, 1);
  store.salvarConexao({ nome: 'Nubank', itemId: 'x', contas: [{ nome: 'Cartão Nubank', cartao: true, saldo: 500, limite: 1000, disponivel: 500,
    fechamento: `${mes}-05`, vencimento: `${mes}-12`, faturas: [{ id: 'bill-1', vencimento: `${prox}-12`, total: 260 }],
    pendentes: [] }] });
  store.importarTransacoes([
    lanc('c1', dia(3), 'MERCADO', 100, 'saida', 'Cartão Nubank'),                       // antes do fechamento: fatura deste mês
    lanc('c2', dia(8), 'FARMACIA', 60, 'saida', 'Cartão Nubank'),                      // depois: próxima
    lanc('c3', dia(1), 'PARCELA 2/3', 200, 'saida', 'Cartão Nubank', { faturaId: 'bill-1' }), // o banco diz qual fatura
  ]);
  const agora = store.faturasDoMes(mes).find(f => f.conta === 'Cartão Nubank');
  assert.deepEqual(agora.itens.map(t => t.id), ['of-pluggy-c1']);
  assert.equal(agora.totalBanco, 500);
  const depois = store.faturasDoMes(prox).find(f => f.conta === 'Cartão Nubank');
  assert.deepEqual(depois.itens.map(t => t.id).sort(), ['of-pluggy-c2', 'of-pluggy-c3']);
  assert.equal(depois.total, 260);
  assert.equal(depois.totalBanco, 260);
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
