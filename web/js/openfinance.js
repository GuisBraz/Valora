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
 * - Lançamentos ainda "pendentes" ficam de fora (o id muda quando confirmam e duplicaria).
 * - idExterno estável = id da Pluggy, então buscar de novo não duplica.
 */
export function converter(resposta, nomeConexao) {
  const contas = resposta.contas || [];
  const porId = new Map(contas.map(c => [c.id, c]));
  const out = [];
  for (const t of resposta.transacoes || []) {
    if (t.situacao === 'PENDING') continue;
    const valor = Math.abs(Number(t.valor) || 0);
    if (!valor) continue;
    const conta = porId.get(t.contaId);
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
    });
  }
  return out;
}

const diaOuNada = v => (v ? diaBR(v) : null);
/**
 * Por conta: quantos lançamentos a Pluggy mandou, quantos pendentes e de que datas.
 * Nos cartões guarda também limite, fechamento, vencimento, as faturas e os pendentes (entram só na tela da fatura).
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
        pendentes: pend.map(t => ({
          data: diaBR(t.data), descricao: (t.descricao || 'Sem descrição').replace(/\s+/g, ' ').trim(),
          valor: Math.abs(Number(t.valor) || 0), tipo: t.tipo === 'CREDIT' ? 'entrada' : 'saida',
        })).filter(t => t.valor),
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

/** Chama o intermediário. `nuvem.chamarFuncao` existe no Supabase e no modo demonstração. */
export async function chamar(nuvem, corpo) {
  if (!nuvem.chamarFuncao) throw new Error('Open Finance indisponível nesta versão.');
  return nuvem.chamarFuncao('open-finance', corpo);
}
