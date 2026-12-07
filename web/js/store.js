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
    config: { salarioPrevisto: 0, nome: '' },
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

export function categorizar(descricao, tipo) {
  const desc = normalizar(descricao);
  for (const r of d.regras) {
    if ((r.tipo === 'ambos' || r.tipo === tipo) && r.texto && desc.includes(normalizar(r.texto))) return r.categoria;
  }
  return A_CLASSIFICAR;
}

export function corDaCategoria(nome, tipo) {
  if (nome === NAO_CONTAR) return '#9aa5a0';
  if (!nome) return '#c98a00';
  const c = [...d.categorias.entrada, ...d.categorias.saida].find(x => x.nome === nome && (!tipo || d.categorias[tipo].includes(x)));
  return c?.cor || '#7b8794';
}

export function adicionarRegra({ texto, tipo, categoria }, reaplicar = true) {
  d.regras.unshift({ id: novoId('r'), texto: texto.trim(), tipo, categoria });
  if (reaplicar) reaplicarRegras(true, false);
  salvar();
}
export function removerRegra(id) { d.regras = d.regras.filter(r => r.id !== id); salvar(); }

/** Aplica as regras de novo. Por padrão só mexe no que está "A classificar". */
export function reaplicarRegras(somenteSemCategoria = true, gravar = true) {
  let n = 0;
  for (const t of d.transacoes) {
    if (somenteSemCategoria && t.categoria) continue;
    if (t.categoriaManual) continue;
    const c = categorizar(t.descricao, t.tipo);
    if (c !== t.categoria) { t.categoria = c; n++; }
  }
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
export function importarTransacoes(lista) {
  const existentes = new Set(d.transacoes.map(t => t.id));
  let novas = 0, vinculadas = 0;
  for (const n of lista) {
    const id = 'of-' + n.idExterno;
    if (existentes.has(id)) continue;
    const t = {
      id, origem: 'banco',
      data: n.data, descricao: n.descricao, valor: centavos(Math.abs(n.valor)),
      tipo: n.tipo, conta: n.conta || 'Banco',
      categoria: categorizar(n.descricao, n.tipo),
    };
    d.transacoes.push(t);
    existentes.add(id);
    novas++;
    if (tentarVincularBoleto(t)) vinculadas++;
  }
  salvar();
  return { novas, vinculadas };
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

// ---------- visão do mês ----------
export function lancamentos(mes, tipo) {
  const lista = d.transacoes.filter(t => t.tipo === tipo && t.data.startsWith(mes)).map(t => ({ ...t }));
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

export function resumo(mes) {
  const entradasLista = lancamentos(mes, 'entrada');
  const saidasLista = lancamentos(mes, 'saida');
  const contam = l => l.filter(t => t.categoria !== NAO_CONTAR);
  const entradas = soma(contam(entradasLista), t => t.valor);
  const saidas = soma(contam(saidasLista), t => t.valor);
  const bol = boletosDoMes(mes);
  const pendentes = bol.filter(b => !b.pagamento);
  const aPagar = soma(pendentes, b => b.valor);

  const salarioRecebido = soma(entradasLista.filter(t => t.categoria === 'Salário'), t => t.valor);
  const salarioPrevisto = Number(d.config.salarioPrevisto) || 0;
  const salarioAReceber = Math.max(0, salarioPrevisto - salarioRecebido);

  // Reserva de emergência: o ideal é uma % do salário; o "guardado" são as saídas nessa categoria.
  const catReserva = d.categorias.saida.find(c => c.reserva);
  let reserva = null;
  if (catReserva) {
    const percentual = Number(catReserva.percentualSalario) || 0;
    const base = salarioPrevisto || salarioRecebido;
    const ideal = centavos(base * percentual / 100);
    const guardado = soma(contam(saidasLista).filter(t => t.categoria === catReserva.nome), t => t.valor)
      + soma(pendentes.filter(p => p.boleto.categoria === catReserva.nome), p => p.valor);
    reserva = { nome: catReserva.nome, cor: catReserva.cor, percentual, base, ideal, guardado, falta: Math.max(0, ideal - guardado), pct: ideal > 0 ? guardado / ideal : null };
  }
  const disponivel = entradas + salarioAReceber - saidas - aPagar - (reserva?.falta || 0);

  const porCat = (tipo, lista) => {
    const cats = d.categorias[tipo].map(c => ({ ...c, orcamento: c.reserva ? (reserva?.ideal || 0) : (Number(c.orcamento) || 0), gasto: 0, previsto: 0 }));
    const semCat = { nome: A_CLASSIFICAR, cor: corDaCategoria('', tipo), gasto: 0, previsto: 0, orcamento: 0 };
    for (const t of contam(lista)) {
      const c = cats.find(x => x.nome === t.categoria) || semCat;
      c.gasto += t.valor;
    }
    if (tipo === 'saida') for (const p of pendentes) {
      const c = cats.find(x => x.nome === p.boleto.categoria) || semCat;
      c.previsto += p.valor;
    }
    const todas = semCat.gasto || semCat.previsto ? [...cats, semCat] : cats;
    return todas.map(c => {
      const total = c.gasto + c.previsto;
      const pct = c.orcamento > 0 ? total / c.orcamento : null;
      const status = pct == null ? null
        : c.reserva ? (pct >= 1 ? 'verde' : 'amarelo')
        : pct > 1 ? 'vermelho' : pct >= 0.8 ? 'amarelo' : 'verde';
      return { ...c, total, pct, status, restante: c.orcamento > 0 ? c.orcamento - total : null };
    });
  };

  const hoje = hojeISO();
  const ehAtual = hoje.startsWith(mes);
  const dias = diasNoMes(mes);
  const diaHoje = Number(hoje.slice(8));
  const diasRestantes = ehAtual ? dias - diaHoje + 1 : null;
  // Quanto do mês já passou (0 a 1): marca o "ritmo" nas barras dos custos.
  const progressoMes = ehAtual ? diaHoje / dias : (mes < hoje.slice(0, 7) ? 1 : 0);

  return {
    mes, entradas, saidas, aPagar, salarioAReceber, reserva, disponivel,
    saldo: entradas - saidas,
    dias, diaHoje: ehAtual ? diaHoje : null, progressoMes,
    diasRestantes,
    porDia: diasRestantes ? disponivel / diasRestantes : null,
    categoriasSaida: porCat('saida', saidasLista),
    categoriasEntrada: porCat('entrada', entradasLista),
    boletos: bol,
    aClassificar: [...entradasLista, ...saidasLista].filter(t => !t.categoria).length,
  };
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
    const contam = l => l.filter(t => t.categoria !== NAO_CONTAR);
    const entradas = soma(contam(lancamentos(mes, 'entrada')), t => t.valor);
    const saidas = soma(contam(lancamentos(mes, 'saida')), t => t.valor);
    out.push({ mes, entradas: centavos(entradas), saidas: centavos(saidas), saldo: centavos(entradas - saidas) });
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

const brl = v => v.toFixed(2).replace('.', ',');

/**
 * Planilha personalizada. de/ate: 'AAAA-MM-DD'. contas: lista (vazia = todas). tipo: todos|entrada|saida.
 * agrupar: detalhado | categoria | mes | conta (fatura por conta e mês).
 * Devolve { colunas, linhas (valores prontos p/ exibir/CSV), numericas (índices das colunas de valor), total }.
 */
export function relatorio({ de, ate, contas = [], tipo = 'todos', agrupar = 'detalhado', incluirNaoContar = false }) {
  const tipos = tipo === 'todos' ? ['entrada', 'saida'] : [tipo];
  const itens = [];
  for (let mes = de.slice(0, 7); mes <= ate.slice(0, 7); mes = somarMes(mes, 1)) {
    for (const tp of tipos) {
      for (const t of lancamentos(mes, tp)) {
        if (t.data < de || t.data > ate) continue;
        if (!incluirNaoContar && t.categoria === NAO_CONTAR) continue;
        const conta = t.conta || 'Sem conta';
        if (contas.length && !contas.includes(conta)) continue;
        itens.push({ ...t, conta });
      }
    }
  }
  const sinal = t => (t.tipo === 'saida' ? -t.valor : t.valor);
  const total = centavos(soma(itens, sinal));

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
      const x = g.get(k) || { conta: t.conta, mes, entradas: 0, saidas: 0, qtde: 0 };
      if (t.tipo === 'entrada') x.entradas += t.valor; else x.saidas += t.valor;
      x.qtde++; g.set(k, x);
    }
    const lista = [...g.values()].sort((a, b) => (porConta ? a.conta.localeCompare(b.conta, 'pt-BR') : 0) || a.mes.localeCompare(b.mes));
    const linhas = lista.map(x => [
      ...(porConta ? [x.conta] : []), x.mes, x.qtde, centavos(x.entradas), centavos(-x.saidas), centavos(x.entradas - x.saidas),
    ]);
    const c = porConta ? 1 : 0;
    return { colunas: [...(porConta ? ['Conta'] : []), 'Mês', 'Lançamentos', 'Entradas', 'Saídas', 'Saldo'], linhas, numericas: [c + 2, c + 3, c + 4], total };
  }
  const linhas = itens.sort((a, b) => a.data.localeCompare(b.data))
    .map(t => [t.data, t.tipo === 'entrada' ? 'Entrada' : 'Saída', t.categoria || 'A classificar', t.descricao, t.conta, centavos(sinal(t))]);
  return { colunas: ['Data', 'Tipo', 'Categoria', 'Descrição', 'Conta', 'Valor'], linhas, numericas: [5], total };
}

/** CSV para Excel/Planilhas (separador ";", vírgula decimal, BOM para acentos). */
export function paraCSV({ colunas, linhas, numericas = [] }) {
  const cel = (v, i) => `"${String(numericas.includes(i) && typeof v === 'number' ? brl(v) : v).replace(/"/g, '""')}"`;
  return '﻿' + [colunas, ...linhas].map((l, li) => l.map((v, i) => (li === 0 ? cel(v, -1) : cel(v, i))).join(';')).join('\r\n');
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
    if (d.config.salarioPrevisto === 5200) d.config.salarioPrevisto = 0;
    d.categorias.saida.forEach(c => { if (ORCAMENTOS_EXEMPLO[c.nome] === c.orcamento) c.orcamento = 0; });
  }
  salvar();
  return { lancamentos: antes - d.transacoes.length, boletos: boletos - d.boletos.length };
}

export function carregarExemplo() {
  d = padrao();
  d.config = { salarioPrevisto: 5200, nome: 'Visitante' };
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
