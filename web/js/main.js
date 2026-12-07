// Início do Valora: telas de acesso (entrar, criar conta, código de recuperação, desbloquear, redefinir)
// e ligação entre a sessão cifrada e as telas financeiras.
import * as store from './store.js';
import * as supa from './nuvem-supabase.js';
import { criarNuvemDemo } from './nuvem-demo.js';
import { criarSessao } from './sessao.js';
import { mostrarApp, aviso, fecharFolha } from './app.js';

const raiz = document.getElementById('auth');
const statusEl = document.getElementById('status-sync');
const BLOQUEIO_MIN = 5;          // bloqueia depois de 5 min com o app em segundo plano
const SENHA_MIN = 10;

let sessao = null;
let codigoPendente = null;
let escondidoEm = null;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function modo(m) { document.body.dataset.modo = m; }

function cartao(conteudo) {
  return `<div class="auth-cartao">
    <img class="auth-logo" src="img/valora-logo.png" alt="Valora" width="210" height="210">
    ${conteudo}
  </div>
  <p class="auth-rodape">🔒 Criptografia ponta a ponta: seus dados são cifrados neste aparelho. Nem o servidor consegue lê-los.</p>`;
}

const TELAS = {
  'sem-config': () => cartao(`
    <h1>Quase pronto</h1>
    <p class="nota">O site ainda não foi ligado a um projeto Supabase. Preencha <b>web/js/config.js</b> (passo a passo no README).</p>
    <button class="botao largo" data-auth="demo">Ver demonstração</button>`),

  entrar: () => cartao(`
    <h1>Entrar</h1>
    <form data-form="entrar">
      <label class="campo"><span>E-mail</span><input name="email" type="email" autocomplete="username" required></label>
      <label class="campo"><span>Senha</span><input name="senha" type="password" autocomplete="current-password" required></label>
      <div class="erro" hidden></div>
      <button class="botao largo">Entrar</button>
    </form>
    <div class="auth-links">
      <button class="link" data-auth="tela" data-tela="criar">Criar conta</button>
      <button class="link" data-auth="tela" data-tela="esqueci">Esqueci a senha</button>
    </div>
    <button class="botao sec largo" data-auth="demo">Ver demonstração</button>`),

  criar: () => cartao(`
    <h1>Criar conta</h1>
    <form data-form="criar">
      <label class="campo"><span>E-mail</span><input name="email" type="email" autocomplete="username" required></label>
      <label class="campo"><span>Senha (mínimo ${SENHA_MIN} caracteres)</span><input name="senha" type="password" autocomplete="new-password" minlength="${SENHA_MIN}" required></label>
      <label class="campo"><span>Repita a senha</span><input name="repete" type="password" autocomplete="new-password" required></label>
      <p class="nota">Sua senha cifra seus dados. Ninguém consegue redefini-la por você: se esquecer, só o <b>código de recuperação</b> (mostrado a seguir) devolve o acesso.</p>
      <div class="erro" hidden></div>
      <button class="botao largo">Criar conta</button>
    </form>
    <div class="auth-links"><button class="link" data-auth="tela" data-tela="entrar">Já tenho conta</button></div>`),

  confirme: () => cartao(`
    <h1>Confirme seu e-mail</h1>
    <p class="nota">Enviamos um link de confirmação. Depois de confirmar, volte aqui e entre com seu e-mail e senha. O código de recuperação aparece no primeiro acesso.</p>
    <button class="botao largo" data-auth="tela" data-tela="entrar">Ir para entrar</button>`),

  codigo: () => cartao(`
    <h1>Seu código de recuperação</h1>
    <p class="nota">Guarde este código fora do celular (papel, gerenciador de senhas). É a <b>única</b> forma de recuperar seus dados se esquecer a senha. Ele não será mostrado de novo.</p>
    <div class="codigo">${esc(codigoPendente)}</div>
    <div class="botoes">
      <button class="botao sec" data-auth="copiar">Copiar</button>
      <button class="botao sec" data-auth="baixar-codigo">Baixar .txt</button>
    </div>
    <label class="check" style="margin-top:14px"><input type="checkbox" data-auth="guardei"><span>Guardei meu código em local seguro</span></label>
    <button class="botao largo" data-auth="continuar" disabled>Continuar</button>`),

  desbloquear: () => cartao(`
    <h1>Desbloquear</h1>
    <p class="nota">${esc(sessao.usuario.email)}</p>
    <form data-form="desbloquear">
      <input type="email" name="email" autocomplete="username" value="${esc(sessao.usuario.email)}" hidden>
      <label class="campo"><span>Senha</span><input name="senha" type="password" autocomplete="current-password" required autofocus></label>
      <div class="erro" hidden></div>
      <button class="botao largo">Desbloquear</button>
    </form>
    <div class="auth-links"><button class="link" data-auth="sair">Entrar com outra conta</button></div>`),

  esqueci: () => cartao(`
    <h1>Esqueci a senha</h1>
    <p class="nota">Você vai receber um link por e-mail. Para concluir, tenha em mãos o <b>código de recuperação</b>. Sem ele, os dados cifrados não podem ser abertos.</p>
    <form data-form="esqueci">
      <label class="campo"><span>E-mail</span><input name="email" type="email" autocomplete="username" required></label>
      <div class="erro" hidden></div>
      <button class="botao largo">Enviar link</button>
    </form>
    <div class="auth-links"><button class="link" data-auth="tela" data-tela="entrar">Voltar</button></div>`),

  redefinir: () => cartao(`
    <h1>Nova senha</h1>
    <form data-form="redefinir">
      <label class="campo"><span>Código de recuperação</span><input name="codigo" autocomplete="off" autocapitalize="characters" placeholder="XXXX-XXXX-XXXX-…" required></label>
      <label class="campo"><span>Nova senha (mínimo ${SENHA_MIN} caracteres)</span><input name="senha" type="password" autocomplete="new-password" required></label>
      <label class="campo"><span>Repita a nova senha</span><input name="repete" type="password" autocomplete="new-password" required></label>
      <div class="erro" hidden></div>
      <button class="botao largo">Salvar nova senha</button>
    </form>`),

  carregando: () => cartao('<p class="nota" style="text-align:center">Carregando…</p>'),
};

