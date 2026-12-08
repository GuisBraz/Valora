// Conversão dos dados da Pluggy em lançamentos do Valora (sem rede).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { converter, diaBR, buscarDesde, nomeDaConta } from '../web/js/openfinance.js';

const resposta = {
  contas: [
    { id: 'c1', tipo: 'BANK', subtipo: 'CHECKING_ACCOUNT', nome: 'Conta', numero: '12345-6' },
    { id: 'c2', tipo: 'CREDIT', subtipo: 'CREDIT_CARD', nome: 'Ultravioleta', numero: '9876' },
  ],
  transacoes: [
    { id: 't1', contaId: 'c1', data: '2026-12-05T03:00:00.000Z', descricao: 'SALARIO EMPRESA', valor: 5200, tipo: 'CREDIT', situacao: 'POSTED' },
    { id: 't2', contaId: 'c1', data: '2026-12-06T03:00:00.000Z', descricao: 'PIX  ENVIADO   FULANO', valor: -60, tipo: 'DEBIT', situacao: 'POSTED' },
    { id: 't3', contaId: 'c2', data: '2026-12-06T15:30:00.000Z', descricao: 'POSTO SHELL', valor: 180, tipo: 'DEBIT', situacao: 'POSTED' },
    { id: 't4', contaId: 'c2', data: '2026-12-06T15:30:00.000Z', descricao: 'LOJA X', valor: 99, tipo: 'DEBIT', situacao: 'PENDING' },
    { id: 't5', contaId: 'c2', data: '2026-12-02T03:00:00.000Z', descricao: 'Pagamento recebido', valor: -2310.55, tipo: 'CREDIT', situacao: 'POSTED' },
    { id: 't6', contaId: 'c2', data: '2026-12-03T03:00:00.000Z', descricao: 'CURSO ONLINE', valor: 120, tipo: 'DEBIT', situacao: 'POSTED', parcela: '2/6' },
    { id: 't7', contaId: 'c1', data: '2026-12-06T03:00:00.000Z', descricao: 'TED A CONFIRMAR', valor: -40, tipo: 'DEBIT', situacao: 'PENDING' },
  ],
};

test('converte tipos, contas, valores e datas', () => {
  const l = converter(resposta, 'Nubank');
  assert.equal(l.length, 6, 'pendente da conta fica de fora; a do cartão entra marcada');
  assert.equal(l.find(x => x.idExterno === 'pluggy-t4').pendente, true);
  const t1 = l.find(x => x.idExterno === 'pluggy-t1');
  assert.deepEqual(t1, { idExterno: 'pluggy-t1', data: '2026-12-05', descricao: 'SALARIO EMPRESA', valor: 5200, tipo: 'entrada', conta: 'Nubank' });
  const t2 = l.find(x => x.idExterno === 'pluggy-t2');
  assert.equal(t2.tipo, 'saida'); assert.equal(t2.valor, 60); assert.equal(t2.descricao, 'PIX ENVIADO FULANO');
  const t3 = l.find(x => x.idExterno === 'pluggy-t3');
  assert.equal(t3.conta, 'Cartão Nubank'); assert.equal(t3.tipo, 'saida'); assert.equal(t3.data, '2026-12-06');
  assert.equal(l.find(x => x.idExterno === 'pluggy-t5').tipo, 'entrada');
  assert.equal(l.find(x => x.idExterno === 'pluggy-t6').descricao, 'CURSO ONLINE (2/6)');
});

test('data no horário de Brasília', () => {
  assert.equal(diaBR('2026-12-06T02:30:00.000Z'), '2026-12-05'); // 23h30 do dia 5 em Brasília
  assert.equal(diaBR('2026-12-06'), '2026-12-06');
});

test('nomes das contas', () => {
  const contas = [{ id: 'a', tipo: 'BANK', subtipo: 'SAVINGS_ACCOUNT' }, { id: 'b', tipo: 'BANK', subtipo: 'CHECKING_ACCOUNT' }];
  assert.equal(nomeDaConta(contas[0], 'Itaú', contas), 'Itaú Poupança');
  assert.equal(nomeDaConta(contas[1], 'Itaú', contas), 'Itaú');
});

test('janela de busca', () => {
  const hoje = new Date('2026-12-07T12:00:00Z');
  assert.equal(buscarDesde({}, hoje), '2026-09-06');
  assert.equal(buscarDesde({ ultimaBusca: '2026-12-07T12:00:00Z' }, hoje), '2026-11-27');
});

