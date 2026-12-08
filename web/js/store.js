// Dados do app em memória. Quem grava na nuvem (cifrado) é o sessao.js, avisado a cada salvar().
// Nada aqui usa IA: categorias vêm de regras "se a descrição contém X → categoria Y".

export const NAO_CONTAR = 'Não contar';
export const A_CLASSIFICAR = '';

let regraSeq = 0;
const regra = (texto, tipo, categoria) => ({ id: 'r' + (++regraSeq), texto, tipo, categoria });

/** Paleta das categorias, em ordem fixa (validada para daltonismo). Nova categoria pega a próxima livre. */
export const PALETA = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
export const COR_OUTROS = '#8a93a6';
export const CATEGORIA_RESERVA = 'Reserva de emergência';

export const categoriasSaidaSugeridas = () => [
  { nome: 'Casa', cor: PALETA[0], orcamento: 0 },
  { nome: 'Moto', cor: PALETA[1], orcamento: 0 },
  { nome: 'Mercado', cor: PALETA[2], orcamento: 0 },
  { nome: 'Boletos', cor: PALETA[3], orcamento: 0 },
  { nome: 'Diversão', cor: PALETA[4], orcamento: 0 },
  { nome: CATEGORIA_RESERVA, cor: PALETA[5], orcamento: 0, reserva: true, percentualSalario: 10 },
  { nome: 'Saúde', cor: PALETA[6], orcamento: 0 },
  { nome: 'Outros gastos', cor: COR_OUTROS, orcamento: 0 },
];

const regrasSugeridas = () => [
  // Movimentos que não são gasto nem renda (evita contar duas vezes)
  regra('PAGAMENTO DE FATURA', 'ambos', NAO_CONTAR),
  regra('PAGAMENTO FATURA', 'ambos', NAO_CONTAR),
  regra('PAGTO FATURA', 'ambos', NAO_CONTAR),
  regra('PAGAMENTO RECEBIDO', 'ambos', NAO_CONTAR),
  // Dinheiro guardado conta para a reserva
  regra('APLICACAO', 'saida', CATEGORIA_RESERVA),
  regra('POUPANCA', 'saida', CATEGORIA_RESERVA),
  // Entradas
  regra('SALARIO', 'entrada', 'Salário'),
  regra('FOLHA', 'entrada', 'Salário'),
  regra('RENDIMENTO', 'entrada', 'Investimentos'),
  regra('DIVIDENDO', 'entrada', 'Investimentos'),
  regra('JUROS SOBRE CAPITAL', 'entrada', 'Investimentos'),
  // Saídas
  regra('POSTO', 'saida', 'Moto'),
  regra('SHELL', 'saida', 'Moto'),
  regra('IPIRANGA', 'saida', 'Moto'),
  regra('PETROBRAS', 'saida', 'Moto'),
  regra('SUPERMERC', 'saida', 'Mercado'),
  regra('ATACAD', 'saida', 'Mercado'),
  regra('ASSAI', 'saida', 'Mercado'),
  regra('CARREFOUR', 'saida', 'Mercado'),
  regra('HORTIFRUTI', 'saida', 'Mercado'),
  regra('IFOOD', 'saida', 'Diversão'),
  regra('RESTAUR', 'saida', 'Diversão'),
  regra('LANCHON', 'saida', 'Diversão'),
  regra('PIZZ', 'saida', 'Diversão'),
  regra('CINEMA', 'saida', 'Diversão'),
  regra('NETFLIX', 'saida', 'Diversão'),
  regra('SPOTIFY', 'saida', 'Diversão'),
  regra('PRIME VIDEO', 'saida', 'Diversão'),
  regra('ALUGUEL', 'saida', 'Casa'),
  regra('IMOBILIARIA', 'saida', 'Casa'),
  regra('ENERGIA', 'saida', 'Casa'),
  regra('DROGA', 'saida', 'Saúde'),
  regra('FARMAC', 'saida', 'Saúde'),
];

export function padrao() {
  return {
    versao: 2,
    config: { salarioPrevisto: 0, nome: '', titular: '', salario: salarioPadrao() },
    categorias: {
      entrada: [
        { nome: 'Salário', cor: PALETA[0] },
        { nome: 'Investimentos', cor: PALETA[2] },
        { nome: 'Extras', cor: PALETA[1] },
        { nome: 'Outras entradas', cor: COR_OUTROS },
      ],
      saida: categoriasSaidaSugeridas(),
    },
    regras: regrasSugeridas(),
    transacoes: [],   // {id, data:'AAAA-MM-DD', descricao, valor>0, tipo:'entrada'|'saida', categoria, conta, origem:'banco'|'manual'}
    conexoes: [],     // {id, nome, itemId (Pluggy), banco, status, ultimaBusca, ultimoErro} — Open Finance
    boletos: [],      // {id, descricao, valor, dia, categoria, repeticao:'mensal'|'unico'|'parcelado', inicio:'AAAA-MM', parcelas, pagamentos:{'AAAA-MM':{data, valor, transacaoId}}}
  };
}

let d = padrao();
const ouvintes = new Set();
let aoGravar = null;

function salvar() {
  ouvintes.forEach(fn => fn());
  aoGravar?.();
}

export const dados = () => d;
export const assinar = fn => { ouvintes.add(fn); return () => ouvintes.delete(fn); };
/** Função chamada a cada alteração feita pelo usuário (a sessão usa para enviar à nuvem). */
export const aoSalvar = fn => { aoGravar = fn; };
/** Troca todos os dados (vindos da nuvem). Atualiza a tela mas não dispara envio. */
export function substituirDados(novo) { d = novo; ouvintes.forEach(fn => fn()); }