function tela(nome) {
  modo('auth');
  fecharFolha();
  raiz.innerHTML = TELAS[nome]();
  raiz.querySelector('input:not([hidden])')?.focus();
}

function erro(form, msg) {
  const el = form.querySelector('.erro');
  el.textContent = msg; el.hidden = !msg;
}

async function ocupado(form, texto, fn) {
  const botao = form.querySelector('button:not(.link)');
  const original = botao.textContent;
  botao.disabled = true; botao.textContent = texto; erro(form, '');
  try { await fn(); }
  catch (e) { erro(form, e.message || String(e)); botao.disabled = false; botao.textContent = original; }
}

function validarNova(f) {
  if (f.senha.length < SENHA_MIN) throw new Error(`A senha precisa ter pelo menos ${SENHA_MIN} caracteres.`);
  if (f.senha !== f.repete) throw new Error('As senhas não são iguais.');
}

function abrirApp(resultado) {
  if (resultado?.codigo) { codigoPendente = resultado.codigo; return tela('codigo'); }
  modo('app');
  raiz.innerHTML = '';
  mostrarApp(sessao, { sair: encerrar });
}

async function encerrar(tipo) {
  const demo = sessao.nuvem.demonstracao;
  if (tipo === 'sair' || demo) {
    await sessao.sair();
    if (demo) iniciarSupabase(); else tela('entrar');
  } else {
    await sessao.bloquear();
    tela('desbloquear');
  }
}

