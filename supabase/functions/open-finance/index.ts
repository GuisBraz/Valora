// Valora — intermediário do Open Finance (Supabase Edge Function, Deno).
//
// Por que existe: a chave secreta da Pluggy (PLUGGY_CLIENT_SECRET) não pode ir para o navegador.
// O que faz: confere quem está chamando (login do Valora), busca na Pluggy e devolve ao navegador.
// O que NÃO faz: não grava nada. O navegador cifra os lançamentos antes de mandar para o banco de dados.
//
// Segredos (definidos pelo dono no Supabase, nunca no código):
//   PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET  — do "Development Application" da Pluggy (MeuPluggy)
//   VALORA_USUARIOS                          — ids (uuid) dos donos (você); vírgula separa
//   VALORA_CONVITES (opcional)               — códigos de convite fixos; vírgula separa
//   VALORA_CONVITES_REVOGADOS (opcional)     — ids de convites gerados no app que não valem mais; vírgula separa
//   VALORA_CHAVE_CONVITES (opcional)         — chave que assina os convites gerados no app (padrão: derivada da
//                                              chave da Pluggy; trocar qualquer uma das duas anula todos)
//   OPEN_FINANCE_PAUSA (opcional)            — freio de emergência: "convidados" (só convidados param de usar a
//                                              chave compartilhada) ou "tudo" (ninguém usa nada). Vazio = normal.
//   VALORA_ORIGENS (opcional)                — sites que podem chamar; padrão: o site publicado e o localhost
//
// Chave própria: quem quiser pode mandar a própria chave da Pluggy (guardada cifrada no Valora dele).
// Ela só é usada naquele pedido e nunca é gravada nem registrada aqui.
// SUPABASE_URL e SUPABASE_ANON_KEY já vêm prontos no ambiente das funções.

const PLUGGY = 'https://api.pluggy.ai';
const ORIGENS = (Deno.env.get('VALORA_ORIGENS') || 'https://valora-gb.web.app,https://valora-gb.firebaseapp.com,http://localhost:5220')
  .split(',').map(s => s.trim()).filter(Boolean);
const lista = (nome: string) => new Set((Deno.env.get(nome) || '').split(',').map(s => s.trim()).filter(Boolean));
const USUARIOS = lista('VALORA_USUARIOS');
const CONVITES = lista('VALORA_CONVITES');
const REVOGADOS = new Set([...lista('VALORA_CONVITES_REVOGADOS')].map(s => s.toUpperCase()));
const PAUSA = (Deno.env.get('OPEN_FINANCE_PAUSA') || '').trim().toLowerCase(); // '', 'convidados' ou 'tudo'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATA = /^\d{4}-\d{2}-\d{2}$/;

function cabecalhos(origem: string | null) {
  const h: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Vary': 'Origin',
  };
  if (origem && ORIGENS.includes(origem)) {
    h['Access-Control-Allow-Origin'] = origem;
    h['Access-Control-Allow-Headers'] = 'authorization, apikey, content-type, x-client-info';
    h['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
  }
  return h;
}
const resposta = (origem: string | null, status: number, corpo: unknown) =>
  new Response(JSON.stringify(corpo), { status, headers: cabecalhos(origem) });

/** Confere o login do Valora com o próprio Supabase e devolve o id do usuário. */
async function usuarioDoPedido(req: Request): Promise<string | null> {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const r = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
    headers: { Authorization: auth, apikey: Deno.env.get('SUPABASE_ANON_KEY') || req.headers.get('apikey') || '' },
  });
  if (!r.ok) return null;
  const u = await r.json();
  return typeof u?.id === 'string' ? u.id : null;
}

/** Erro com um código que o Valora entende (para pausar sozinho quando a Pluggy reclamar). */
class ErroOF extends Error {
  constructor(msg: string, public codigo: string, public status = 502) { super(msg); }
}

