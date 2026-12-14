// Páginas do app. Cada uma devolve HTML; gráficos são desenhados depois, em desenharGraficos().
import * as store from './store.js';
import { brl, esc, nomeMes, mesCurto, dataCurta, diaLongo, nomeCat, iniciais, pct, variacao, corTema } from './util.js';
import * as graficos from './graficos.js';
import * as compras from './compras.js';
import { nomeStatus, proximaLeitura, proximaBuscaGeral, pausaGeral, textoPausa } from './openfinance.js';

const { NAO_CONTAR } = store;
const VERSAO = '2.13';

// ---------- peças reutilizadas ----------
/** Pagamento de fatura: sai da conta (conta no caixa), mas fica fora dos custos. */
const contaNoCaixa = t => (t.categoria !== NAO_CONTAR || store.ehPagamentoFatura(t)) && !t.foraResumo;
const ehReserva = nome => store.dados().categorias.saida.some(c => c.reserva && c.nome === nome);

export function itemTransacao(t) {
  const fatura = store.ehPagamentoFatura(t);
  const cor = fatura ? 'var(--marinho-2)' : corTema(store.corDaCategoria(t.categoria, t.tipo));
  const sinal = t.tipo === 'saida' ? '− ' : '+ ';
  const mesRef = store.mesDoLancamento(t);
  const tag = fatura ? '<span class="tag">fatura do cartão</span>'
    : !t.categoria ? '<span class="tag classificar">a classificar</span>'
    : t.categoria === NAO_CONTAR ? `<span class="tag">${t.transferencia ? 'entre suas contas' : 'não conta'}</span>`
    : t.virtual ? '<span class="tag">boleto</span>'
    : mesRef !== t.data.slice(0, 7) ? `<span class="tag">${store.parteSalario(t) === 'adiantamento' ? 'adiantamento · ' : ''}entra em ${esc(mesCurto(mesRef).toLowerCase())}</span>`
    : ehReserva(t.categoria) ? '<span class="tag">investimento</span>' : '';
  const pend = t.pendente ? '<span class="tag">pendente no banco</span>' : '';
  const fora = t.foraResumo ? '<span class="tag">fora dos resumos</span>' : '';
  return `<button class="item ${!contaNoCaixa(t) ? 'riscado' : ''}" data-acao="editar-transacao" data-id="${esc(t.id)}">
    <span class="item-icone" style="background:${cor}">${fatura ? 'FA' : esc(iniciais(nomeCat(t.categoria)))}</span>
    <span class="item-meio">
      <span class="item-desc">${esc(t.descricao)}</span>
      <span class="item-sub">${fatura ? 'Pagamento de fatura' : esc(nomeCat(t.categoria))} · ${esc(t.conta || '')} · ${dataCurta(t.data)}${tag}${pend}${fora}</span>
    </span>
    <span class="item-valor ${t.tipo === 'entrada' ? 'pos' : ''}">${sinal}${brl(t.valor)}</span>
  </button>`;
}

export function itemBoleto(item) {
  const b = item.boleto;
  const tag = item.status === 'pago' ? `<span class="tag pago">pago${item.pagamento.transacaoId ? ' (banco)' : ''}</span>`
    : item.status === 'vencido' ? '<span class="tag vencido">vencido</span>' : '';
  const rep = b.repeticao === 'mensal' ? 'todo mês' : b.repeticao === 'parcelado' ? `parcela ${item.parcela}` : 'única';
  return `<button class="item" data-acao="abrir-boleto" data-id="${esc(b.id)}">
    <span class="item-icone data" style="background:${corTema(store.corDaCategoria(b.categoria, 'saida'))}">${dataCurta(item.vencimento).slice(0, 2)}</span>
    <span class="item-meio">
      <span class="item-desc">${esc(b.descricao)}${tag}</span>
      <span class="item-sub">vence ${dataCurta(item.vencimento)} · ${esc(b.categoria)} · ${rep}</span>
    </span>
    <span class="item-valor">${brl(item.valor)}</span>
  </button>`;
}

/** Barra de progresso: gasto (cor), previsto em boletos (hachurado) e o marcador do ritmo do mês. */
function barraProgresso(c, progressoMes, { reserva = false } = {}) {
  const ref = Math.max(c.orcamento || 0, c.total) || 1;
  const wG = (c.gasto / ref) * 100, wP = (c.previsto / ref) * 100;
  const passou = !reserva && c.orcamento > 0 && c.total > c.orcamento;
  const ritmo = c.orcamento > 0 && progressoMes > 0 && progressoMes < 1 && !reserva
    ? `<span class="ritmo" style="left:${(c.orcamento * progressoMes / ref) * 100}%" data-tip="${esc(`<b>Ritmo do mês</b><span>Até hoje o ideal seria ter gasto ${brl(c.orcamento * progressoMes)}</span>`)}"></span>` : '';
  const limite = passou ? `<span class="limite" style="left:${(c.orcamento / ref) * 100}%"></span>` : '';
  return `<div class="progresso">
    <div class="barra"><i style="width:${wG}%;background:${passou ? 'var(--vermelho)' : corTema(c.cor)}"></i>${wP ? `<i class="previsto" style="width:${wP}%"></i>` : ''}</div>${limite}${ritmo}
  </div>`;
}

/** Situação de uma categoria de custo em relação ao estimado e ao ritmo do mês. */
function situacao(c, progressoMes) {
  if (c.reserva) {
    if (!(c.orcamento > 0)) return { cls: '', txt: 'Informe o salário para calcular o ideal' };
    return c.total >= c.orcamento ? { cls: 'verde', txt: 'Reserva do mês completa' } : { cls: 'amarelo', txt: `Falta guardar ${brl(c.orcamento - c.total)}` };
  }
  if (!(c.orcamento > 0)) return { cls: '', txt: 'Sem valor estimado' };
  if (c.total > c.orcamento) return { cls: 'vermelho', txt: `Passou ${brl(c.total - c.orcamento)}` };
  // ritmo: compara só o que já foi gasto (boletos agendados não contam como "gastar rápido")
  if (progressoMes > 0 && progressoMes < 1 && c.gasto > c.orcamento * progressoMes * 1.1 + 1) return { cls: 'amarelo', txt: 'Acima do ritmo do mês' };
  return { cls: 'verde', txt: progressoMes >= 1 ? 'Dentro do estimado' : 'No ritmo' };
}

function vazio() {
  return `<div class="cartao boas-vindas">
    <div class="bv-icone">💰</div>
    <h2>Comece por aqui</h2>
    <p class="nota">Lance entradas, saídas e boletos pelo botão “+ Novo”. Ou conecte seus bancos em Open Finance para os lançamentos chegarem sozinhos.</p>
    <div class="botoes centro">
      <button class="botao" data-acao="novo">Fazer o primeiro lançamento</button>
      <button class="botao sec" data-acao="exemplo">Ver com dados de exemplo</button>
    </div>
  </div>`;
}

const setaVar = (v, inverter = false) => {
  if (v == null || !isFinite(v)) return '<span class="var">—</span>';
  const bom = inverter ? v <= 0 : v >= 0;
  return `<span class="var ${bom ? 'bom' : 'ruim'}">${v >= 0 ? '▲' : '▼'} ${Math.abs(Math.round(v * 100))}%</span>`;
};

// ---------- Início ----------
export function inicio(estado) {
  const r = store.resumo(estado.mes);
  const d = store.dados();
  if (!d.transacoes.length && !d.boletos.length) return vazio();
  const serie = store.serieMeses(estado.mes, 6);
  const ant = serie[serie.length - 2];

  const alertas = [];
  if (r.aClassificar) alertas.push(`<button class="alerta amarelo" data-acao="ver-classificar"><span class="alerta-ic">!</span><span><b>${r.aClassificar} sem categoria</b> Toque para classificar</span></button>`);
  r.boletos.filter(b => b.status === 'vencido').forEach(b => alertas.push(`<button class="alerta vermelho" data-acao="abrir-boleto" data-id="${esc(b.boleto.id)}"><span class="alerta-ic">!</span><span><b>${esc(b.boleto.descricao)} vencido</b> ${brl(b.valor)} em ${dataCurta(b.vencimento)}</span></button>`));

  const temReserva = d.categorias.saida.some(c => c.reserva);
  return `
  ${saudacao()}
  ${avisoExemplo()}
  ${temReserva ? '' : avisoSugeridas()}
  ${faixaPausa()}
  ${faixaBancos(estado)}
  <div class="kpis">
    <section class="kpi destaque">
      <div class="kpi-rotulo">Ainda posso gastar</div>
      <div class="kpi-valor ouro ${r.disponivel < 0 ? 'neg' : ''}">${brl(r.disponivel)}</div>
      <div class="kpi-sub">${r.porDia != null ? (r.disponivel > 0 ? `≈ ${brl(r.porDia)} por dia · ${r.diasRestantes} ${r.diasRestantes === 1 ? 'dia' : 'dias'}` : 'Já passou do que entra') : nomeMes(estado.mes)}</div>
      <button class="kpi-mais" data-acao="ver-conta">Como é calculado</button>
    </section>
    <section class="kpi clicavel" data-acao="ver-resumo" data-parte="entradas" title="Ver os lançamentos">
      <div class="kpi-rotulo"><i class="leg s1"></i>Entradas</div>
      <div class="kpi-valor">${brl(r.entradas)}</div>
      <div class="kpi-sub">${setaVar(variacao(r.entradas, ant?.entradas))} vs ${mesCurto(ant.mes)}</div>
      <div class="spark" data-spark="entradas"></div>
    </section>
    <section class="kpi clicavel" data-acao="ver-resumo" data-parte="saidas" title="Ver os lançamentos">
      <div class="kpi-rotulo"><i class="leg s2"></i>Saídas</div>
      <div class="kpi-valor">${brl(r.saidas)}</div>
      <div class="kpi-sub">${setaVar(variacao(r.saidas, ant?.saidas), true)} vs ${mesCurto(ant.mes)}${r.aPagar ? ` · ${brl(r.aPagar)} a pagar` : ''}</div>
      <div class="spark" data-spark="saidas"></div>
    </section>
    <section class="kpi clicavel" data-acao="ver-resumo" data-parte="saldo" title="Ver os lançamentos">
      <div class="kpi-rotulo"><i class="leg s3"></i>Saldo do mês</div>
      <div class="kpi-valor ${r.saldo < 0 ? 'neg' : ''}">${brl(r.saldo)}</div>
      <div class="kpi-sub">entradas − saídas</div>
      <div class="spark" data-spark="saldo"></div>
    </section>
  </div>

  ${alertas.length ? `<div class="alertas">${alertas.join('')}</div>` : ''}

  ${resumoRedondo(r, estado)}`;
}

