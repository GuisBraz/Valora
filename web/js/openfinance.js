// Open Finance (Pluggy, via MeuPluggy). Sem IA: só converte os dados do banco para lançamentos do Valora.
// A busca passa pelo intermediário do Supabase (supabase/functions/open-finance), que guarda a chave secreta.

const fusoBR = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
/** Data ISO da Pluggy ("2026-12-05T03:00:00.000Z") → dia no horário de Brasília ("2026-12-05"). */
export const diaBR = iso => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : fusoBR.format(new Date(iso)));

/** Nome de cada conta como aparece no Valora: "Nubank", "Nubank Poupança", "Cartão Nubank". */
export function nomeDaConta(conta, nomeConexao, contas) {
  if (conta.tipo === 'CREDIT') {
    const cartoes = contas.filter(c => c.tipo === 'CREDIT');
    return cartoes.length > 1 && conta.numero ? `Cartão ${nomeConexao} ${String(conta.numero).slice(-4)}` : `Cartão ${nomeConexao}`;
  }
  if (conta.subtipo === 'SAVINGS_ACCOUNT') return `${nomeConexao} Poupança`;
  const correntes = contas.filter(c => c.tipo !== 'CREDIT' && c.subtipo !== 'SAVINGS_ACCOUNT');
  return correntes.length > 1 && conta.numero ? `${nomeConexao} ${String(conta.numero).slice(-4)}` : nomeConexao;
}

/**
 * Converte a resposta do intermediário em lançamentos para store.importarTransacoes().
 * - DEBIT = saída, CREDIT = entrada (vale para conta e cartão; no cartão, CREDIT é pagamento/estorno).
 * - Pendentes: só os do cartão entram (marcados); os da conta ficam de fora.
 * - idExterno estável = id da Pluggy, então buscar de novo não duplica.
 */
export function converter(resposta, nomeConexao) {
  const contas = resposta.contas || [];
  const porId = new Map(contas.map(c => [c.id, c]));
  const out = [];
  for (const t of resposta.transacoes || []) {
    const conta = porId.get(t.contaId);
    // no cartão, o Santander manda até as compras já feitas como "pendentes": entram marcadas e o Valora
    // troca pela confirmada quando ela chegar. Na conta corrente, pendente fica de fora.
    const pendente = t.situacao === 'PENDING';
    if (pendente && conta?.tipo !== 'CREDIT') continue;
    const valor = Math.abs(Number(t.valor) || 0);
    if (!valor) continue;
    const tipo = t.tipo === 'CREDIT' ? 'entrada' : t.tipo === 'DEBIT' ? 'saida' : (Number(t.valor) < 0 ? 'saida' : 'entrada');
    const descricao = (t.descricao || 'Sem descrição').replace(/\s+/g, ' ').trim() + (t.parcela && !/\d+\/\d+/.test(t.descricao || '') ? ` (${t.parcela})` : '');
    out.push({
      idExterno: 'pluggy-' + t.id,
      data: diaBR(t.data),
      descricao,
      valor,
      tipo,
      conta: conta ? nomeDaConta(conta, nomeConexao, contas) : nomeConexao,
      ...(t.faturaId ? { faturaId: t.faturaId } : {}),
      ...(pendente ? { pendente: true } : {}),
    });
  }
  return out;
}

const diaOuNada = v => (v ? diaBR(v) : null);
/**
 * Por conta: quantos lançamentos a Pluggy mandou, quantos pendentes e de que datas.
 * Nos cartões guarda também limite, fechamento, vencimento e as faturas.
 */