// ---------- formulários ----------
const envios = {
  entrar: (f, form) => ocupado(form, 'Abrindo cofre…', async () => abrirApp(await sessao.entrar(f.email, f.senha))),
  criar: (f, form) => ocupado(form, 'Criando…', async () => {
    validarNova(f);
    const r = await sessao.criarConta(f.email, f.senha);
    if (r.precisaConfirmar) return tela('confirme');
    abrirApp(r);
  }),
  desbloquear: (f, form) => ocupado(form, 'Abrindo cofre…', async () => abrirApp(await sessao.desbloquear(f.senha))),
  esqueci: (f, form) => ocupado(form, 'Enviando…', async () => {
    await sessao.pedirRedefinicao(f.email);
    raiz.querySelector('.auth-cartao').insertAdjacentHTML('beforeend', '<p class="nota">Se o e-mail tiver conta, o link chega em instantes.</p>');
    form.remove();
  }),
  redefinir: (f, form) => ocupado(form, 'Salvando…', async () => {
    validarNova(f);
    await sessao.redefinirComCodigo(f.senha, f.codigo);
    history.replaceState(null, '', location.pathname);
    aviso('Senha redefinida');
    abrirApp();
  }),
};

raiz.addEventListener('submit', e => {
  e.preventDefault();
  const form = e.target;
  const f = Object.fromEntries(new FormData(form));
  envios[form.dataset.form]?.(f, form);
});

const acoes = {
  tela: el => tela(el.dataset.tela),
  demo: () => iniciarDemo(),
  sair: () => encerrar('sair'),
  copiar: async () => { try { await navigator.clipboard.writeText(codigoPendente); aviso('Código copiado'); } catch { aviso('Não deu para copiar: anote o código'); } },
  'baixar-codigo': () => {
    const txt = `Valora — código de recuperação\r\nConta: ${sessao.usuario.email}\r\n\r\n${codigoPendente}\r\n\r\nGuarde em local seguro. Sem ele não é possível recuperar os dados se a senha for esquecida.\r\n`;
    const url = URL.createObjectURL(new Blob([txt], { type: 'text/plain' }));
    Object.assign(document.createElement('a'), { href: url, download: 'valora-codigo-recuperacao.txt' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
  continuar: () => { codigoPendente = null; abrirApp(); },
};
raiz.addEventListener('click', e => {
  const el = e.target.closest('[data-auth]');
  if (!el) return;
  if (el.dataset.auth === 'guardei') { raiz.querySelector('[data-auth=continuar]').disabled = !el.checked; return; }
  acoes[el.dataset.auth]?.(el);
});

// ---------- status da sincronização no topo ----------
function ligarStatus() {
  const pintar = s => {
    statusEl.dataset.estado = sessao.nuvem.demonstracao ? 'demo' : s;
    statusEl.title = { ok: 'Tudo salvo na nuvem (cifrado)', pendente: 'Salvando…', erro: 'Sem conexão: tentando de novo', demo: 'Demonstração: nada é salvo' }[statusEl.dataset.estado];
  };
  sessao.aoMudarStatus(pintar);
  pintar(sessao.status);
}

// ---------- bloqueio automático ----------
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { escondidoEm = Date.now(); return; }
  if (escondidoEm && sessao?.aberta && Date.now() - escondidoEm > BLOQUEIO_MIN * 60_000) encerrar('bloquear');
  escondidoEm = null;
});

// ---------- início ----------
async function iniciarDemo() {
  sessao = criarSessao({ nuvem: criarNuvemDemo(), store, iteracoes: 100_000 });
  ligarStatus();
  tela('carregando');
  await sessao.entrar('demonstracao@valora.app', 'demonstracao-valora');
  store.carregarExemplo();
  abrirApp();
  aviso('Modo demonstração: nada é salvo');
}

async function iniciarSupabase() {
  if (!supa.configurado) return tela('sem-config');
  sessao = criarSessao({ nuvem: supa, store });
  ligarStatus();
  const recuperando = /type=recovery/.test(location.hash);
  supa.aoRecuperarSenha(() => tela('redefinir'));
  tela('carregando');
  const usuario = await sessao.iniciar();
  if (recuperando) tela('redefinir');
  else if (usuario) tela('desbloquear');
  else tela('entrar');
}

iniciarSupabase().catch(e => { console.error(e); tela('entrar'); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
