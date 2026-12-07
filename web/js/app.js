// Telas financeiras (resumo, entradas, saídas, boletos, ajustes). O login fica em main.js.
import * as store from './store.js';

const { NAO_CONTAR } = store;
let sessao = null;
const $ = sel => document.querySelector(sel);
const conteudo = $('#conteudo');
const folha = $('#folha');
const folhaCorpo = folha.querySelector('.folha-corpo');

const estado = { aba: 'resumo', mes: store.mesAtual(), filtro: { entrada: null, saida: null } };
try { estado.aba = localStorage.getItem('valora:aba') || 'resumo'; } catch { /* ok */ }

const TITULOS = { resumo: 'Resumo do mês', entradas: 'O que entrou', saidas: 'O que saiu', contas: 'Boletos e contas', mais: 'Ajustes' };

// ---------- formatação ----------
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brl = v => BRL.format(v || 0);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const maiuscula = s => s.charAt(0).toUpperCase() + s.slice(1);
const nomeMes = mes => { const [a, m] = mes.split('-').map(Number); return maiuscula(new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })); };
const dataCurta = iso => { const [a, m, d] = iso.split('-').map(Number); return new Date(a, m - 1, d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }); };
const diaLongo = iso => { const [a, m, d] = iso.split('-').map(Number); return maiuscula(new Date(a, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })); };
const nomeCat = c => c === '' ? 'A classificar' : c;
const iniciais = s => (s || '?').replace(/[^\p{L}\p{N} ]/gu, '').trim().slice(0, 2).toUpperCase() || '?';
const pct = p => Math.round(p * 100) + '%';

export function aviso(msg) {
  const el = $('#aviso');
  el.textContent = msg; el.hidden = false;
  clearTimeout(aviso.t); aviso.t = setTimeout(() => { el.hidden = true; }, 2600);
}

// ---------- render principal ----------
function render() {
  document.querySelectorAll('.abas button').forEach(b => b.classList.toggle('ativa', b.dataset.aba === estado.aba));
  $('#titulo-aba').textContent = TITULOS[estado.aba];
  $('#rotulo-mes').textContent = nomeMes(estado.mes);
  $('.fab').hidden = estado.aba === 'mais';
  const telas = { resumo: telaResumo, entradas: () => telaLista('entrada'), saidas: () => telaLista('saida'), contas: telaBoletos, mais: telaAjustes };
  conteudo.innerHTML = telas[estado.aba]();
}

// ---------- Resumo ----------
function telaResumo() {
  const r = store.resumo(estado.mes);
  const dados = store.dados();
  const temAlgo = r.entradas || r.saidas || r.boletos.length || dados.transacoes.length;
  if (!temAlgo) return telaVazia();

  const alertas = r.categoriasSaida.filter(c => c.status === 'vermelho' || c.status === 'amarelo')
    .sort((a, b) => b.pct - a.pct)
    .map(c => `<div class="alerta ${c.status}">
      <span>${c.status === 'vermelho' ? '🔴' : '🟡'}</span>
      <div><b>${esc(c.nome)}: ${pct(c.pct)} do limite</b>
      ${c.status === 'vermelho' ? `Passou ${brl(c.total - c.orcamento)} da linha` : `Restam ${brl(c.orcamento - c.total)}`}${c.previsto ? ` (inclui ${brl(c.previsto)} de boletos a pagar)` : ''}</div>
    </div>`).join('');

  const pendentes = r.boletos.filter(b => !b.pagamento);

  return `
  <section class="cartao destaque">
    <div class="rotulo">Ainda posso gastar neste mês</div>
    <div class="valor-grande ${r.disponivel < 0 ? 'neg' : ''}">${brl(r.disponivel)}</div>
    ${r.porDia != null ? `<div class="sub">${r.disponivel > 0 ? `≈ ${brl(r.porDia)} por dia` : 'Já passou do que entra'} · ${r.diasRestantes} ${r.diasRestantes === 1 ? 'dia' : 'dias'} até o fim do mês</div>` : ''}
    <div class="conta-linha">
      <span>Entradas</span><span>${brl(r.entradas)}</span>
      ${r.salarioAReceber ? `<span>Salário a receber</span><span>+ ${brl(r.salarioAReceber)}</span>` : ''}
      <span>Saídas</span><span>− ${brl(r.saidas)}</span>
      <span>Boletos a pagar</span><span>− ${brl(r.aPagar)}</span>
      ${r.meta ? `<span>Meta de poupança</span><span>− ${brl(r.meta)}</span>` : ''}
      <span class="total">Sobra</span><span class="total">${brl(r.disponivel)}</span>
    </div>
  </section>

  <div class="grade3">
    <div class="mini"><div class="rotulo">Entrou</div><div class="valor pos">${brl(r.entradas)}</div></div>
    <div class="mini"><div class="rotulo">Saiu</div><div class="valor neg">${brl(r.saidas)}</div></div>
    <div class="mini"><div class="rotulo">Saldo</div><div class="valor ${r.saldo < 0 ? 'neg' : ''}">${brl(r.saldo)}</div></div>
  </div>

  ${r.aClassificar ? `<div class="alerta amarelo"><span>🏷️</span><div><b>${r.aClassificar} ${r.aClassificar === 1 ? 'lançamento' : 'lançamentos'} sem categoria</b>
    <button class="link" data-acao="ver-classificar">Classificar agora</button></div></div>` : ''}

  ${alertas}

  <section class="cartao">
    <h2>Saídas por categoria <small>gasto / limite</small></h2>
    ${barrasCategorias(r.categoriasSaida.filter(c => c.total || c.orcamento), 'saida')}
  </section>

  <section class="cartao">
    <h2>Entradas por tipo</h2>
    ${barrasCategorias(r.categoriasEntrada.filter(c => c.total), 'entrada', r.entradas)}
  </section>

  <section class="cartao">
    <h2>Boletos do mês <small>${pendentes.length ? `${pendentes.length} a pagar` : 'tudo pago'}</small></h2>
    ${r.boletos.length ? `<div class="lista" style="box-shadow:none;border:0">${r.boletos.slice(0, 5).map(itemBoleto).join('')}</div>` : '<div class="nota">Nenhum boleto cadastrado. Use o + para incluir contas que não passam pela fatura.</div>'}
    ${r.boletos.length > 5 ? '<button class="link" data-aba="contas">Ver todos</button>' : ''}
  </section>`;
}