// ---------- utilidades de data ----------
const pad = n => String(n).padStart(2, '0');
export const hojeISO = () => { const h = new Date(); return `${h.getFullYear()}-${pad(h.getMonth() + 1)}-${pad(h.getDate())}`; };
export const mesAtual = () => hojeISO().slice(0, 7);
export const somarMes = (mes, n) => {
  const [a, m] = mes.split('-').map(Number);
  const x = new Date(a, m - 1 + n, 1);
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}`;
};
export const diasNoMes = mes => { const [a, m] = mes.split('-').map(Number); return new Date(a, m, 0).getDate(); };
const difMeses = (de, ate) => { const [a1, m1] = de.split('-').map(Number); const [a2, m2] = ate.split('-').map(Number); return (a2 - a1) * 12 + (m2 - m1); };
const novoId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const soma = (lista, f) => lista.reduce((s, x) => s + f(x), 0);
const centavos = v => Math.round(v * 100) / 100;

// ---------- categorias e regras ----------
export const normalizar = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().trim();

/** Conta do lançamento "é do" banco informado? ("Itaú Poupança" e "Cartão Itaú" são do Itaú.) */
export const ehDoBanco = (conta, banco) => !banco || normalizar(conta).includes(normalizar(banco));
/** Conta de cartão de crédito ("Cartão Nubank")? */
export const ehCartao = conta => /^CARTAO\b/.test(normalizar(conta));
/** Banco da conta: "Cartão Santander" e "Santander" → "Santander"; "Itaú Poupança" → "Itaú". */
export function bancoDaConta(conta) {
  const c = conta || 'Sem conta';
  const n = normalizar(c);
  const achou = conexoes().map(x => x.nome).filter(Boolean).sort((a, b) => b.length - a.length).find(x => n.includes(normalizar(x)));
  return achou || c.replace(/^cart[aã]o\s+/i, '').replace(/\s+poupan[cç]a$/i, '').replace(/\s+\d{4}$/, '').trim() || c;
}

/** Pagamento da fatura do cartão feito pela conta (sai da conta, mas o gasto já está nas compras do cartão). */
const FATURA = /\bFATURA\b|\bPAG(AMENTO|TO|T)?\.? (DE |DO )?CARTAO\b/;
export const ehPagamentoFatura = t => t.tipo === 'saida' && !ehCartao(t.conta) && FATURA.test(normalizar(t.descricao));
const COMBUSTIVEL = /\b(COMBUST\w*|POSTOS?|AUTO ?POSTO|GASOLINA|ETANOL|SHELL|IPIRANGA|PETROBRAS|BR MANIA)\b/;
const APLICACAO = /\b(APLICACAO|APLIC|RDB|CDB|LCI|LCA|TESOURO DIRETO)\b/;
const categoriaPorNome = (tipo, ...nomes) => d.categorias[tipo].find(c => nomes.includes(normalizar(c.nome)))?.nome;
/** Categoria para o que nenhuma regra pegou: "Outros" (saídas) e "Outras entradas". */
export function categoriaOutros(tipo) {
  return d.categorias[tipo].find(c => /^OUTR[AO]S\b/.test(normalizar(c.nome)))?.nome || A_CLASSIFICAR;
}

// ---------- salário ----------
export function salarioPadrao() { return { valor: 0, adiantamento: 0, liquido: 0, texto: '', conta: '', diaAdiantamento: 20, diaPagamento: 5 }; }
/** Configuração do salário (com o "salário previsto" antigo como valor, se for o caso). */
export function salarioCfg() {
  const s = { ...salarioPadrao(), ...(d.config.salario || {}) };
  if (!s.valor) s.valor = Number(d.config.salarioPrevisto) || 0;
  return s;
}
/** O que deve cair na conta no mês: adiantamento + líquido; sem eles, o salário informado. */
export function salarioEsperado() {
  const s = salarioCfg();
  return centavos((Number(s.adiantamento) || 0) + (Number(s.liquido) || 0)) || Number(s.valor) || 0;
}
export function salvarSalario(parcial) {
  d.config.salario = { ...salarioCfg(), ...parcial };
  d.config.salarioPrevisto = Number(d.config.salario.valor) || 0;
  const n = aplicarAutomaticas();
  salvar();
  return n;
}
const ehSalario = (descricao, tipo, conta) => {
  const s = d.config.salario;
  return tipo === 'entrada' && !!s?.texto && normalizar(descricao).includes(normalizar(s.texto)) && ehDoBanco(conta, s.conta);
};
const categoriaSalario = () => (d.categorias.entrada.find(c => c.nome === 'Salário') || d.categorias.entrada[0])?.nome || A_CLASSIFICAR;

const distanciaDia = (dia, alvo) => { const x = Math.abs(dia - alvo); return Math.min(x, 31 - x); };
/** Entrada de salário é o adiantamento ou o pagamento? (pelo dia mais perto do configurado) */
export function parteSalario(t) {
  if (t.tipo !== 'entrada' || t.categoria !== categoriaSalario()) return null;
  const s = salarioCfg();
  if (!(Number(s.adiantamento) > 0)) return 'pagamento';
  const dia = Number(t.data.slice(8));
  return distanciaDia(dia, Number(s.diaAdiantamento)) < distanciaDia(dia, Number(s.diaPagamento)) ? 'adiantamento' : 'pagamento';
}
/**
 * Mês em que o lançamento conta. O adiantamento que cai perto do dia 20 é do salário do mês seguinte
 * (o de 18/12 entra em janeiro, junto com o pagamento do 5º dia útil de janeiro).
 */
export function mesDoLancamento(t) {
  if (t.mesRef) return t.mesRef;
  const mes = t.data.slice(0, 7);
  return parteSalario(t) === 'adiantamento' ? somarMes(mes, 1) : mes;
}

// ---------- transferências entre as contas do titular ----------
const PARTICULAS = new Set(['DA', 'DAS', 'DE', 'DO', 'DOS', 'E']);
/** A descrição cita o titular? (primeiro e último nome, como palavras) */
function citaTitular(descricao) {
  const nomes = normalizar(d.config.titular).split(/\s+/).filter(p => p.length > 1 && !PARTICULAS.has(p));
  if (nomes.length < 2) return false;
  const palavras = new Set(normalizar(descricao).split(/[^A-Z0-9]+/));
  return palavras.has(nomes[0]) && palavras.has(nomes[nomes.length - 1]);
}
export function salvarTitular(nome) {
  d.config.titular = (nome || '').trim().slice(0, 80);
  const n = aplicarAutomaticas();
  salvar();
  return n;
}

/**
 * Ordem (a primeira que bater vale): salário → transferência para você mesmo → pagamento de fatura →
 * combustível (Gasolina) → suas regras → aplicação (Reserva) → Outros.
 */
export function categorizar(descricao, tipo, conta = '') {
  if (ehSalario(descricao, tipo, conta)) return categoriaSalario();
  if (citaTitular(descricao)) return NAO_CONTAR;
  const desc = normalizar(descricao);
  if (ehPagamentoFatura({ tipo, conta, descricao })) return NAO_CONTAR;
  if (tipo === 'entrada' && ehCartao(conta) && /\bPAGAMENTO\b/.test(desc)) return NAO_CONTAR; // pagamento chegando na fatura
  if (tipo === 'saida' && COMBUSTIVEL.test(desc)) {
    const g = categoriaPorNome('saida', 'GASOLINA', 'COMBUSTIVEL');
    if (g) return g;
  }
  for (const r of d.regras) {
    if ((r.tipo === 'ambos' || r.tipo === tipo) && r.texto && desc.includes(normalizar(r.texto)) && ehDoBanco(conta, r.conta)) return r.categoria;
  }
  if (tipo === 'saida' && APLICACAO.test(desc)) {
    const res = d.categorias.saida.find(c => c.reserva)?.nome;
    if (res) return res;
  }
  return categoriaOutros(tipo);
}

/** Reaplica salário e titular em tudo que não foi classificado à mão; depois casa as transferências. */
function aplicarAutomaticas() {
  let n = 0;
  for (const t of d.transacoes) {
    if (t.categoriaManual) continue;
    const c = ehSalario(t.descricao, t.tipo, t.conta) ? categoriaSalario() : citaTitular(t.descricao) ? NAO_CONTAR : null;
    if (c && c !== t.categoria) { t.categoria = c; n++; }
  }
  return n + casarTransferencias();
}

const PALAVRAS_TRANSF = /\b(PIX|TRANSF\w*|TED|DOC|PAGAMENTO|PAGTO|PGTO)\b/;
export const somarDias = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const diasEntre = (a, b) => Math.abs(new Date(a) - new Date(b)) / 864e5;
/**
 * Casa saída num banco com entrada de mesmo valor em outra conta em até 2 dias (ex.: Itaú → Nubank)
 * e marca as duas como "Não contar". Só para lançamentos do banco, com cara de transferência e sem categoria à mão.
 */
export function casarTransferencias() {
  const limite = somarDias(hojeISO(), -150);
  const livres = d.transacoes.filter(t => t.origem === 'banco' && !t.categoriaManual && !t.transferencia && t.data >= limite
    && t.categoria !== categoriaSalario() && PALAVRAS_TRANSF.test(normalizar(t.descricao)));
  const entradas = livres.filter(t => t.tipo === 'entrada');
  const usadas = new Set();
  let n = 0;
  for (const s of livres.filter(t => t.tipo === 'saida')) {
    const e = entradas.find(x => !usadas.has(x.id) && Math.abs(x.valor - s.valor) < 0.005 && x.conta !== s.conta && diasEntre(x.data, s.data) <= 2);
    if (!e) continue;
    usadas.add(e.id);
    for (const t of [s, e]) { t.categoria = NAO_CONTAR; t.transferencia = true; }
    n += 2;
  }
  return n;
}

export function corDaCategoria(nome, tipo) {
  if (nome === NAO_CONTAR) return '#9aa5a0';
  if (!nome) return '#c98a00';
  const c = [...d.categorias.entrada, ...d.categorias.saida].find(x => x.nome === nome && (!tipo || d.categorias[tipo].includes(x)));
  return c?.cor || '#7b8794';
}

export function adicionarRegra({ texto, tipo, categoria, conta = '' }, reaplicar = true) {
  d.regras.unshift({ id: novoId('r'), texto: texto.trim(), tipo, categoria, ...(conta ? { conta } : {}) });
  if (reaplicar) reaplicarRegras(true, false);
  salvar();
}
export function removerRegra(id) { d.regras = d.regras.filter(r => r.id !== id); salvar(); }

/**
 * Várias regras de uma vez, uma por linha: "TEXTO -> Categoria" (também aceita "=>", "→" ou "=").
 * Entrada ou saída sai da categoria. Devolve { criadas, erros: [linhas que não deu] }.
 */
export function adicionarRegrasEmLote(texto) {
  const semTraco = s => normalizar(s).replace(/[\s\-–—]+/g, ' ');
  const achar = nome => {
    const n = semTraco(nome);
    if (n === semTraco(NAO_CONTAR)) return { tipo: 'ambos', categoria: NAO_CONTAR };
    for (const tipo of ['saida', 'entrada']) {
      const c = d.categorias[tipo].find(x => semTraco(x.nome) === n);
      if (c) return { tipo, categoria: c.nome };
    }
    return null;
  };
  const novas = [], erros = [];
  for (const linha of String(texto).split(/\r?\n/).map(l => l.trim()).filter(Boolean)) {
    const m = linha.match(/^(.+?)\s*(?:->|=>|→|=)\s*(.+)$/);
    const alvo = m && achar(m[2]);
    if (!m || !m[1].trim() || !alvo) { erros.push(linha); continue; }
    novas.push({ id: novoId('r'), texto: m[1].trim().slice(0, 80), ...alvo });
  }
  if (novas.length) {
    d.regras.unshift(...novas);
    reaplicarRegras(true, false);
    salvar();
  }
  return { criadas: novas.length, erros };
}

/**
 * Ajustes de uma vez ao abrir uma conta antiga: garante a categoria "Outros" e, na primeira vez,
 * reaplica as regras novas (combustível, aplicação, fatura) em tudo que não foi classificado à mão.
 */
export function migrar() {
  let mudou = false;
  if (!d.categorias.saida.some(c => /^OUTROS\b/.test(normalizar(c.nome)))) {
    d.categorias.saida.push({ nome: 'Outros', cor: COR_OUTROS, orcamento: 0 });
    mudou = true;
  }
  if ((d.config.migracao || 0) < 3) {
    d.config.migracao = 3;
    reaplicarRegras(false, false);
    mudou = true;
  } else if (reaplicarRegras(true, false)) mudou = true;
  if (mudou) salvar();
  return mudou;
}

/** Aplica as regras de novo. Por padrão só mexe no que está "A classificar" ou caiu em "Outros". */
export function reaplicarRegras(somenteSemCategoria = true, gravar = true) {
  let n = 0;
  for (const t of d.transacoes) {
    if (somenteSemCategoria && t.categoria && t.categoria !== categoriaOutros(t.tipo)) continue;
    if (t.categoriaManual || t.transferencia) continue;
    const c = categorizar(t.descricao, t.tipo, t.conta);
    if (c !== t.categoria) { t.categoria = c; n++; }
  }
  n += casarTransferencias();
  if (gravar) salvar();
  return n;
}

export function salvarCategoria(tipo, nomeOriginal, { nome, cor, orcamento, percentualSalario }) {
  const lista = d.categorias[tipo];
  nome = nome.trim();
  if (!nome) return;
  const existente = lista.find(c => c.nome === nomeOriginal);
  const campos = { nome, cor, orcamento: Number(orcamento) || 0 };
  if (percentualSalario != null) campos.percentualSalario = Math.max(0, Math.min(100, Number(percentualSalario) || 0));
  if (existente) {
    if (nome !== nomeOriginal) renomearCategoria(nomeOriginal, nome);
    Object.assign(existente, campos);
  } else {
    lista.push(campos);
  }
  salvar();
}

/** Próxima cor livre da paleta (ordem fixa); se acabar, cinza de "outros". */
export function proximaCor(tipo) {
  const usadas = new Set(d.categorias[tipo].map(c => c.cor));
  return PALETA.find(c => !usadas.has(c)) || COR_OUTROS;
}

/** Para contas antigas: acrescenta as categorias e regras sugeridas que faltam (não apaga nada). */
export function aplicarCategoriasSugeridas() {
  let n = 0;
  const nomes = new Set(d.categorias.saida.map(c => c.nome));
  for (const c of categoriasSaidaSugeridas()) {
    if (nomes.has(c.nome)) continue;
    if (d.categorias.saida.some(x => x.cor === c.cor)) c.cor = proximaCor('saida');
    const iOutros = d.categorias.saida.findIndex(x => x.nome === 'Outros gastos');
    if (iOutros >= 0) d.categorias.saida.splice(iOutros, 0, c); else d.categorias.saida.push(c);
    n++;
  }
  const textos = new Set(d.regras.map(r => normalizar(r.texto) + '|' + r.tipo));
  for (const r of regrasSugeridas()) {
    if (textos.has(normalizar(r.texto) + '|' + r.tipo)) continue;
    d.regras.push({ ...r, id: novoId('r') });
    n++;
  }
  if (n) { reaplicarRegras(true, false); salvar(); }
  return n;
}
function renomearCategoria(de, para) {
  d.transacoes.forEach(t => { if (t.categoria === de) t.categoria = para; });
  d.boletos.forEach(b => { if (b.categoria === de) b.categoria = para; });
  d.regras.forEach(r => { if (r.categoria === de) r.categoria = para; });
}
export function removerCategoria(tipo, nome) {
  d.categorias[tipo] = d.categorias[tipo].filter(c => c.nome !== nome);
  d.transacoes.forEach(t => { if (t.tipo === tipo && t.categoria === nome) t.categoria = A_CLASSIFICAR; });
  d.regras = d.regras.filter(r => r.categoria !== nome);
  salvar();
}

export function salvarConfig(parcial) { Object.assign(d.config, parcial); salvar(); }

// ---------- lançamentos ----------
export function salvarTransacao(t) {
  if (t.id) {
    const x = d.transacoes.find(y => y.id === t.id);
    if (x) Object.assign(x, t);
  } else {
    d.transacoes.push({ ...t, id: novoId('m-'), origem: 'manual', valor: centavos(t.valor) });
    tentarVincularBoleto(d.transacoes[d.transacoes.length - 1]);
  }
  salvar();
}

export function removerTransacao(id) {
  d.transacoes = d.transacoes.filter(t => t.id !== id);
  for (const b of d.boletos) {
    for (const [mes, p] of Object.entries(b.pagamentos || {})) if (p.transacaoId === id) delete b.pagamentos[mes];
  }
  salvar();
}

/** Recebe transações vindas do banco (Open Finance) e junta sem duplicar. */
/**
 * Recebe transações vindas do banco (Open Finance) e junta sem duplicar.
 * Compras pendentes do cartão entram marcadas; quando a confirmada chega (mesmo cartão, valor e descrição,
 * até 5 dias de diferença) ela toma o lugar da pendente. Com { contas, desde }, as pendentes dessas contas
 * que o banco não mandou mais nessa janela saem (foram canceladas ou confirmadas com outro id).
 */
export function importarTransacoes(lista, { contas = null, desde = null } = {}) {
  const existentes = new Map(d.transacoes.map(t => [t.id, t]));
  const recebidos = new Set(lista.map(n => 'of-' + n.idExterno));
  let novas = 0, vinculadas = 0;
  const confirmadas = [];
  for (const n of lista) {
    const id = 'of-' + n.idExterno;
    const ja = existentes.get(id);
    if (ja) {
      if (n.faturaId && !ja.faturaId) ja.faturaId = n.faturaId;
      if (ja.pendente && !n.pendente) delete ja.pendente;
      continue;
    }
    const t = {
      id, origem: 'banco',
      data: n.data, descricao: n.descricao, valor: centavos(Math.abs(n.valor)),
      tipo: n.tipo, conta: n.conta || 'Banco',
      categoria: categorizar(n.descricao, n.tipo, n.conta),
      ...(n.faturaId ? { faturaId: n.faturaId } : {}),
      ...(n.pendente ? { pendente: true } : {}),
    };
    if (!t.pendente) confirmadas.push(t);
    d.transacoes.push(t);
    existentes.set(id, t);
    novas++;
    if (tentarVincularBoleto(t)) vinculadas++;
  }
  // a confirmada substitui a pendente igual (guarda a categoria escolhida à mão)
  let substituidas = 0;
  for (const t of confirmadas) {
    const p = d.transacoes.find(x => x.pendente && x.id !== t.id && !recebidos.has(x.id) && x.conta === t.conta && x.tipo === t.tipo
      && Math.abs(x.valor - t.valor) < 0.005 && normalizar(x.descricao) === normalizar(t.descricao) && diasEntre(x.data, t.data) <= 5);
    if (!p) continue;
    if (p.categoriaManual) { t.categoria = p.categoria; t.categoriaManual = true; }
    d.transacoes = d.transacoes.filter(x => x !== p);
    substituidas++;
  }
  if (contas && desde) {
    const antes = d.transacoes.length;
    d.transacoes = d.transacoes.filter(x => !(x.pendente && contas.includes(x.conta) && x.data >= desde && !recebidos.has(x.id)));
    substituidas += antes - d.transacoes.length;
  }
  const transferencias = novas ? casarTransferencias() : 0;
  salvar();
  return { novas: Math.max(0, novas - substituidas), vinculadas, transferencias };
}

/** Se uma saída tem o mesmo valor de um boleto do mês ainda sem vínculo, considera o boleto pago por ela. */
function tentarVincularBoleto(t) {
  if (t.tipo !== 'saida' || t.categoria === NAO_CONTAR) return false;
  const mes = t.data.slice(0, 7);
  for (const item of boletosDoMes(mes)) {
    const p = item.pagamento;
    if (p?.transacaoId) continue;
    if (Math.abs(item.valor - t.valor) > 0.005) continue;
    const b = item.boleto;
    b.pagamentos = b.pagamentos || {};
    b.pagamentos[mes] = { data: t.data, valor: t.valor, transacaoId: t.id };
    if (!t.categoria) t.categoria = b.categoria;
    return true;
  }
  return false;
}

// ---------- conexões de banco (Open Finance) ----------
/** Inclui ou altera uma conexão. Guarda só o necessário (o identificador da Pluggy vai cifrado como o resto). */
export function salvarConexao(c) {
  d.conexoes = d.conexoes || [];
  const x = c.id && d.conexoes.find(y => y.id === c.id);
  if (c.id && !x) return null; // foi removida enquanto buscava
  if (x) Object.assign(x, c);
  else d.conexoes.push({ ...c, id: novoId('cx-'), criadaEm: new Date().toISOString() });
  salvar();
  return x || d.conexoes[d.conexoes.length - 1];
}
/** Remove a conexão. Os lançamentos que já vieram do banco ficam. */
export function removerConexao(id) { d.conexoes = (d.conexoes || []).filter(c => c.id !== id); salvar(); }
export const conexoes = () => d.conexoes || [];

// ---------- boletos (contas fora da fatura) ----------
export function salvarBoleto(b) {
  const limpo = { ...b, valor: centavos(Number(b.valor)), dia: Math.min(31, Math.max(1, Number(b.dia) || 1)), parcelas: Number(b.parcelas) || 1 };
  if (b.id) Object.assign(d.boletos.find(x => x.id === b.id), limpo);
  else d.boletos.push({ ...limpo, id: novoId('b-'), pagamentos: {} });
  salvar();
}
export function removerBoleto(id) { d.boletos = d.boletos.filter(b => b.id !== id); salvar(); }

export function pagarBoleto(id, mes, valor) {
  const b = d.boletos.find(x => x.id === id);
  b.pagamentos = b.pagamentos || {};
  b.pagamentos[mes] = { data: hojeISO() < `${mes}-01` ? `${mes}-01` : (hojeISO().startsWith(mes) ? hojeISO() : `${mes}-${pad(Math.min(b.dia, diasNoMes(mes)))}`), valor: centavos(Number(valor ?? b.valor)), transacaoId: null };
  salvar();
}
export function desfazerPagamento(id, mes) {
  const b = d.boletos.find(x => x.id === id);
  if (b?.pagamentos) delete b.pagamentos[mes];
  salvar();
}

export function boletosDoMes(mes) {
  const hoje = hojeISO();
  const out = [];
  for (const b of d.boletos) {
    const k = difMeses(b.inicio, mes);
    let parcela = null;
    if (k < 0) continue;
    if (b.repeticao === 'unico' && k !== 0) continue;
    if (b.repeticao === 'parcelado') {
      if (k >= b.parcelas) continue;
      parcela = `${k + 1}/${b.parcelas}`;
    }
    const vencimento = `${mes}-${pad(Math.min(b.dia, diasNoMes(mes)))}`;
    const pagamento = b.pagamentos?.[mes] || null;
    const status = pagamento ? 'pago' : (vencimento < hoje ? 'vencido' : 'pendente');
    out.push({ boleto: b, mes, parcela, vencimento, pagamento, status, valor: pagamento ? pagamento.valor : b.valor });
  }
  return out.sort((a, b) => a.vencimento.localeCompare(b.vencimento));
}

// ---------- cartão fora dos resumos ----------
/** Cartão que não é seu (ex.: de outra pessoa): aparece em Faturas, mas não soma em nenhum resumo. */
export const cartaoForaDosResumos = conta => !!d.config.cartoes?.[conta]?.foraDosResumos;
export function marcarCartaoFora(conta, fora) {
  const cfg = d.config.cartoes?.[conta] || {};
  d.config.cartoes = { ...(d.config.cartoes || {}), [conta]: { ...cfg, foraDosResumos: !!fora } };
  salvar();
}
const cartoesFora = () => Object.keys(d.config.cartoes || {}).filter(cartaoForaDosResumos);
/** Compra desse cartão, ou pagamento da fatura dele (que também não sai do seu dinheiro). */
export function foraDosResumos(t) {
  if (ehCartao(t.conta)) return cartaoForaDosResumos(t.conta);
  if (!ehPagamentoFatura(t)) return false;
  const fora = cartoesFora();
  if (!fora.length) return false;
  const desc = normalizar(t.descricao);
  const bancoFora = fora.map(c => normalizar(bancoDaConta(c)));
  if (bancoFora.some(b => b && desc.includes(b))) return true;
  // a descrição cita o banco de outro cartão (que conta): não é este
  if (cartoes().some(c => !cartaoForaDosResumos(c) && desc.includes(normalizar(bancoDaConta(c))))) return false;
  return bancoFora.includes(normalizar(bancoDaConta(t.conta)));
}

/** Pagamento de boleto: boleto cadastrado (pago à mão ou achado no extrato) ou "boleto/título/convênio" no extrato. */
const BOLETO = /\b(BOLETOS?|TITULOS?|CONVENIOS?|COBRANCA)\b|\bPAG(AMENTO|TO|T)?\.? (DE )?CONTAS?\b/;
export function ehPagamentoBoleto(t) {
  if (t.tipo !== 'saida' || ehCartao(t.conta)) return false;
  if (t.origem === 'boleto') return true;
  if (d.boletos.some(b => Object.values(b.pagamentos || {}).some(p => p.transacaoId === t.id))) return true;
  return !ehPagamentoFatura(t) && BOLETO.test(normalizar(t.descricao));
}

/** Boletos pagos (cadastrados e os que vieram do banco) dos últimos `meses` meses, do mais novo ao mais antigo. */
export function boletosPagos(mesFim, meses = 3) {
  return Array.from({ length: meses }, (_, i) => somarMes(mesFim, -i)).map(mes => {
    const itens = lancamentos(mes, 'saida').filter(t => ehPagamentoBoleto(t) && t.categoria !== NAO_CONTAR && !t.foraResumo);
    return { mes, itens, total: centavos(soma(itens, t => t.valor)) };
  });
}

// ---------- visão do mês ----------
export function lancamentos(mes, tipo) {
  const anterior = somarMes(mes, -1);
  const lista = d.transacoes.filter(t => {
    if (t.tipo !== tipo) return false;
    const m = t.data.slice(0, 7);
    return (m === mes || m === anterior || t.mesRef) && mesDoLancamento(t) === mes;
  }).map(t => ({ ...t, foraResumo: foraDosResumos(t) }));
  if (tipo === 'saida') {
    for (const item of boletosDoMes(mes)) {
      if (item.pagamento && !item.pagamento.transacaoId) {
        lista.push({
          id: 'boleto:' + item.boleto.id, virtual: true, boletoId: item.boleto.id,
          data: item.pagamento.data, descricao: item.boleto.descricao + (item.parcela ? ` (${item.parcela})` : ''),
          valor: item.pagamento.valor, tipo: 'saida', categoria: item.boleto.categoria, conta: 'Boleto', origem: 'boleto',
        });
      }
    }
  }
  return lista.sort((a, b) => b.data.localeCompare(a.data) || b.valor - a.valor);
}

/**
 * Totais do mês, do jeito do Início:
 * - Entradas: salário e o que você recebe de terceiros (sem "Não contar").
 * - Saídas: compras dos cartões + boletos + Pix/transferências para terceiros. Fora: pagamento de fatura
 *   (já está nas compras), aplicações (vão para "Guardado") e cartões marcados "fora dos resumos".
 */
export function totaisDoMes(mes, entradasLista = lancamentos(mes, 'entrada'), saidasLista = lancamentos(mes, 'saida')) {
  const contam = l => l.filter(t => t.categoria !== NAO_CONTAR && !t.foraResumo);
  const nomeReserva = d.categorias.saida.find(c => c.reserva)?.nome;
  const saidasL = contam(saidasLista).filter(t => !nomeReserva || t.categoria !== nomeReserva);
  const listas = {
    entradas: contam(entradasLista),
    saidas: saidasL,
    cartoes: saidasL.filter(t => ehCartao(t.conta)),
    boletos: saidasL.filter(t => !ehCartao(t.conta) && ehPagamentoBoleto(t)),
    transferencias: saidasL.filter(t => !ehCartao(t.conta) && !ehPagamentoBoleto(t)),
    guardado: nomeReserva ? contam(saidasLista).filter(t => t.categoria === nomeReserva) : [],
  };
  const total = k => centavos(soma(listas[k], t => t.valor));
  const entradas = total('entradas'), saidas = total('saidas'), guardado = total('guardado');
  return {
    entradas, saidas, guardado, saldo: centavos(entradas - saidas),
    partes: { cartoes: total('cartoes'), boletos: total('boletos'), transferencias: total('transferencias') },
    listas,
  };
}

export function resumo(mes) {
  const entradasLista = lancamentos(mes, 'entrada');
  const saidasLista = lancamentos(mes, 'saida');
  const contam = l => l.filter(t => t.categoria !== NAO_CONTAR && !t.foraResumo);
  const tot = totaisDoMes(mes, entradasLista, saidasLista);
  const { entradas, saidas, guardado } = tot;
  const bol = boletosDoMes(mes);
  const pendentes = bol.filter(b => !b.pagamento);
  const aPagar = soma(pendentes, b => b.valor);

  const salarioRecebido = soma(entradasLista.filter(t => t.categoria === 'Salário'), t => t.valor);
  const salarioPrevisto = salarioEsperado();
  const salarioAReceber = Math.max(0, salarioPrevisto - salarioRecebido);

  const porCat = (tipo, lista) => {
    const cats = d.categorias[tipo].map(c => ({ ...c, orcamento: Number(c.orcamento) || 0, gasto: 0, previsto: 0 }));
    const semCat = { nome: A_CLASSIFICAR, cor: corDaCategoria('', tipo), gasto: 0, previsto: 0, orcamento: 0 };
    for (const t of contam(lista)) {
      const c = cats.find(x => x.nome === t.categoria) || semCat;
      c.gasto += t.valor;
    }
    if (tipo === 'saida') for (const p of pendentes) {
      const c = cats.find(x => x.nome === p.boleto.categoria) || semCat;
      c.previsto += p.valor;
    }
    return semCat.gasto || semCat.previsto ? [...cats, semCat] : cats;
  };
  const brutoSaida = porCat('saida', saidasLista);

  // Reserva de emergência: o que dá para guardar = salário − tudo o que as outras categorias levam no mês
  // (gasto real + boletos a pagar). "Guardado" são as aplicações do mês.
  let reserva = null;
  const catReserva = brutoSaida.find(c => c.reserva);
  if (catReserva) {
    const base = salarioPrevisto || salarioRecebido;
    const outras = centavos(soma(brutoSaida.filter(c => !c.reserva), c => c.gasto + c.previsto));
    const sobra = centavos(base - outras);
    const ideal = Math.max(0, sobra);
    const guardadoR = centavos(catReserva.gasto + catReserva.previsto);
    catReserva.orcamento = ideal;
    reserva = { nome: catReserva.nome, cor: catReserva.cor, base, outras, sobra, ideal, guardado: guardadoR, falta: Math.max(0, centavos(ideal - guardadoR)), pct: ideal > 0 ? guardadoR / ideal : null };
  }
  // o que já foi guardado não está mais disponível; o que "falta guardar" não trava o gasto
  const disponivel = entradas + salarioAReceber - saidas - guardado - aPagar;

  const fechar = lista => lista.map(c => {
    const total = c.gasto + c.previsto;
    const pct = c.orcamento > 0 ? total / c.orcamento : null;
    const status = pct == null ? null
      : c.reserva ? (pct >= 1 ? 'verde' : 'amarelo')
      : pct > 1 ? 'vermelho' : pct >= 0.8 ? 'amarelo' : 'verde';
    return { ...c, total, pct, status, restante: c.orcamento > 0 ? c.orcamento - total : null };
  });

  const hoje = hojeISO();
  const ehAtual = hoje.startsWith(mes);
  const dias = diasNoMes(mes);
  const diaHoje = Number(hoje.slice(8));
  const diasRestantes = ehAtual ? dias - diaHoje + 1 : null;
  // Quanto do mês já passou (0 a 1): marca o "ritmo" nas barras dos custos.
  const progressoMes = ehAtual ? diaHoje / dias : (mes < hoje.slice(0, 7) ? 1 : 0);

  return {
    mes, entradas, saidas, guardado, partes: tot.partes, listas: tot.listas, aPagar, salarioAReceber, reserva, disponivel,
    saldo: tot.saldo,
    dias, diaHoje: ehAtual ? diaHoje : null, progressoMes,
    diasRestantes,
    porDia: diasRestantes ? disponivel / diasRestantes : null,
    categoriasSaida: fechar(brutoSaida),
    categoriasEntrada: fechar(porCat('entrada', entradasLista)),
    boletos: bol,
    aClassificar: [...entradasLista, ...saidasLista].filter(t => !t.categoria && !t.foraResumo).length,
  };
}

/**
 * Salário do mês: o que devia cair (adiantamento + líquido) x o que caiu.
 * Cada entrada de salário é chamada de adiantamento ou pagamento pelo dia mais próximo do configurado.
 */
export function salarioDoMes(mes) {
  const s = salarioCfg();
  const cat = categoriaSalario();
  const itens = lancamentos(mes, 'entrada').filter(t => t.categoria === cat).sort((a, b) => a.data.localeCompare(b.data));
  const comParte = itens.map(t => ({ ...t, parte: parteSalario(t) }));
  const recebidoAdiant = soma(comParte.filter(t => t.parte === 'adiantamento'), t => t.valor);
  const recebidoPag = soma(comParte.filter(t => t.parte === 'pagamento'), t => t.valor);
  const esperadoAdiant = Number(s.adiantamento) || 0;
  const esperadoPag = Number(s.liquido) || (esperadoAdiant ? 0 : Number(s.valor) || 0);
  const hoje = hojeISO();
  // data prevista: o adiantamento do salário de janeiro cai em dezembro
  const previsto = (m, dia) => `${m}-${pad(Math.min(dia, diasNoMes(m)))}`;
  const passou = quando => somarDias(quando, 2) < hoje;
  const parte = (esperado, recebido, dia, quando) => ({
    esperado, recebido, dia, quando,
    diferenca: centavos(recebido - esperado),
    situacao: !esperado && !recebido ? 'sem' : recebido > 0 ? (Math.abs(recebido - esperado) < 0.005 ? 'certo' : recebido > esperado ? 'extra' : 'faltando') : passou(quando) ? 'nao-caiu' : 'a-receber',
  });
  const total = centavos(recebidoAdiant + recebidoPag);
  const esperado = centavos(esperadoAdiant + esperadoPag);
  return {
    mes, cfg: s, itens: comParte,
    adiantamento: parte(esperadoAdiant, recebidoAdiant, Number(s.diaAdiantamento), previsto(somarMes(mes, -1), Number(s.diaAdiantamento))),
    pagamento: parte(esperadoPag, recebidoPag, Number(s.diaPagamento), previsto(mes, Number(s.diaPagamento))),
    esperado, recebido: total, diferenca: centavos(total - esperado),
    descontos: s.valor && esperado ? centavos(s.valor - esperado) : 0,
  };
}

// ---------- faturas de cartão ----------
/** O que o banco informou do cartão na última busca (limite, fechamento, vencimento, faturas). */
export const infoCartao = conta => conexoes().flatMap(c => c.contas || []).find(x => x.cartao && x.nome === conta) || null;

/**
 * Períodos de fatura que você informou, do mais antigo ao mais novo: { inicio, fim (fechamento), vencimento }.
 * Só a primeira precisa do início; as seguintes começam no dia seguinte ao fechamento anterior.
 */
export function periodosFatura(conta) {
  const l = [...(d.config.cartoes?.[conta]?.periodos || [])].sort((a, b) => a.fim.localeCompare(b.fim));
  return l.map((p, i) => ({ ...p, inicio: p.inicio || (i ? somarDias(l[i - 1].fim, 1) : p.fim) }));
}
/** Inclui ou troca (substituir = fechamento antigo) um período. Devolve o erro em texto, ou null se deu certo. */
export function salvarPeriodoFatura(conta, { inicio = '', fim = '', vencimento = '' }, substituir = null) {
  const outros = (d.config.cartoes?.[conta]?.periodos || []).filter(p => p.fim !== substituir);
  if (!fim) return 'Informe a data de fechamento.';
  if (outros.some(p => p.fim === fim)) return 'Já existe uma fatura com esse fechamento.';
  const anterior = outros.filter(p => p.fim < fim).sort((a, b) => a.fim.localeCompare(b.fim)).at(-1);
  const automatico = anterior ? somarDias(anterior.fim, 1) : '';
  const ini = inicio || automatico;
  if (!ini) return 'Informe o início da primeira fatura.';
  if (ini > fim) return 'O início precisa ser antes do fechamento.';
  if (vencimento && vencimento <= fim) return 'O vencimento vem depois do fechamento.';
  const novo = { fim, ...(ini !== automatico ? { inicio: ini } : {}), ...(vencimento ? { vencimento } : {}) };
  const cfg = d.config.cartoes?.[conta] || {};
  d.config.cartoes = { ...(d.config.cartoes || {}), [conta]: { ...cfg, periodos: [...outros, novo].sort((a, b) => a.fim.localeCompare(b.fim)) } };
  salvar();
  return null;
}
export function removerPeriodoFatura(conta, fim) {
  const l = [...(d.config.cartoes?.[conta]?.periodos || [])].sort((a, b) => a.fim.localeCompare(b.fim));
  const i = l.findIndex(p => p.fim === fim);
  if (i < 0) return;
  // a seguinte continua começando onde começava (no dia seguinte ao fechamento que saiu)
  if (l[i + 1] && !l[i + 1].inicio) l[i + 1] = { ...l[i + 1], inicio: somarDias(l[i].fim, 1) };
  l.splice(i, 1);
  d.config.cartoes = { ...d.config.cartoes, [conta]: { ...d.config.cartoes[conta], periodos: l } };
  salvar();
}

const diaDe = iso => Number(iso.slice(8, 10));
const dataNoMes = (mes, dia) => `${mes}-${pad(Math.min(dia, diasNoMes(mes)))}`;
const mesSeguinteMesmoDia = iso => dataNoMes(somarMes(iso.slice(0, 7), 1), diaDe(iso));
/** Dias entre o fechamento e o vencimento do cartão (sem a informação do banco, 7). */
const cicloDoCartao = info => (info?.fechamento && info?.vencimento ? Math.round(diasEntre(info.vencimento, info.fechamento)) : 7);
/** Aproxima uma data de fechamento do dia de fechamento do cartão (o banco às vezes fecha um dia antes ou depois). */
function ajustarFechamento(iso, info) {
  const dia = info?.fechamento ? diaDe(info.fechamento) : 0;
  if (!dia) return iso;
  const m = iso.slice(0, 7);
  const opcoes = [somarMes(m, -1), m, somarMes(m, 1)].map(x => dataNoMes(x, dia));
  const perto = opcoes.find(o => diasEntre(o, iso) <= 6);
  return perto || iso;
}

/**
 * Data de fechamento da fatura em que o lançamento do cartão cai. Ordem: o período que você informou →
 * a fatura que o banco informou → o dia de fechamento do banco → o último dia do mês da compra.
 */
export function fechamentoDaFatura(t, info = infoCartao(t.conta), periodos = periodosFatura(t.conta)) {
  if (periodos.length) {
    const p = periodos.find(x => x.inicio <= t.data && t.data <= x.fim);
    if (p) return p.fim;
    const ultimo = periodos[periodos.length - 1];
    if (t.data > ultimo.fim) return mesSeguinteMesmoDia(ultimo.fim); // fatura aberta, fechamento ainda a informar
  }
  const f = t.faturaId && info?.faturas?.find(x => x.id === t.faturaId);
  if (f?.vencimento) return ajustarFechamento(somarDias(f.vencimento, -cicloDoCartao(info)), info);
  const mes = t.data.slice(0, 7);
  const dia = info?.fechamento ? diaDe(info.fechamento) : 0;
  if (!dia) return dataNoMes(mes, 31);
  return dataNoMes(diaDe(t.data) < dia ? mes : somarMes(mes, 1), dia);
}
/** "Fatura de novembro" é a que fecha no começo de dezembro (fechamento até o dia 15 = mês anterior). */
export const mesDaFatura = fechamento => (diaDe(fechamento) <= 15 ? somarMes(fechamento.slice(0, 7), -1) : fechamento.slice(0, 7));

/** Todas as faturas de um cartão, da mais nova para a mais antiga, item a item. */
export function faturasDoCartao(conta) {
  const info = infoCartao(conta);
  const periodos = periodosFatura(conta);
  const sinal = t => (t.tipo === 'saida' ? t.valor : -t.valor);
  const g = new Map();
  const pegar = chave => {
    if (!g.has(chave)) g.set(chave, { conta, banco: bancoDaConta(conta), info, chave, fechamento: chave, mes: mesDaFatura(chave), itens: [], totalBanco: null, vencimento: null, aberta: false, inicio: null, manual: false, estimada: false });
    return g.get(chave);
  };
  for (const t of d.transacoes) if (t.conta === conta) pegar(fechamentoDaFatura(t, info, periodos)).itens.push(t);
  for (const f of info?.faturas || []) {
    const x = pegar(ajustarFechamento(somarDias(f.vencimento, -cicloDoCartao(info)), info));
    x.totalBanco = f.total; x.vencimento = f.vencimento;
  }
  if (info?.fechamento && !periodos.length) {
    const x = pegar(info.fechamento);
    x.aberta = true;
    x.vencimento = x.vencimento || info.vencimento;
    if (typeof info.saldo === 'number' && x.totalBanco == null) x.totalBanco = info.saldo;
  }
  for (const p of periodos) {
    const x = pegar(p.fim);
    Object.assign(x, { manual: true, inicio: p.inicio, vencimento: p.vencimento || x.vencimento });
  }
  if (periodos.length) {
    const ultimo = periodos[periodos.length - 1];
    const aberta = g.get(mesSeguinteMesmoDia(ultimo.fim));
    if (aberta && !aberta.manual) Object.assign(aberta, { estimada: true, inicio: somarDias(ultimo.fim, 1) });
  }
  const hoje = hojeISO();
  const lista = [...g.values()].sort((a, b) => b.chave.localeCompare(a.chave));
  lista.forEach((x, i) => {
    x.itens.sort((a, b) => b.data.localeCompare(a.data) || b.valor - a.valor);
    if (!x.vencimento && info?.fechamento && !x.estimada) x.vencimento = somarDias(x.fechamento, cicloDoCartao(info));
    if (!x.inicio) x.inicio = lista[i + 1] ? somarDias(lista[i + 1].fechamento, 1) : x.itens.at(-1)?.data || null;
    if (!x.aberta) x.aberta = x.estimada || x.fechamento >= hoje;
    // o pagamento da fatura que chega no cartão não é compra nem estorno: fica fora do total (mostrado à parte)
    const pagamento = t => t.tipo === 'entrada' && /\bPAGAMENTO\b/.test(normalizar(t.descricao));
    x.total = centavos(soma(x.itens.filter(t => t.categoria !== NAO_CONTAR && !pagamento(t)), sinal));
    x.pago = centavos(soma(x.itens.filter(pagamento), t => t.valor));
    x.foraDosResumos = cartaoForaDosResumos(conta);
    x.pendentes = x.itens.filter(t => t.pendente).length;
    x.totalPendentes = centavos(soma(x.itens.filter(t => t.pendente && t.categoria !== NAO_CONTAR), sinal));
  });
  return lista;
}

/** Contas de cartão conhecidas (dos lançamentos e dos bancos conectados). */
export function cartoes() {
  const nomes = new Set(d.transacoes.filter(t => ehCartao(t.conta)).map(t => t.conta));
  conexoes().forEach(c => (c.contas || []).forEach(k => { if (k.cartao) nomes.add(k.nome); }));
  return [...nomes].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/** As faturas "do mês" (a de novembro fecha no começo de dezembro), uma por cartão. */
export function faturasDoMes(mes) {
  return cartoes().flatMap(c => faturasDoCartao(c).filter(f => f.mes === mes))
    .filter(f => f.itens.length || f.totalBanco != null);
}

// ---------- backup ----------
export const exportarBackup = () => JSON.stringify(d, null, 2);
export function importarBackup(texto) {
  const obj = JSON.parse(texto);
  if (!obj || !Array.isArray(obj.transacoes) || !obj.categorias) throw new Error('Arquivo não parece um backup do Valora.');
  const { openFinance, ...resto } = obj; // campo antigo do Meu Caixa
  d = { ...padrao(), ...resto };
  salvar();
}
export function apagarTudo() { d = padrao(); salvar(); }

export function csvDoMes(mes) {
  const linhas = [['Data', 'Tipo', 'Categoria', 'Descrição', 'Conta', 'Valor']];
  for (const tipo of ['entrada', 'saida']) {
    for (const t of lancamentos(mes, tipo)) {
      linhas.push([t.data, tipo === 'entrada' ? 'Entrada' : 'Saída', t.categoria || 'A classificar', t.descricao, t.conta || '', (tipo === 'saida' ? -t.valor : t.valor).toFixed(2).replace('.', ',')]);
    }
  }
  for (const b of boletosDoMes(mes).filter(x => !x.pagamento)) {
    linhas.push([b.vencimento, 'Boleto a pagar', b.boleto.categoria, b.boleto.descricao, 'Boleto', (-b.valor).toFixed(2).replace('.', ',')]);
  }
  return '﻿' + linhas.map(l => l.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');
}

// ---------- séries e relatórios ----------
/** Entradas, saídas e saldo dos últimos n meses até mesFim (para os gráficos). */
export function serieMeses(mesFim, n = 12) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const mes = somarMes(mesFim, -i);
    const { entradas, saidas, saldo } = totaisDoMes(mes);
    out.push({ mes, entradas, saidas, saldo });
  }
  return out;
}

/** Contas/bancos que aparecem nos lançamentos (para filtros e "fatura por conta"). */
export function contasDisponiveis() {
  const s = new Set(d.transacoes.map(t => t.conta || 'Sem conta'));
  if (d.boletos.some(b => Object.keys(b.pagamentos || {}).length)) s.add('Boleto');
  return [...s].sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

/** Mês em que algo foi lançado pela primeira vez (início padrão dos relatórios). */
export function primeiroMes() {
  const datas = [...d.transacoes.map(t => t.data.slice(0, 7)), ...d.boletos.flatMap(b => Object.keys(b.pagamentos || {}))].filter(Boolean).sort();
  return datas[0] || mesAtual();
}

/**
 * Planilha personalizada. de/ate: 'AAAA-MM-DD'. contas: lista (vazia = todas). tipo: todos|entrada|saida.
 * agrupar: detalhado | categoria | mes | conta (fatura por conta e mês).
 * Devolve { colunas, linhas (valores prontos p/ exibir/CSV), numericas (índices das colunas de valor), total }.
 */
/** Bancos que aparecem nos lançamentos (conta, poupança e cartão juntos). */
export const bancosDisponiveis = () => [...new Set(contasDisponiveis().map(bancoDaConta))].sort((a, b) => a.localeCompare(b, 'pt-BR'));

export function relatorio({ de, ate, bancos = [], tipo = 'todos', agrupar = 'detalhado', incluirNaoContar = false, fatura = '' }) {
  const tipos = tipo === 'todos' ? ['entrada', 'saida'] : [tipo];
  const itens = [];
  // fatura escolhida ("Cartão X|AAAA-MM-DD do fechamento"): só as compras dela, sem olhar o período
  const [faturaConta, faturaChave] = fatura ? fatura.split('|') : [];
  const fat = fatura ? faturasDoCartao(faturaConta).find(f => f.chave === faturaChave) || null : null;
  if (fat) {
    for (const t of fat.itens) {
      if (!tipos.includes(t.tipo) || (!incluirNaoContar && t.categoria === NAO_CONTAR)) continue;
      itens.push({ ...t, banco: bancoDaConta(t.conta) });
    }
  }
  // o mês do lançamento pode ser o seguinte ao da data (adiantamento); o filtro aqui é pela data
  if (!fat) for (let mes = somarMes(de.slice(0, 7), -1); mes <= somarMes(ate.slice(0, 7), 1); mes = somarMes(mes, 1)) {
    for (const tp of tipos) {
      for (const t of lancamentos(mes, tp)) {
        if (t.data < de || t.data > ate) continue;
        if (!incluirNaoContar && t.categoria === NAO_CONTAR) continue;
        const conta = t.conta || 'Sem conta';
        const banco = bancoDaConta(conta);
        if (bancos.length && !bancos.includes(banco)) continue;
        itens.push({ ...t, conta, banco });
      }
    }
  }
  const sinal = t => (t.tipo === 'saida' ? -t.valor : t.valor);
  const total = centavos(soma(itens, sinal));
  const porBanco = (a, b) => a.banco.localeCompare(b.banco, 'pt-BR');

  if (agrupar === 'categoria') {
    const g = new Map();
    for (const t of itens) {
      const k = t.tipo + '|' + (t.categoria || 'A classificar');
      const x = g.get(k) || { tipo: t.tipo, categoria: t.categoria || 'A classificar', qtde: 0, valor: 0 };
      x.qtde++; x.valor += t.valor; g.set(k, x);
    }
    const linhas = [...g.values()].sort((a, b) => a.tipo.localeCompare(b.tipo) || b.valor - a.valor)
      .map(x => [x.tipo === 'entrada' ? 'Entrada' : 'Saída', x.categoria, x.qtde, centavos(x.tipo === 'saida' ? -x.valor : x.valor)]);
    return { colunas: ['Tipo', 'Categoria', 'Lançamentos', 'Total'], linhas, numericas: [3], total };
  }
  if (agrupar === 'mes' || agrupar === 'conta') {
    const porConta = agrupar === 'conta';
    const g = new Map();
    for (const t of itens) {
      const mes = t.data.slice(0, 7);
      const k = porConta ? t.conta + '|' + mes : mes;
      const x = g.get(k) || { banco: t.banco, conta: t.conta, mes, entradas: 0, saidas: 0, qtde: 0 };
      if (t.tipo === 'entrada') x.entradas += t.valor; else x.saidas += t.valor;
      x.qtde++; g.set(k, x);
    }
    const lista = [...g.values()].sort((a, b) => (porConta ? porBanco(a, b) || a.conta.localeCompare(b.conta, 'pt-BR') : 0) || a.mes.localeCompare(b.mes));
    const linhas = lista.map(x => [
      ...(porConta ? [x.banco, x.conta] : []), x.mes, x.qtde, centavos(x.entradas), centavos(-x.saidas), centavos(x.entradas - x.saidas),
    ]);
    const c = porConta ? 2 : 0;
    return { colunas: [...(porConta ? ['Banco', 'Conta'] : []), 'Mês', 'Lançamentos', 'Entradas', 'Saídas', 'Saldo'], linhas, numericas: [c + 2, c + 3, c + 4], total };
  }
  // um lançamento por linha, separado por banco, com o subtotal de cada banco
  const ordenados = itens.sort((a, b) => porBanco(a, b) || a.data.localeCompare(b.data));
  const linhas = [], destaques = [];
  const variosBancos = new Set(ordenados.map(t => t.banco)).size > 1;
  ordenados.forEach((t, i) => {
    linhas.push([t.banco, t.data, t.tipo === 'entrada' ? 'Entrada' : 'Saída', t.categoria || 'A classificar', t.descricao, t.conta, centavos(sinal(t))]);
    const fim = i === ordenados.length - 1 || ordenados[i + 1].banco !== t.banco;
    if (fim && variosBancos) {
      destaques.push(linhas.length);
      linhas.push([t.banco, '', '', '', `Subtotal ${t.banco}`, '', centavos(soma(ordenados.filter(x => x.banco === t.banco), sinal))]);
    }
  });
  return { colunas: ['Banco', 'Data', 'Tipo', 'Categoria', 'Descrição', 'Conta', 'Valor'], linhas, numericas: [6], total, destaques, lancamentos: ordenados.length, fatura: fat };
}

/** Valor no formato do Excel brasileiro: -R$ 1.234,56 */
export const moedaPlanilha = v => (v < 0 ? '-' : '') + 'R$ ' + Math.abs(v).toFixed(2).replace(/\B(?=(\d{3})+\.)/g, '#').replace('.', ',').replace(/#/g, '.');
const dataPlanilha = v => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v.split('-').reverse().join('/') : v);

/**
 * CSV para Excel/Planilhas (separador ";", BOM para acentos). Valores em R$, datas dd/mm/aaaa.
 * lado: pares [rótulo, valor] mostrados à direita da tabela, a partir da 1ª linha de dados (ex.: VALOR TOTAL).
 */
export function paraCSV({ colunas, linhas, numericas = [], lado = [] }) {
  const cel = (v, i) => {
    const txt = typeof v === 'number' && numericas.includes(i) ? moedaPlanilha(v) : dataPlanilha(String(v ?? ''));
    return `"${txt.replace(/"/g, '""')}"`;
  };
  const fmtLado = par => (typeof par[1] === 'number' ? moedaPlanilha(par[1]) : String(par[1]));
  const linhasTxt = [colunas, ...linhas].map((l, li) => {
    const base = l.map((v, i) => (li === 0 ? `"${String(v).replace(/"/g, '""')}"` : cel(v, i)));
    if (lado.length) {
      const par = li > 0 ? lado[li - 1] : null;
      base.push('""', par ? `"${String(par[0]).replace(/"/g, '""')}"` : '""', par ? `"${fmtLado(par).replace(/"/g, '""')}"` : '""');
    }
    return base.join(';');
  });
  // se houver mais pares do que linhas, continuam embaixo
  for (let k = linhas.length; k < lado.length; k++) {
    linhasTxt.push([...colunas.map(() => '""'), '""', `"${String(lado[k][0])}"`, `"${fmtLado(lado[k])}"`].join(';'));
  }
  return '﻿' + linhasTxt.join('\r\n');
}

