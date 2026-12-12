import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pausaAtiva, pausaGeral, montarCorpo, chaveDaConexao, chaveNova, nomeCurtoBanco } from '../web/js/openfinance.js';

test('pausa: bloqueio fica até alguém tentar de novo; limite vence em 6 h', () => {
  const agora = Date.parse('2026-12-12T12:00:00Z');
  const of = { pausa: {
    compartilhada: { codigo: 'PLUGGY_BLOQUEOU', desde: '2026-12-01T00:00:00Z' },
    propria: { codigo: 'LIMITE', desde: '2026-12-12T05:00:00Z' },
  } };
  assert.equal(pausaAtiva(of, 'compartilhada', agora).codigo, 'PLUGGY_BLOQUEOU');
  assert.equal(pausaAtiva(of, 'propria', agora), null); // 7 h depois: vence
  assert.equal(pausaAtiva({ pausa: { propria: { codigo: 'LIMITE', desde: '2026-12-12T10:00:00Z' } } }, 'propria', agora).codigo, 'LIMITE');
  assert.equal(pausaAtiva({}, 'compartilhada', agora), null);
});

test('pausa geral olha só as chaves que as conexões usam', () => {
  const of = { pausa: { compartilhada: { codigo: 'PAUSADO', desde: '2026-12-12T00:00:00Z' } } };
  assert.equal(pausaGeral(of, [{ chave: 'propria' }]), null);
  assert.equal(pausaGeral(of, [{}, { chave: 'propria' }]).tipo, 'compartilhada');
  assert.equal(pausaGeral(of, []).codigo, 'PAUSADO'); // sem conexões: a chave das novas
  assert.equal(pausaGeral({ ...of, usarPropria: true, propria: { clientId: 'x' } }, []), null);
});

test('corpo leva o convite e só leva a chave própria quando a conexão usa ela', () => {
  const of = { convite: 'ABC-123', propria: { clientId: 'id', clientSecret: 'seg' } };
  assert.deepEqual(montarCorpo({ acao: 'status' }, of), { acao: 'status', convite: 'ABC-123' });
  assert.deepEqual(montarCorpo({ acao: 'status' }, of, 'propria').chave, { clientId: 'id', clientSecret: 'seg' });
  assert.equal(chaveDaConexao({}), 'compartilhada');
  assert.equal(chaveDaConexao({ chave: 'propria' }), 'propria');
  assert.equal(chaveNova({ usarPropria: true }), 'compartilhada'); // sem chave salva, não dá
  assert.equal(chaveNova(of), 'compartilhada');
  assert.equal(chaveNova({ ...of, usarPropria: true }), 'propria');
});

test('nome curto do banco', () => {
  assert.equal(nomeCurtoBanco('Nu Pagamentos S.A.'), 'Nubank');
  assert.equal(nomeCurtoBanco('Itaú Unibanco'), 'Itaú');
  assert.equal(nomeCurtoBanco('Banco Santander (Brasil) S.A.'), 'Santander');
  assert.equal(nomeCurtoBanco('Cooperativa Exemplo S.A.'), 'Cooperativa Exemplo');
  assert.equal(nomeCurtoBanco(''), 'Banco');
});