function barrasCategorias(cats, tipo, totalRef) {
  if (!cats.length) return '<div class="nota">Nada neste mês.</div>';
  return cats.map(c => {
    const ref = tipo === 'saida' ? Math.max(c.orcamento || 0, c.total) : totalRef;
    const wGasto = ref ? (c.gasto / ref) * 100 : 0;
    const wPrev = ref ? (c.previsto / ref) * 100 : 0;
    const info = tipo === 'saida'
      ? (c.orcamento
        ? `<span class="status-${c.status}">${c.status === 'vermelho' ? `passou ${brl(c.total - c.orcamento)}` : `restam ${brl(c.orcamento - c.total)}`}</span><span>limite ${brl(c.orcamento)}</span>`
        : `<span>${c.previsto ? `${brl(c.previsto)} em boletos a pagar` : 'sem limite definido'}</span><span></span>`)
      : `<span>${totalRef ? pct(c.total / totalRef) + ' das entradas' : ''}</span><span></span>`;
    return `<div class="cat-linha" data-acao="filtrar" data-tipo="${tipo}" data-cat="${esc(c.nome)}" role="button">
      <div class="cat-topo">
        <span class="cat-nome"><span class="bolinha" style="background:${c.cor}"></span>${esc(nomeCat(c.nome))}</span>
        <span class="cat-valor">${brl(c.gasto)}${c.previsto ? ` <small style="color:var(--sub)">+ ${brl(c.previsto)}</small>` : ''}</span>
      </div>
      <div class="barra"><i style="width:${wGasto}%;background:${c.status === 'vermelho' ? 'var(--vermelho)' : c.cor}"></i><i class="previsto" style="width:${wPrev}%"></i></div>
      <div class="cat-info">${info}</div>
    </div>`;
  }).join('');
}

function telaVazia() {
  return `<div class="cartao" style="text-align:center;padding:28px 18px">
    <div style="font-size:40px">💰</div>
    <h2 style="justify-content:center">Comece por aqui</h2>
    <p class="nota">Lance entradas, saídas e boletos pelo botão +. A conexão automática com os bancos (Open Finance) chega na próxima etapa.</p>
    <div class="escolhas">
      <button class="botao" data-acao="novo">Fazer o primeiro lançamento</button>
      <button class="botao sec" data-acao="exemplo">Ver com dados de exemplo</button>
    </div>
  </div>`;
}