// ---------- dados de exemplo ----------
const BOLETOS_EXEMPLO = ['b-aluguel', 'b-internet', 'b-curso', 'b-ipva'];
const ORCAMENTOS_EXEMPLO = { Casa: 1750, Moto: 600, Mercado: 1100, Boletos: 900, 'Diversão': 500, 'Saúde': 200, 'Outros gastos': 300 };
const ehExemplo = t => t.id.startsWith('of-ex-');

export const temExemplo = () => d.transacoes.some(ehExemplo) || d.boletos.some(b => BOLETOS_EXEMPLO.includes(b.id));

/** Tira só o que veio de "Dados de exemplo". Lançamentos reais, bancos conectados, categorias e regras ficam. */
export function removerExemplo() {
  const antes = d.transacoes.length;
  d.transacoes = d.transacoes.filter(t => !ehExemplo(t));
  const boletos = d.boletos.length;
  d.boletos = d.boletos.filter(b => !BOLETOS_EXEMPLO.includes(b.id));
  if (d.config.nome === 'Visitante') {
    d.config.nome = '';
    if (d.config.salarioPrevisto === 5200) { d.config.salarioPrevisto = 0; d.config.salario = salarioPadrao(); }
    d.categorias.saida.forEach(c => { if (ORCAMENTOS_EXEMPLO[c.nome] === c.orcamento) c.orcamento = 0; });
  }
  salvar();
  return { lancamentos: antes - d.transacoes.length, boletos: boletos - d.boletos.length };
}