/** Fatias do resumo do mês: as saídas por tipo e o que sobrou (o círculo inteiro são as entradas). O guardado não entra. */
export function fatiasResumo(r) {
  const f = [
    { k: 'cartoes', nome: 'Cartões', valor: r.partes.cartoes, cor: '#f47230' },
    { k: 'boletos', nome: 'Boletos', valor: r.partes.boletos, cor: '#f2a600' },
    { k: 'transferencias', nome: 'Pix e transferências', valor: r.partes.transferencias, cor: '#6a4ce2' },
  ].filter(x => x.valor > 0.004);
  const sobrou = Math.round((r.entradas - r.saidas) * 100) / 100;
  if (sobrou > 0.004) f.push({ nome: 'Sobrou', valor: sobrou, cor: '#9fc3ef' });
  return f.map(x => ({ ...x, cor: corTema(x.cor) }));
}

function resumoRedondo(r) {
  const fatias = fatiasResumo(r);
  const base = Math.max(r.entradas, r.saidas);
  const passou = r.saidas - r.entradas;
  const fora = store.cartoes().filter(store.cartaoForaDosResumos);
  return `<section class="cartao resumo-mes">
    <div class="cartao-topo"><h2>Resumo do mês</h2><small class="sub">clique numa linha para ver os lançamentos</small></div>
    <div class="resumo-area">
      <div class="grafico rosca" data-grafico="rosca"></div>
      <div class="resumo-legenda">
        <button class="rl-linha rl-total" data-acao="ver-resumo" data-parte="entradas"><span>Entradas</span><b>${brl(r.entradas)}</b></button>
        ${fatias.map(f => f.k
          ? `<button class="rl-linha" data-acao="ver-resumo" data-parte="${f.k}"><span><i style="background:${f.cor}"></i>${esc(f.nome)}</span><b>${brl(f.valor)}</b><small>${pct(f.valor / Math.max(1, r.entradas))}</small></button>`
          : `<div class="rl-linha"><span><i style="background:${f.cor}"></i>${esc(f.nome)}</span><b>${brl(f.valor)}</b><small>${pct(f.valor / Math.max(1, r.entradas))}</small></div>`).join('')}
        ${passou > 0.004 ? `<div class="rl-linha neg"><span><i style="background:var(--vermelho, #e0453a)"></i>Passou das entradas</span><b>${brl(passou)}</b><small></small></div>` : ''}
        <button class="rl-linha rl-total" data-acao="ver-resumo" data-parte="saldo"><span>Saldo do mês <small>entradas − saídas</small></span><b class="${r.saldo < 0 ? 'neg' : 'pos'}">${brl(r.saldo)}</b></button>
      </div>
    </div>
    <p class="nota">Saídas = compras dos cartões + boletos + Pix e transferências para outras pessoas. O pagamento da fatura (as compras já estão nos cartões) e o que você guarda em aplicações não entram.${fora.length ? ` ${esc(fora.join(', '))} ${fora.length === 1 ? 'está' : 'estão'} fora dos resumos.` : ''}</p>
  </section>`;
}

/** "Boa noite Guilherme" + "07/12/26 – 21:26" (o relógio é atualizado pelo app a cada minuto). */
export function textoSaudacao(agora = new Date()) {
  const h = agora.getHours();
  const nome = (store.dados().config.nome || '').trim();
  const ola = h >= 5 && h < 12 ? 'Bom dia' : h >= 12 && h < 18 ? 'Boa tarde' : 'Boa noite';
  const p = n => String(n).padStart(2, '0');
  return {
    ola: nome ? `${ola} ${nome}` : ola,
    hora: `${p(agora.getDate())}/${p(agora.getMonth() + 1)}/${String(agora.getFullYear()).slice(2)} – ${p(agora.getHours())}:${p(agora.getMinutes())}`,
  };
}
function saudacao() {
  const s = textoSaudacao();
  return `<div class="saudacao"><h2 id="saudacao-ola">${esc(s.ola)}</h2><p id="saudacao-hora">${s.hora}</p></div>`;
}

// ---------- Entradas e saídas ----------
const ABAS_MOV = { todos: 'Todas', entrada: 'Entradas', saida: 'Saídas' };
const FATURA_CAT = '__fatura';

/** Barras "de onde veio / para onde foi" com o que aparece na lista do mês (pagamento de fatura num grupo só). */
function barrasDoMes(lista, tipo) {
  const g = new Map();
  for (const t of lista.filter(x => x.tipo === tipo && contaNoCaixa(x))) {
    const fatura = store.ehPagamentoFatura(t);
    const k = fatura ? FATURA_CAT : t.categoria;
    const x = g.get(k) || { nome: k, rotulo: fatura ? 'Fatura do cartão' : nomeCat(t.categoria), cor: fatura ? 'var(--marinho-2)' : t.categoria ? corTema(store.corDaCategoria(t.categoria, tipo)) : 'var(--amarelo)', valor: 0 };
    x.valor += t.valor; g.set(k, x);
  }
  const itens = [...g.values()].sort((a, b) => b.valor - a.valor);
  const total = itens.reduce((s, x) => s + x.valor, 0);
  return itens.map(c => `
    <button class="cat-linha" data-acao="filtrar" data-tipo="${tipo}" data-cat="${esc(c.nome)}">
      <span class="cat-topo"><span class="cat-nome"><span class="bolinha" style="background:${c.cor}"></span>${esc(c.rotulo)}</span><span class="cat-valor">${brl(c.valor)}</span></span>
      <span class="barra"><i style="width:${(c.valor / Math.max(1, total)) * 100}%;background:${c.cor}"></i></span>
      <span class="cat-info">${pct(c.valor / Math.max(1, total))}</span>
    </button>`).join('') || '<div class="nota">Nada neste mês.</div>';
}

export function movimentos(estado) {
  const f = estado.mov;
  if (!ABAS_MOV[f.tipo]) f.tipo = 'todos';
  const abas = `<div class="seg">${Object.entries(ABAS_MOV).map(([t, nome]) => `<button class="${f.tipo === t ? 'ativo' : ''}" data-acao="tipo-mov" data-tipo="${t}">${nome}</button>`).join('')}</div>`;

  const todos = movimentosDoMes(estado);
  const doMes = todos.filter(t => t._mes === estado.mes);
  const r = store.resumo(estado.mes);
  const cats = f.tipo === 'entrada' ? r.categoriasEntrada : f.tipo === 'saida' ? r.categoriasSaida : [];
  const ignorados = todos.filter(t => !contaNoCaixa(t)).length;
  const faturas = todos.filter(t => store.ehPagamentoFatura(t));
  const chips = f.tipo === 'todos' ? '' : `<div class="chips">
    <button class="chip ${f.cat == null ? 'ativo' : ''}" data-acao="filtrar" data-tipo="${f.tipo}" data-cat="__todas">Todas</button>
    ${cats.map(c => ({ ...c, tot: todos.filter(t => t.categoria === c.nome && contaNoCaixa(t) && !store.ehPagamentoFatura(t)).reduce((s, t) => s + t.valor, 0) })).filter(c => c.tot).map(c => `<button class="chip ${f.cat === c.nome ? 'ativo' : ''}" data-acao="filtrar" data-tipo="${f.tipo}" data-cat="${esc(c.nome)}"><i style="background:${c.nome ? corTema(c.cor) : 'var(--amarelo)'}"></i>${esc(nomeCat(c.nome))} <b>${brl(c.tot)}</b></button>`).join('')}
    ${f.tipo === 'saida' && faturas.length ? `<button class="chip ${f.cat === FATURA_CAT ? 'ativo' : ''}" data-acao="filtrar" data-tipo="saida" data-cat="${FATURA_CAT}"><i style="background:var(--marinho-2)"></i>Fatura do cartão <b>${brl(faturas.reduce((s, t) => s + t.valor, 0))}</b></button>` : ''}
    ${ignorados ? `<button class="chip ${f.cat === NAO_CONTAR ? 'ativo' : ''}" data-acao="filtrar" data-tipo="${f.tipo}" data-cat="${esc(NAO_CONTAR)}">Não contam ${ignorados}</button>` : ''}
  </div>`;

  return `
  <div class="grade-mov">
    <div>
      <div class="filtros-mov">
        ${abas}
        <input class="busca" type="search" id="busca-mov" placeholder="Buscar descrição…" value="${esc(f.busca)}" aria-label="Buscar">
      </div>
      ${chips}
      <p class="nota nota-mov">Aqui fica o que entra e sai das contas: Pix, boletos e o pagamento da fatura. As compras do cartão ficam em <button class="link" data-pagina="faturas">Faturas</button>, item a item.</p>
      <div id="mov-lista">${listaMovimentos(todos, f)}</div>
    </div>
    <aside class="lado-mov">
      <section class="cartao"><h2>De onde veio</h2><p class="nota">${esc(nomeMes(estado.mes))}</p>${barrasDoMes(doMes, 'entrada')}</section>
      <section class="cartao"><h2>Para onde foi</h2><p class="nota">${esc(nomeMes(estado.mes))}</p>${barrasDoMes(doMes, 'saida')}</section>
    </aside>
  </div>`;
}

