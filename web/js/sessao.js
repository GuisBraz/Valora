// Sessão: login, abertura do cofre e sincronização cifrada com a nuvem (em tempo real).
//
// Cada pedaço dos dados vira um "registro":
//   config, categorias, regras (um registro cada) e cada transação, boleto e conexão de banco (um registro por item).
// A cada alteração, compara com o que já foi enviado e sobe só o que mudou, sempre cifrado.
import * as cripto from './cripto.js';
import * as digital from './digital.js';

export function criarSessao({ nuvem, store, iteracoes = cripto.ITERACOES_PBKDF2 }) {
  let usuario = null;
  let chaves = null;
  let cancelarTempoReal = null;
  const enviados = new Map();      // idRegistro -> JSON já sincronizado
  const referencia = new Map();    // idRegistro -> { colecao, idLocal }
  const idsCache = new Map();      // "colecao:idLocal" -> idRegistro
  let timer = null, enviando = null, deNovo = false;
  let status = 'ok';
  const ouvintesStatus = new Set();
  const definirStatus = s => { status = s; ouvintesStatus.forEach(fn => fn(s)); };

  const derivar = (email, senha) => cripto.derivarDaSenha(email, senha, iteracoes);

  // ---------- registros <-> dados ----------
  function registrosAtuais(d) {
    return [
      { colecao: 'config', idLocal: 'config', obj: d.config },
      { colecao: 'categorias', idLocal: 'categorias', obj: d.categorias },
      { colecao: 'regras', idLocal: 'regras', obj: { lista: d.regras } },
      ...d.transacoes.map(t => ({ colecao: 'transacao', idLocal: t.id, obj: t })),
      ...d.boletos.map(b => ({ colecao: 'boleto', idLocal: b.id, obj: b })),
      ...(d.conexoes || []).map(c => ({ colecao: 'conexao', idLocal: c.id, obj: c })),
    ];
  }
  const LISTAS = { transacao: 'transacoes', boleto: 'boletos', conexao: 'conexoes' };
  const idLocalDe = (colecao, obj) => LISTAS[colecao] ? obj.id : colecao;

  function aplicar(d, colecao, obj) {
    if (colecao === 'config') d.config = obj;
    else if (colecao === 'categorias') d.categorias = obj;
    else if (colecao === 'regras') d.regras = obj.lista;
    else if (LISTAS[colecao]) {
      const lista = d[LISTAS[colecao]] = d[LISTAS[colecao]] || [];
      const i = lista.findIndex(x => x.id === obj.id);
      if (i >= 0) lista[i] = obj; else lista.push(obj);
    }
  }
  function remover(d, { colecao, idLocal }) {
    const k = LISTAS[colecao];
    if (k) d[k] = (d[k] || []).filter(x => x.id !== idLocal);
  }

  async function idDe(colecao, idLocal) {
    const k = `${colecao}:${idLocal}`;
    if (!idsCache.has(k)) {
      const id = await cripto.idDoRegistro(chaves, colecao, idLocal);
      idsCache.set(k, id);
      referencia.set(id, { colecao, idLocal });
    }
    return idsCache.get(k);
  }

  // ---------- envio ----------
  async function enviar() {
    if (!chaves) return;
    const linhas = [];
    const novos = [];
    const vistos = new Set();
    for (const r of registrosAtuais(store.dados())) {
      const id = await idDe(r.colecao, r.idLocal);
      vistos.add(id);
      const json = JSON.stringify(r.obj);
      if (enviados.get(id) === json) continue;
      linhas.push({ id, colecao: r.colecao, dados: await cripto.cifrarRegistro(chaves, r.colecao, id, r.obj), excluido: false });
      novos.push([id, json]);
    }
    const apagados = [...enviados.keys()].filter(id => !vistos.has(id));
    for (const id of apagados) linhas.push({ id, colecao: referencia.get(id).colecao, dados: '', excluido: true });
    if (!linhas.length) return;
    await nuvem.gravarRegistros(linhas);
    novos.forEach(([id, json]) => enviados.set(id, json));
    apagados.forEach(id => enviados.delete(id));
  }

  /** Junta várias alterações seguidas num envio só. */
  function agendarEnvio() {
    clearTimeout(timer);
    definirStatus('pendente');
    timer = setTimeout(descarregar, 400);
  }
  async function descarregar() {
    clearTimeout(timer);
    if (enviando) { deNovo = true; return enviando; }
    enviando = (async () => {
      try {
        do { deNovo = false; await enviar(); } while (deNovo);
        definirStatus('ok');
      } catch (e) {
        console.error('Falha ao sincronizar', e);
        definirStatus('erro');
        timer = setTimeout(descarregar, 10_000); // tenta de novo
      } finally { enviando = null; }
    })();
    return enviando;
  }

  // ---------- recebimento (tempo real) ----------
  async function receber(linha) {
    if (!chaves) return;
    let d;
    if (linha.excluido) {
      const ref = referencia.get(linha.id);
      if (!ref || !enviados.has(linha.id)) return;
      enviados.delete(linha.id);
      d = store.dados();
      remover(d, ref);
    } else {
      let obj;
      try { obj = await cripto.decifrarRegistro(chaves, linha.colecao, linha.id, linha.dados); } catch { return; }
      if (!chaves) return;
      d = store.dados();
      const json = JSON.stringify(obj);
      if (enviados.get(linha.id) === json) return; // eco do que este aparelho mandou
      enviados.set(linha.id, json);
      const idLocal = idLocalDe(linha.colecao, obj);
      referencia.set(linha.id, { colecao: linha.colecao, idLocal });
      idsCache.set(`${linha.colecao}:${idLocal}`, linha.id);
      aplicar(d, linha.colecao, obj);
    }
    store.substituirDados(d);
  }

  // ---------- carga inicial ----------
  async function carregarDados() {
    enviados.clear(); referencia.clear(); idsCache.clear();
    const linhas = await nuvem.listarRegistros();
    const d = store.padrao();
    d.transacoes = []; d.boletos = []; d.conexoes = [];
    let ilegiveis = 0;
    for (const l of linhas) {
      if (l.excluido) continue;
      try {
        const obj = await cripto.decifrarRegistro(chaves, l.colecao, l.id, l.dados);
        aplicar(d, l.colecao, obj);
        const idLocal = idLocalDe(l.colecao, obj);
        enviados.set(l.id, JSON.stringify(obj));
        referencia.set(l.id, { colecao: l.colecao, idLocal });
        idsCache.set(`${l.colecao}:${idLocal}`, l.id);
      } catch { ilegiveis++; }
    }
    if (ilegiveis) console.warn(`${ilegiveis} registro(s) não puderam ser decifrados`);
    store.substituirDados(d);
    store.aoSalvar(agendarEnvio);
    cancelarTempoReal = nuvem.assinarRegistros(l => { receber(l); });
    if (!linhas.length) await descarregar(); // conta nova: sobe categorias e regras padrão
    return { primeiraVez: !linhas.length };
  }

  /** Liga a digital neste aparelho (confirma a senha e cria a chave de acesso). */
  async function ativarDigital(senha) {
    const { chaveCofre } = await derivar(usuario.email, senha);
    const cofre = await nuvem.lerCofre();
    if (!cofre) throw new Error('Conta sem cofre.');
    try { await cripto.abrirComSenha(chaveCofre, cofre); } catch { throw new Error('Senha incorreta.'); }
    const { credId, sal, prf } = await digital.criar({ email: usuario.email });
    try {
      digital.guardar(usuario.id, { credId, sal, cofre: await cripto.cofreParaDigital(chaveCofre, cofre, prf), criadaEm: new Date().toISOString() });
    } finally { prf.fill(0); }
  }

  async function abrir(chaveCofre) {
    const cofre = await nuvem.lerCofre();
    let codigo = null;
    if (!cofre) {
      const novo = await cripto.criarCofre(chaveCofre);
      await nuvem.criarCofre(novo.cofre);
      chaves = novo.chaves;
      codigo = novo.codigo;
    } else {
      try { chaves = await cripto.abrirComSenha(chaveCofre, cofre); }
      catch { throw new Error('Senha incorreta.'); }
    }
    const r = await carregarDados();
    return { codigo, ...r };
  }

  // ---------- API pública ----------
  return {
    nuvem,
    get usuario() { return usuario; },
    get aberta() { return Boolean(chaves); },
    get status() { return status; },
    aoMudarStatus(fn) { ouvintesStatus.add(fn); return () => ouvintesStatus.delete(fn); },

    async iniciar() { usuario = await nuvem.sessaoAtual(); return usuario; },

    async criarConta(email, senha) {
      const { senhaLogin, chaveCofre } = await derivar(email, senha);
      const r = await nuvem.criarConta(cripto.normalizarEmail(email), senhaLogin);
      if (r.precisaConfirmar) return { precisaConfirmar: true };
      usuario = await nuvem.sessaoAtual();
      return abrir(chaveCofre);
    },

    async entrar(email, senha) {
      const { senhaLogin, chaveCofre } = await derivar(email, senha);
      usuario = await nuvem.entrar(cripto.normalizarEmail(email), senhaLogin);
      return abrir(chaveCofre);
    },

    // ---------- digital ----------
    digitalSuportada: () => digital.suportado(),
    get digitalAtiva() { return Boolean(usuario && digital.ativa(usuario.id)); },
    ativarDigital,
    desativarDigital() { if (usuario) digital.esquecer(usuario.id); },
    /** Já logado: abre o cofre com a digital, sem senha. */
    async desbloquearComDigital() {
      const s = digital.salvo(usuario.id);
      if (!s) throw new Error('A digital não está ativa neste aparelho.');
      const prf = await digital.lerSegredo(s);
      try { chaves = await cripto.abrirComDigital(prf, s.cofre); }
      catch { digital.esquecer(usuario.id); throw new Error('A chave da digital não abre mais este cofre. Entre com a senha e ative de novo.'); }
      finally { prf.fill(0); }
      return carregarDados();
    },

    /** Já logado (sessão guardada), só falta a senha para abrir o cofre. */
    async desbloquear(senha) {
      const { chaveCofre } = await derivar(usuario.email, senha);
      return abrir(chaveCofre);
    },

    async trocarSenha(atual, nova) {
      const velha = await derivar(usuario.email, atual);
      const nv = await derivar(usuario.email, nova);
      const cofre = await nuvem.lerCofre();
      let r;
      try { r = await cripto.recifrarCofre({ chaveAntiga: velha.chaveCofre, cofre, chaveNova: nv.chaveCofre }); }
      catch { throw new Error('Senha atual incorreta.'); }
      await nuvem.atualizarCofre({ cofre_senha: r.cofre_senha });
      try { await nuvem.definirSenhaLogin(nv.senhaLogin); }
      catch (e) { await nuvem.atualizarCofre({ cofre_senha: cofre.cofre_senha }); throw e; }
    },

    /** Voltou pelo link do e-mail: define nova senha usando o código de recuperação. */
    async redefinirComCodigo(novaSenha, codigo) {
      usuario = await nuvem.sessaoAtual();
      const nv = await derivar(usuario.email, novaSenha);
      const cofre = await nuvem.lerCofre();
      if (!cofre) throw new Error('Esta conta ainda não tem dados para recuperar.');
      let r;
      try { r = await cripto.recifrarCofre({ codigo, cofre, chaveNova: nv.chaveCofre }); }
      catch (e) { throw new Error(/32/.test(e.message) ? e.message : 'Código de recuperação incorreto.'); }
      await nuvem.atualizarCofre({ cofre_senha: r.cofre_senha });
      try { await nuvem.definirSenhaLogin(nv.senhaLogin); }
      catch (e) { await nuvem.atualizarCofre({ cofre_senha: cofre.cofre_senha }); throw e; }
      chaves = r.chaves;
      return carregarDados();
    },

    pedirRedefinicao: email => nuvem.pedirRedefinicao(cripto.normalizarEmail(email)),

    /** Esquece as chaves (os dados somem da memória). A conta continua logada. */
    async bloquear() {
      if (chaves) await descarregar().catch(() => {});
      cancelarTempoReal?.(); cancelarTempoReal = null;
      chaves = null;
      enviados.clear(); referencia.clear(); idsCache.clear();
      store.aoSalvar(null);
      store.substituirDados(store.padrao());
    },

    async sair() {
      if (usuario) digital.esquecer(usuario.id);
      await this.bloquear();
      await nuvem.sair();
      usuario = null;
    },

    enviarAgora: descarregar,
  };
}
