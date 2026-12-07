import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as c from '../web/js/cripto.js';

const POUCAS = 1000; // nos testes usa menos voltas de PBKDF2 para ser rápido

test('a mesma senha e e-mail geram sempre a mesma senha de login; senha diferente gera outra', async () => {
  const a = await c.derivarDaSenha('Gui@Exemplo.com ', 'senha-forte-123', POUCAS);
  const b = await c.derivarDaSenha('gui@exemplo.com', 'senha-forte-123', POUCAS);
  const x = await c.derivarDaSenha('gui@exemplo.com', 'senha-forte-124', POUCAS);
  assert.equal(a.senhaLogin, b.senhaLogin);
  assert.notEqual(a.senhaLogin, x.senhaLogin);
  assert.equal(a.senhaLogin.length, 43);
  assert.ok(!a.senhaLogin.includes('senha'));
});

test('vetor fixo: o app em Python deve chegar ao mesmo valor', async () => {
  const r = await c.derivarDaSenha('teste@valora.app', 'correto cavalo bateria grampo', POUCAS);
  // Mesmo valor calculado por tests/referencia_python.py (só biblioteca padrão do Python)
  assert.equal(r.senhaLogin, 'X2A2aiWqscohkqSiPNSk4Ea20qBgIZ8wHAXfKpGXSQs');
});

test('cofre abre com a senha certa e falha com a errada', async () => {
  const certa = await c.derivarDaSenha('a@b.c', 'senha-certa-123', POUCAS);
  const errada = await c.derivarDaSenha('a@b.c', 'senha-errada-123', POUCAS);
  const { cofre, chaves } = await c.criarCofre(certa.chaveCofre);
  const abertas = await c.abrirComSenha(certa.chaveCofre, cofre);
  await assert.rejects(c.abrirComSenha(errada.chaveCofre, cofre));
  const id = await c.idDoRegistro(chaves, 'transacao', 't1');
  assert.equal(id, await c.idDoRegistro(abertas, 'transacao', 't1'));
});

test('registro cifra, decifra e não pode ser trocado de lugar', async () => {
  const s = await c.derivarDaSenha('a@b.c', 'senha-certa-123', POUCAS);
  const { chaves } = await c.criarCofre(s.chaveCofre);
  const obj = { descricao: 'POSTO IPIRANGA', valor: 180 };
  const id = await c.idDoRegistro(chaves, 'transacao', 'x');
  const cifrado = await c.cifrarRegistro(chaves, 'transacao', id, obj);
  assert.ok(!cifrado.includes('POSTO'));
  assert.deepEqual(await c.decifrarRegistro(chaves, 'transacao', id, cifrado), obj);
  const outroId = await c.idDoRegistro(chaves, 'transacao', 'y');
  await assert.rejects(c.decifrarRegistro(chaves, 'transacao', outroId, cifrado));
  await assert.rejects(c.decifrarRegistro(chaves, 'boleto', id, cifrado));
});

test('código de recuperação troca a senha e mantém os dados legíveis', async () => {
  const velha = await c.derivarDaSenha('a@b.c', 'esqueci-essa-senha', POUCAS);
  const nova = await c.derivarDaSenha('a@b.c', 'senha-nova-456789', POUCAS);
  const { cofre, codigo, chaves } = await c.criarCofre(velha.chaveCofre);
  assert.match(codigo, /^([A-Z2-7]{4}-){7}[A-Z2-7]{4}$/);
  const id = await c.idDoRegistro(chaves, 'config', 'config');
  const cifrado = await c.cifrarRegistro(chaves, 'config', id, { meta: 500 });

  const digitado = codigo.toLowerCase().replace(/-/g, ' ');
  const r = await c.recifrarCofre({ codigo: digitado, cofre, chaveNova: nova.chaveCofre });
  const cofreNovo = { ...cofre, cofre_senha: r.cofre_senha };
  const abertas = await c.abrirComSenha(nova.chaveCofre, cofreNovo);
  assert.deepEqual(await c.decifrarRegistro(abertas, 'config', id, cifrado), { meta: 500 });
  await assert.rejects(c.abrirComSenha(velha.chaveCofre, cofreNovo));
  await assert.rejects(c.recifrarCofre({ codigo: 'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA-AAAA', cofre, chaveNova: nova.chaveCofre }));
  assert.throws(() => c.lerCodigoRecuperacao('curto'));
});