export const MESES_MOV = 3;
/** Lista em blocos por mês (o escolhido e os 2 anteriores), cada mês com seu cabeçalho e totais. */
export function listaMovimentos(todos, f) {
  const busca = store.normalizar(f.busca);
  let lista = f.cat == null ? todos
    : f.cat === FATURA_CAT ? todos.filter(t => store.ehPagamentoFatura(t))
    : f.cat === NAO_CONTAR ? todos.filter(t => !contaNoCaixa(t))
    : todos.filter(t => t.categoria === f.cat && !store.ehPagamentoFatura(t));
  if (busca) lista = lista.filter(t => store.normalizar(t.descricao).includes(busca) || store.normalizar(t.categoria).includes(busca));
  const meses = [...new Set(todos.map(t => t._mes))];
  if (!lista.length) return '<div class="vazio">Nenhum lançamento encontrado nestes meses.</div>';
  return meses.map(mes => {
    const doMes = lista.filter(t => t._mes === mes);
    const ent = doMes.filter(t => contaNoCaixa(t) && t.tipo === 'entrada').reduce((s, t) => s + t.valor, 0);
    const sai = doMes.filter(t => contaNoCaixa(t) && t.tipo === 'saida').reduce((s, t) => s + t.valor, 0);
    const porDia = new Map();
    doMes.forEach(t => { if (!porDia.has(t.data)) porDia.set(t.data, []); porDia.get(t.data).push(t); });
    return `<section class="bloco-mes">
      <header class="mes-cab">
        <h3>${esc(nomeMes(mes))}</h3>
        <div class="mes-totais">
          <span>Entradas <b class="pos">${brl(ent)}</b></span>
          <span>Saídas <b>${brl(sai)}</b></span>
          <span>Saldo <b class="${ent - sai < 0 ? 'neg' : 'pos'}">${brl(ent - sai)}</b></span>
        </div>
      </header>
      ${doMes.length ? [...porDia].map(([dia, itens]) => {
        const saldoDia = itens.reduce((s, t) => s + (!contaNoCaixa(t) ? 0 : t.tipo === 'entrada' ? t.valor : -t.valor), 0);
        return `<div class="dia"><span>${diaLongo(dia)}</span><span class="${saldoDia < 0 ? '' : 'pos'}">${saldoDia < 0 ? '− ' : '+ '}${brl(Math.abs(saldoDia))}</span></div>
        <div class="lista">${itens.map(itemTransacao).join('')}</div>`;
      }).join('') : '<div class="vazio">Nada neste mês com esse filtro.</div>'}
    </section>`;
  }).join('');
}
/** Lançamentos das contas (sem as compras do cartão) do mês escolhido e dos 2 anteriores. */
export const movimentosDoMes = estado => {
  const tipos = estado.mov.tipo === 'entrada' || estado.mov.tipo === 'saida' ? [estado.mov.tipo] : ['entrada', 'saida'];
  // os blocos seguem o mês em que o lançamento conta; dentro do bloco, os dias ficam em ordem
  return Array.from({ length: MESES_MOV }, (_, i) => store.somarMes(estado.mes, -i)).flatMap(mes =>
    tipos.flatMap(t => store.lancamentos(mes, t)).filter(t => !store.ehCartao(t.conta)).map(t => ({ ...t, _mes: mes }))
      .sort((a, b) => b.data.localeCompare(a.data) || b.valor - a.valor));
};

// ---------- Faturas do cartão ----------

/** "Fatura de novembro · fecha 08/12 · vence 15/12 · aberta" */
export function rotuloFatura(f) {
  const nome = nomeMes(f.mes).split(' ')[0].toLowerCase();
  const periodo = f.estimada ? `${dataCurta(f.inicio)} em diante · fechamento a informar`
    : `${f.inicio ? `${dataCurta(f.inicio)} a ` : `${f.aberta ? 'fecha' : 'fechou'} `}${dataCurta(f.fechamento)}`;
  return `Fatura de ${esc(nome)} · ${periodo}${f.vencimento ? ` · ${f.vencimento < store.hojeISO() ? 'venceu' : 'vence'} ${dataCurta(f.vencimento)}` : ''}${f.aberta ? ' · aberta' : ''}${f.manual ? ' · período seu' : ''}`;
}

// ---------- Cartões ----------

/** Seus cartões: limite, quanto já usou, a fatura atual e se entram nos resumos. */
export function paginaCartoes() {
  const lista = store.cartoes();
  if (!lista.length) return `<div class="vazio">Nenhum cartão ainda. Conecte o banco em Configurações → Open Finance ou lance uma compra numa conta "Cartão …".</div>`;
  const hoje = store.hojeISO();
  const bloco = conta => {
    const info = store.infoCartao(conta);
    const cr = info?.credito || null;
    const fora = store.cartaoForaDosResumos(conta);
    const fats = store.faturasDoCartao(conta);
    const atual = fats.find(x => x.aberta && !x.estimada) || fats.find(x => x.aberta) || fats.at(-1) || null;
    const temLimite = cr && cr.limite != null;
    const usado = temLimite && cr.disponivel != null ? cr.limite - cr.disponivel : null;
    const pctUso = temLimite && usado != null && cr.limite > 0 ? Math.min(1, Math.max(0, usado / cr.limite)) : null;
    const corUso = pctUso == null ? '' : pctUso >= 0.9 ? 'var(--vermelho)' : pctUso >= 0.7 ? 'var(--ouro)' : 'var(--primaria)';
    return `<section class="cartao cartao-cc ${fora ? 'cc-fora' : ''}">
      <div class="cc-topo">
        <div><h2>${esc(conta)}</h2><small class="sub">${esc(store.bancoDaConta(conta))}${info ? '' : ' · sem dados do banco'}</small></div>
        <span class="cc-status ${fora ? 'fora' : 'conta'}">${fora ? 'Fora dos resumos' : 'Conta nos resumos'}</span>
      </div>
      ${temLimite ? `
      <div class="cc-limite">
        <div><span class="kpi-rotulo">Limite</span><b>${brl(cr.limite)}</b></div>
        <div><span class="kpi-rotulo">Usado</span><b>${usado != null ? brl(usado) : '—'}</b></div>
        <div><span class="kpi-rotulo">Disponível</span><b class="pos">${cr.disponivel != null ? brl(cr.disponivel) : '—'}</b></div>
      </div>
      ${pctUso != null ? `<div class="cc-barra" role="img" aria-label="${pct(pctUso)} do limite usado"><i style="width:${(pctUso * 100).toFixed(1)}%;background:${corUso}"></i></div><small class="sub">${pct(pctUso)} do limite usado</small>` : ''}`
      : '<p class="nota">O banco não informou o limite deste cartão.</p>'}
      <div class="cc-datas">
        ${atual ? `<div><span class="kpi-rotulo">Fatura atual</span><b>${brl(atual.total)}</b><small class="sub">${esc(nomeCurtoFatura(atual))}${atual.aberta ? ' · aberta' : ''}</small></div>` : ''}
        ${cr?.fechamento ? `<div><span class="kpi-rotulo">Fechamento</span><b>${dataCurta(cr.fechamento)}</b></div>` : ''}
        ${cr?.vencimento ? `<div><span class="kpi-rotulo">Vencimento</span><b>${dataCurta(cr.vencimento)}</b><small class="sub">${cr.vencimento < hoje ? 'venceu' : 'a vencer'}</small></div>` : ''}
      </div>
      <label class="cc-chave">
        <input type="checkbox" role="switch" data-acao="cartao-conta" data-conta="${esc(conta)}" ${fora ? '' : 'checked'}>
        <span class="cc-trilho"><i></i></span>
        <span><b>Contar nos meus resumos</b><small>${fora ? 'Desligado: as compras e o pagamento da fatura deste cartão não entram no Início, em Categorias nem em Entradas e saídas. Continuam em Faturas e no Excel.' : 'Ligado: as compras deste cartão entram nas saídas do mês.'}</small></span>
      </label>
      <button class="link" data-acao="ver-faturas-cartao" data-conta="${esc(conta)}">Ver faturas →</button>
    </section>`;
  };
  return `<div class="grade-cartoes">${lista.map(bloco).join('')}</div>
    <p class="nota">Limite, disponível, fechamento e vencimento vêm do banco (Open Finance), da última busca.</p>`;
}

