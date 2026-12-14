// 2.13: compras planejadas — projeção de quando cada compra cabe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../web/js/store.js';
import * as compras from '../web/js/compras.js';

const mes = store.mesAtual();
const k = n => store.somarMes(mes, n);

// mês "normal": entra 3000, sai 2500 → sobra 500 por mês. Mês atual sem movimento: vale a mesma conta.
function base() {
  store.apagarTudo();
  store.migrar();
  compras.salvarBase({ entradaMensal: 3000, gastoMensal: 2500, folga: 0 });
}

test('à vista: cabe no primeiro mês em que o acumulado paga', () => {
  base();
  compras.salvarItem({ nome: 'Fone', valor: 400 });
  compras.salvarItem({ nome: 'Celular', valor: 1200 });
  const p = compras.projetar();
  assert.equal(p.base.sobra, 500);
  assert.equal(p.plano[0].mes, k(0));            // 400 ≤ 500
  assert.equal(p.plano[1].mes, k(3));            // sobra 100 → 600 → 1100 → 1600: só no 4º mês
});

test('parcelado: cabe quando a parcela cabe todo mês', () => {
  base();
  compras.salvarItem({ nome: 'TV', valor: 3000, parcelas: 10 });
  const p = compras.projetar();
  assert.equal(p.plano[0].mes, k(0));
  assert.equal(p.plano[0].parcela, 300);
  assert.equal(p.cabeHoje, 200);                 // 500 − 300 e o acumulado nunca cai abaixo disso
});

test('a prioridade é a ordem da lista; o de baixo não atrasa o de cima', () => {
  base();
  const a = compras.salvarItem({ nome: 'Grande', valor: 1500 });
  compras.salvarItem({ nome: 'Pequeno', valor: 300 });
  let p = compras.projetar();
  assert.equal(p.plano[0].mes, k(2));            // Grande: 1500 no 3º mês
  assert.equal(p.plano[1].mes, k(3));            // Pequeno não pode usar o dinheiro reservado para o Grande
  compras.mover(a.id, 1);
  p = compras.projetar();
  assert.equal(p.plano[0].item.nome, 'Pequeno');
  assert.equal(p.plano[0].mes, k(0));
});

test('mês desejado e o que não cabe em 2 anos', () => {
  base();
  compras.salvarItem({ nome: 'Viagem', valor: 200, desejado: k(4) });
  compras.salvarItem({ nome: 'Carro', valor: 90000 });
  const p = compras.projetar();
  assert.equal(p.plano[0].mes, k(4));
  assert.equal(p.plano[1].mes, null);
});

test('simulação no formulário não grava nada', () => {
  base();
  const p = compras.projetar({ extra: { nome: 'Teste', valor: 100, parcelas: 1 } });
  assert.equal(p.plano.at(-1).mes, k(0));
  assert.equal(compras.cfg().itens.length, 0);
});

test('comprado sai da lista, mas as parcelas que faltam descontam dos próximos meses', () => {
  base();
  const tv = compras.salvarItem({ nome: 'TV', valor: 2000, parcelas: 4 });
  compras.marcarComprado(tv.id);
  compras.salvarItem({ nome: 'Fone', valor: 900 });
  const p = compras.projetar();
  assert.equal(compras.pendentes().length, 1);
  assert.deepEqual(p.livre.slice(0, 5), [0, 0, 0, 0, 500]); // 500 − 500 nos 4 meses da TV
  assert.equal(p.plano[0].mes, k(5));
});
