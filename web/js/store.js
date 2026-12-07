// Dados do app em memória. Quem grava na nuvem (cifrado) é o sessao.js, avisado a cada salvar().
// Nada aqui usa IA: categorias vêm de regras "se a descrição contém X → categoria Y".

export const NAO_CONTAR = 'Não contar';
export const A_CLASSIFICAR = '';

let regraSeq = 0;
const regra = (texto, tipo, categoria) => ({ id: 'r' + (++regraSeq), texto, tipo, categoria });

export function padrao() {
  return {
    versao: 1,
    config: { salarioPrevisto: 0, metaPoupanca: 0 },
    categorias: {
      entrada: [
        { nome: 'Salário', cor: '#1f9d6b' },
        { nome: 'Investimentos', cor: '#2f7fc1' },
        { nome: 'Extras', cor: '#c98a14' },
        { nome: 'Outras entradas', cor: '#7b8794' },
      ],
      saida: [
        { nome: 'Gasolina', cor: '#e46a2e', orcamento: 0 },
        { nome: 'Mercado', cor: '#1f9d6b', orcamento: 0 },
        { nome: 'Saídas', cor: '#b4519a', orcamento: 0 },
        { nome: 'Moradia', cor: '#2f7fc1', orcamento: 0 },
        { nome: 'Contas fixas', cor: '#6a5acd', orcamento: 0 },
        { nome: 'Saúde', cor: '#d64545', orcamento: 0 },
        { nome: 'Assinaturas', cor: '#8a6d3b', orcamento: 0 },
        { nome: 'Outros gastos', cor: '#7b8794', orcamento: 0 },
      ],
    },
    regras: [
      // Movimentos que não são gasto nem renda (evita contar duas vezes)
      regra('PAGAMENTO DE FATURA', 'ambos', NAO_CONTAR),
      regra('PAGAMENTO FATURA', 'ambos', NAO_CONTAR),
      regra('PAGTO FATURA', 'ambos', NAO_CONTAR),
      regra('PAGAMENTO RECEBIDO', 'ambos', NAO_CONTAR),
      regra('APLICACAO', 'saida', NAO_CONTAR),
      // Entradas
      regra('SALARIO', 'entrada', 'Salário'),
      regra('FOLHA', 'entrada', 'Salário'),
      regra('RENDIMENTO', 'entrada', 'Investimentos'),
      regra('DIVIDENDO', 'entrada', 'Investimentos'),
      regra('JUROS SOBRE CAPITAL', 'entrada', 'Investimentos'),
      // Saídas
      regra('POSTO', 'saida', 'Gasolina'),
      regra('SHELL', 'saida', 'Gasolina'),
      regra('IPIRANGA', 'saida', 'Gasolina'),
      regra('PETROBRAS', 'saida', 'Gasolina'),
      regra('SUPERMERC', 'saida', 'Mercado'),
      regra('ATACAD', 'saida', 'Mercado'),
      regra('ASSAI', 'saida', 'Mercado'),
      regra('CARREFOUR', 'saida', 'Mercado'),
      regra('HORTIFRUTI', 'saida', 'Mercado'),
      regra('IFOOD', 'saida', 'Saídas'),
      regra('RESTAUR', 'saida', 'Saídas'),
      regra('LANCHON', 'saida', 'Saídas'),
      regra('PIZZ', 'saida', 'Saídas'),
      regra('CINEMA', 'saida', 'Saídas'),
      regra('NETFLIX', 'saida', 'Assinaturas'),
      regra('SPOTIFY', 'saida', 'Assinaturas'),
      regra('PRIME VIDEO', 'saida', 'Assinaturas'),
      regra('DROGA', 'saida', 'Saúde'),
      regra('FARMAC', 'saida', 'Saúde'),
    ],
    transacoes: [],   // {id, data:'AAAA-MM-DD', descricao, valor>0, tipo:'entrada'|'saida', categoria, conta, origem:'banco'|'manual'}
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

export function salvarCategoria(tipo, nomeOriginal, { nome, cor, orcamento }) {
  const lista = d.categorias[tipo];
  nome = nome.trim();
  if (!nome) return;
  const existente = lista.find(c => c.nome === nomeOriginal);
  if (existente) {
    if (nome !== nomeOriginal) renomearCategoria(nomeOriginal, nome);
    Object.assign(existente, { nome, cor, orcamento: Number(orcamento) || 0 });
  } else {
    lista.push({ nome, cor, orcamento: Number(orcamento) || 0 });
  }
  salvar();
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
  const salarioAReceber = Math.max(0, (Number(d.config.salarioPrevisto) || 0) - salarioRecebido);
  const meta = Number(d.config.metaPoupanca) || 0;
  const disponivel = entradas + salarioAReceber - saidas - aPagar - meta;

  const porCat = (tipo, lista) => {
    const cats = d.categorias[tipo].map(c => ({ ...c, gasto: 0, previsto: 0 }));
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
      const status = pct == null ? null : pct > 1 ? 'vermelho' : pct >= 0.8 ? 'amarelo' : 'verde';
      return { ...c, total, pct, status };
    });
  };

  const hoje = hojeISO();
  const ehAtual = hoje.startsWith(mes);
  const diasRestantes = ehAtual ? diasNoMes(mes) - Number(hoje.slice(8)) + 1 : null;

  return {
    mes, entradas, saidas, aPagar, salarioAReceber, meta, disponivel,
    saldo: entradas - saidas,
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

// ---------- dados de exemplo ----------
export function carregarExemplo() {
  d = padrao();
  d.config = { salarioPrevisto: 5200, metaPoupanca: 500 };
  const orc = { Gasolina: 600, Mercado: 1100, 'Saídas': 400, Assinaturas: 80, 'Saúde': 200, Moradia: 1500, 'Contas fixas': 900 };
  d.categorias.saida.forEach(c => { if (orc[c.nome]) c.orcamento = orc[c.nome]; });

  const atual = mesAtual();
  const anterior = somarMes(atual, -1);
  const diaHoje = Number(hojeISO().slice(8));
  const base = [
    [1, 'RENDIMENTO POUPANCA', 32.4, 'entrada', 'Nubank'],
    [1, 'IFOOD *RESTAURANTE', 89.9, 'saida', 'Cartão Nubank'],
    [2, 'AUTO POSTO SAO JOSE', 250, 'saida', 'Cartão Nubank'],
    [3, 'SUPERMERCADO BOM PRECO', 432.17, 'saida', 'Cartão Nubank'],
    [3, 'NETFLIX.COM', 55.9, 'saida', 'Cartão Nubank'],
    [4, 'RESTAURANTE SABOR', 180, 'saida', 'Cartão Nubank'],
    [4, 'PIX ENVIADO FULANO DE TAL', 60, 'saida', 'Nubank'],
    [5, 'SALARIO EMPRESA LTDA', 5200, 'entrada', 'Itaú'],
    [5, 'PIZZARIA DO BAIRRO', 120, 'saida', 'Cartão Nubank'],
    [6, 'PAGAMENTO DE FATURA', 2310.55, 'saida', 'Nubank'],
    [6, 'POSTO IPIRANGA', 180, 'saida', 'Cartão Nubank'],
    [10, 'PIX ENVIADO IMOBILIARIA', 1400, 'saida', 'Itaú'],
    [12, 'ATACADAO', 520.4, 'saida', 'Cartão Nubank'],
    [14, 'PIX RECEBIDO VENDA BICICLETA', 750, 'entrada', 'Nubank'],
    [15, 'DROGARIA SAO PAULO', 74.3, 'saida', 'Cartão Nubank'],
    [18, 'POSTO SHELL', 210, 'saida', 'Cartão Nubank'],
    [20, 'CINEMA SHOPPING', 64, 'saida', 'Cartão Nubank'],
    [22, 'SUPERMERCADO BOM PRECO', 288.9, 'saida', 'Cartão Nubank'],
    [25, 'DIVIDENDOS ITSA4', 41.2, 'entrada', 'XP'],
  ];

  d.boletos = [
    { id: 'b-aluguel', descricao: 'Aluguel', valor: 1400, dia: 10, categoria: 'Moradia', repeticao: 'mensal', inicio: somarMes(atual, -6), parcelas: 1, pagamentos: {} },
    { id: 'b-internet', descricao: 'Internet', valor: 119.9, dia: 15, categoria: 'Contas fixas', repeticao: 'mensal', inicio: somarMes(atual, -6), parcelas: 1, pagamentos: {} },
    { id: 'b-curso', descricao: 'Curso técnico', valor: 650, dia: 20, categoria: 'Contas fixas', repeticao: 'parcelado', inicio: anterior, parcelas: 12, pagamentos: {} },
    { id: 'b-ipva', descricao: 'IPVA (cota única)', valor: 845.3, dia: 28, categoria: 'Outros gastos', repeticao: 'unico', inicio: atual, parcelas: 1, pagamentos: {} },
  ];
  // mês anterior: internet e curso pagos à mão
  d.boletos[1].pagamentos[anterior] = { data: `${anterior}-15`, valor: 119.9, transacaoId: null };
  d.boletos[2].pagamentos[anterior] = { data: `${anterior}-20`, valor: 650, transacaoId: null };

  const lista = [];
  for (const [mes, limite] of [[anterior, 31], [atual, diaHoje]]) {
    base.forEach(([dia, descricao, valor, tipo, conta], i) => {
      if (dia > limite) return;
      lista.push({ idExterno: `ex-${mes}-${i}`, data: `${mes}-${pad(Math.min(dia, diasNoMes(mes)))}`, descricao, valor, tipo, conta });
    });
  }
  salvar();
  importarTransacoes(lista);
}