export const BOLETOS_FAT = '__boletos';
export const MESES_FATURAS = 3;

/** Faturas que aparecem: a aberta e as anteriores, só dos últimos 3 meses; a "próxima" só se já tiver compras. */
function faturasVisiveis(lista) {
  const hoje = store.hojeISO();
  const normais = lista.filter(x => !x.estimada && !(x.inicio && x.inicio > hoje && !x.itens.length)).slice(0, MESES_FATURAS);
  const proxima = lista.filter(x => x.estimada && x.itens.length);
  return [...proxima, ...normais];
}

/** A fatura escolhida no módulo Faturas (ou a aberta / a mais recente). */
export function faturaEscolhida(estado) {
  const cartoes = store.cartoes();
  if (estado.fat.conta === BOLETOS_FAT) return { cartoes, conta: BOLETOS_FAT, lista: [], f: null };
  const conta = cartoes.includes(estado.fat.conta) ? estado.fat.conta : cartoes[0];
  if (!conta) return { cartoes, conta: null, lista: [], f: null };
  const lista = faturasVisiveis(store.faturasDoCartao(conta));
  const f = lista.find(x => x.chave === estado.fat.chave) || lista.find(x => !x.estimada) || lista[0] || null;
  return { cartoes, conta, lista, f };
}

const nomeCurtoFatura = f => `${nomeMes(f.mes).split(' ')[0].slice(0, 3)}/${f.mes.slice(2, 4)}`;

/** Boletos pagos nos últimos 3 meses (cadastrados e os que vieram do banco), por mês. */
function paginaBoletosPagos(estado) {
  const meses = store.boletosPagos(store.mesAtual(), MESES_FATURAS);
  const busca = store.normalizar(estado.fat.busca);
  const filtra = l => (busca ? l.filter(t => store.normalizar(t.descricao).includes(busca)) : l);
  const total = meses.reduce((s, m) => s + m.total, 0);
  return `<section class="fatura">
    <header class="fatura-cab">
      <div><h3>Boletos pagos</h3><small>${esc(nomeMes(meses.at(-1).mes))} a ${esc(nomeMes(meses[0].mes))}</small></div>
      <div class="fatura-total"><span>Total</span><b>${brl(total)}</b></div>
    </header>
    <div class="fatura-acoes"><span class="sub">Boletos cadastrados no Valora e pagamentos de boleto que vieram do banco.</span>
      <span class="botoes"><button class="botao peq" data-acao="baixar-boletos" ${total ? '' : 'disabled'}>Baixar Excel</button></span></div>
    ${meses.map(m => `<div class="dia"><span>${esc(nomeMes(m.mes))}</span><span>${brl(m.total)}</span></div>
      <div class="lista">${filtra(m.itens).map(itemTransacao).join('') || '<div class="vazio">Nenhum boleto pago.</div>'}</div>`).join('')}
  </section>`;
}

/** Módulo Faturas: cada cartão com as faturas dos últimos 3 meses, e os boletos pagos. */
export function faturas(estado) {
  const { cartoes, conta, lista, f } = faturaEscolhida(estado);
  const abas = `<div class="seg seg-cartoes">${cartoes.map(c => `<button class="${c === conta ? 'ativo' : ''}" data-acao="fat-cartao" data-conta="${esc(c)}">${esc(c)}</button>`).join('')}<button class="${conta === BOLETOS_FAT ? 'ativo' : ''}" data-acao="fat-cartao" data-conta="${BOLETOS_FAT}">Boletos</button></div>`;
  const campoBusca = ph => `<div class="filtros-mov"><input class="busca" type="search" id="busca-fat" placeholder="${ph}" value="${esc(estado.fat.busca)}" aria-label="Buscar"></div>`;
  if (conta === BOLETOS_FAT) {
    return `<div class="grade-mov"><div>${abas}${campoBusca('Buscar nos boletos…')}<div id="fat-detalhe">${paginaBoletosPagos(estado)}</div>
      <p class="nota">O Excel baixado sai do Valora sem criptografia: guarde em local seguro.</p></div><aside class="lado-mov"></aside></div>`;
  }
  if (!conta) return `${abas}<div class="vazio">Nenhum cartão de crédito ainda. Quando um banco conectado mandar compras do cartão, as faturas aparecem aqui.</div>`;
  const busca = store.normalizar(estado.fat.busca);
  const filtra = l => (busca ? l.filter(t => store.normalizar(t.descricao).includes(busca)) : l);
  const fora = store.cartaoForaDosResumos(conta);

  const g = new Map();
  for (const t of (f?.itens || []).filter(t => t.tipo === 'saida' && t.categoria !== NAO_CONTAR)) {
    const x = g.get(t.categoria) || { nome: t.categoria, valor: 0 };
    x.valor += t.valor; g.set(t.categoria, x);
  }
  const cats = [...g.values()].sort((a, b) => b.valor - a.valor);
  const totalCats = cats.reduce((s, c) => s + c.valor, 0);

  const detalhe = f => {
    const i = f.info || {};
    const semDatas = !i.fechamento && !f.manual && !f.estimada;
    const falta = f.totalBanco != null ? Math.round((f.totalBanco - f.total) * 100) / 100 : 0;
    return `<section class="fatura">
      <header class="fatura-cab">
        <div><h3>${esc(f.conta)}${fora ? ' <span class="tag">fora dos resumos</span>' : ''}</h3><small>${rotuloFatura(f)}</small></div>
        <div class="fatura-total"><span>Itens</span><b>${brl(f.total)}</b>${f.pago ? `<small>${brl(f.pago)} pago</small>` : ''}</div>
        ${f.totalBanco != null ? `<div class="fatura-total"><span>${f.aberta ? 'Banco informa agora' : 'Total no banco'}</span><b>${brl(f.totalBanco)}</b></div>` : ''}
        ${i.limite != null ? `<div class="fatura-total"><span>Limite</span><b>${brl(i.limite)}</b>${i.disponivel != null ? `<small>${brl(i.disponivel)} livre</small>` : ''}</div>` : ''}
      </header>
      <div class="fatura-acoes">
        ${f.pendentes ? `<span class="sub">${f.pendentes} ${f.pendentes === 1 ? 'compra pendente' : 'compras pendentes'} no banco (${brl(f.totalPendentes)})</span>` : '<span></span>'}
        <span class="botoes">
          <button class="botao sec peq" data-acao="periodo-fatura" data-conta="${esc(f.conta)}" data-chave="${esc(f.chave)}">${f.manual ? 'Editar período' : 'Período da fatura'}</button>
          <button class="botao peq" data-acao="baixar-fatura" data-conta="${esc(f.conta)}" data-chave="${esc(f.chave)}" ${f.itens.length ? '' : 'disabled'}>Baixar Excel</button>
        </span>
      </div>
      ${semDatas ? `<p class="nota fatura-aviso">O banco não informou o fechamento deste cartão, então esta fatura está separada pelo mês do calendário. Clique em <b>Período da fatura</b> e informe o início e o fechamento.</p>` : ''}
      ${falta > 1 ? `<p class="nota fatura-aviso">O banco informa ${brl(falta)} a mais do que os itens que ele mandou. Essas compras ainda não chegaram item a item pelo Open Finance.</p>` : ''}
      <div class="lista">${filtra(f.itens).map(itemTransacao).join('') || (f.itens.length ? '<div class="vazio">Nada com essa busca.</div>' : '')}</div>
      ${!f.itens.length ? '<div class="vazio">O banco ainda não mandou os itens desta fatura.</div>' : ''}
    </section>`;
  };

  return `
  <div class="grade-mov">
    <div>
      ${abas}
      <div class="chips faturas-lista" aria-label="Faturas de ${esc(conta)}">
        ${lista.map(x => `<button class="chip ${f && x.chave === f.chave ? 'ativo' : ''}" data-acao="fat-escolher" data-chave="${esc(x.chave)}" title="${esc(rotuloFatura(x))}">${esc(nomeCurtoFatura(x))}${x.estimada ? ' · próxima' : x.aberta ? ' · aberta' : ''} <b>${brl(x.total)}</b></button>`).join('')}
      </div>
      ${campoBusca('Buscar nesta fatura…')}
      <div id="fat-detalhe">${f ? detalhe(f) : '<div class="vazio">Nenhuma fatura neste cartão nos últimos 3 meses.</div>'}</div>
      ${fora ? `<div class="fora-resumos">Este cartão está <b>fora dos seus resumos</b>: as compras aparecem aqui e no Excel, mas não entram no Início, em Categorias nem em Entradas e saídas. <button class="link" data-pagina="cartoes">Mudar em Cartões</button></div>` : ''}
      <p class="nota">Aparecem as faturas dos últimos 3 meses. Cada fatura vai do início ao fechamento (a de novembro é a que fecha no começo de dezembro). O Excel baixado sai do Valora sem criptografia: guarde em local seguro.</p>
    </div>
    <aside class="lado-mov">
      <section class="cartao"><h2>Por categoria</h2>
        <p class="nota">${f ? esc(rotuloFatura(f).split(' · ')[0]) : ''}</p>
        ${cats.map(c => `<div class="cat-linha">
          <span class="cat-topo"><span class="cat-nome"><span class="bolinha" style="background:${c.nome ? corTema(store.corDaCategoria(c.nome, 'saida')) : 'var(--amarelo)'}"></span>${esc(nomeCat(c.nome))}</span><span class="cat-valor">${brl(c.valor)}</span></span>
          <span class="barra"><i style="width:${(c.valor / Math.max(1, totalCats)) * 100}%;background:${c.nome ? corTema(store.corDaCategoria(c.nome, 'saida')) : 'var(--amarelo)'}"></i></span>
          <span class="cat-info">${pct(c.valor / Math.max(1, totalCats))}</span>
        </div>`).join('') || '<div class="nota">Sem compras nesta fatura.</div>'}
      </section>
    </aside>
  </div>`;
}

