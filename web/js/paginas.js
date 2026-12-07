// Páginas do app. Cada uma devolve HTML; gráficos são desenhados depois, em desenharGraficos().
import * as store from './store.js';
import { brl, esc, nomeMes, mesCurto, dataCurta, diaLongo, nomeCat, iniciais, pct, variacao, corTema } from './util.js';
import * as graficos from './graficos.js';
import { nomeStatus } from './openfinance.js';

const { NAO_CONTAR } = store;
const VERSAO = '2.3.1';

// ---------- peças reutilizadas ----------
function itemTransacao(t) {
  const cor = corTema(store.corDaCategoria(t.categoria, t.tipo));
  const sinal = t.tipo === 'saida' ? '− ' : '+ ';
  const tag = !t.categoria ? '<span class="tag classificar">a classificar</span>'
    : t.categoria === NAO_CONTAR ? `<span class="tag">${t.transferencia ? 'entre suas contas' : 'não conta'}</span>`
    : t.virtual ? '<span class="tag">boleto</span>' : '';
  return `<button class="item ${t.categoria === NAO_CONTAR ? 'riscado' : ''}" data-acao="editar-transacao" data-id="${esc(t.id)}">
    <span class="item-icone" style="background:${cor}">${esc(iniciais(nomeCat(t.categoria)))}</span>
    <span class="item-meio">
      <span class="item-desc">${esc(t.descricao)}</span>
      <span class="item-sub">${esc(nomeCat(t.categoria))} · ${esc(t.conta || '')} · ${dataCurta(t.data)}${tag}</span>
    </span>
    <span class="item-valor ${t.tipo === 'entrada' ? 'pos' : ''}">${sinal}${brl(t.valor)}</span>
  </button>`;
}

