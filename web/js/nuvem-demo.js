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
  };
}