/** Só a lista (para a busca não perder o foco do campo). */
export function listaAtual(estado) {
  if (estado.pagina !== 'faturas') return listaMovimentos(movimentosDoMes(estado), estado.mov);
  const tmp = document.createElement('div');
  tmp.innerHTML = faturas(estado);
  return tmp.querySelector('#fat-detalhe').innerHTML;
}

// ---------- Categorias (custos do mês) ----------
export function custos(estado) {
  const r = store.resumo(estado.mes);
  const d = store.dados();
  const cats = r.categoriasSaida.filter(c => c.nome);
  const semCat = r.categoriasSaida.find(c => !c.nome);
  // a reserva (aplicações) é dinheiro guardado, não custo: fica fora dos totais
  const custo = cats.filter(c => !c.reserva);
  const estimado = custo.reduce((s, c) => s + (c.orcamento || 0), 0);
  const real = custo.reduce((s, c) => s + c.gasto, 0) + (semCat?.gasto || 0);
  const previsto = custo.reduce((s, c) => s + c.previsto, 0);
  const restante = estimado - real - previsto;
  const temReserva = d.categorias.saida.some(c => c.reserva);

  const linha = c => {
    const s = situacao(c, r.progressoMes);
    const rest = c.reserva
      ? (c.orcamento ? (c.total >= c.orcamento ? '<span class="pos">completa</span>' : brl(c.orcamento - c.total)) : '—')
      : c.orcamento ? (c.total > c.orcamento ? `<span class="neg">−${brl(c.total - c.orcamento)}</span>` : brl(c.orcamento - c.total)) : '—';
    const n = (rot, v, cls = '') => `<span class="tc-num ${cls}"><span class="tc-rotulo">${rot}</span><span>${v}</span></span>`;
    return `<button class="tc-linha ${c.reserva ? 'reserva' : ''}" data-acao="ver-categoria" data-nome="${esc(c.nome)}">
      <span class="tc-cat"><span class="item-icone" style="background:${corTema(c.cor)}">${esc(iniciais(c.nome))}</span>
        <span><b>${esc(c.nome)}</b><small>${c.reserva ? (r.reserva?.sobra < 0 ? `este mês não sobra: passou ${brl(-r.reserva.sobra)}` : 'salário − as outras categorias') : c.orcamento ? `${pct(c.total / c.orcamento)} do estimado` : 'sem valor estimado'}</small></span></span>
      ${n(c.reserva ? 'Dá para guardar' : 'Estimado', c.orcamento ? brl(c.orcamento) : '—')}
      ${n(c.reserva ? 'Guardado' : 'Gasto real', brl(c.gasto))}
      ${n('A pagar', c.previsto ? brl(c.previsto) : '—', 'tc-apagar')}
      ${n(c.reserva ? 'Falta' : 'Restante', rest)}
      <span class="tc-barra">${barraProgresso(c, r.progressoMes, { reserva: c.reserva })}</span>
      <span class="tc-status tc-status-cel status-${s.cls}"><i></i>${s.txt}</span>
    </button>`;
  };

  return `
  ${temReserva ? '' : avisoSugeridas()}
  <div class="resumo-custos">
    <div class="rc"><span>Estimado no mês</span><b>${brl(estimado)}</b></div>
    <div class="rc"><span>Gasto real</span><b>${brl(real)}</b>${previsto ? `<small>+ ${brl(previsto)} a pagar</small>` : ''}</div>
    <div class="rc"><span>${restante >= 0 ? 'Restante do estimado' : 'Acima do estimado'}</span><b class="${restante < 0 ? 'neg' : 'ouro-txt'}">${brl(Math.abs(restante))}</b></div>
    <div class="rc mes-prog"><span>${r.diaHoje ? `Dia ${r.diaHoje} de ${r.dias}` : r.progressoMes >= 1 ? 'Mês encerrado' : 'Mês futuro'}</span>
      <span class="barra"><i style="width:${r.progressoMes * 100}%;background:var(--ouro)"></i></span>
      <small>${r.diasRestantes ? `${r.diasRestantes} ${r.diasRestantes === 1 ? 'dia restante' : 'dias restantes'}` : ''}</small></div>
  </div>
  <div class="tabela-custos" role="table">
    <div class="tc-cab" role="row"><span>Categoria</span><span class="tc-num">Estimado</span><span class="tc-num">Gasto real</span><span class="tc-num tc-apagar">A pagar</span><span class="tc-num">Restante</span><span>Progresso</span><span>Situação</span></div>
    ${cats.map(linha).join('')}
    ${semCat?.gasto ? `<button class="tc-linha" data-acao="ver-classificar">
      <span class="tc-cat"><span class="item-icone" style="background:var(--amarelo)">?</span><span><b>A classificar</b><small>clique para classificar</small></span></span>
      <span class="tc-num"><span class="tc-rotulo">Estimado</span><span>—</span></span>
      <span class="tc-num"><span class="tc-rotulo">Gasto real</span><span>${brl(semCat.gasto)}</span></span>
      <span class="tc-num tc-apagar"><span class="tc-rotulo">A pagar</span><span>—</span></span>
      <span class="tc-num"><span class="tc-rotulo">Restante</span><span>—</span></span>
      <span class="tc-barra"></span>
      <span class="tc-status tc-status-cel status-amarelo"><i></i>Sem categoria</span>
    </button>` : ''}
  </div>
  <div class="tc-acoes"><button class="botao sec" data-acao="nova-categoria" data-tipo="saida">+ Nova categoria</button></div>`;
}

/** Contas antigas (sem a reserva): convite para incluir as categorias sugeridas. */
function avisoExemplo() {
  return store.temExemplo() ? `<div class="aviso-sugeridas"><span><b>Dados de exemplo</b>Há lançamentos e boletos inventados misturados aqui. Remova para ficar só com os seus (bancos conectados, categorias e regras ficam).</span>
    <button class="botao" data-acao="remover-exemplo">Remover dados de exemplo</button></div>` : '';
}

function avisoSugeridas() {
  return `<div class="aviso-sugeridas"><span><b>Categorias sugeridas</b>Sua conta ainda usa as categorias antigas. Inclua Casa, Moto, Mercado, Boletos, Diversão e Reserva de emergência (com as regras). Nada é apagado: depois você exclui as antigas que não quiser.</span>
    <button class="botao" data-acao="usar-sugeridas">Incluir categorias sugeridas</button></div>`;
}

/** Faixa discreta quando o Open Finance está em pausa (a Pluggy recusou, o administrador pausou ou pediu tempo). */
function faixaPausa() {
  const of = store.dados().config.openFinance || {};
  const p = pausaGeral(of, store.conexoes());
  if (!p) return '';
  const t = textoPausa(p.codigo, of.papel);
  return `<button class="faixa-pausa" data-acao="ver-pausa"><span class="fp-ic" aria-hidden="true">‖</span>
    <span><b>${esc(t.titulo)}</b><small>Seus dados estão salvos · toque para ver o que fazer</small></span><span class="fb-seta">›</span></button>`;
}

// ---------- Compras planejadas ----------
/** Quando a compra cabe: "Dá este mês", "Em março" ou "Não cabe em 2 anos". */
export function quandoCabe(p, atual = store.mesAtual(), { curto = false } = {}) {
  if (!(p.item.valor > 0)) return { cls: '', txt: 'Informe o valor' };
  if (p.mes == null) return { cls: 'vermelho', txt: `Não cabe em ${compras.HORIZONTE / 12} anos` };
  if (curto && p.k > 0) return { cls: p.atraso > 0 ? 'amarelo' : 'azul', txt: `${p.atraso > 0 ? 'Só em' : 'Em'} ${mesCurto(p.mes).toLowerCase()}/${p.mes.slice(2, 4)}` };
  const nome = p.mes.slice(0, 4) === atual.slice(0, 4) ? nomeMes(p.mes).replace(/ de \d{4}$|\s\d{4}$/, '') : nomeMes(p.mes);
  if (p.k === 0) return { cls: 'verde', txt: 'Dá este mês' };
  return { cls: p.atraso > 0 ? 'amarelo' : 'azul', txt: `${p.atraso > 0 ? 'Só em' : 'Em'} ${nome.toLowerCase()}${p.atraso > 0 ? ` (${p.atraso} ${p.atraso === 1 ? 'mês' : 'meses'} depois)` : ''}` };
}
const formaCompra = it => (it.parcelas > 1 ? `${it.parcelas}× de ${brl(it.valor / it.parcelas)}` : 'à vista');