function itemBoleto(item) {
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
/** Dica do Valora: só regras fixas, na ordem de importância. */
function dicaDoMes(r) {
  const cats = r.categoriasSaida.filter(c => !c.reserva && c.nome);
  const passou = cats.filter(c => c.orcamento > 0 && c.total > c.orcamento).sort((a, b) => (b.total - b.orcamento) - (a.total - a.orcamento))[0];
  if (passou) return `<b>${esc(passou.nome)}</b> passou ${brl(passou.total - passou.orcamento)} do estimado${passou.previsto ? ` (contando ${brl(passou.previsto)} de boletos a pagar)` : ''}. Segure os gastos dessa categoria até o fim do mês.`;
  if (r.disponivel < 0) return `As saídas previstas já passam do que entra em ${brl(-r.disponivel)}. Veja em <b>Custos por categoria</b> onde dá para cortar.`;
  const acima = cats.filter(c => c.orcamento > 0 && r.progressoMes > 0 && r.progressoMes < 1 && c.gasto > c.orcamento * r.progressoMes * 1.1 + 1)
    .sort((a, b) => b.gasto / b.orcamento - a.gasto / a.orcamento)[0];
  if (acima) {
    const porDia = Math.max(0, acima.orcamento - acima.total) / Math.max(1, r.diasRestantes || 1);
    return `<b>${esc(acima.nome)}</b> já usou ${pct(acima.gasto / acima.orcamento)} do estimado com ${pct(r.progressoMes)} do mês. `
      + (porDia >= 5 ? `Dá para gastar ${brl(porDia)} por dia nela até o fim do mês.` : 'Segure os gastos nessa categoria até o fim do mês.');
  }
  if (r.reserva?.falta > 0) return `Faltam ${brl(r.reserva.falta)} para a reserva de emergência ideal deste mês (${r.reserva.percentual}% do salário).`;
  if (r.aClassificar) return `${r.aClassificar} ${r.aClassificar === 1 ? 'lançamento está' : 'lançamentos estão'} sem categoria. Classifique e crie uma regra para os próximos irem sozinhos.`;
  if (r.porDia != null && r.disponivel > 0) return `Tudo no ritmo. Você ainda pode gastar ${brl(r.porDia)} por dia até o fim do mês.`;
  return 'Tudo certo por aqui.';
}

export function inicio(estado) {
  const r = store.resumo(estado.mes);
  const d = store.dados();
  if (!d.transacoes.length && !d.boletos.length) return vazio();
  const serie = store.serieMeses(estado.mes, 6);
  const ant = serie[serie.length - 2];

  const recentes = [...store.lancamentos(estado.mes, 'entrada'), ...store.lancamentos(estado.mes, 'saida')]
    .sort((a, b) => b.data.localeCompare(a.data)).slice(0, 6);
  const proximos = r.boletos.filter(b => !b.pagamento).slice(0, 4);
  const cats = r.categoriasSaida.filter(c => (c.total || c.orcamento) && c.nome).sort((a, b) => b.total - a.total).slice(0, 5);
  const alertas = [];
  if (r.aClassificar) alertas.push(`<button class="alerta amarelo" data-acao="ver-classificar"><span class="alerta-ic">!</span><span><b>${r.aClassificar} sem categoria</b> Toque para classificar</span></button>`);
  r.boletos.filter(b => b.status === 'vencido').forEach(b => alertas.push(`<button class="alerta vermelho" data-acao="abrir-boleto" data-id="${esc(b.boleto.id)}"><span class="alerta-ic">!</span><span><b>${esc(b.boleto.descricao)} vencido</b> ${brl(b.valor)} em ${dataCurta(b.vencimento)}</span></button>`));

  const temReserva = d.categorias.saida.some(c => c.reserva);
  return `
  ${avisoExemplo()}
  ${temReserva ? '' : avisoSugeridas()}
  ${faixaBancos(estado)}
  <div class="kpis">
    <section class="kpi destaque">
      <div class="kpi-rotulo">Ainda posso gastar</div>
      <div class="kpi-valor ouro ${r.disponivel < 0 ? 'neg' : ''}">${brl(r.disponivel)}</div>
      <div class="kpi-sub">${r.porDia != null ? (r.disponivel > 0 ? `≈ ${brl(r.porDia)} por dia · ${r.diasRestantes} ${r.diasRestantes === 1 ? 'dia' : 'dias'}` : 'Já passou do que entra') : nomeMes(estado.mes)}</div>
      <button class="kpi-mais" data-acao="ver-conta">Como é calculado</button>
    </section>
    <section class="kpi">
      <div class="kpi-rotulo"><i class="leg s1"></i>Entradas</div>
      <div class="kpi-valor">${brl(r.entradas)}</div>
      <div class="kpi-sub">${setaVar(variacao(r.entradas, ant?.entradas))} vs ${mesCurto(ant.mes)}</div>
      <div class="spark" data-spark="entradas"></div>
    </section>
    <section class="kpi">
      <div class="kpi-rotulo"><i class="leg s2"></i>Saídas</div>
      <div class="kpi-valor">${brl(r.saidas)}</div>
      <div class="kpi-sub">${setaVar(variacao(r.saidas, ant?.saidas), true)} vs ${mesCurto(ant.mes)}${r.aPagar ? ` · ${brl(r.aPagar)} a pagar` : ''}</div>
      <div class="spark" data-spark="saidas"></div>
    </section>
    <section class="kpi">
      <div class="kpi-rotulo"><i class="leg s3"></i>Saldo do mês</div>
      <div class="kpi-valor ${r.saldo < 0 ? 'neg' : ''}">${brl(r.saldo)}</div>
      <div class="kpi-sub">entradas − saídas já feitas</div>
      <div class="spark" data-spark="saldo"></div>
    </section>
  </div>

  ${alertas.length ? `<div class="alertas">${alertas.join('')}</div>` : ''}

  <div class="dica-valora"><span class="dica-ic">★</span><div><b>Dica do Valora</b><span>${dicaDoMes(r)}</span></div></div>

  <div class="grade-inicio">
    <section class="cartao g-evolucao">
      <div class="cartao-topo"><h2>Evolução financeira</h2>
        <div class="legenda"><span><i class="leg s1"></i>Entradas</span><span><i class="leg s2"></i>Saídas</span><span><i class="leg s3 linha"></i>Saldo</span></div>
      </div>
      <div class="grafico" data-grafico="evolucao"></div>
    </section>
    <section class="cartao g-rosca">
      <div class="cartao-topo"><h2>Distribuição das despesas</h2><button class="link" data-pagina="custos">Ver custos</button></div>
      <div class="rosca-area">
        <div class="grafico rosca" data-grafico="rosca"></div>
        <ul class="rosca-legenda">${fatiasRosca(r).map(f => `<li data-tip="${esc(`<b>${esc(f.nome)}</b><span>${brl(f.valor)}</span>`)}"><i style="background:${f.cor}"></i><span>${esc(f.nome)}</span><b>${pct(f.valor / Math.max(1, r.saidas))}</b></li>`).join('') || '<li class="nota">Sem gastos.</li>'}</ul>
      </div>
    </section>
    <section class="cartao g-recentes">
      <div class="cartao-topo"><h2>Transações recentes</h2><button class="link" data-pagina="movimentos">Ver todas</button></div>
      ${recentes.length ? `<div class="lista solta">${recentes.map(itemTransacao).join('')}</div>` : '<div class="nota">Nada neste mês.</div>'}
    </section>
    <section class="cartao g-custos">
      <div class="cartao-topo"><h2>Custos por categoria</h2><button class="link" data-pagina="custos">Detalhes</button></div>
      ${cats.length ? cats.map(c => {
        const s = situacao(c, r.progressoMes);
        return `<button class="cat-linha" data-pagina="custos">
          <span class="cat-topo"><span class="cat-nome"><span class="bolinha" style="background:${corTema(c.cor)}"></span>${esc(c.nome)}</span><span class="cat-valor">${brl(c.total)}${c.orcamento ? ` <small>/ ${brl(c.orcamento)}</small>` : ''}</span></span>
          ${barraProgresso(c, r.progressoMes, { reserva: c.reserva })}
          <span class="cat-info status-${s.cls}">${s.txt}</span>
        </button>`;
      }).join('') : '<div class="nota">Defina valores estimados em Custos por categoria.</div>'}
    </section>
    <section class="cartao g-boletos">
      <div class="cartao-topo"><h2>Próximos boletos</h2><button class="link" data-pagina="bancos">Gerenciar</button></div>
      ${proximos.length ? `<div class="lista solta">${proximos.map(itemBoleto).join('')}</div>` : `<div class="nota">${r.boletos.length ? 'Tudo pago neste mês. ✔' : 'Nenhum boleto cadastrado.'}</div>`}
    </section>
  </div>`;
}

function fatiasRosca(r) {
  const cats = r.categoriasSaida.filter(c => c.gasto > 0).sort((a, b) => b.gasto - a.gasto);
  const fatias = cats.slice(0, 6).map(c => ({ nome: nomeCat(c.nome), valor: c.gasto, cor: c.nome ? corTema(c.cor) : 'var(--amarelo)' }));
  const resto = cats.slice(6).reduce((s, c) => s + c.gasto, 0);
  if (resto) fatias.push({ nome: 'Outras', valor: resto, cor: corTema(store.COR_OUTROS) });
  return fatias;
}

// ---------- Entradas e saídas ----------
export function movimentos(estado) {
  const r = store.resumo(estado.mes);
  const f = estado.mov;
  const todos = movimentosDoMes(estado);
  const ref = Math.max(r.entradas, r.saidas + r.aPagar, 1);

  const cats = f.tipo === 'entrada' ? r.categoriasEntrada : f.tipo === 'saida' ? r.categoriasSaida : [];
  const ignorados = todos.filter(t => t.categoria === NAO_CONTAR).length;
  const chips = f.tipo === 'todos' ? '' : `<div class="chips">
    <button class="chip ${f.cat == null ? 'ativo' : ''}" data-acao="filtrar" data-tipo="${f.tipo}" data-cat="__todas">Todas</button>
    ${cats.map(c => ({ ...c, tot: todos.filter(t => t.categoria === c.nome).reduce((s, t) => s + t.valor, 0) })).filter(c => c.tot).map(c => `<button class="chip ${f.cat === c.nome ? 'ativo' : ''}" data-acao="filtrar" data-tipo="${f.tipo}" data-cat="${esc(c.nome)}"><i style="background:${c.nome ? corTema(c.cor) : 'var(--amarelo)'}"></i>${esc(nomeCat(c.nome))} <b>${brl(c.tot)}</b></button>`).join('')}
    ${ignorados ? `<button class="chip ${f.cat === NAO_CONTAR ? 'ativo' : ''}" data-acao="filtrar" data-tipo="${f.tipo}" data-cat="${esc(NAO_CONTAR)}">Não contam ${ignorados}</button>` : ''}
  </div>`;

  const barras = (lista, total, tipo) => lista.filter(c => c.gasto).sort((a, b) => b.gasto - a.gasto).map(c => `
    <button class="cat-linha" data-acao="filtrar" data-tipo="${tipo}" data-cat="${esc(c.nome)}">
      <span class="cat-topo"><span class="cat-nome"><span class="bolinha" style="background:${c.nome ? corTema(c.cor) : 'var(--amarelo)'}"></span>${esc(nomeCat(c.nome))}</span><span class="cat-valor">${brl(c.gasto)}</span></span>
      <span class="barra"><i style="width:${(c.gasto / Math.max(1, total)) * 100}%;background:${c.nome ? corTema(c.cor) : 'var(--amarelo)'}"></i></span>
      <span class="cat-info">${pct(c.gasto / Math.max(1, total))}</span>
    </button>`).join('') || '<div class="nota">Nada neste mês.</div>';

  return `
  <section class="cartao comparativo">
    <div class="comp-linha"><span><i class="leg s1"></i>Ganhei</span><b class="pos">${brl(r.entradas)}</b>
      <span class="barra larga" data-tip="${esc(`<b>Entradas</b><span>${brl(r.entradas)}</span>`)}"><i class="s1" style="width:${(r.entradas / ref) * 100}%"></i></span></div>
    <div class="comp-linha"><span><i class="leg s2"></i>Gastei</span><b>${brl(r.saidas)}</b>
      <span class="barra larga" data-tip="${esc(`<b>Saídas</b><span>${brl(r.saidas)} feitas</span><span>${brl(r.aPagar)} em boletos a pagar</span>`)}"><i class="s2" style="width:${(r.saidas / ref) * 100}%"></i>${r.aPagar ? `<i class="previsto" style="width:${(r.aPagar / ref) * 100}%"></i>` : ''}</span></div>
    <div class="comp-rodape">
      <span>Saldo do mês <b class="${r.saldo < 0 ? 'neg' : 'pos'}">${brl(r.saldo)}</b></span>
      <span>Gasto ${r.entradas ? `${pct(r.saidas / r.entradas)} do que entrou` : '—'}</span>
      ${r.aPagar ? `<span><i class="leg hachura"></i>${brl(r.aPagar)} a pagar</span>` : ''}
    </div>
  </section>

  <div class="grade-mov">
    <div>
      <div class="filtros-mov">
        <div class="seg">
          ${['todos', 'entrada', 'saida'].map(t => `<button class="${f.tipo === t ? 'ativo' : ''}" data-acao="tipo-mov" data-tipo="${t}">${{ todos: 'Todas', entrada: 'Entradas', saida: 'Saídas' }[t]}</button>`).join('')}
        </div>
        <input class="busca" type="search" id="busca-mov" placeholder="Buscar descrição…" value="${esc(f.busca)}" aria-label="Buscar">
      </div>
      ${chips}
      <div id="mov-lista">${listaMovimentos(todos, f)}</div>
    </div>
    <aside class="lado-mov">
      <section class="cartao"><h2>De onde veio</h2>${barras(r.categoriasEntrada, r.entradas, 'entrada')}</section>
      <section class="cartao"><h2>Para onde foi</h2>${barras(r.categoriasSaida, r.saidas, 'saida')}</section>
    </aside>
  </div>`;
}

export const MESES_MOV = 3;
/** Lista em blocos por mês (o escolhido e os 2 anteriores), cada mês com seu cabeçalho e totais. */
export function listaMovimentos(todos, f) {
  const busca = store.normalizar(f.busca);
  let lista = f.cat == null ? todos : todos.filter(t => t.categoria === f.cat);
  if (busca) lista = lista.filter(t => store.normalizar(t.descricao).includes(busca) || store.normalizar(t.categoria).includes(busca));
  const meses = [...new Set(todos.map(t => t._mes))];
  if (!lista.length) return '<div class="vazio">Nenhum lançamento encontrado nestes meses.</div>';
  const conta = t => t.categoria !== NAO_CONTAR;
  return meses.map(mes => {
    const doMes = lista.filter(t => t._mes === mes);
    const ent = doMes.filter(t => conta(t) && t.tipo === 'entrada').reduce((s, t) => s + t.valor, 0);
    const sai = doMes.filter(t => conta(t) && t.tipo === 'saida').reduce((s, t) => s + t.valor, 0);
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
        const saldoDia = itens.reduce((s, t) => s + (!conta(t) ? 0 : t.tipo === 'entrada' ? t.valor : -t.valor), 0);
        return `<div class="dia"><span>${diaLongo(dia)}</span><span class="${saldoDia < 0 ? '' : 'pos'}">${saldoDia < 0 ? '− ' : '+ '}${brl(Math.abs(saldoDia))}</span></div>
        <div class="lista">${itens.map(itemTransacao).join('')}</div>`;
      }).join('') : '<div class="vazio">Nada neste mês com esse filtro.</div>'}
    </section>`;
  }).join('');
}
export const movimentosDoMes = estado => {
  const tipos = estado.mov.tipo === 'todos' ? ['entrada', 'saida'] : [estado.mov.tipo];
  return Array.from({ length: MESES_MOV }, (_, i) => store.somarMes(estado.mes, -i)).flatMap(mes =>
    tipos.flatMap(t => store.lancamentos(mes, t)).map(t => ({ ...t, _mes: mes }))
      .sort((a, b) => b.data.localeCompare(a.data) || b.valor - a.valor));
};

// ---------- Custos por categoria ----------
export function custos(estado) {
  const r = store.resumo(estado.mes);
  const d = store.dados();
  const cats = r.categoriasSaida.filter(c => c.nome);
  const semCat = r.categoriasSaida.find(c => !c.nome);
  const estimado = cats.reduce((s, c) => s + (c.orcamento || 0), 0);
  const real = cats.reduce((s, c) => s + c.gasto, 0) + (semCat?.gasto || 0);
  const previsto = cats.reduce((s, c) => s + c.previsto, 0);
  const restante = estimado - real - previsto;
  const temReserva = d.categorias.saida.some(c => c.reserva);

  const linha = c => {
    const s = situacao(c, r.progressoMes);
    const rest = c.reserva
      ? (c.orcamento ? (c.total >= c.orcamento ? '<span class="pos">completa</span>' : brl(c.orcamento - c.total)) : '—')
      : c.orcamento ? (c.total > c.orcamento ? `<span class="neg">−${brl(c.total - c.orcamento)}</span>` : brl(c.orcamento - c.total)) : '—';
    const n = (rot, v, cls = '') => `<span class="tc-num ${cls}"><span class="tc-rotulo">${rot}</span><span>${v}</span></span>`;
    return `<button class="tc-linha ${c.reserva ? 'reserva' : ''}" data-acao="editar-categoria" data-tipo="saida" data-nome="${esc(c.nome)}">
      <span class="tc-cat"><span class="item-icone" style="background:${corTema(c.cor)}">${esc(iniciais(c.nome))}</span>
        <span><b>${esc(c.nome)}</b><small>${c.reserva ? `Reserva · ${c.percentualSalario || 0}% do salário` : c.orcamento ? `${pct(c.total / c.orcamento)} do estimado` : 'sem valor estimado'}</small></span></span>
      ${n(c.reserva ? 'Ideal' : 'Estimado', c.orcamento ? brl(c.orcamento) : '—')}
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
  <div class="legenda custos-leg"><span><i class="leg ritmo-ic"></i>ritmo do mês (quanto já deveria ter ido até hoje)</span><span><i class="leg hachura"></i>boletos a pagar</span><span>Clique numa categoria para mudar o valor estimado</span></div>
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

// ---------- Open Finance (bancos e boletos) ----------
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
    ${cx.length ? `<div class="conexoes">${cx.map(c => linhaConexao(c, estado)).join('')}</div>
      <p class="nota">Os bancos atualizam no MeuPluggy uma vez por dia. O Valora busca sozinho ao abrir (se a última busca tiver mais de 6 horas) e pelo botão “Buscar”. Os lançamentos chegam, passam pelas suas regras e são cifrados antes de ir para a nuvem.</p>`
    : `<div class="passos-of">
        <p class="nota">O Valora lê seus bancos pelo <b>Open Finance</b> usando o <b>MeuPluggy</b> (grátis para uso pessoal). Sem IA: os lançamentos chegam e passam pelas suas regras de categoria.</p>
        <ol>
          <li>Crie sua conta em <b>meu.pluggy.ai</b> e autorize seus bancos (o consentimento é feito no app do próprio banco).</li>
          <li>No painel da Pluggy, conecte o <b>MeuPluggy</b> e copie o <b>Item ID</b> de cada banco.</li>
          <li>Aqui, clique em <b>+ Conectar banco</b> e cole o Item ID. O passo a passo completo está em <i>docs/OPEN-FINANCE.md</i> no GitHub.</li>
        </ol>
      </div>`}
  </section>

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
  const dia = x.toDateString() === hoje.toDateString() ? 'hoje' : x.toDateString() === ontem.toDateString() ? 'ontem' : dataCurta(x.toISOString().slice(0, 10));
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
  const agora = new Date().getHours();
  const proxima = agora < 8 ? '8h' : agora < 15 ? '15h' : 'amanhã às 8h';
  const salTxt = !temSalario ? '' : !sal.esperado ? `${brl(sal.recebido)} recebido`
    : `${brl(sal.recebido)} de ${brl(sal.esperado)}${sal.diferenca > 0 ? ` · <span class="pos">+${brl(sal.diferenca)} extra</span>` : ''}`;
  return `<div class="faixa-bancos">
    ${cx.length ? `<div class="fb-bancos">
      <span class="fb-ic ${erros ? 'erro' : ''}" aria-hidden="true">${buscando ? '↻' : erros ? '!' : '✓'}</span>
      <span><b>${buscando ? 'Buscando nos bancos…' : ultima ? `Bancos lidos ${diaEHora(ultima)}` : 'Bancos ainda não lidos'}</b>
        <small>${erros ? `${erros} com erro · ` : ''}busca sozinho às 8h e 15h · próxima ${proxima}</small></span>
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

function linhaConexao(c, estado) {
  const buscando = estado.buscando.has(c.id);
  const ok = c.status === 'UPDATED' && !c.ultimoErro;
  return `<div class="conexao">
    <span class="banco-ic ${ok ? 'ok' : ''}">🏦</span>
    <span class="conexao-meio">
      <b>${esc(c.nome)}</b>${c.banco && c.banco !== c.nome ? ` <small class="sub">${esc(c.banco)}</small>` : ''}
      <small class="${c.ultimoErro ? 'neg' : ok ? 'pos' : 'status-amarelo'}">${buscando ? 'Buscando…' : esc(c.ultimoErro || nomeStatus(c.status))}</small>
      <small class="sub">Última busca ${haQuanto(c.ultimaBusca)}${c.atualizadoNoBanco ? ` · banco atualizado ${haQuanto(c.atualizadoNoBanco)}` : ''}${c.ultimasNovas != null ? ` · ${c.ultimasNovas} ${c.ultimasNovas === 1 ? 'novo' : 'novos'} na última busca` : ''}</small>
      ${(c.contas || []).length ? `<span class="conexao-contas">${c.contas.map(k => `<span>${esc(k.nome)}${k.saldo != null ? ` <b>${brl(k.saldo)}</b>` : ''}${k.recebidos != null ? `<small class="sub">${k.recebidos} ${k.recebidos === 1 ? 'lançamento' : 'lançamentos'} na busca${k.pendentes ? ` · ${k.pendentes} pendentes (entram quando o banco confirmar)` : ''}${k.de ? ` · ${dataCurta(k.de)} a ${dataCurta(k.ate)}` : ''}</small>` : ''}</span>`).join('')}</span>` : ''}
    </span>
    <span class="botoes">
      <button class="botao sec peq" data-acao="buscar-conexao" data-id="${esc(c.id)}" ${buscando ? 'disabled' : ''}>${buscando ? 'Buscando…' : '↻ Buscar'}</button>
      <button class="botao sec peq" data-acao="editar-conexao" data-id="${esc(c.id)}">Editar</button>
    </span>
  </div>`;
}

// ---------- Relatórios ----------
export function relatorios(estado) {
  const f = estado.rel;
  const contas = store.contasDisponiveis();
  const rel = store.relatorio(f);
  const mostrar = rel.linhas.slice(0, 60);
  const fmt = (v, i) => (rel.numericas.includes(i) ? `<span class="${v < 0 ? '' : 'pos'}">${brl(v)}</span>` : i === 0 && rel.colunas[0] === 'Data' ? dataCurta(v) : rel.colunas[i] === 'Mês' ? esc(nomeMes(v)) : esc(v));
  return `
  <section class="cartao">
    <div class="cartao-topo"><h2>Planilha personalizada</h2></div>
    <div class="atalhos">
      <button class="chip" data-acao="rel-periodo" data-p="mes">Mês selecionado</button>
      <button class="chip" data-acao="rel-periodo" data-p="3m">Últimos 3 meses</button>
      <button class="chip" data-acao="rel-periodo" data-p="ano">Este ano</button>
      <button class="chip" data-acao="rel-periodo" data-p="tudo">Tudo</button>
    </div>
    <div class="form-rel" id="form-rel">
      <label class="campo"><span>De</span><input type="date" name="de" value="${f.de}"></label>
      <label class="campo"><span>Até</span><input type="date" name="ate" value="${f.ate}"></label>
      <label class="campo"><span>Lançamentos</span><select name="tipo">
        ${[['todos', 'Entradas e saídas'], ['entrada', 'Só entradas'], ['saida', 'Só saídas']].map(([v, t]) => `<option value="${v}" ${f.tipo === v ? 'selected' : ''}>${t}</option>`).join('')}
      </select></label>
      <label class="campo"><span>Formato</span><select name="agrupar">
        ${[['detalhado', 'Um lançamento por linha'], ['categoria', 'Total por categoria'], ['mes', 'Total por mês'], ['conta', 'Fatura/extrato por conta e mês']].map(([v, t]) => `<option value="${v}" ${f.agrupar === v ? 'selected' : ''}>${t}</option>`).join('')}
      </select></label>
    </div>
    <div class="campo"><span class="rotulo-campo">Contas</span>
      <div class="chips solta">
        <button class="chip ${!f.contas.length ? 'ativo' : ''}" data-acao="rel-conta" data-conta="">Todas</button>
        ${contas.map(c => `<button class="chip ${f.contas.includes(c) ? 'ativo' : ''}" data-acao="rel-conta" data-conta="${esc(c)}">${esc(c)}</button>`).join('')}
      </div>
    </div>
    <label class="check"><input type="checkbox" name="incluirNaoContar" form="form-rel" ${f.incluirNaoContar ? 'checked' : ''} id="rel-naocontar"><span>Incluir movimentos marcados como “Não contar” (pagamento de fatura, transferências)</span></label>
    <div class="rel-total">
      <span>${rel.linhas.length} ${rel.linhas.length === 1 ? 'linha' : 'linhas'} · resultado <b class="${rel.total < 0 ? 'neg' : 'pos'}">${brl(rel.total)}</b></span>
      <button class="botao" data-acao="rel-baixar" ${rel.linhas.length ? '' : 'disabled'}>Baixar planilha (CSV)</button>
    </div>
    ${rel.linhas.length ? `<div class="tabela-rolagem"><table class="tabela">
      <thead><tr>${rel.colunas.map((c, i) => `<th class="${rel.numericas.includes(i) ? 'num' : ''}">${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${mostrar.map(l => `<tr>${l.map((v, i) => `<td class="${rel.numericas.includes(i) ? 'num' : ''}">${fmt(v, i)}</td>`).join('')}</tr>`).join('')}</tbody>
    </table></div>${rel.linhas.length > mostrar.length ? `<p class="nota">Mostrando ${mostrar.length} de ${rel.linhas.length} linhas. A planilha baixada tem tudo.</p>` : ''}` : '<div class="vazio">Nada nesse filtro.</div>'}
    <p class="nota">O CSV abre no Excel e no Google Planilhas (separador “;”, vírgula nos centavos). Ele sai do Valora sem criptografia: guarde em local seguro.</p>
  </section>

  <section class="cartao">
    <h2>Cópia de segurança</h2>
    <p class="nota">Backup completo (categorias, regras, lançamentos e boletos) para guardar ou levar para outra conta.</p>
    <div class="botoes">
      <button class="botao sec" data-acao="exportar-backup">Baixar backup</button>
      <button class="botao sec" data-acao="importar-backup">Restaurar backup</button>
    </div>
  </section>`;
}

// ---------- Configurações ----------
export function config(estado, sessao) {
  const d = store.dados();
  const demo = sessao?.nuvem.demonstracao;
  const descTipo = { entrada: 'entradas', saida: 'saídas', ambos: 'entradas e saídas' };
  return `
  <div class="grade-config">
  <section class="cartao">
    <h2>Conta ${demo ? '<span class="selo">demonstração</span>' : ''}</h2>
    <div class="linha-cfg"><span>Nome<small>Usado na saudação</small></span><button class="botao sec peq" data-acao="editar-config">${esc(d.config.nome || 'Definir')}</button></div>
    <div class="linha-cfg"><span>E-mail<small>${esc(sessao?.usuario?.email || '')}</small></span></div>
    <div class="botoes">
      ${demo ? '' : '<button class="botao sec" data-acao="trocar-senha">Trocar senha</button>'}
      <button class="botao sec" data-acao="bloquear">Bloquear agora</button>
      <button class="botao perigo" data-acao="sair">Sair</button>
    </div>
  </section>

  <section class="cartao">
    <h2>Meu mês</h2>
    <div class="linha-cfg"><span>Salário<small>${(() => { const sc = store.salarioCfg(); return sc.adiantamento || sc.liquido ? `${sc.adiantamento ? `adiantamento ${brl(sc.adiantamento)} (dia ${sc.diaAdiantamento}) + ` : ''}líquido ${brl(sc.liquido)} (dia ${sc.diaPagamento})${sc.texto ? ` · “${esc(sc.texto)}”${sc.conta ? ` no ${esc(sc.conta)}` : ''}` : ''}` : 'Conta como “a receber” até cair e é a base da reserva de emergência'; })()}</small></span><button class="botao sec peq" data-acao="editar-salario">${brl(store.salarioEsperado())}</button></div>
    <div class="linha-cfg"><span>Transferências entre minhas contas<small>${d.config.titular ? 'Lançamentos que citam você e pares entre seus bancos não contam' : 'Informe seu nome para não contar Pix e transferências entre seus bancos'}</small></span><button class="botao sec peq" data-acao="editar-titular">${d.config.titular ? 'Ativo' : 'Configurar'}</button></div>
    <div class="linha-cfg"><span>Categorias de saída e valores estimados<small>Ficam em Custos por categoria</small></span><button class="botao sec peq" data-pagina="custos">Abrir</button></div>
  </section>

  <section class="cartao">
    <h2>Categorias de entrada <button class="link" data-acao="nova-categoria" data-tipo="entrada">+ Nova</button></h2>
    ${d.categorias.entrada.map(c => `<div class="linha-cfg"><span class="cat-nome"><span class="bolinha" style="background:${corTema(c.cor)}"></span>${esc(c.nome)}</span><button class="botao sec peq" data-acao="editar-categoria" data-tipo="entrada" data-nome="${esc(c.nome)}">Editar</button></div>`).join('')}
  </section>

  <section class="cartao">
    <h2>Regras de categoria <button class="link" data-acao="nova-regra">+ Nova</button></h2>
    <p class="nota">Sem IA: se a descrição contém o texto, o lançamento vai para a categoria. A primeira regra que bater vale.</p>
    <div class="regras">${d.regras.map(r => `<div class="linha-cfg">
      <span><span><b>${esc(r.texto)}</b> → ${esc(r.categoria)}</span><small>${descTipo[r.tipo]}${r.conta ? ` · só ${esc(r.conta)}` : ''}</small></span>
      <button class="botao perigo peq" data-acao="remover-regra" data-id="${esc(r.id)}">Excluir</button>
    </div>`).join('')}</div>
    <div class="botoes"><button class="botao sec" data-acao="reaplicar-regras">Reaplicar regras em tudo</button><button class="botao sec" data-acao="usar-sugeridas">Incluir categorias e regras sugeridas</button></div>
  </section>

  <section class="cartao">
    <h2>Dados</h2>
    <p class="nota">Tudo fica salvo na nuvem, cifrado. Planilhas e backups baixados ficam abertos no aparelho.</p>
    <div class="botoes">
      <button class="botao sec" data-pagina="relatorios">Relatórios e backup</button>
      ${store.temExemplo() ? '<button class="botao sec" data-acao="remover-exemplo">Remover dados de exemplo</button>' : '<button class="botao sec" data-acao="exemplo">Dados de exemplo</button>'}
      <button class="botao perigo" data-acao="apagar-tudo">Apagar tudo</button>
    </div>
  </section>

  <section class="cartao">
    <h2>Sobre</h2>
    <div class="linha-cfg"><span>Valora<small>Versão ${VERSAO} · controle financeiro sem IA</small></span></div>
    <div class="linha-cfg"><span>Privacidade<small>Seus dados são cifrados no aparelho (AES-256-GCM, chave derivada da senha com PBKDF2, 600 mil iterações). O servidor só guarda texto embaralhado.</small></span></div>
    <div class="linha-cfg"><span>Código-fonte<small>github.com/GuisBraz/Valora</small></span></div>
  </section>
  </div>`;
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
    graficos.rosca(ro, fatiasRosca(r), { centro: brl(r.saidas).replace(/,\d\d$/, ''), subCentro: 'gasto no mês' });
  }
  const ult = serie.slice(-6);
  const cls = { entradas: 'g-s1', saidas: 'g-s2', saldo: 'g-s3' };
  sparks.forEach(el => graficos.sparkline(el, ult.map(p => ({ mes: p.mes, v: p[el.dataset.spark] })), cls[el.dataset.spark]));
}
