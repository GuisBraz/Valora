// 2.7: cartão fora dos resumos, saídas por tipo, reserva = salário − outras categorias, boletos pagos.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../web/js/store.js';

const mes = store.mesAtual();
const dia = n => `${mes}-${String(n).padStart(2, '0')}`;
const lanc = (id, data, descricao, valor, tipo, conta) => ({ idExterno: 'pluggy-' + id, data, descricao, valor, tipo, conta });

function base() {
  store.apagarTudo();
  store.migrar();
  store.salvarSalario({ valor: 3000, adiantamento: 0, liquido: 3000, texto: 'SALARIO', conta: '', diaPagamento: 5 });
  store.importarTransacoes([
    lanc('s1', dia(1), 'SALARIO EMPRESA', 3000, 'entrada', 'Itaú'),
    lanc('p1', dia(2), 'PIX RECEBIDO FULANO', 100, 'entrada', 'Itaú'),
    lanc('c1', dia(2), 'MERCADO X', 200, 'saida', 'Cartão Nubank'),
    lanc('c2', dia(3), 'LOJA OUTRA PESSOA', 500, 'saida', 'Cartão Outro'),
    lanc('b1', dia(3), 'PAGAMENTO DE BOLETO ESCOLA', 400, 'saida', 'Itaú'),
    lanc('t1', dia(4), 'PIX ENVIADO CICLANO', 150, 'saida', 'Itaú'),
    lanc('f1', dia(5), 'PAGAMENTO FATURA CARTAO', 200, 'saida', 'Itaú'),
    lanc('a1', dia(6), 'APLICACAO RDB', 300, 'saida', 'Itaú'),
  ]);
}

test('saídas = cartões + boletos + Pix; fatura e aplicação ficam fora', () => {
  base();
  const r = store.resumo(mes);
  assert.equal(r.entradas, 3100);
  assert.deepEqual(r.partes, { cartoes: 700, boletos: 400, transferencias: 150 });
  assert.equal(r.saidas, 1250);
  assert.equal(r.guardado, 300);
  assert.equal(r.saldo, 1850);
});

test('o guardado não é saída: não desconta do "ainda posso gastar"', () => {
  base();
  const r = store.resumo(mes);
  assert.equal(Math.round((r.disponivel - (r.entradas + r.salarioAReceber - r.saidas - r.aPagar)) * 100), 0);
});

test('cartão fora dos resumos: some dos totais, mas continua na fatura', () => {
  base();
  store.marcarCartaoFora('Cartão Outro', true);
  const r = store.resumo(mes);
  assert.equal(r.partes.cartoes, 200);
  assert.equal(r.saidas, 750);
  const f = store.faturasDoCartao('Cartão Outro')[0];
  assert.equal(f.total, 500);
  assert.ok(f.foraDosResumos);
  store.marcarCartaoFora('Cartão Outro', false);
  assert.equal(store.resumo(mes).saidas, 1250);
});

test('reserva: dá para guardar = salário − as outras categorias', () => {
  base();
  const r = store.resumo(mes);
  // outras categorias: 700 (cartões) + 400 (boleto) + 150 (Pix) = 1250 → 3000 − 1250 = 1750
  assert.equal(r.reserva.outras, 1250);
  assert.equal(r.reserva.ideal, 1750);
  assert.equal(r.reserva.guardado, 300);
  assert.equal(r.reserva.falta, 1450);
});

test('boletos pagos dos 3 últimos meses', () => {
  base();
  const l = store.boletosPagos(mes, 3);
  assert.equal(l.length, 3);
  assert.deepEqual(l[0].itens.map(t => t.descricao), ['PAGAMENTO DE BOLETO ESCOLA']);
  assert.equal(l[0].total, 400);
});

test('pagamento recebido no cartão não deixa a fatura negativa', () => {
  base();
  store.importarTransacoes([lanc('r1', dia(7), 'Pagamento recebido', 900, 'entrada', 'Cartão Nubank')]);
  const f = store.faturasDoCartao('Cartão Nubank').find(x => x.itens.length);
  assert.equal(f.total, 200);
  assert.equal(f.pago, 900);
});