// ---------- Entradas / Saídas ----------
function telaLista(tipo) {
  const r = store.resumo(estado.mes);
  const cats = tipo === 'saida' ? r.categoriasSaida : r.categoriasEntrada;
  const todos = store.lancamentos(estado.mes, tipo);
  const filtro = estado.filtro[tipo];
  const lista = filtro == null ? todos : todos.filter(t => t.categoria === filtro);
  const total = tipo === 'saida' ? r.saidas : r.entradas;
  const ignorados = todos.filter(t => t.categoria === NAO_CONTAR);

  const chips = [`<button class="chip ${filtro == null ? 'ativo' : ''}" data-acao="filtrar" data-tipo="${tipo}" data-cat="__todas">Todas <b>${brl(total)}</b></button>`]
    .concat(cats.filter(c => c.gasto).map(c => `<button class="chip ${filtro === c.nome ? 'ativo' : ''}" data-acao="filtrar" data-tipo="${tipo}" data-cat="${esc(c.nome)}">${esc(nomeCat(c.nome))} <b>${brl(c.gasto)}</b></button>`))
    .concat(ignorados.length ? [`<button class="chip ${filtro === NAO_CONTAR ? 'ativo' : ''}" data-acao="filtrar" data-tipo="${tipo}" data-cat="${NAO_CONTAR}">Não contam ${ignorados.length}</button>`] : []);

  if (!lista.length) {
    return `<div class="chips">${chips.join('')}</div><div class="vazio">Nenhuma ${tipo === 'saida' ? 'saída' : 'entrada'} ${filtro != null ? 'nessa categoria ' : ''}neste mês.</div>`;
  }

  const porDia = new Map();
  lista.forEach(t => { if (!porDia.has(t.data)) porDia.set(t.data, []); porDia.get(t.data).push(t); });
  const grupos = [...porDia].map(([dia, itens]) => `
    <div class="dia">${diaLongo(dia)}</div>
    <div class="lista">${itens.map(itemTransacao).join('')}</div>`).join('');

  return `<div class="chips">${chips.join('')}</div>${grupos}`;
}

function itemTransacao(t) {
  const cor = store.corDaCategoria(t.categoria, t.tipo);
  const sinal = t.tipo === 'saida' ? '− ' : '+ ';
  const tag = !t.categoria ? '<span class="tag classificar">a classificar</span>'
    : t.categoria === NAO_CONTAR ? '<span class="tag">não conta</span>'
    : t.virtual ? '<span class="tag">boleto</span>' : '';
  return `<button class="item ${t.categoria === NAO_CONTAR ? 'riscado' : ''}" data-acao="editar-transacao" data-id="${esc(t.id)}">
    <span class="item-icone" style="background:${cor}">${esc(iniciais(nomeCat(t.categoria)))}</span>
    <span class="item-meio">
      <div class="item-desc">${esc(t.descricao)}</div>
      <div class="item-sub">${esc(nomeCat(t.categoria))} · ${esc(t.conta || '')}${tag}</div>
    </span>
    <span class="item-valor ${t.tipo === 'entrada' ? 'pos' : ''}">${sinal}${brl(t.valor)}</span>
  </button>`;
}

// ---------- Boletos ----------
function telaBoletos() {
  const itens = store.boletosDoMes(estado.mes);
  const total = itens.reduce((s, b) => s + b.valor, 0);
  const pago = itens.filter(b => b.pagamento).reduce((s, b) => s + b.valor, 0);
  return `
  <div class="nota">Contas que não passam pela fatura do cartão: aluguel, escola, IPVA, carnês. Quando o banco mostrar um pagamento com o mesmo valor, o boleto é marcado como pago sozinho.</div>
  <div class="grade3">
    <div class="mini"><div class="rotulo">No mês</div><div class="valor">${brl(total)}</div></div>
    <div class="mini"><div class="rotulo">Pago</div><div class="valor pos">${brl(pago)}</div></div>
    <div class="mini"><div class="rotulo">A pagar</div><div class="valor ${total - pago > 0 ? 'neg' : ''}">${brl(total - pago)}</div></div>
  </div>
  ${itens.length ? `<div class="lista">${itens.map(itemBoleto).join('')}</div>` : '<div class="vazio">Nenhum boleto neste mês.</div>'}
  <p><button class="botao largo sec" data-acao="novo-boleto">+ Incluir boleto ou conta</button></p>`;
}

function itemBoleto(item) {
  const b = item.boleto;
  const tag = item.status === 'pago' ? `<span class="tag pago">pago${item.pagamento.transacaoId ? ' (banco)' : ''}</span>`
    : item.status === 'vencido' ? '<span class="tag vencido">vencido</span>' : '';
  const rep = b.repeticao === 'mensal' ? 'todo mês' : b.repeticao === 'parcelado' ? `parcela ${item.parcela}` : 'única';
  return `<button class="item" data-acao="abrir-boleto" data-id="${esc(b.id)}">
    <span class="item-icone" style="background:${store.corDaCategoria(b.categoria, 'saida')}">${dataCurta(item.vencimento).slice(0, 2)}</span>
    <span class="item-meio">
      <div class="item-desc">${esc(b.descricao)}${tag}</div>
      <div class="item-sub">vence ${dataCurta(item.vencimento)} · ${esc(b.categoria)} · ${rep}</div>
    </span>
    <span class="item-valor">${brl(item.valor)}</span>
  </button>`;
}

