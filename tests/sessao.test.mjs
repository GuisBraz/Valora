import { test } from 'node:test';
import assert from 'node:assert/strict';
import { criarSessao } from '../web/js/sessao.js';
import { criarNuvemDemo } from '../web/js/nuvem-demo.js';

// Dois "aparelhos": cada um com sua própria cópia do store (import com ?a / ?b vira módulo separado).
const storeA = await import('../web/js/store.js?a');
const storeB = await import('../web/js/store.js?b');
const espera = ms => new Promise(r => setTimeout(r, ms));
const ITER = 1000;

test('conta nova gera código, sobe só dados cifrados e outro aparelho recebe em tempo real', async () => {
  const nuvem = criarNuvemDemo();
  const a = criarSessao({ nuvem, store: storeA, iteracoes: ITER });
  const r = await a.criarConta('gui@exemplo.com', 'uma senha bem longa');
  assert.match(r.codigo, /^[A-Z2-7]{4}(-[A-Z2-7]{4}){7}$/);
  assert.equal(r.primeiraVez, true);
  assert.ok(nuvem._registros.size >= 3, 'subiu config, categorias e regras');

  storeA.salvarTransacao({ tipo: 'saida', valor: 180, descricao: 'POSTO IPIRANGA', data: '2026-12-06', conta: 'Dinheiro', categoria: 'Moto' });
  await a.enviarAgora();
  await espera(450); await a.enviarAgora();
  const tudo = JSON.stringify([...nuvem._registros.values()]);
  assert.ok(!tudo.includes('IPIRANGA') && !tudo.includes('Moto') && !tudo.includes('180'), 'nada legível na nuvem');

  // segundo aparelho entra com a mesma senha e vê a transação
  const b = criarSessao({ nuvem, store: storeB, iteracoes: ITER });
  const rb = await b.entrar('GUI@exemplo.com', 'uma senha bem longa');
  assert.equal(rb.codigo, null);
  assert.equal(storeB.dados().transacoes.length, 1);
  assert.equal(storeB.dados().transacoes[0].descricao, 'POSTO IPIRANGA');

  // B cria um boleto -> A recebe; A exclui a transação -> B recebe a exclusão
  storeB.salvarBoleto({ descricao: 'Aluguel', valor: 1400, dia: 10, categoria: 'Moradia', repeticao: 'mensal', inicio: '2026-12', parcelas: 1 });
  await espera(450); await b.enviarAgora(); await espera(20);
  assert.equal(storeA.dados().boletos[0]?.descricao, 'Aluguel');

  storeA.removerTransacao(storeA.dados().transacoes[0].id);
  await espera(450); await a.enviarAgora(); await espera(20);
  assert.equal(storeB.dados().transacoes.length, 0);

  await a.bloquear(); await b.bloquear();
});

test('senha errada não abre; trocar senha e recuperar com código funcionam', async () => {
  const nuvem = criarNuvemDemo();
  const a = criarSessao({ nuvem, store: storeA, iteracoes: ITER });
  const { codigo } = await a.criarConta('x@y.z', 'senha original 123');
  storeA.salvarConfig({ salarioPrevisto: 777 });
  await espera(450); await a.enviarAgora();
  await a.bloquear();
  assert.equal(storeA.dados().config.salarioPrevisto, 0, 'bloquear tira os dados da memória');

  await assert.rejects(a.desbloquear('senha errada 999'), /Senha incorreta/);
  await a.desbloquear('senha original 123');
  assert.equal(storeA.dados().config.salarioPrevisto, 777);

  await assert.rejects(a.trocarSenha('chute 123456', 'nova senha 456789'), /Senha atual incorreta/);
  await a.trocarSenha('senha original 123', 'nova senha 456789');
  await a.bloquear();
  await assert.rejects(a.desbloquear('senha original 123'));
  await a.desbloquear('nova senha 456789');

  await a.bloquear();
  await assert.rejects(a.redefinirComCodigo('terceira senha 000', 'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA'), /incorreto/);
  await a.redefinirComCodigo('terceira senha 000', codigo);
  assert.equal(storeA.dados().config.salarioPrevisto, 777);
  await a.bloquear();
  await a.desbloquear('terceira senha 000');
  await a.bloquear();
});