type Credencial = { clientId: string; clientSecret: string; propria: boolean };
// Chave de acesso da Pluggy (vale ~2h); reaproveitada enquanto a função estiver "quente", uma por credencial.
const chaves = new Map<string, { valor: string; ate: number }>();
async function chavePluggy(cred: Credencial): Promise<string> {
  const guardada = chaves.get(cred.clientId);
  if (guardada && guardada.ate > Date.now()) return guardada.valor;
  const r = await fetch(`${PLUGGY}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: cred.clientId, clientSecret: cred.clientSecret }),
  });
  if (r.status === 401 || r.status === 403) {
    throw cred.propria
      ? new ErroOF('A Pluggy recusou a sua chave. Confira o Client ID e o Client Secret.', 'CHAVE_PROPRIA_RECUSADA', 503)
      : new ErroOF('A Pluggy recusou a chave do Valora. O Open Finance foi pausado para proteger seus dados.', 'PLUGGY_BLOQUEOU', 503);
  }
  if (r.status === 429) throw new ErroOF('A Pluggy pediu para esperar um pouco.', 'LIMITE', 503);
  if (!r.ok) throw new ErroOF(`A Pluggy não respondeu (${r.status}). Tente mais tarde.`, 'PLUGGY_FORA', 502);
  const { apiKey } = await r.json();
  if (chaves.size > 50) chaves.clear();
  chaves.set(cred.clientId, { valor: apiKey, ate: Date.now() + 90 * 60 * 1000 });
  return apiKey;
}
async function pluggy(cred: Credencial, caminho: string, init: RequestInit = {}) {
  const r = await fetch(`${PLUGGY}${caminho}`, {
    ...init,
    headers: { 'X-API-KEY': await chavePluggy(cred), ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  if (r.status === 404) throw new ErroOF('Conexão não encontrada na Pluggy. Conecte o banco de novo.', 'NAO_ENCONTRADA', 404);
  if (r.status === 401 || r.status === 403) {
    chaves.delete(cred.clientId);
    throw cred.propria
      ? new ErroOF('A Pluggy recusou a sua chave para esta conexão.', 'CHAVE_PROPRIA_RECUSADA', 503)
      : new ErroOF('A Pluggy recusou o acesso. O Open Finance foi pausado para proteger seus dados.', 'PLUGGY_BLOQUEOU', 503);
  }
  if (r.status === 429) throw new ErroOF('A Pluggy pediu para esperar um pouco.', 'LIMITE', 503);
  if (!r.ok) {
    const msg = await r.json().then(j => j?.message || j?.code || '').catch(() => '');
    throw new ErroOF(`Pluggy respondeu ${r.status}${msg ? ': ' + String(msg).slice(0, 160) : ''}.`, 'PLUGGY_ERRO', 502);
  }
  return r.status === 204 ? {} : r.json();
}

/** Identificador opaco do usuário na Pluggy (não revela e-mail nem o id do Valora). */
async function idOpaco(uid: string) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('valora:pluggy:' + uid)));
  return Array.from(h.slice(0, 16), b => b.toString(16).padStart(2, '0')).join('');
}

// ---------- Convites gerados no app (assinados; nada é gravado no servidor) ----------
// código = id (5 bytes aleatórios) + assinatura HMAC-SHA256 do id (7 bytes), em base32: 5 grupos de 4.
const B32 = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function base32(bytes: Uint8Array) {
  let bits = 0, valor = 0, out = '';
  for (const b of bytes) { valor = (valor << 8) | b; bits += 8; while (bits >= 5) { out += B32[(valor >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += B32[(valor << (5 - bits)) & 31];
  return out;
}
function deBase32(txt: string) {
  const out: number[] = []; let bits = 0, valor = 0;
  for (const ch of txt) { const i = B32.indexOf(ch); if (i < 0) return null; valor = (valor << 5) | i; bits += 5; if (bits >= 8) { out.push((valor >>> (bits - 8)) & 255); bits -= 8; } }
  return new Uint8Array(out);
}
let chaveHmac: CryptoKey | null = null;
async function hmacConvite(id: Uint8Array) {
  if (!chaveHmac) {
    const base = Deno.env.get('VALORA_CHAVE_CONVITES') || 'valora:convites:' + (Deno.env.get('PLUGGY_CLIENT_SECRET') || '');
    chaveHmac = await crypto.subtle.importKey('raw', new TextEncoder().encode(base), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  }
  return new Uint8Array(await crypto.subtle.sign('HMAC', chaveHmac, id)).slice(0, 7);
}
async function gerarConvite() {
  const id = crypto.getRandomValues(new Uint8Array(5));
  const tudo = new Uint8Array([...id, ...await hmacConvite(id)]);
  const codigo = base32(tudo).match(/.{1,4}/g)!.join('-');
  return { codigo, id: base32(id) };
}
/** Devolve o id do convite se o código for válido (assinado ou fixo); senão null. */
async function idDoConvite(codigo: string): Promise<string | null> {
  if (CONVITES.has(codigo)) return 'fixo:' + codigo;
  const bytes = deBase32(codigo.toUpperCase().replace(/[^A-Z0-9]/g, ''));
  if (!bytes || bytes.length !== 12) return null;
  const id = bytes.slice(0, 5), mac = await hmacConvite(id);
  let dif = 0; for (let i = 0; i < 7; i++) dif |= mac[i] ^ bytes[5 + i];
  return dif === 0 && !REVOGADOS.has(base32(id)) ? base32(id) : null;
}

/**
 * Cada convite vale para uma conta só: a primeira que usar fica com ele (tabela convites_uso, gravada com o
 * login da própria pessoa). Link repassado para outra conta é recusado.
 */
const conviteDe = new Map<string, string>(); // uid → id (enquanto a função estiver "quente")
async function prenderConvite(req: Request, uid: string, id: string): Promise<'ok' | 'de-outro' | 'sem-tabela'> {
  if (conviteDe.get(uid) === id) return 'ok';
  const rest = `${Deno.env.get('SUPABASE_URL')}/rest/v1/convites_uso`;
  const h = { Authorization: req.headers.get('authorization') || '', apikey: Deno.env.get('SUPABASE_ANON_KEY') || req.headers.get('apikey') || '' };
  const meu = await fetch(`${rest}?select=convite_id&convite_id=eq.${encodeURIComponent(id)}`, { headers: h });
  if (!meu.ok) return 'sem-tabela';
  if ((await meu.json()).length) { conviteDe.set(uid, id); return 'ok'; }
  const novo = await fetch(rest, { method: 'POST', headers: { ...h, 'Content-Type': 'application/json', Prefer: 'return=minimal' }, body: JSON.stringify({ convite_id: id, user_id: uid }) });
  if (novo.status === 409) return 'de-outro';
  if (!novo.ok) return 'sem-tabela';
  conviteDe.set(uid, id);
  return 'ok';
}

type Quem = { uid: string; dono: boolean; opaco: string; cred: Credencial };

/** Cada pessoa só lê as próprias conexões. Conexões antigas (sem dono na Pluggy) só para o dono ou chave própria. */
async function itemDoUsuario(q: Quem, itemId: string) {
  const it = await pluggy(q.cred, `/items/${itemId}`);
  const dono = it.clientUserId || null;
  if (dono ? dono !== q.opaco : !(q.dono || q.cred.propria)) {
    throw new ErroOF('Esta conexão pertence a outra pessoa.', 'NAO_E_SUA', 403);
  }
  return it;
}

/** Situação da conexão (item) na Pluggy. */
function resumoItem(it: Record<string, any>) {
  return {
    itemId: it.id,
    banco: it.connector?.name || 'Banco',
    status: it.status,                    // UPDATED, UPDATING, OUTDATED, LOGIN_ERROR, WAITING_USER_INPUT
    atualizadoEm: it.lastUpdatedAt || it.updatedAt || null,
    erro: it.error?.message || null,
  };
}
const conexao = async (q: Quem, itemId: string) => resumoItem(await itemDoUsuario(q, itemId));

/** Contas da conexão e transações desde "de" (todas as páginas). Só os campos que o Valora usa. */
async function transacoes(q: Quem, itemId: string, de: string) {
  const info = await conexao(q, itemId);
  const { results: contas = [] } = await pluggy(q.cred, `/accounts?itemId=${itemId}`);
  const saida = { conexao: info, contas: [] as unknown[], transacoes: [] as unknown[] };
  for (const c of contas) {
    const conta: Record<string, unknown> = { id: c.id, tipo: c.type, subtipo: c.subtype, nome: c.marketingName || c.name, numero: c.number, saldo: c.balance };
    if (c.type === 'CREDIT') {
      const cd = c.creditData || {};
      conta.credito = { limite: cd.creditLimit ?? null, disponivel: cd.availableCreditLimit ?? null, fechamento: cd.balanceCloseDate || null, vencimento: cd.balanceDueDate || null };
      // faturas fechadas (nem todo banco informa; se falhar, segue sem)
      try {
        const { results: faturas = [] } = await pluggy(q.cred, `/bills?accountId=${c.id}`);
        conta.faturas = faturas.slice(-12).map((f: { id: string; dueDate: string; totalAmount: number }) => ({ id: f.id, vencimento: f.dueDate, total: f.totalAmount }));
      } catch { conta.faturas = []; }
    }
    saida.contas.push(conta);
    // /v2/transactions: paginação por cursor; "next" é a query pronta da próxima página (null = acabou).
    let proxima: string | null = `?accountId=${c.id}&dateFrom=${de}`;
    for (let pagina = 0; proxima && pagina < 40; pagina++) {
      const r = await pluggy(q.cred, `/v2/transactions${proxima}`);
      proxima = r.next || null;
      for (const t of r.results || []) {
        saida.transacoes.push({
          id: t.id, contaId: c.id, data: t.date, descricao: t.description || t.descriptionRaw || '',
          valor: t.amount, tipo: t.type, situacao: t.status, faturaId: t.creditCardMetadata?.billId || null,
          parcela: t.creditCardMetadata?.installmentNumber && t.creditCardMetadata?.totalInstallments
            ? `${t.creditCardMetadata.installmentNumber}/${t.creditCardMetadata.totalInstallments}` : null,
        });
      }
    }
  }
  return saida;
}

/** Token de 30 min para abrir a janela da Pluggy no Valora (sem chave secreta no navegador). */
async function tokenConnect(q: Quem, itemId?: string) {
  if (itemId) await itemDoUsuario(q, itemId); // reconectar: só a própria conexão
  const corpo: Record<string, unknown> = { options: { clientUserId: q.opaco, avoidDuplicates: true } };
  if (itemId) corpo.itemId = itemId;
  const { accessToken } = await pluggy(q.cred, '/connect_token', { method: 'POST', body: JSON.stringify(corpo) });
  return { accessToken };
}

const texto = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

Deno.serve(async req => {
  const origem = req.headers.get('origin');
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cabecalhos(origem) });
  if (req.method !== 'POST') return resposta(origem, 405, { erro: 'Use POST.' });
  if (origem && !ORIGENS.includes(origem)) return resposta(origem, 403, { erro: 'Origem não permitida.' });

  const uid = await usuarioDoPedido(req);
  if (!uid) return resposta(origem, 401, { erro: 'Entre no Valora de novo.', codigo: 'SESSAO' });

  let corpo: { acao?: string; itemId?: string; de?: string; convite?: string; chave?: { clientId?: string; clientSecret?: string } };
  try { corpo = await req.json(); } catch { return resposta(origem, 400, { erro: 'Pedido inválido.' }); }
  const { acao, itemId, de } = corpo;

  // quem pode usar: o dono (VALORA_USUARIOS) ou quem tem um convite válido
  const dono = USUARIOS.has(uid);
  const convite = texto(corpo.convite, 60);
  if (acao === 'gerar-convite') {
    if (!dono) return resposta(origem, 403, { erro: 'Só o dono do Valora gera convites.', codigo: 'NAO_LIBERADO' });
    return resposta(origem, 200, await gerarConvite());
  }
  if (!dono) {
    const id = convite ? await idDoConvite(convite) : null;
    if (!id) return resposta(origem, 403, { erro: convite ? 'Código de convite inválido.' : 'Falta o código de convite.', codigo: 'NAO_LIBERADO' });
    const preso = await prenderConvite(req, uid, id);
    if (preso === 'de-outro') return resposta(origem, 403, { erro: 'Este convite já foi usado por outra conta. Peça um convite só seu.', codigo: 'NAO_LIBERADO' });
    if (preso === 'sem-tabela') return resposta(origem, 500, { erro: 'Falta rodar a migração 0003_convites.sql no Supabase.' });
  }
  if (PAUSA === 'tudo') return resposta(origem, 503, { erro: 'Open Finance em pausa pelo administrador. Seus dados continuam salvos.', codigo: 'PAUSADO' });

  const clientId = texto(corpo.chave?.clientId), clientSecret = texto(corpo.chave?.clientSecret);
  let cred: Credencial;
  if (clientId || clientSecret) {
    if (!UUID.test(clientId) || clientSecret.length < 10) return resposta(origem, 400, { erro: 'Chave própria incompleta: confira o Client ID e o Client Secret.', codigo: 'CHAVE_PROPRIA_RECUSADA' });
    cred = { clientId, clientSecret, propria: true };
  } else {
    if (PAUSA === 'convidados' && !dono) return resposta(origem, 503, { erro: 'Open Finance em pausa pelo administrador. Seus dados continuam salvos.', codigo: 'PAUSADO' });
    if (!Deno.env.get('PLUGGY_CLIENT_ID') || !Deno.env.get('PLUGGY_CLIENT_SECRET')) {
      return resposta(origem, 500, { erro: 'Faltam os segredos da Pluggy no Supabase.' });
    }
    cred = { clientId: Deno.env.get('PLUGGY_CLIENT_ID')!, clientSecret: Deno.env.get('PLUGGY_CLIENT_SECRET')!, propria: false };
  }
  const q: Quem = { uid, dono, opaco: await idOpaco(uid), cred };

  try {
    if (acao === 'status') {
      if (cred.propria) await chavePluggy(cred); // testa a chave própria
      return resposta(origem, 200, { liberado: true, papel: dono ? 'dono' : 'convidado', chave: cred.propria ? 'propria' : 'compartilhada' });
    }
    if (acao === 'token') {
      if (itemId && !UUID.test(itemId)) return resposta(origem, 400, { erro: 'Identificador da conexão inválido.' });
      return resposta(origem, 200, await tokenConnect(q, itemId || undefined));
    }
    if (!itemId || !UUID.test(itemId)) return resposta(origem, 400, { erro: 'Identificador da conexão inválido (deve ser um UUID).' });
    if (acao === 'conexao') return resposta(origem, 200, await conexao(q, itemId));
    if (acao === 'transacoes') {
      const desde = de && DATA.test(de) ? de : new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
      return resposta(origem, 200, await transacoes(q, itemId, desde));
    }
    if (acao === 'desconectar') {
      await itemDoUsuario(q, itemId);
      await pluggy(cred, `/items/${itemId}`, { method: 'DELETE' });
      return resposta(origem, 200, { ok: true });
    }
    return resposta(origem, 400, { erro: 'Ação desconhecida.' });
  } catch (e) {
    const err = e as ErroOF;
    console.error('open-finance', acao, err.codigo || '', err.message); // sem dados financeiros nem chaves no log
    return resposta(origem, err.status || 502, { erro: err.message, codigo: err.codigo || 'ERRO' });
  }
});