export function paginaCompras() {
  const atual = store.mesAtual();
  const pend = compras.pendentes();
  const feitas = compras.compradas();
  const pr = compras.projetar();
  const b = pr.base;
  const totalLista = pend.reduce((s, i) => s + i.valor, 0);
  const ultimo = pr.plano.every(p => p.mes) && pr.plano.length ? pr.plano.reduce((m, p) => (p.mes > m ? p.mes : m), atual) : null;
  const fonte = {
    salario: 'o salário informado', media: `a média de ${b.meses.map(m => mesCurto(m).toLowerCase()).join(', ')}`,
    estimado: 'a soma das categorias', manual: 'o valor que você informou', sem: 'sem dados ainda',
  };

  if (!pend.length && !feitas.length) {
    return `<div class="cartao boas-vindas">
      <div class="bv-icone">🛒</div>
      <h2>O que você quer comprar?</h2>
      <p class="nota">Anote o que pretende comprar e quanto custa. O Valora olha o que entra e o que sai por mês e mostra se dá para comprar agora ou em que mês vai caber, sem apertar as outras contas.</p>
      <div class="botoes centro"><button class="botao" data-acao="nova-compra">Adicionar a primeira compra</button></div>
      <p class="nota cp-base">Conta usada: entra ${brl(b.entrada)} (${fonte[b.fonteEntrada]}) e sai ≈ ${brl(b.gasto)} (${fonte[b.fonteGasto]}) · <button class="link" data-acao="base-compras">ajustar</button></p>
    </div>`;
  }

  const linha = (p, i) => {
    const it = p.item, q = quandoCabe(p, atual, { curto: true });
    return `<div class="cp-linha">
      <span class="cp-ordem">
        <button class="cp-seta" data-acao="mover-compra" data-id="${esc(it.id)}" data-passo="-1" ${i === 0 ? 'disabled' : ''} aria-label="Subir prioridade">▲</button>
        <button class="cp-seta" data-acao="mover-compra" data-id="${esc(it.id)}" data-passo="1" ${i === pr.plano.length - 1 ? 'disabled' : ''} aria-label="Descer prioridade">▼</button>
      </span>
      <button class="cp-meio" data-acao="editar-compra" data-id="${esc(it.id)}">
        <span class="item-desc">${esc(it.nome)}</span>
        <span class="item-sub">${formaCompra(it)}${it.desejado ? ` · quero em ${esc(mesCurto(it.desejado).toLowerCase())}/${it.desejado.slice(2, 4)}` : ''}</span>
      </button>
      <span class="cp-fim"><b>${brl(it.valor)}</b><span class="cp-quando status-${q.cls}"><i></i>${esc(q.txt)}</span></span>
    </div>`;
  };

  // linha do tempo: só os meses com compra
  const porMes = new Map();
  pr.plano.filter(p => p.mes).forEach(p => porMes.set(p.mes, [...(porMes.get(p.mes) || []), p]));
  const tempo = [...porMes.keys()].sort().map(m => {
    const l = pr.linha.find(x => x.mes === m);
    const itens = porMes.get(m);
    return `<div class="cp-mes">
      <div class="cp-mes-nome"><b>${esc(nomeMes(m))}</b><small>${m === atual ? 'este mês' : ''}</small></div>
      <div class="cp-mes-itens">${itens.map(p => `<span>${esc(p.item.nome)} <small>${p.item.parcelas > 1 ? `1ª de ${p.item.parcelas} · ${brl(p.parcela)}` : brl(p.item.valor)}</small></span>`).join('')}
        <small class="cp-sobra">Sobra no fim do mês: ${brl(l?.acumulado ?? 0)}</small></div>
    </div>`;
  }).join('');

  return `
  <div class="resumo-custos cp-resumo">
    <div class="rc"><span>Dá para gastar hoje</span><b class="${pr.cabeHoje > 0 ? 'ouro-txt' : ''}">${brl(pr.cabeHoje)}</b><small>sem atrasar a lista</small></div>
    <div class="rc"><span>Sobra por mês</span><b class="${b.sobra < 0 ? 'neg' : ''}">${brl(b.sobra)}</b><small>entra − sai${b.folga ? ' − folga' : ''}</small></div>
    <div class="rc"><span>Total da lista</span><b>${brl(totalLista)}</b><small>${pend.length} ${pend.length === 1 ? 'item' : 'itens'}</small></div>
    <div class="rc"><span>Tudo comprado</span><b>${ultimo ? esc(mesCurto(ultimo)) + (ultimo.slice(0, 4) !== atual.slice(0, 4) ? `/${ultimo.slice(2, 4)}` : '') : pend.length ? '—' : 'pronto'}</b><small>${ultimo ? (ultimo === atual ? 'este mês' : 'no ritmo de hoje') : pend.length ? 'algo não cabe' : ''}</small></div>
  </div>
  <p class="nota cp-base">Conta usada: entra ${brl(b.entrada)} por mês (${fonte[b.fonteEntrada]}) e sai ≈ ${brl(b.gasto)} (${fonte[b.fonteGasto]})${b.folga ? `, guardando ${brl(b.folga)} de folga` : ''}. O que sobra num mês passa para o seguinte. · <button class="link" data-acao="base-compras">ajustar</button></p>

  <section class="cartao">
    <div class="cartao-topo"><h2>Lista de compras</h2><button class="botao" data-acao="nova-compra">+ Adicionar</button></div>
    ${pend.length ? `<p class="nota">A ordem é a prioridade: o dinheiro vai primeiro para quem está em cima. Toque numa compra para editar ou marcar como comprada.</p>
    <div class="cp-lista">${pr.plano.map(linha).join('')}</div>` : '<div class="vazio">Nada na lista. Tudo comprado!</div>'}
  </section>

  ${tempo ? `<section class="cartao"><h2>Quando comprar</h2><div class="cp-tempo">${tempo}</div></section>` : ''}

  ${feitas.length ? `<section class="cartao"><h2>Já comprei</h2><div class="lista">${feitas.map(it => `<button class="item" data-acao="editar-compra" data-id="${esc(it.id)}">
      <span class="item-icone" style="background:var(--verde)">✓</span>
      <span class="item-meio"><span class="item-desc">${esc(it.nome)}</span><span class="item-sub">comprado em ${dataCurta(it.comprado.data)} · ${formaCompra(it)}</span></span>
      <span class="item-valor">${brl(it.valor)}</span></button>`).join('')}</div></section>` : ''}`;
}

// ---------- Open Finance (bancos e boletos) · aba de Configurações ----------
export function bancos(estado) {
  const itens = store.boletosDoMes(estado.mes);
  const total = itens.reduce((s, b) => s + b.valor, 0);
  const pago = itens.filter(b => b.pagamento).reduce((s, b) => s + b.valor, 0);
  const contas = store.contasDisponiveis().filter(c => c !== 'Boleto');
  const cx = store.conexoes();
  const porConta = c => {
    const l = store.dados().transacoes.filter(t => (t.conta || 'Sem conta') === c && t.data.startsWith(estado.mes) && t.categoria !== NAO_CONTAR);
    return { n: l.length, saidas: l.filter(t => t.tipo === 'saida').reduce((s, t) => s + t.valor, 0), entradas: l.filter(t => t.tipo === 'entrada').reduce((s, t) => s + t.valor, 0) };
  };
  return `
  <section class="cartao">
    <div class="cartao-topo"><h2>Bancos conectados</h2>
      <span class="botoes">${cx.length ? `<button class="botao sec peq" data-acao="buscar-todos" ${estado.buscando.size ? 'disabled' : ''}>↻ Buscar todos</button>` : ''}<button class="botao peq" data-acao="conectar-banco">+ Conectar banco</button></span></div>
    ${faixaPausa()}
    ${cx.length ? `<div class="conexoes">${cx.map(c => linhaConexao(c, estado)).join('')}</div>
      <p class="nota">O MeuPluggy lê cada banco uma vez a cada 24 horas, sempre por volta do mesmo horário (isso não dá para mudar). O Valora busca sozinho uns 15 minutos depois dessa leitura, se estiver aberto; se não estiver, busca quando você abrir. O botão “Buscar” traz na hora o que o MeuPluggy já leu. Os lançamentos chegam, passam pelas suas regras e são cifrados antes de ir para a nuvem.</p>`
    : `<div class="passos-of">
        <p class="nota">O Valora lê seus bancos pelo <b>Open Finance</b>, usando o <b>Meu Pluggy</b> (grátis). Sem IA: os lançamentos chegam e passam pelas suas regras de categoria.</p>
        <button class="botao largo" data-acao="conectar-banco">Conectar meus bancos</button>
      </div>`}
    ${chaveLinha()}
  </section>
  ${cartaoConvites()}

  <section class="cartao">
    <div class="cartao-topo"><h2>Contas vistas nos lançamentos</h2><small class="sub">${esc(nomeMes(estado.mes))}</small></div>
    ${contas.length ? `<div class="tabela-contas">${contas.map(c => { const x = porConta(c); return `<button class="conta-linha" data-acao="fatura-conta" data-conta="${esc(c)}">
      <span class="item-icone" style="background:var(--marinho-2)">${esc(iniciais(c))}</span>
      <span class="item-meio"><span class="item-desc">${esc(c)}</span><span class="item-sub">${x.n} ${x.n === 1 ? 'lançamento' : 'lançamentos'} · ver fatura/extrato</span></span>
      <span class="conta-valores"><span class="pos">+ ${brl(x.entradas)}</span><span>− ${brl(x.saidas)}</span></span>
    </button>`; }).join('')}</div>` : '<div class="nota">Nenhuma conta ainda.</div>'}
  </section>

  <section class="cartao">
    <div class="cartao-topo"><h2>Boletos e contas fora da fatura</h2><button class="botao peq" data-acao="novo-boleto">+ Incluir</button></div>
    <p class="nota">Aluguel, escola, IPVA, carnês… Quando o banco mostrar um pagamento com o mesmo valor, o boleto fica pago sozinho.</p>
    <div class="grade3">
      <div class="mini"><div class="rotulo">No mês</div><div class="valor">${brl(total)}</div></div>
      <div class="mini"><div class="rotulo">Pago</div><div class="valor pos">${brl(pago)}</div></div>
      <div class="mini"><div class="rotulo">A pagar</div><div class="valor ${total - pago > 0 ? 'neg' : ''}">${brl(total - pago)}</div></div>
    </div>
    ${itens.length ? `<div class="lista">${itens.map(itemBoleto).join('')}</div>` : '<div class="vazio">Nenhum boleto neste mês.</div>'}
  </section>`;
}