// ---------- Ajustes ----------
function telaAjustes() {
  const d = store.dados();
  const linhaCat = tipo => c => `<div class="linha-cfg">
      <span class="cat-nome"><span class="bolinha" style="background:${c.cor}"></span>${esc(c.nome)}</span>
      <span>${tipo === 'saida' ? `<small class="sub">${c.orcamento ? 'limite ' + brl(c.orcamento) : 'sem limite'}</small> ` : ''}<button class="botao sec peq" data-acao="editar-categoria" data-tipo="${tipo}" data-nome="${esc(c.nome)}">Editar</button></span>
    </div>`;
  const descTipo = { entrada: 'entrada', saida: 'saída', ambos: 'qualquer' };

  return `
  <section class="cartao">
    <h2>Minha conta ${sessao?.nuvem.demonstracao ? '<small>demonstração</small>' : ''}</h2>
    <div class="linha-cfg"><span>${esc(sessao?.usuario?.email || '')}<div class="sub">🔒 Dados cifrados neste aparelho antes de ir para a nuvem</div></span></div>
    <div class="botoes">
      ${sessao?.nuvem.demonstracao ? '' : '<button class="botao sec" data-acao="trocar-senha">Trocar senha</button>'}
      <button class="botao sec" data-acao="bloquear">Bloquear agora</button>
      <button class="botao perigo" data-acao="sair">Sair</button>
    </div>
  </section>

  <section class="cartao">
    <h2>Bancos (Open Finance) <small>próxima etapa</small></h2>
    <p class="nota">A leitura automática de 2 bancos entra na etapa 2, depois que o site e o login estiverem ajustados.</p>
  </section>

  <section class="cartao">
    <h2>Meu mês</h2>
    <div class="linha-cfg"><span>Salário previsto<div class="sub">Conta como "a receber" até o salário cair</div></span><button class="botao sec peq" data-acao="editar-config">${brl(d.config.salarioPrevisto)}</button></div>
    <div class="linha-cfg"><span>Meta de poupança<div class="sub">Separada antes de calcular o que sobra</div></span><button class="botao sec peq" data-acao="editar-config">${brl(d.config.metaPoupanca)}</button></div>
  </section>

  <section class="cartao">
    <h2>Categorias de saída <button class="link" data-acao="nova-categoria" data-tipo="saida">+ Nova</button></h2>
    ${d.categorias.saida.map(linhaCat('saida')).join('')}
  </section>

  <section class="cartao">
    <h2>Categorias de entrada <button class="link" data-acao="nova-categoria" data-tipo="entrada">+ Nova</button></h2>
    ${d.categorias.entrada.map(linhaCat('entrada')).join('')}
  </section>

  <section class="cartao">
    <h2>Regras de categoria <button class="link" data-acao="nova-regra">+ Nova</button></h2>
    <p class="nota">Se a descrição do lançamento contém o texto, ele vai para a categoria. A primeira regra que bater vale.</p>
    ${d.regras.map(r => `<div class="linha-cfg">
      <span><b>${esc(r.texto)}</b> → ${esc(r.categoria)}<div class="sub">${descTipo[r.tipo]}</div></span>
      <button class="botao perigo peq" data-acao="remover-regra" data-id="${esc(r.id)}">Excluir</button>
    </div>`).join('')}
    <p><button class="botao sec largo" data-acao="reaplicar-regras">Reaplicar regras em tudo</button></p>
  </section>

  <section class="cartao">
    <h2>Dados</h2>
    <p class="nota">Tudo fica salvo na nuvem, cifrado. A planilha e o backup baixados ficam abertos (sem criptografia) no aparelho: guarde em local seguro.</p>
    <div class="botoes">
      <button class="botao sec" data-acao="exportar-csv">Planilha do mês (CSV)</button>
      <button class="botao sec" data-acao="exportar-backup">Baixar backup</button>
      <button class="botao sec" data-acao="importar-backup">Restaurar backup</button>
      <button class="botao sec" data-acao="exemplo">Dados de exemplo</button>
      <button class="botao perigo" data-acao="apagar-tudo">Apagar tudo</button>
    </div>
  </section>`;
}

// ---------- folha (formulários) ----------
function abrirFolha(html, aoMontar) {
  folhaCorpo.innerHTML = html;
  folha.hidden = false;
  aoMontar?.(folhaCorpo);
}
function fecharFolha() { folha.hidden = true; folhaCorpo.innerHTML = ''; }

const opcoesCategorias = (tipo, atual, comNaoContar = true) => {
  const cats = store.dados().categorias[tipo].map(c => c.nome);
  const todas = ['', ...cats, ...(comNaoContar ? [NAO_CONTAR] : [])];
  return todas.map(c => `<option value="${esc(c)}" ${c === atual ? 'selected' : ''}>${esc(c === '' ? '— A classificar —' : c === NAO_CONTAR ? 'Não contar (transferência, fatura…)' : c)}</option>`).join('');
};

function escolherNovo() {
  abrirFolha(`<h3>Incluir</h3>
    <div class="escolhas">
      <button class="botao sec" data-acao="nova-transacao" data-tipo="saida">↓ Saída (gasto em dinheiro, Pix…)</button>
      <button class="botao sec" data-acao="nova-transacao" data-tipo="entrada">↑ Entrada (extra, venda, reembolso…)</button>
      <button class="botao sec" data-acao="novo-boleto">🧾 Boleto ou conta fora da fatura</button>
    </div>`);
}