test('buscar de novo não duplica no store', async () => {
  const store = await import('../web/js/store.js?of');
  const l = converter(resposta, 'Nubank');
  const a = store.importarTransacoes(l);
  const b = store.importarTransacoes(l);
  assert.equal(a.novas, 6);
  assert.equal(b.novas, 0);
  const shell = store.dados().transacoes.find(t => t.id === 'of-pluggy-t3');
  assert.equal(shell.categoria, 'Moto', 'regra fixa POSTO/SHELL → Moto');
  assert.equal(store.dados().transacoes.find(t => t.id === 'of-pluggy-t5').categoria, store.NAO_CONTAR, 'pagamento da fatura não conta');
});

test('compra pendente do cartão é trocada pela confirmada e some se o banco não mandar mais', async () => {
  const store = await import('../web/js/store.js?pend');
  const pend = { idExterno: 'p1', data: '2026-12-04', descricao: 'PICPAY*LOJA', valor: 20.93, tipo: 'saida', conta: 'Cartão Santander', pendente: true };
  store.importarTransacoes([pend]);
  store.salvarTransacao({ id: 'of-p1', categoria: 'Mercado', categoriaManual: true });
  store.importarTransacoes([{ ...pend, idExterno: 'p1-ok', data: '2026-12-05', pendente: false }]);
  const ts = store.dados().transacoes.filter(t => t.conta === 'Cartão Santander');
  assert.deepEqual(ts.map(t => t.id), ['of-p1-ok']);
  assert.equal(ts[0].categoria, 'Mercado', 'mantém a categoria escolhida na pendente');
  store.importarTransacoes([{ ...pend, idExterno: 'p2', data: '2026-12-06' }]);
  store.importarTransacoes([], { contas: ['Cartão Santander'], desde: '2026-12-01' });
  assert.ok(!store.dados().transacoes.some(t => t.id === 'of-p2'), 'pendente cancelada sai');
  assert.ok(store.dados().transacoes.some(t => t.id === 'of-p1-ok'), 'confirmada fica');
});

test('remover dados de exemplo mantém os lançamentos reais do banco', async () => {
  const store = await import('../web/js/store.js');
  store.carregarExemplo();
  store.salvarConexao({ nome: 'Itaú', itemId: 'eae55bff-07a2-4101-8bfa-50a929271ac7' });
  store.importarTransacoes(converter(resposta, 'Itaú'));
  assert.ok(store.temExemplo());
  const r = store.removerExemplo();
  assert.ok(r.lancamentos > 50);
  assert.equal(r.boletos, 4);
  assert.equal(store.temExemplo(), false);
  const d = store.dados();
  assert.ok(d.transacoes.length >= 4 && d.transacoes.every(t => t.id.startsWith('of-pluggy-')));
  assert.equal(d.conexoes.length, 1);
  assert.equal(d.config.nome, '');
  assert.equal(d.config.salarioPrevisto, 0);
  assert.ok(d.regras.length > 0);
});

test('busca automática logo depois da leitura diária do MeuPluggy', async () => {
  const { precisaBuscar, proximaLeitura } = await import('../web/js/openfinance.js');
  const c = { atualizadoNoBanco: '2026-12-07T12:00:00-03:00', ultimaBusca: '2026-12-07T21:00:00-03:00' };
  assert.equal(proximaLeitura(c).toISOString(), new Date('2026-12-08T12:15:00-03:00').toISOString());
  assert.equal(precisaBuscar(c, new Date('2026-12-08T11:00:00-03:00')), false); // antes da leitura
  assert.equal(precisaBuscar(c, new Date('2026-12-08T12:20:00-03:00')), true);  // logo depois
  // buscou 12:20 mas o banco ainda não tinha sido lido: espera 1 h e tenta de novo
  const c2 = { ...c, ultimaBusca: '2026-12-08T12:20:00-03:00' };
  assert.equal(precisaBuscar(c2, new Date('2026-12-08T12:50:00-03:00')), false);
  assert.equal(precisaBuscar(c2, new Date('2026-12-08T13:25:00-03:00')), true);
  // leu: a próxima passa para o dia seguinte
  const c3 = { atualizadoNoBanco: '2026-12-08T12:05:00-03:00', ultimaBusca: '2026-12-08T12:20:00-03:00' };
  assert.equal(precisaBuscar(c3, new Date('2026-12-08T18:00:00-03:00')), false);
  assert.equal(precisaBuscar({}, new Date()), true); // nunca buscou
});
