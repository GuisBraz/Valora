// "Nuvem" de mentira, só na memória, para o modo demonstração e os testes.
// Tem a mesma interface do nuvem-supabase.js.
export function criarNuvemDemo() {
  let usuario = null;
  let cofre = null;
  const registros = new Map();
  const ouvintes = new Set();
  const contas = new Map();
  return {
    demonstracao: true,
    configurado: true,
    _registros: registros,
    async sessaoAtual() { return usuario; },
    async criarConta(email, senhaLogin) { contas.set(email, senhaLogin); usuario = { id: 'demo', email }; return { precisaConfirmar: false }; },
    async entrar(email, senhaLogin) {
      if (contas.has(email) && contas.get(email) !== senhaLogin) throw new Error('E-mail ou senha incorretos.');
      contas.set(email, senhaLogin);
      usuario = { id: 'demo', email };
      return usuario;
    },
    async sair() { usuario = null; },
    async pedirRedefinicao() {},
    async definirSenhaLogin(s) { contas.set(usuario.email, s); },
    aoRecuperarSenha() {},
    async lerCofre() { return cofre; },
    async criarCofre(c) { cofre = { ...c }; },
    async atualizarCofre(p) { Object.assign(cofre, p); },
    async listarRegistros() { return [...registros.values()].filter(r => !r.excluido).map(r => ({ ...r })); },
    async gravarRegistros(linhas) {
      for (const l of linhas) { registros.set(l.id, { ...l }); ouvintes.forEach(fn => fn({ ...l })); }
    },
    assinarRegistros(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); },
    /** Open Finance de mentira: devolve um extrato inventado para qualquer identificador. */
    async chamarFuncao(nome, { acao, itemId, chave }) {
      await new Promise(r => setTimeout(r, 600));
      // para testar o freio de emergência: localStorage 'valora:demo-of-falha' = PLUGGY_BLOQUEOU, PAUSADO, LIMITE, NAO_LIBERADO…
      const falha = globalThis.localStorage?.getItem('valora:demo-of-falha');
      if (falha) throw Object.assign(new Error(`Simulação: ${falha}`), { codigo: falha });
      if (acao === 'status') return { liberado: true, papel: 'dono', chave: chave ? 'propria' : 'compartilhada' };
      if (acao === 'token') return { accessToken: 'demo' };
      if (acao === 'gerar-convite') { const c = Array.from({ length: 5 }, () => Math.random().toString(36).slice(2, 6).toUpperCase().padEnd(4, 'X')); return { codigo: c.join('-'), id: c.join('').slice(0, 8) }; }
      if (acao === 'desconectar') return { ok: true };
      const conexao = { itemId, banco: 'Banco Demonstração', status: 'UPDATED', atualizadoEm: new Date().toISOString(), erro: null };
      if (acao === 'conexao') return conexao;
      const dia = n => new Date(Date.now() - n * 864e5).toISOString();
      const base = itemId.slice(0, 8);
      return {
        conexao,
        contas: [
          { id: base + '-cc', tipo: 'BANK', subtipo: 'CHECKING_ACCOUNT', nome: 'Conta corrente', numero: '0001', saldo: 1520.4 },
          { id: base + '-cartao', tipo: 'CREDIT', subtipo: 'CREDIT_CARD', nome: 'Cartão', numero: '4321', saldo: 870.1,
            credito: { limite: 5000, disponivel: 4129.9, fechamento: dia(-3), vencimento: dia(-10) },
            faturas: [{ id: base + '-fat1', vencimento: dia(20), total: 1234.56 }] },
        ],
        transacoes: [
          { id: base + '-1', contaId: base + '-cc', data: dia(1), descricao: 'PIX RECEBIDO REEMBOLSO', valor: 85, tipo: 'CREDIT', situacao: 'POSTED' },
          { id: base + '-2', contaId: base + '-cc', data: dia(2), descricao: 'CONTA DE ENERGIA', valor: -189.9, tipo: 'DEBIT', situacao: 'POSTED' },
          { id: base + '-3', contaId: base + '-cartao', data: dia(1), descricao: 'SUPERMERCADO DEMO', valor: 152.37, tipo: 'DEBIT', situacao: 'POSTED' },
          { id: base + '-4', contaId: base + '-cartao', data: dia(3), descricao: 'UBER *TRIP', valor: 23.5, tipo: 'DEBIT', situacao: 'POSTED' },
          { id: base + '-5', contaId: base + '-cartao', data: dia(0), descricao: 'COMPRA PENDENTE', valor: 40, tipo: 'DEBIT', situacao: 'PENDING' },
        ],
      };
    },
  };
}