function formTransacao(t) {
  const nova = !t.id;
  const doBanco = t.origem === 'banco';
  let tipo = t.tipo || 'saida';
  const montar = () => `<h3>${nova ? 'Novo lançamento' : doBanco ? 'Lançamento do banco' : 'Editar lançamento'}</h3>
    ${doBanco ? `<div class="info-banco"><b>${(t.tipo === 'saida' ? '− ' : '+ ') + brl(t.valor)}</b>${esc(t.descricao)}<br>${esc(t.conta)} · ${dataCurta(t.data)}</div>` : `
    <div class="seg">
      <button type="button" class="${tipo === 'saida' ? 'ativo' : ''}" data-tipo-form="saida">Saída</button>
      <button type="button" class="${tipo === 'entrada' ? 'ativo' : ''}" data-tipo-form="entrada">Entrada</button>
    </div>
    <label class="campo campo-valor"><span>Valor (R$)</span><input name="valor" inputmode="decimal" placeholder="0,00" value="${t.valor ? String(t.valor).replace('.', ',') : ''}" required></label>
    <label class="campo"><span>Descrição</span><input name="descricao" value="${esc(t.descricao || '')}" placeholder="Ex.: Feira, Uber, Freela" required></label>
    <div class="lado">
      <label class="campo"><span>Data</span><input name="data" type="date" value="${t.data || store.hojeISO()}" required></label>
      <label class="campo"><span>Conta</span><input name="conta" value="${esc(t.conta || 'Dinheiro')}"></label>
    </div>`}
    <label class="campo"><span>Categoria</span><select name="categoria">${opcoesCategorias(tipo, t.categoria ?? '')}</select></label>
    ${doBanco ? `<label class="check"><input type="checkbox" name="criarRegra"><span>Criar regra: sempre que a descrição tiver <input name="textoRegra" value="${esc(sugerirTexto(t.descricao))}" style="width:100%;margin-top:6px;padding:8px;border-radius:8px;border:1px solid var(--linha);background:var(--bg)"> usar esta categoria</span></label>` : ''}
    <div class="botoes">
      <button class="botao" data-acao="salvar-transacao" style="flex:1">Salvar</button>
      ${!nova && !doBanco ? '<button class="botao perigo" data-acao="excluir-transacao">Excluir</button>' : ''}
    </div>`;
  abrirFolha(montar(), corpo => {
    corpo.dataset.id = t.id || '';
    corpo.addEventListener('click', e => {
      const b = e.target.closest('[data-tipo-form]');
      if (!b) return;
      const valores = lerForm(corpo);
      Object.assign(t, valores, { tipo: b.dataset.tipoForm, categoria: '' });
      tipo = t.tipo;
      corpo.innerHTML = montar();
    });
  });
  formTransacao.atual = t;
}