const hora = iso => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const diaEHora = iso => {
  const x = new Date(iso), hoje = new Date();
  const ontem = new Date(); ontem.setDate(hoje.getDate() - 1);
  const amanha = new Date(); amanha.setDate(hoje.getDate() + 1);
  const dia = x.toDateString() === hoje.toDateString() ? 'hoje' : x.toDateString() === ontem.toDateString() ? 'ontem'
    : x.toDateString() === amanha.toDateString() ? 'amanhã' : dataCurta(`${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`);
  return `${dia} às ${hora(iso)}`;
};

/** Início: quando os bancos foram lidos, botão de atualizar e o salário do mês. */
function faixaBancos(estado) {
  const cx = store.conexoes();
  const sal = store.salarioDoMes(estado.mes);
  const temSalario = sal.esperado > 0 || sal.itens.length;
  if (!cx.length && !temSalario) return '';
  const buscando = cx.some(c => estado.buscando.has(c.id));
  const ultima = cx.map(c => c.ultimaBusca).filter(Boolean).sort().at(0); // a mais antiga entre os bancos
  const erros = cx.filter(c => c.ultimoErro).length;
  const prox = proximaBuscaGeral(cx);
  const proxima = prox ? diaEHora(prox.toISOString()) : new Date().getHours() < 8 ? 'às 8h' : new Date().getHours() < 15 ? 'às 15h' : 'amanhã às 8h';
  const salTxt = !temSalario ? '' : !sal.esperado ? `${brl(sal.recebido)} recebido`
    : `${brl(sal.recebido)} de ${brl(sal.esperado)}${sal.diferenca > 0 ? ` · <span class="pos">+${brl(sal.diferenca)} extra</span>` : ''}`;
  return `<div class="faixa-bancos">
    ${cx.length ? `<div class="fb-bancos">
      <span class="fb-ic ${erros ? 'erro' : ''}" aria-hidden="true">${buscando ? '↻' : erros ? '!' : '✓'}</span>
      <span><b>${buscando ? 'Buscando nos bancos…' : ultima ? `Bancos lidos ${diaEHora(ultima)}` : 'Bancos ainda não lidos'}</b>
        <small>${erros ? `${erros} com erro · ` : ''}busca sozinho logo depois que o MeuPluggy lê cada banco · próxima ${proxima}</small></span>
      <button class="botao sec peq" data-acao="buscar-todos" ${buscando ? 'disabled' : ''}>↻ Atualizar</button>
    </div>` : ''}
    ${temSalario ? `<button class="fb-salario" data-acao="ver-salario"><span><b>Salário de ${esc(nomeMes(estado.mes).split(' ')[0].toLowerCase())}</b><small>${salTxt}</small></span><span class="fb-seta">›</span></button>` : ''}
  </div>`;
}

const haQuanto = iso => {
  if (!iso) return 'nunca';
  const min = Math.round((Date.now() - new Date(iso)) / 60000);
  if (min < 1) return 'agora';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return `há ${d} ${d === 1 ? 'dia' : 'dias'}`;
};

/** Só para o dono: convidar poucas pessoas próximas (cada uma com a própria conta e os próprios bancos). */
function cartaoConvites() {
  const of = store.dados().config.openFinance || {};
  if (of.papel !== 'dono') return '';
  const lista = of.convites || [];
  return `<section class="cartao">
    <div class="cartao-topo"><h2>Convidar pessoas</h2><button class="botao peq" data-acao="novo-convite">+ Convidar</button></div>
    <p class="nota">Para poucas pessoas próximas. Cada uma cria a própria conta e conecta os próprios bancos; ninguém vê os dados de ninguém, nem você.</p>
    ${lista.length ? `<div class="convites">${lista.map(c => `<div class="convite-linha">
      <span class="item-icone" style="background:var(--marinho-2)">${esc(iniciais(c.nome || '?'))}</span>
      <span class="item-meio"><span class="item-desc">${esc(c.nome || 'Convite')}</span><span class="item-sub">criado em ${esc(new Date(c.criadoEm).toLocaleDateString('pt-BR'))} · <span class="mono">${esc(c.codigo)}</span></span></span>
      <span class="botoes"><button class="botao sec peq" data-acao="enviar-convite" data-id="${esc(c.id)}">Enviar</button>
      <button class="botao sec peq" data-acao="revogar-convite" data-id="${esc(c.id)}" title="Tirar o acesso">✕</button></span>
    </div>`).join('')}</div>` : ''}
  </section>`;
}

/** Linha discreta: qual chave da Pluggy as conexões novas usam. */
function chaveLinha() {
  const of = store.dados().config.openFinance || {};
  const propria = of.usarPropria && of.propria?.clientId;
  return `<p class="as-rodape">Chave da Pluggy: ${propria ? 'a sua' : 'do Valora'} · <a href="#" data-acao="chave-propria">${propria ? 'alterar' : 'usar a minha'}</a></p>`;
}

function linhaConexao(c, estado) {
  const buscando = estado.buscando.has(c.id);
  const ok = c.status === 'UPDATED' && !c.ultimoErro;
  return `<div class="conexao">
    <span class="banco-ic ${ok ? 'ok' : ''}">🏦</span>
    <span class="conexao-meio">
      <b>${esc(c.nome)}</b>${c.banco && c.banco !== c.nome ? ` <small class="sub">${esc(c.banco)}</small>` : ''}
      <small class="${c.ultimoErro ? 'neg' : ok ? 'pos' : 'status-amarelo'}">${buscando ? 'Buscando…' : esc(c.ultimoErro || nomeStatus(c.status))}</small>
      <small class="sub">Última busca ${haQuanto(c.ultimaBusca)}${c.atualizadoNoBanco ? ` · MeuPluggy leu o banco ${diaEHora(c.atualizadoNoBanco)}${proximaLeitura(c) ? ` (próxima leitura por volta de ${hora(new Date(proximaLeitura(c).getTime() - 15 * 60e3).toISOString())})` : ''}` : ''}${c.ultimasNovas != null ? ` · ${c.ultimasNovas} ${c.ultimasNovas === 1 ? 'novo' : 'novos'} na última busca` : ''}</small>
      ${(c.contas || []).length ? `<span class="conexao-contas">${c.contas.map(k => `<span>${esc(k.nome)}${k.saldo != null ? ` <b>${brl(k.saldo)}</b>` : ''}${k.recebidos != null ? `<small class="sub">${k.recebidos} ${k.recebidos === 1 ? 'lançamento' : 'lançamentos'} na busca${k.pendentes ? ` · ${k.pendentes} pendentes${k.cartao ? '' : ' (entram quando o banco confirmar)'}` : ''}${k.de ? ` · ${dataCurta(k.de)} a ${dataCurta(k.ate)}` : ''}</small>` : ''}</span>`).join('')}</span>` : ''}
    </span>
    <span class="botoes">
      <button class="botao sec peq" data-acao="buscar-conexao" data-id="${esc(c.id)}" ${buscando ? 'disabled' : ''}>${buscando ? 'Buscando…' : '↻ Buscar'}</button>
      <button class="botao sec peq" data-acao="editar-conexao" data-id="${esc(c.id)}">Editar</button>
    </span>
  </div>`;
}

// ---------- Configurações ----------
export const ABAS_CONFIG = { conta: 'Conta', bancos: 'Open Finance', mes: 'Meu mês', categorias: 'Categorias', regras: 'Regras', sobre: 'Sobre' };

// Texto do "Sobre": vem de sobre.json, que é publicado com o site mas fica fora do repositório.
const SOBRE_PADRAO = 'Valora é um app de controle financeiro pessoal: junta contas e cartões pelo Open Finance, separa os gastos por categoria e mostra quanto ainda dá para gastar no mês. Os dados ficam cifrados no seu aparelho. Desenvolvido por GuisBraz.';
let sobreTexto = '';
export const textoSobre = () => sobreTexto || SOBRE_PADRAO;
export function definirSobre(j) { if (j && typeof j.texto === 'string') sobreTexto = j.texto.trim(); }

