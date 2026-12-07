// Valora — intermediário do Open Finance (Supabase Edge Function, Deno).
//
// Por que existe: a chave secreta da Pluggy (PLUGGY_CLIENT_SECRET) não pode ir para o navegador.
// O que faz: confere quem está chamando (login do Valora), busca na Pluggy e devolve ao navegador.
// O que NÃO faz: não grava nada. O navegador cifra os lançamentos antes de mandar para o banco de dados.
//
// Segredos (definidos pelo dono no Supabase, nunca no código):
//   PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET  — do "Development Application" da Pluggy (MeuPluggy)
//   VALORA_USUARIOS                          — ids (uuid) dos usuários do Valora que podem usar; vírgula separa
//   VALORA_ORIGENS (opcional)                — sites que podem chamar; padrão: o site publicado e o localhost
// SUPABASE_URL e SUPABASE_ANON_KEY já vêm prontos no ambiente das funções.

const PLUGGY = 'https://api.pluggy.ai';
const ORIGENS = (Deno.env.get('VALORA_ORIGENS') || 'https://valora-gb.web.app,https://valora-gb.firebaseapp.com,http://localhost:5220')
  .split(',').map(s => s.trim()).filter(Boolean);
const USUARIOS = new Set((Deno.env.get('VALORA_USUARIOS') || '').split(',').map(s => s.trim()).filter(Boolean));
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

// Chave de acesso da Pluggy (vale ~2h); reaproveitada enquanto a função estiver "quente".
let chave: { valor: string; ate: number } | null = null;
async function chavePluggy(): Promise<string> {
  if (chave && chave.ate > Date.now()) return chave.valor;
  const r = await fetch(`${PLUGGY}/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: Deno.env.get('PLUGGY_CLIENT_ID'), clientSecret: Deno.env.get('PLUGGY_CLIENT_SECRET') }),
  });
  if (!r.ok) throw new Error(`Pluggy recusou as credenciais (${r.status}). Confira PLUGGY_CLIENT_ID e PLUGGY_CLIENT_SECRET.`);
  const { apiKey } = await r.json();
  chave = { valor: apiKey, ate: Date.now() + 90 * 60 * 1000 };
  return apiKey;
}
async function pluggy(caminho: string) {
  const r = await fetch(`${PLUGGY}${caminho}`, { headers: { 'X-API-KEY': await chavePluggy() } });
  if (r.status === 404) throw new Error('Conexão não encontrada na Pluggy. Confira o identificador.');
  if (!r.ok) {
    const msg = await r.json().then(j => j?.message || j?.code || '').catch(() => '');
    throw new Error(`Pluggy respondeu ${r.status}${msg ? ': ' + String(msg).slice(0, 160) : ''}.`);
  }
  return r.json();
}

/** Situação da conexão (item) na Pluggy. */
async function conexao(itemId: string) {
  const it = await pluggy(`/items/${itemId}`);
  return {
    itemId: it.id,
    banco: it.connector?.name || 'Banco',
    status: it.status,                    // UPDATED, UPDATING, OUTDATED, LOGIN_ERROR, WAITING_USER_INPUT
    atualizadoEm: it.lastUpdatedAt || it.updatedAt || null,
    erro: it.error?.message || null,
  };
}

/** Contas da conexão e transações desde "de" (todas as páginas). Só os campos que o Valora usa. */
async function transacoes(itemId: string, de: string) {
  const info = await conexao(itemId);
  const { results: contas = [] } = await pluggy(`/accounts?itemId=${itemId}`);
  const saida = { conexao: info, contas: [] as unknown[], transacoes: [] as unknown[] };
  for (const c of contas) {
    const conta: Record<string, unknown> = { id: c.id, tipo: c.type, subtipo: c.subtype, nome: c.marketingName || c.name, numero: c.number, saldo: c.balance };
    if (c.type === 'CREDIT') {
      const cd = c.creditData || {};
      conta.credito = { limite: cd.creditLimit ?? null, disponivel: cd.availableCreditLimit ?? null, fechamento: cd.balanceCloseDate || null, vencimento: cd.balanceDueDate || null };
      // faturas fechadas (nem todo banco informa; se falhar, segue sem)
      try {
        const { results: faturas = [] } = await pluggy(`/bills?accountId=${c.id}`);
        conta.faturas = faturas.slice(-12).map((f: { id: string; dueDate: string; totalAmount: number }) => ({ id: f.id, vencimento: f.dueDate, total: f.totalAmount }));
      } catch { conta.faturas = []; }
    }
    saida.contas.push(conta);
    // /v2/transactions: paginação por cursor; "next" é a query pronta da próxima página (null = acabou).
    let proxima: string | null = `?accountId=${c.id}&dateFrom=${de}`;
    for (let pagina = 0; proxima && pagina < 40; pagina++) {
      const r = await pluggy(`/v2/transactions${proxima}`);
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

Deno.serve(async req => {
  const origem = req.headers.get('origin');
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cabecalhos(origem) });
  if (req.method !== 'POST') return resposta(origem, 405, { erro: 'Use POST.' });
  if (origem && !ORIGENS.includes(origem)) return resposta(origem, 403, { erro: 'Origem não permitida.' });

  const uid = await usuarioDoPedido(req);
  if (!uid) return resposta(origem, 401, { erro: 'Entre no Valora de novo.' });
  if (!USUARIOS.has(uid)) return resposta(origem, 403, { erro: 'Este usuário não está liberado para o Open Finance (VALORA_USUARIOS).' });
  if (!Deno.env.get('PLUGGY_CLIENT_ID') || !Deno.env.get('PLUGGY_CLIENT_SECRET')) {
    return resposta(origem, 500, { erro: 'Faltam os segredos da Pluggy no Supabase.' });
  }

  let corpo: { acao?: string; itemId?: string; de?: string };
  try { corpo = await req.json(); } catch { return resposta(origem, 400, { erro: 'Pedido inválido.' }); }
  const { acao, itemId, de } = corpo;
  if (!itemId || !UUID.test(itemId)) return resposta(origem, 400, { erro: 'Identificador da conexão inválido (deve ser um UUID).' });

  try {
    if (acao === 'conexao') return resposta(origem, 200, await conexao(itemId));
    if (acao === 'transacoes') {
      const desde = de && DATA.test(de) ? de : new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
      return resposta(origem, 200, await transacoes(itemId, desde));
    }
    return resposta(origem, 400, { erro: 'Ação desconhecida.' });
  } catch (e) {
    console.error('open-finance', acao, (e as Error).message); // sem dados financeiros no log
    return resposta(origem, 502, { erro: (e as Error).message });
  }
});