function sugerirTexto(desc) {
  // tira números, sinais e prefixos genéricos ("PIX ENVIADO", "COMPRA NO DEBITO"...) e fica com as primeiras palavras
  const limpo = (desc || '').toUpperCase().replace(/[*#\d/.-]+/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(PIX (ENVIADO|RECEBIDO)|TRANSF(ERENCIA)? (ENVIADA|RECEBIDA)|COMPRA (NO )?(DEBITO|CREDITO)|PAGAMENTO|PAG|TED|DOC)\s+/, '');
  return limpo.split(' ').slice(0, 3).join(' ');
}

function lerForm(raiz) {
  const o = {};
  raiz.querySelectorAll('input[name], select[name]').forEach(el => { o[el.name] = el.type === 'checkbox' ? el.checked : el.value; });
  return o;
}
const numero = s => Number(String(s || '').replace(/\./g, '').replace(',', '.'));

function salvarTransacaoDaFolha() {
  const t = formTransacao.atual;
  const f = lerForm(folhaCorpo);
  if (t.origem === 'banco') {
    store.salvarTransacao({ id: t.id, categoria: f.categoria, categoriaManual: true });
    if (f.criarRegra && f.textoRegra.trim()) {
      store.adicionarRegra({ texto: f.textoRegra, tipo: t.tipo, categoria: f.categoria });
      aviso('Regra criada e aplicada aos lançamentos sem categoria');
    }
  } else {
    const valor = numero(f.valor);
    if (!(valor > 0)) return aviso('Informe um valor');
    if (!f.descricao.trim()) return aviso('Informe uma descrição');
    store.salvarTransacao({ id: t.id || undefined, tipo: t.tipo || 'saida', valor, descricao: f.descricao.trim(), data: f.data, conta: f.conta.trim() || 'Dinheiro', categoria: f.categoria, categoriaManual: true });
    estado.mes = f.data.slice(0, 7);
  }
  fecharFolha();
}

function formBoleto(b = {}) {
  const nova = !b.id;
  abrirFolha(`<h3>${nova ? 'Novo boleto / conta' : 'Editar boleto'}</h3>
    <label class="campo"><span>Descrição</span><input name="descricao" value="${esc(b.descricao || '')}" placeholder="Ex.: Aluguel, Escola, IPVA" required></label>
    <div class="lado">
      <label class="campo campo-valor"><span>Valor (R$)</span><input name="valor" inputmode="decimal" value="${b.valor ? String(b.valor).replace('.', ',') : ''}" placeholder="0,00"></label>
      <label class="campo"><span>Dia do vencimento</span><input name="dia" type="number" min="1" max="31" inputmode="numeric" value="${b.dia || 10}"></label>
    </div>
    <label class="campo"><span>Categoria</span><select name="categoria">${opcoesCategorias('saida', b.categoria ?? 'Contas fixas', false).replace('<option value="" >— A classificar —</option>', '')}</select></label>
    <div class="lado">
      <label class="campo"><span>Repete</span><select name="repeticao">
        <option value="mensal" ${b.repeticao === 'mensal' || !b.repeticao ? 'selected' : ''}>Todo mês</option>
        <option value="parcelado" ${b.repeticao === 'parcelado' ? 'selected' : ''}>Parcelado</option>
        <option value="unico" ${b.repeticao === 'unico' ? 'selected' : ''}>Só uma vez</option>
      </select></label>
      <label class="campo"><span>Nº de parcelas</span><input name="parcelas" type="number" min="1" inputmode="numeric" value="${b.parcelas || 1}"></label>
    </div>
    <label class="campo"><span>Primeiro mês</span><input name="inicio" type="month" value="${b.inicio || estado.mes}"></label>
    <div class="botoes">
      <button class="botao" data-acao="salvar-boleto" style="flex:1">Salvar</button>
      ${!nova ? '<button class="botao perigo" data-acao="excluir-boleto">Excluir</button>' : ''}
    </div>`);
  formBoleto.atual = b;
}

function abrirBoleto(id) {
  const item = store.boletosDoMes(estado.mes).find(x => x.boleto.id === id);
  if (!item) return formBoleto(store.dados().boletos.find(b => b.id === id));
  const b = item.boleto;
  abrirFolha(`<h3>${esc(b.descricao)}${item.parcela ? ` <small style="color:var(--sub)">${item.parcela}</small>` : ''}</h3>
    <div class="info-banco"><b>${brl(item.valor)}</b>vence ${dataCurta(item.vencimento)} · ${esc(b.categoria)}
      ${item.pagamento ? `<br>Pago em ${dataCurta(item.pagamento.data)}${item.pagamento.transacaoId ? ' (identificado no extrato do banco)' : ' (marcado à mão)'}` : ''}</div>
    ${item.pagamento
      ? `<div class="botoes"><button class="botao sec" data-acao="desfazer-pagamento" data-id="${esc(b.id)}" style="flex:1">Marcar como não pago</button></div>`
      : `<label class="campo"><span>Valor pago (R$)</span><input name="valorPago" inputmode="decimal" value="${String(b.valor).replace('.', ',')}"></label>
         <button class="botao largo" data-acao="pagar-boleto" data-id="${esc(b.id)}">Marcar como pago</button>`}
    <p><button class="link" data-acao="editar-boleto" data-id="${esc(b.id)}">Editar boleto</button></p>`);
}

function salvarBoletoDaFolha() {
  const f = lerForm(folhaCorpo);
  const valor = numero(f.valor);
  if (!f.descricao.trim()) return aviso('Informe a descrição');
  if (!(valor > 0)) return aviso('Informe o valor');
  store.salvarBoleto({ ...formBoleto.atual, descricao: f.descricao.trim(), valor, dia: f.dia, categoria: f.categoria, repeticao: f.repeticao, parcelas: f.repeticao === 'parcelado' ? f.parcelas : 1, inicio: f.inicio || estado.mes });
  fecharFolha();
  aviso('Boleto salvo');
}

function formCategoria(tipo, nome) {
  const c = store.dados().categorias[tipo].find(x => x.nome === nome) || { nome: '', cor: '#2f7fc1', orcamento: 0 };
  abrirFolha(`<h3>${nome ? 'Editar categoria' : 'Nova categoria'} de ${tipo === 'saida' ? 'saída' : 'entrada'}</h3>
    <label class="campo"><span>Nome</span><input name="nome" value="${esc(c.nome)}"></label>
    <div class="lado">
      <label class="campo"><span>Cor</span><input name="cor" type="color" value="${c.cor}" style="height:46px;padding:4px"></label>
      ${tipo === 'saida' ? `<label class="campo"><span>Limite no mês (R$)</span><input name="orcamento" inputmode="decimal" value="${c.orcamento ? String(c.orcamento).replace('.', ',') : ''}" placeholder="sem limite"></label>` : ''}
    </div>
    <div class="botoes">
      <button class="botao" data-acao="salvar-categoria" data-tipo="${tipo}" data-nome="${esc(nome || '')}" style="flex:1">Salvar</button>
      ${nome ? `<button class="botao perigo" data-acao="excluir-categoria" data-tipo="${tipo}" data-nome="${esc(nome)}">Excluir</button>` : ''}
    </div>`);
}

function formRegra() {
  const d = store.dados();
  const opts = tipo => [...d.categorias[tipo].map(c => c.nome), NAO_CONTAR].map(n => `<option>${esc(n)}</option>`).join('');
  abrirFolha(`<h3>Nova regra</h3>
    <label class="campo"><span>Se a descrição contém</span><input name="texto" placeholder="Ex.: UBER"></label>
    <label class="campo"><span>Vale para</span><select name="tipo"><option value="saida">Saídas</option><option value="entrada">Entradas</option><option value="ambos">As duas</option></select></label>
    <label class="campo"><span>Categoria</span><select name="categoria">${opts('saida')}</select></label>
    <button class="botao largo" data-acao="salvar-regra">Salvar regra</button>`, corpo => {
    corpo.querySelector('[name=tipo]').addEventListener('change', e => {
      corpo.querySelector('[name=categoria]').innerHTML = opts(e.target.value === 'entrada' ? 'entrada' : 'saida');
    });
  });
}

function formConfig() {
  const c = store.dados().config;
  abrirFolha(`<h3>Meu mês</h3>
    <label class="campo"><span>Salário previsto (R$)</span><input name="salarioPrevisto" inputmode="decimal" value="${String(c.salarioPrevisto || '').replace('.', ',')}"></label>
    <label class="campo"><span>Meta de poupança por mês (R$)</span><input name="metaPoupanca" inputmode="decimal" value="${String(c.metaPoupanca || '').replace('.', ',')}"></label>
    <button class="botao largo" data-acao="salvar-config">Salvar</button>`);
}

function formTrocarSenha() {
  abrirFolha(`<h3>Trocar senha</h3>
    <p class="nota">Seus dados continuam os mesmos e o código de recuperação continua valendo.</p>
    <label class="campo"><span>Senha atual</span><input name="atual" type="password" autocomplete="current-password"></label>
    <label class="campo"><span>Nova senha (mínimo 10 caracteres)</span><input name="nova" type="password" autocomplete="new-password"></label>
    <label class="campo"><span>Repita a nova senha</span><input name="repete" type="password" autocomplete="new-password"></label>
    <button class="botao largo" data-acao="salvar-senha">Trocar senha</button>`);
}

// ---------- ações ----------
const acoes = {
  'mes-anterior': () => { estado.mes = store.somarMes(estado.mes, -1); render(); },
  'mes-proximo': () => { estado.mes = store.somarMes(estado.mes, 1); render(); },
  'mes-hoje': () => { estado.mes = store.mesAtual(); render(); },
  'fechar-folha': fecharFolha,
  'novo': () => estado.aba === 'contas' ? formBoleto() : estado.aba === 'entradas' ? formTransacao({ tipo: 'entrada' }) : escolherNovo(),
  'nova-transacao': el => formTransacao({ tipo: el.dataset.tipo }),
  'novo-boleto': () => formBoleto(),
  'filtrar': el => {
    const tipo = el.dataset.tipo, cat = el.dataset.cat;
    estado.filtro[tipo] = cat === '__todas' ? null : cat;
    irPara(tipo === 'saida' ? 'saidas' : 'entradas');
  },
  'ver-classificar': () => {
    const temSaida = store.lancamentos(estado.mes, 'saida').some(t => !t.categoria);
    estado.filtro[temSaida ? 'saida' : 'entrada'] = '';
    irPara(temSaida ? 'saidas' : 'entradas');
  },
  'editar-transacao': el => {
    const id = el.dataset.id;
    if (id.startsWith('boleto:')) return abrirBoleto(id.slice(7));
    const t = store.dados().transacoes.find(x => x.id === id);
    if (t) formTransacao({ ...t });
  },
  'salvar-transacao': salvarTransacaoDaFolha,
  'excluir-transacao': () => { if (confirm('Excluir este lançamento?')) { store.removerTransacao(formTransacao.atual.id); fecharFolha(); } },
  'abrir-boleto': el => abrirBoleto(el.dataset.id),
  'editar-boleto': el => formBoleto({ ...store.dados().boletos.find(b => b.id === el.dataset.id) }),
  'salvar-boleto': salvarBoletoDaFolha,
  'excluir-boleto': () => { if (confirm('Excluir este boleto de todos os meses?')) { store.removerBoleto(formBoleto.atual.id); fecharFolha(); } },
  'pagar-boleto': el => { store.pagarBoleto(el.dataset.id, estado.mes, numero(lerForm(folhaCorpo).valorPago)); fecharFolha(); aviso('Boleto marcado como pago'); },
  'desfazer-pagamento': el => { store.desfazerPagamento(el.dataset.id, estado.mes); fecharFolha(); },
  'editar-categoria': el => formCategoria(el.dataset.tipo, el.dataset.nome),
  'nova-categoria': el => formCategoria(el.dataset.tipo, ''),
  'salvar-categoria': el => {
    const f = lerForm(folhaCorpo);
    if (!f.nome.trim()) return aviso('Informe o nome');
    store.salvarCategoria(el.dataset.tipo, el.dataset.nome, { nome: f.nome, cor: f.cor, orcamento: numero(f.orcamento) });
    fecharFolha();
  },
  'excluir-categoria': el => { if (confirm(`Excluir "${el.dataset.nome}"? Os lançamentos dela voltam para "A classificar".`)) { store.removerCategoria(el.dataset.tipo, el.dataset.nome); fecharFolha(); } },
  'nova-regra': formRegra,
  'salvar-regra': () => {
    const f = lerForm(folhaCorpo);
    if (!f.texto.trim()) return aviso('Informe o texto');
    store.adicionarRegra(f); fecharFolha(); aviso('Regra criada');
  },
  'remover-regra': el => store.removerRegra(el.dataset.id),
  'reaplicar-regras': () => {
    if (!confirm('Reaplicar as regras em todos os lançamentos do banco? Os que você classificou à mão ficam como estão.')) return;
    aviso(`${store.reaplicarRegras(false)} lançamentos atualizados`);
  },
  'editar-config': formConfig,
  'salvar-config': () => { const f = lerForm(folhaCorpo); store.salvarConfig({ salarioPrevisto: numero(f.salarioPrevisto) || 0, metaPoupanca: numero(f.metaPoupanca) || 0 }); fecharFolha(); },
  'trocar-senha': formTrocarSenha,
  'salvar-senha': async el => {
    const f = lerForm(folhaCorpo);
    if (f.nova.length < 10) return aviso('A nova senha precisa ter pelo menos 10 caracteres');
    if (f.nova !== f.repete) return aviso('As senhas novas não são iguais');
    el.disabled = true; el.textContent = 'Trocando…';
    try { await sessao.trocarSenha(f.atual, f.nova); fecharFolha(); aviso('Senha trocada'); }
    catch (e) { aviso(e.message); el.disabled = false; el.textContent = 'Trocar senha'; }
  },
  'bloquear': () => aoSair?.('bloquear'),
  'sair': () => { if (confirm('Sair da conta neste aparelho?')) aoSair?.('sair'); },
  'exportar-csv': () => baixar(`valora-${estado.mes}.csv`, store.csvDoMes(estado.mes), 'text/csv'),
  'exportar-backup': () => baixar(`valora-backup-${store.hojeISO()}.json`, store.exportarBackup(), 'application/json'),
  'importar-backup': () => {
    const inp = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
    inp.onchange = async () => {
      try { store.importarBackup(await inp.files[0].text()); aviso('Backup restaurado'); }
      catch (e) { aviso(e.message); }
    };
    inp.click();
  },
  'exemplo': () => {
    if (store.dados().transacoes.length && !confirm('Isso substitui seus dados atuais pelos de exemplo. Continuar?')) return;
    store.carregarExemplo(); estado.mes = store.mesAtual(); irPara('resumo'); aviso('Dados de exemplo carregados');
  },
  'apagar-tudo': () => { if (confirm('Apagar todos os lançamentos, boletos e ajustes da sua conta (em todos os aparelhos)?')) { store.apagarTudo(); irPara('resumo'); } },
};

function baixar(nome, texto, tipo) {
  const url = URL.createObjectURL(new Blob([texto], { type: tipo }));
  Object.assign(document.createElement('a'), { href: url, download: nome }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function irPara(aba) {
  estado.aba = aba;
  try { localStorage.setItem('valora:aba', aba); } catch { /* ok */ }
  render();
  window.scrollTo(0, 0);
}

document.addEventListener('click', e => {
  if (document.body.dataset.modo !== 'app') return;
  const aba = e.target.closest('[data-aba]');
  if (aba) {
    if (aba.closest('.abas')) { const tipo = { entradas: 'entrada', saidas: 'saida' }[aba.dataset.aba]; if (tipo && estado.aba === aba.dataset.aba) estado.filtro[tipo] = null; }
    fecharFolha();
    return irPara(aba.dataset.aba);
  }
  const el = e.target.closest('[data-acao]');
  if (el && acoes[el.dataset.acao]) acoes[el.dataset.acao](el);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !folha.hidden) fecharFolha(); });

let aoSair = null;
let ligado = false;

/** Mostra o app depois que o cofre foi aberto. */
export function mostrarApp(s, { sair }) {
  sessao = s;
  aoSair = sair;
  if (!ligado) { store.assinar(() => { if (document.body.dataset.modo === 'app') render(); }); ligado = true; }
  estado.mes = store.mesAtual();
  fecharFolha();
  render();
}
export { fecharFolha };