export function resumoContas(resposta, nomeConexao) {
  const contas = resposta.contas || [];
  return contas.map(k => {
    const ts = (resposta.transacoes || []).filter(t => t.contaId === k.id);
    const datas = ts.map(t => diaBR(t.data)).sort();
    const cartao = k.tipo === 'CREDIT';
    const pend = ts.filter(t => t.situacao === 'PENDING');
    const c = k.credito || {};
    return {
      nome: nomeDaConta(k, nomeConexao, contas),
      saldo: typeof k.saldo === 'number' ? k.saldo : null,
      cartao,
      recebidos: ts.length,
      pendentes: pend.length,
      de: datas[0] || null, ate: datas[datas.length - 1] || null,
      ...(cartao ? {
        limite: typeof c.limite === 'number' ? c.limite : null,
        disponivel: typeof c.disponivel === 'number' ? c.disponivel : null,
        fechamento: diaOuNada(c.fechamento), vencimento: diaOuNada(c.vencimento),
        faturas: (k.faturas || []).map(f => ({ id: f.id, vencimento: diaOuNada(f.vencimento), total: Number(f.total) || 0 })).filter(f => f.vencimento),
      } : {}),
    };
  });
}

/** Desde quando buscar: 3 meses na primeira vez; depois, 10 dias antes da última busca (pega ajustes do banco). */
export function buscarDesde(conexao, hoje = new Date()) {
  const base = conexao.ultimaBusca ? new Date(conexao.ultimaBusca) : null;
  const d = base ? new Date(base.getTime() - 10 * 864e5) : new Date(hoje.getTime() - 92 * 864e5);
  return fusoBR.format(d);
}

const NOMES_STATUS = {
  UPDATED: 'Atualizado',
  UPDATING: 'Atualizando no banco…',
  OUTDATED: 'Desatualizado: atualize no MeuPluggy',
  LOGIN_ERROR: 'Autorização vencida: refaça no MeuPluggy',
  WAITING_USER_INPUT: 'Aguardando você no MeuPluggy',
};
export const nomeStatus = s => NOMES_STATUS[s] || s || '—';

/**
 * O MeuPluggy lê cada banco uma vez a cada 24 h (não dá para mudar). O Valora busca uns minutos depois:
 * leitura prevista = última leitura do banco + 24 h + folga. Se o banco ainda não tiver sido lido, tenta de hora em hora.
 * Sem a data de leitura, usa os horários fixos (8h e 15h).
 */
export const FOLGA_LEITURA_MIN = 15;
const HORARIOS_FIXOS = [8, 15];
export function proximaLeitura(conexao) {
  if (!conexao?.atualizadoNoBanco) return null;
  const t = new Date(conexao.atualizadoNoBanco).getTime();
  if (Number.isNaN(t)) return null;
  return new Date(t + 24 * 3600e3 + FOLGA_LEITURA_MIN * 60e3);
}
function ultimoHorarioFixo(agora) {
  for (let atras = 0; atras < 2; atras++) {
    const dia = new Date(agora); dia.setDate(dia.getDate() - atras);
    for (const h of [...HORARIOS_FIXOS].reverse()) {
      const x = new Date(dia); x.setHours(h, 0, 0, 0);
      if (x <= agora) return x;
    }
  }
  return null;
}
/** Esta conexão precisa de busca agora? */
export function precisaBuscar(conexao, agora = new Date()) {
  const ultima = conexao.ultimaBusca ? new Date(conexao.ultimaBusca) : null;
  if (!ultima) return true;
  const prevista = proximaLeitura(conexao);
  if (!prevista) { const marco = ultimoHorarioFixo(agora); return !!marco && ultima < marco; }
  if (agora < prevista) return false;
  // passou da hora: busca uma vez e, se o banco ainda não tiver sido lido, de novo a cada hora
  return ultima < prevista || agora - ultima >= 3600e3;
}
/** Próxima busca automática prevista entre todas as conexões (para mostrar na tela). */
export function proximaBuscaGeral(conexoes, agora = new Date()) {
  const datas = conexoes.map(proximaLeitura).filter(Boolean).map(d => (d < agora ? new Date(agora.getTime() + 3600e3) : d));
  return datas.length ? new Date(Math.min(...datas)) : null;
}

/** Chama o intermediário. `nuvem.chamarFuncao` existe no Supabase e no modo demonstração. */
export async function chamar(nuvem, corpo) {
  if (!nuvem.chamarFuncao) throw new Error('Open Finance indisponível nesta versão.');
  return nuvem.chamarFuncao('open-finance', corpo);
}