export function carregarExemplo() {
  d = padrao();
  d.config = { ...d.config, salarioPrevisto: 5200, nome: 'Visitante', salario: { ...salarioPadrao(), valor: 5200, liquido: 5200, texto: 'SALARIO EMPRESA', conta: 'Itaú' } };
  d.categorias.saida.forEach(c => { if (ORCAMENTOS_EXEMPLO[c.nome]) c.orcamento = ORCAMENTOS_EXEMPLO[c.nome]; });

  const atual = mesAtual();
  const diaHoje = Number(hojeISO().slice(8));
  // [dia, descrição, valor, tipo, conta, varia?]
  const base = [
    [1, 'RENDIMENTO POUPANCA', 32.4, 'entrada', 'Nubank', true],
    [1, 'IFOOD *RESTAURANTE', 89.9, 'saida', 'Cartão Nubank', true],
    [2, 'AUTO POSTO SAO JOSE', 250, 'saida', 'Cartão Nubank', true],
    [3, 'SUPERMERCADO BOM PRECO', 432.17, 'saida', 'Cartão Nubank', true],
    [3, 'NETFLIX.COM', 55.9, 'saida', 'Cartão Nubank', false],
    [4, 'RESTAURANTE SABOR', 180, 'saida', 'Cartão Nubank', true],
    [4, 'PIX ENVIADO FULANO DE TAL', 60, 'saida', 'Nubank', true],
    [5, 'SALARIO EMPRESA LTDA', 5200, 'entrada', 'Itaú', false],
    [5, 'PIZZARIA DO BAIRRO', 120, 'saida', 'Cartão Nubank', true],
    [6, 'PAGAMENTO DE FATURA', 2310.55, 'saida', 'Nubank', true],
    [6, 'POSTO IPIRANGA', 180, 'saida', 'Cartão Nubank', true],
    [7, 'APLICACAO CDB RESERVA', 450, 'saida', 'Itaú', true],
    [8, 'ENERGIA ELETRICA', 210.35, 'saida', 'Itaú', true],
    [10, 'PIX ENVIADO IMOBILIARIA', 1400, 'saida', 'Itaú', false],
    [12, 'ATACADAO', 520.4, 'saida', 'Cartão Nubank', true],
    [15, 'DROGARIA SAO PAULO', 74.3, 'saida', 'Cartão Nubank', true],
    [16, 'LOJA DE PECAS MOTO', 95, 'saida', 'Cartão Nubank', true],
    [18, 'POSTO SHELL', 210, 'saida', 'Cartão Nubank', true],
    [20, 'CINEMA SHOPPING', 64, 'saida', 'Cartão Nubank', true],
    [22, 'SUPERMERCADO BOM PRECO', 288.9, 'saida', 'Cartão Nubank', true],
    [25, 'DIVIDENDOS ITSA4', 41.2, 'entrada', 'XP', true],
  ];
  // Extras que aparecem só em alguns meses (índice = meses atrás)
  const extras = {
    1: [[14, 'PIX RECEBIDO VENDA BICICLETA', 750, 'entrada', 'Nubank']],
    3: [[19, 'PIX RECEBIDO FREELA SITE', 1200, 'entrada', 'Nubank']],
    4: [[23, 'LOJA DE ROUPAS CENTRO', 389.9, 'saida', 'Cartão Nubank']],
  };
  const fator = [1, 0.94, 1.08, 0.97, 1.13, 0.9]; // varia os gastos de um mês para o outro

  d.boletos = [
    { id: 'b-aluguel', descricao: 'Aluguel', valor: 1400, dia: 10, categoria: 'Casa', repeticao: 'mensal', inicio: somarMes(atual, -6), parcelas: 1, pagamentos: {} },
    { id: 'b-internet', descricao: 'Internet', valor: 119.9, dia: 15, categoria: 'Boletos', repeticao: 'mensal', inicio: somarMes(atual, -6), parcelas: 1, pagamentos: {} },
    { id: 'b-curso', descricao: 'Curso técnico', valor: 650, dia: 20, categoria: 'Boletos', repeticao: 'parcelado', inicio: somarMes(atual, -3), parcelas: 12, pagamentos: {} },
    { id: 'b-ipva', descricao: 'IPVA (cota única)', valor: 845.3, dia: 28, categoria: 'Moto', repeticao: 'unico', inicio: atual, parcelas: 1, pagamentos: {} },
  ];

  const lista = [];
  for (let atras = 5; atras >= 0; atras--) {
    const mes = somarMes(atual, -atras);
    const limite = atras === 0 ? diaHoje : 31;
    const f = fator[atras];
    // meses passados: internet e curso pagos à mão (o aluguel é ligado ao PIX automaticamente)
    if (atras > 0) {
      d.boletos[1].pagamentos[mes] = { data: `${mes}-15`, valor: 119.9, transacaoId: null };
      if (atras <= 3) d.boletos[2].pagamentos[mes] = { data: `${mes}-20`, valor: 650, transacaoId: null };
    }
    [...base, ...(extras[atras] || [])].forEach(([dia, descricao, valor, tipo, conta, varia], i) => {
      if (dia > limite) return;
      const v = varia ? centavos(valor * (tipo === 'saida' ? f : 1 + (f - 1) / 2)) : valor;
      lista.push({ idExterno: `ex-${mes}-${i}`, data: `${mes}-${pad(Math.min(dia, diasNoMes(mes)))}`, descricao, valor: v, tipo, conta });
    });
  }
  salvar();
  importarTransacoes(lista);
}
