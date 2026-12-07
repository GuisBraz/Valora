// Salário com adiantamento, transferências entre contas do titular e regras por banco.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../web/js/store.js';

const mes = store.mesAtual();
const dia = n => `${mes}-${String(n).padStart(2, '0')}`;
const lanc = (id, data, descricao, valor, tipo, conta) => ({ idExterno: 'pluggy-' + id, data, descricao, valor, tipo, conta });

test('salário: texto + banco viram Salário; detalhe compara esperado x recebido', () => {
  store.apagarTudo();
  store.salvarSalario({ valor: 5000, adiantamento: 1800, liquido: 2300, diaAdiantamento: 20, diaPagamento: 5, texto: 'EMPRESA X', conta: 'Itaú' });
  store.importarTransacoes([
    lanc('s1', dia(5), 'Salário EMPRESA X LTDA', 2150, 'entrada', 'Itaú'),
    lanc('s2', dia(5), 'PIX EMPRESA X LTDA', 50, 'entrada', 'Nubank'), // outro banco: não é salário
  ]);
  const t = store.dados().transacoes;
  assert.equal(t.find(x => x.id === 'of-pluggy-s1').categoria, 'Salário');
  assert.notEqual(t.find(x => x.id === 'of-pluggy-s2').categoria, 'Salário');
  const r = store.salarioDoMes(mes);
  assert.equal(r.esperado, 4100);
  assert.equal(r.pagamento.recebido, 2150);
  assert.equal(r.pagamento.situacao, 'faltando');
  assert.equal(r.pagamento.diferenca, -150);
  assert.equal(r.descontos, 900);
  assert.equal(r.itens[0].parte, 'pagamento');
  assert.equal(store.salarioEsperado(), 4100);
});

test('adiantamento é reconhecido pelo dia mais perto e conta no mês seguinte', () => {
  store.importarTransacoes([lanc('s3', dia(19), 'Adiantamento EMPRESA X', 1900, 'entrada', 'Itaú')]);
  const t = store.dados().transacoes.find(x => x.id === 'of-pluggy-s3');
  const prox = store.somarMes(mes, 1);
  assert.equal(store.mesDoLancamento(t), prox);
  assert.equal(store.salarioDoMes(mes).adiantamento.recebido, 0);
  assert.ok(!store.lancamentos(mes, 'entrada').some(x => x.id === t.id));
  assert.ok(store.lancamentos(prox, 'entrada').some(x => x.id === t.id));
  const r = store.salarioDoMes(prox);
  assert.equal(r.adiantamento.quando, `${mes}-20`);
  assert.equal(r.adiantamento.recebido, 1900);
  assert.equal(r.adiantamento.situacao, 'extra');
  assert.equal(r.adiantamento.diferenca, 100);
});

test('transferência que cita o titular não conta; pares entre bancos também não', () => {
  store.apagarTudo();
  store.salvarTitular('Fulano dos Santos Silva');
  store.importarTransacoes([
    lanc('t1', dia(6), 'Transferência Recebida|Fulano Dos Santos Silva', 2150, 'entrada', 'Nubank'),
    lanc('t2', dia(6), 'PIX ENVIADO CONTA PROPRIA', 2150, 'saida', 'Itaú'),
    lanc('t3', dia(6), 'PIX RECEBIDO MARIA', 80, 'entrada', 'Nubank'),
    lanc('t4', dia(6), 'SUPERMERCADO', 80, 'saida', 'Cartão Itaú'), // mesmo valor, mas não é transferência
  ]);
  const cat = id => store.dados().transacoes.find(x => x.id === 'of-pluggy-' + id);
  assert.equal(cat('t1').categoria, store.NAO_CONTAR);
  assert.equal(cat('t2').categoria, store.NAO_CONTAR);
  assert.ok(cat('t2').transferencia);
  assert.notEqual(cat('t3').categoria, store.NAO_CONTAR);
  assert.notEqual(cat('t4').categoria, store.NAO_CONTAR);
  assert.equal(store.resumo(mes).entradas, 80);
});

test('regra pode valer só para um banco', () => {
  store.apagarTudo();
  store.adicionarRegra({ texto: 'TARIFA', tipo: 'saida', categoria: 'Boletos', conta: 'Santander' });
  store.importarTransacoes([
    lanc('r1', dia(3), 'TARIFA PACOTE', 30, 'saida', 'Santander'),
    lanc('r2', dia(3), 'TARIFA PACOTE', 30, 'saida', 'Nubank'),
  ]);
  const cat = id => store.dados().transacoes.find(x => x.id === 'of-pluggy-' + id).categoria;
  assert.equal(cat('r1'), 'Boletos');
  assert.notEqual(cat('r2'), 'Boletos');
});
