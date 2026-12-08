import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as cripto from '../web/js/cripto.js';

test('digital: o segredo da chave de acesso abre o mesmo cofre que a senha', async () => {
  const { chaveCofre } = await cripto.derivarDaSenha('a@b.c', 'senha-de-teste-123', 1000);
  const { cofre, chaves } = await cripto.criarCofre(chaveCofre);
  const prf = crypto.getRandomValues(new Uint8Array(32));
  const cofreDigital = await cripto.cofreParaDigital(chaveCofre, cofre, prf);
  const pelaDigital = await cripto.abrirComDigital(prf, cofreDigital);
  const id = await cripto.idDoRegistro(chaves, 'transacao', 't1');
  assert.equal(await cripto.idDoRegistro(pelaDigital, 'transacao', 't1'), id);
  const cifrado = await cripto.cifrarRegistro(chaves, 'transacao', id, { valor: 10 });
  assert.deepEqual(await cripto.decifrarRegistro(pelaDigital, 'transacao', id, cifrado), { valor: 10 });
});

test('digital: outro segredo não abre o cofre', async () => {
  const { chaveCofre } = await cripto.derivarDaSenha('a@b.c', 'senha-de-teste-123', 1000);
  const { cofre } = await cripto.criarCofre(chaveCofre);
  const cofreDigital = await cripto.cofreParaDigital(chaveCofre, cofre, new Uint8Array(32).fill(1));
  await assert.rejects(cripto.abrirComDigital(new Uint8Array(32).fill(2), cofreDigital));
});
