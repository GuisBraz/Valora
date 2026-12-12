// Conversa com o Supabase. Só trafegam: e-mail, a senha de login DERIVADA e textos cifrados.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const configurado = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase);

const sb = configurado
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'implicit' },
  })
  : null;

const urlDoSite = () => location.origin + location.pathname;
let uid = null;

const traduzir = e => {
  const m = e?.message || String(e);
  if (/invalid login credentials/i.test(m)) return 'E-mail ou senha incorretos.';
  if (/email not confirmed/i.test(m)) return 'Confirme seu e-mail antes de entrar (veja a caixa de entrada).';
  if (/already registered|already been registered/i.test(m)) return 'Já existe uma conta com este e-mail.';
  if (/rate limit|too many/i.test(m)) return 'Muitas tentativas. Espere alguns minutos.';
  if (/failed to fetch|network/i.test(m)) return 'Sem conexão com o servidor.';
  return m;
};
const ok = ({ data, error }) => { if (error) throw new Error(traduzir(error)); return data; };

export const demonstracao = false;

export async function sessaoAtual() {
  const { data } = await sb.auth.getSession();
  const u = data.session?.user;
  uid = u?.id || null;
  return u ? { id: u.id, email: u.email } : null;
}

export async function criarConta(email, senhaLogin) {
  const data = ok(await sb.auth.signUp({ email, password: senhaLogin, options: { emailRedirectTo: urlDoSite() } }));
  if (data.session) uid = data.user.id;
  return { precisaConfirmar: !data.session };
}

export async function entrar(email, senhaLogin) {
  const data = ok(await sb.auth.signInWithPassword({ email, password: senhaLogin }));
  uid = data.user.id;
  return { id: data.user.id, email: data.user.email };
}

export async function sair() { await sb.auth.signOut(); uid = null; }

export async function pedirRedefinicao(email) {
  ok(await sb.auth.resetPasswordForEmail(email, { redirectTo: urlDoSite() }));
}

export async function definirSenhaLogin(senhaLogin) { ok(await sb.auth.updateUser({ password: senhaLogin })); }

/** Avisa quando o usuário voltou pelo link de "esqueci a senha". */
export function aoRecuperarSenha(fn) {
  sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') fn(); });
}

export async function lerCofre() {
  return ok(await sb.from('cofres').select('cofre_senha, cofre_recuperacao').maybeSingle());
}
export async function criarCofre(cofre) { ok(await sb.from('cofres').insert({ user_id: uid, ...cofre })); }
export async function atualizarCofre(parcial) { ok(await sb.from('cofres').update(parcial).eq('user_id', uid)); }

export async function listarRegistros() {
  const out = [];
  for (let de = 0; ; de += 1000) {
    const pag = ok(await sb.from('registros').select('id, colecao, dados, excluido').eq('excluido', false).range(de, de + 999));
    out.push(...pag);
    if (pag.length < 1000) return out;
  }
}

export async function gravarRegistros(linhas) {
  for (let i = 0; i < linhas.length; i += 200) {
    ok(await sb.from('registros').upsert(linhas.slice(i, i + 200).map(l => ({ ...l, user_id: uid })), { onConflict: 'user_id,id' }));
  }
}

/** Tempo real: chama fn(linha) quando um registro deste usuário muda em qualquer aparelho. */
export function assinarRegistros(fn) {
  const canal = sb.channel('registros-' + uid)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'registros', filter: `user_id=eq.${uid}` }, p => { if (p.new?.id) fn(p.new); })
    .subscribe();
  return () => sb.removeChannel(canal);
}

/** Chama uma função do Supabase (ex.: o intermediário do Open Finance) com o login atual. */
export async function chamarFuncao(nome, corpo) {
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new Error('Entre no Valora de novo.');
  let r;
  try {
    r = await fetch(`${SUPABASE_URL}/functions/v1/${nome}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });
  } catch {
    throw new Error('Não deu para falar com o intermediário do Open Finance (sem internet ou função ainda não publicada no Supabase).');
  }
  const j = await r.json().catch(() => ({}));
  if (r.status === 404 && !j.erro) throw new Error('O intermediário do Open Finance ainda não foi publicado no Supabase.');
  if (!r.ok) throw Object.assign(new Error(j.erro || j.message || `Erro ${r.status} no intermediário.`), { codigo: j.codigo || null });
  return j;
}