export function config(estado, sessao) {
  const d = store.dados();
  const aba = ABAS_CONFIG[estado.cfgAba] ? estado.cfgAba : 'conta';
  const demo = sessao?.nuvem.demonstracao;
  const descTipo = { entrada: 'entradas', saida: 'saídas', ambos: 'entradas e saídas' };
  const abas = `<nav class="abas-cfg" aria-label="Páginas de configurações">${Object.entries(ABAS_CONFIG).map(([k, nome]) =>
    `<button class="${k === aba ? 'ativa' : ''}" data-acao="aba-config" data-aba="${k}" ${k === aba ? 'aria-current="page"' : ''}>${nome}</button>`).join('')}</nav>`;
  const linhaCat = tipo => c => `<div class="linha-cfg"><span class="cat-nome"><span class="bolinha" style="background:${corTema(c.cor)}"></span>${esc(c.nome)}${tipo === 'saida' ? `<small class="sub">${c.reserva ? 'reserva · salário − as outras categorias' : c.orcamento ? `estimado ${brl(c.orcamento)}` : ''}</small>` : ''}</span><button class="botao sec peq" data-acao="editar-categoria" data-tipo="${tipo}" data-nome="${esc(c.nome)}">Editar</button></div>`;

  const paginas = {
    conta: `
  <section class="cartao">
    <h2>Conta ${demo ? '<span class="selo">demonstração</span>' : ''}</h2>
    <div class="linha-cfg"><span>Nome<small>Usado na saudação</small></span><button class="botao sec peq" data-acao="editar-config">${esc(d.config.nome || 'Definir')}</button></div>
    <div class="linha-cfg"><span>E-mail<small>${esc(sessao?.usuario?.email || '')}</small></span></div>
    ${!demo && (estado.digitalOk || sessao?.digitalAtiva) ? `<div class="linha-cfg"><span>Digital neste aparelho<small>${sessao.digitalAtiva ? 'Ativa: a digital (ou rosto / PIN) abre o Valora aqui' : 'Abra o Valora com a digital em vez da senha'}</small></span>
      <button class="botao ${sessao.digitalAtiva ? 'sec' : ''} peq" data-acao="${sessao.digitalAtiva ? 'desativar-digital' : 'ativar-digital'}">${sessao.digitalAtiva ? 'Desativar' : 'Ativar'}</button></div>` : ''}
    <div class="botoes">
      ${demo ? '' : '<button class="botao sec" data-acao="trocar-senha">Trocar senha</button>'}
      <button class="botao sec" data-acao="bloquear">Bloquear agora</button>
      <button class="botao perigo" data-acao="sair">Sair</button>
    </div>
  </section>
  <section class="cartao">
    <h2>Dados</h2>
    <p class="nota">Tudo fica salvo na nuvem, cifrado. Planilhas e backups baixados ficam abertos no aparelho.</p>
    <div class="botoes">
      <button class="botao sec" data-acao="exportar-backup">Baixar backup</button>
      <button class="botao sec" data-acao="importar-backup">Restaurar backup</button>
      ${store.temExemplo() ? '<button class="botao sec" data-acao="remover-exemplo">Remover dados de exemplo</button>' : '<button class="botao sec" data-acao="exemplo">Dados de exemplo</button>'}
      <button class="botao perigo" data-acao="apagar-tudo">Apagar tudo</button>
    </div>
  </section>`,
    mes: `
  <section class="cartao">
    <h2>Meu mês</h2>
    <div class="linha-cfg"><span>Salário<small>${(() => { const sc = store.salarioCfg(); return sc.adiantamento || sc.liquido ? `${sc.adiantamento ? `adiantamento ${brl(sc.adiantamento)} (dia ${sc.diaAdiantamento}, conta no mês seguinte) + ` : ''}líquido ${brl(sc.liquido)} (dia ${sc.diaPagamento})${sc.texto ? ` · “${esc(sc.texto)}”${sc.conta ? ` no ${esc(sc.conta)}` : ''}` : ''}` : 'Conta como “a receber” até cair e é a base da reserva de emergência'; })()}</small></span><button class="botao sec peq" data-acao="editar-salario">${brl(store.salarioEsperado())}</button></div>
    <div class="linha-cfg"><span>Transferências entre minhas contas<small>${d.config.titular ? 'Lançamentos que citam você e pares entre seus bancos não contam' : 'Informe seu nome para não contar Pix e transferências entre seus bancos'}</small></span><button class="botao sec peq" data-acao="editar-titular">${d.config.titular ? 'Ativo' : 'Configurar'}</button></div>
    <div class="linha-cfg"><span>Valores estimados por categoria<small>Ficam em Categorias</small></span><button class="botao sec peq" data-pagina="custos">Abrir</button></div>
  </section>`,
    categorias: `
  <section class="cartao">
    <h2>Categorias de saída <button class="link" data-acao="nova-categoria" data-tipo="saida">+ Nova</button></h2>
    ${d.categorias.saida.map(linhaCat('saida')).join('')}
  </section>
  <section class="cartao">
    <h2>Categorias de entrada <button class="link" data-acao="nova-categoria" data-tipo="entrada">+ Nova</button></h2>
    ${d.categorias.entrada.map(linhaCat('entrada')).join('')}
  </section>`,
    regras: `
  <section class="cartao">
    <h2>Regras de categoria <button class="link" data-acao="nova-regra">+ Nova</button></h2>
    <p class="nota">Sem IA: se a descrição contém o texto, o lançamento vai para a categoria. A primeira regra que bater vale.</p>
    <div class="regras">${d.regras.map(r => `<div class="linha-cfg">
      <span><span><b>${esc(r.texto)}</b> → ${esc(r.categoria)}</span><small>${descTipo[r.tipo]}${r.conta ? ` · só ${esc(r.conta)}` : ''}</small></span>
      <button class="botao perigo peq" data-acao="remover-regra" data-id="${esc(r.id)}">Excluir</button>
    </div>`).join('') || '<div class="nota">Nenhuma regra ainda.</div>'}</div>
    <div class="botoes">
      <button class="botao sec" data-acao="regras-lote">Colar várias regras</button>
      <button class="botao sec" data-acao="reaplicar-regras">Reaplicar regras em tudo</button>
      <button class="botao sec" data-acao="usar-sugeridas">Incluir categorias e regras sugeridas</button>
    </div>
  </section>
  <section class="cartao">
    <h2>Regras fixas do Valora</h2>
    <p class="nota">Valem para todo mundo, nesta ordem, junto com as suas:</p>
    <div class="linha-cfg"><span>1. Salário<small>texto e banco configurados em Meu mês</small></span></div>
    <div class="linha-cfg"><span>2. Transferências entre suas contas<small>não contam</small></span></div>
    <div class="linha-cfg"><span>3. Pagamento de fatura<small>aparece em Saídas, mas fica fora dos custos</small></span></div>
    <div class="linha-cfg"><span>4. Combustível, posto, Shell, Ipiranga…<small>Gasolina (se existir a categoria)</small></span></div>
    <div class="linha-cfg"><span>5. Suas regras<small>as que você criou</small></span></div>
    <div class="linha-cfg"><span>6. Aplicação, RDB, CDB…<small>Reserva de emergência (investimento, não é custo)</small></span></div>
    <div class="linha-cfg"><span>7. Nenhuma bateu<small>Outros (saídas) e Outras entradas</small></span></div>
  </section>`,
    sobre: `
  <section class="cartao sobre-app">
    <img class="sobre-logo" src="img/valora-logo.png" alt="">
    <h2 class="sobre-nome">Valora</h2>
    <div class="sobre-lema">Controle. Planeje. Conquiste.</div>
    <p class="sobre-texto">${esc(textoSobre())}</p>
    <div class="sobre-links">
      <a class="botao" href="https://guisbraz.github.io/portifolio/" target="_blank" rel="noopener noreferrer">Ver meu portfólio ↗</a>
      <a class="botao sec" href="https://www.linkedin.com/in/guilherme-santos-66b8162a0" target="_blank" rel="noopener noreferrer">LinkedIn ↗</a>
    </div>
    <small class="sub">Versão ${VERSAO}</small>
  </section>`,
  };
  if (aba === 'bancos') return `${abas}<div class="cfg-bancos">${bancos(estado)}</div>`;
  return `${abas}<div class="grade-config">${paginas[aba]}</div>`;
}

// ---------- gráficos (depois de montar o HTML) ----------
export function desenharGraficos(raiz, estado) {
  const ev = raiz.querySelector('[data-grafico="evolucao"]');
  const ro = raiz.querySelector('[data-grafico="rosca"]');
  const sparks = raiz.querySelectorAll('[data-spark]');
  if (!ev && !ro && !sparks.length) return;
  // até 12 meses (6 no celular), sem os meses vazios do começo
  let serie = store.serieMeses(estado.mes, innerWidth < 600 ? 6 : 12);
  while (serie.length > 2 && !serie[0].entradas && !serie[0].saidas) serie = serie.slice(1);
  if (ev) graficos.evolucao(ev, serie, estado.mes);
  if (ro) {
    const r = store.resumo(estado.mes);
    graficos.rosca(ro, fatiasResumo(r), { centro: brl(r.saldo).replace(/,\d\d$/, ''), subCentro: 'saldo do mês', tamanho: 230, base: Math.max(r.entradas, r.saidas), rotulo: 'das entradas', centroNeg: r.saldo < 0, vazio: 'Sem lançamentos neste mês.' });
  }
  const ult = serie.slice(-6);
  const cls = { entradas: 'g-s1', saidas: 'g-s2', saldo: 'g-s3' };
  sparks.forEach(el => graficos.sparkline(el, ult.map(p => ({ mes: p.mes, v: p[el.dataset.spark] })), cls[el.dataset.spark]));
}
