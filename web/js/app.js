// Casca do app (menu lateral retrátil, topo, navegação), formulários e ações. O login fica em main.js.
import * as store from './store.js';
import * as paginas from './paginas.js';
import { brl, esc, nomeMes, dataCurta, aoTrocarTema, trocarTema, modoEscuro } from './util.js';
import { esconderDica } from './graficos.js';
import * as openfinance from './openfinance.js';
import * as compras from './compras.js';
import { gerarXlsx, TIPO_XLSX } from './planilha.js';
import { iniciarOcultar, alternarValores } from './ocultar.js';

iniciarOcultar();
fetch('sobre.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).then(j => {
  paginas.definirSobre(j);
  if (j && estado.pagina === 'config' && estado.cfgAba === 'sobre') render();
}).catch(() => { /* sem o arquivo: fica o texto padrão */ });

const { NAO_CONTAR } = store;
let sessao = null;
const $ = sel => document.querySelector(sel);
const conteudo = $('#conteudo');
const folha = $('#folha');
const folhaCorpo = folha.querySelector('.folha-corpo');

const PAGINAS = {
  inicio: { titulo: '', nome: 'Início', render: paginas.inicio },
  custos: { titulo: '<em>Categorias</em>', render: paginas.custos },
  faturas: { titulo: '<em>Faturas</em>', render: paginas.faturas, semMes: true },
  cartoes: { titulo: '<em>Cartões</em>', render: paginas.paginaCartoes, semMes: true },
  movimentos: { titulo: 'Entradas e <em>saídas</em>', render: paginas.movimentos },
  compras: { titulo: 'Compras <em>planejadas</em>', render: paginas.paginaCompras, semMes: true },
  // a aba Open Finance usa o mês (boletos do mês); as outras abas não
  config: { titulo: '<em>Configurações</em>', render: paginas.config, semMes: () => estado.cfgAba !== 'bancos' },
};

const estado = {
  pagina: 'inicio',
  mes: store.mesAtual(),
  mov: { tipo: 'todos', cat: null, busca: '' },
  fat: { conta: '', chave: '', busca: '' },
  cfgAba: 'conta',
  buscando: new Set(),   // conexões de banco sendo buscadas agora
};
try {
  const p = localStorage.getItem('valora:pagina');
  estado.cfgAba = localStorage.getItem('valora:cfg') || 'conta';
  if (PAGINAS[p]) estado.pagina = p;
  else if (p === 'bancos') { estado.pagina = 'config'; estado.cfgAba = 'bancos'; }
  else if (p === 'relatorios') estado.pagina = 'faturas';
  if (localStorage.getItem('valora:lateral') === 'fechada') document.body.classList.add('lateral-fechada');
} catch { /* ok */ }

export function aviso(msg) {
  const el = $('#aviso');
  el.textContent = msg; el.hidden = false;
  clearTimeout(aviso.t); aviso.t = setTimeout(() => { el.hidden = true; }, 2600);
}

// ---------- render ----------
function render() {
  const pg = PAGINAS[estado.pagina];
  document.querySelectorAll('[data-pagina]').forEach(b => {
    if (b.closest('.menu, .abas')) b.classList.toggle('ativa', b.dataset.pagina === estado.pagina);
  });
  $('#titulo-pagina').innerHTML = pg.titulo;
  document.title = `${pg.nome || pg.titulo.replace(/<[^>]+>/g, '')} · Valora`;
  const nome = store.dados().config.nome;
  $('#topo-ola').textContent = nome ? `Olá, ${nome}!` : 'Olá!';
  $('#rotulo-mes').textContent = nomeMes(estado.mes);
  document.body.dataset.tela = estado.pagina;
  document.body.classList.toggle('sem-mes', typeof pg.semMes === 'function' ? pg.semMes() : !!pg.semMes);
  esconderDica();
  conteudo.innerHTML = pg.render(estado, sessao);
  paginas.desenharGraficos(conteudo, estado);
}

function irPara(pagina) {
  estado.pagina = pagina;
  try { localStorage.setItem('valora:pagina', pagina); } catch { /* ok */ }
  document.body.classList.remove('menu-aberto');
  fecharFolha();
  render();
  window.scrollTo(0, 0);
}

let tReDesenho = 0;
addEventListener('resize', () => {
  clearTimeout(tReDesenho);
  tReDesenho = setTimeout(() => { if (document.body.dataset.modo === 'app') paginas.desenharGraficos(conteudo, estado); }, 150);
});
aoTrocarTema(() => {
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', modoEscuro() ? '#0b1328' : '#14254a');
  if (document.body.dataset.modo === 'app') render();
});

// ---------- folha (formulários) ----------
function abrirFolha(html, aoMontar, { larga = false } = {}) {
  esconderDica();
  folhaCorpo.classList.toggle('larga', larga);
  folhaCorpo.innerHTML = html;
  folha.hidden = false;
  aoMontar?.(folhaCorpo);
  folhaCorpo.querySelector('input:not([type=hidden]):not([type=checkbox]), select')?.focus?.({ preventScroll: true });
}
function fecharFolha() { folha.hidden = true; folhaCorpo.innerHTML = ''; }

const opcoesCategorias = (tipo, atual, comNaoContar = true, comVazio = true) => {
  const cats = store.dados().categorias[tipo].map(c => c.nome);
  const todas = [...(comVazio ? [''] : []), ...cats, ...(comNaoContar ? [NAO_CONTAR] : [])];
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
    ${doBanco ? `<label class="check"><input type="checkbox" name="criarRegra"><span>Criar regra: sempre que a descrição tiver <input name="textoRegra" class="texto-regra" value="${esc(sugerirTexto(t.descricao))}"> usar esta categoria</span></label>
    <label class="check"><input type="checkbox" name="regraConta"><span>…só quando vier de ${esc(t.conta)}</span></label>` : ''}
    <div class="botoes">
      <button class="botao" data-acao="salvar-transacao" style="flex:1">Salvar</button>
      ${!nova && !doBanco ? '<button class="botao perigo" data-acao="excluir-transacao">Excluir</button>' : ''}
    </div>`;
  abrirFolha(montar(), corpo => {
    corpo.addEventListener('click', e => {
      const b = e.target.closest('[data-tipo-form]');
      if (!b) return;
      Object.assign(t, lerForm(corpo), { tipo: b.dataset.tipoForm, categoria: '' });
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
  raiz.querySelectorAll('input[name], select[name], textarea[name]').forEach(el => { o[el.name] = el.type === 'checkbox' ? el.checked : el.value; });
  return o;
}
const numero = s => Number(String(s || '').replace(/\./g, '').replace(',', '.'));
const campoValor = v => (v ? String(v).replace('.', ',') : '');

function salvarTransacaoDaFolha() {
  const t = formTransacao.atual;
  const f = lerForm(folhaCorpo);
  if (t.origem === 'banco') {
    store.salvarTransacao({ id: t.id, categoria: f.categoria, categoriaManual: true });
    if (f.criarRegra && f.textoRegra.trim()) {
      store.adicionarRegra({ texto: f.textoRegra, tipo: t.tipo, categoria: f.categoria, conta: f.regraConta ? t.conta : '' });
      aviso('Regra criada e aplicada aos lançamentos sem categoria');
    }
  } else {
    const valor = numero(f.valor);
    if (!(valor > 0)) return aviso('Informe um valor');
    if (!f.descricao.trim()) return aviso('Informe uma descrição');
    estado.mes = f.data.slice(0, 7);
    store.salvarTransacao({ id: t.id || undefined, tipo: t.tipo || 'saida', valor, descricao: f.descricao.trim(), data: f.data, conta: f.conta.trim() || 'Dinheiro', categoria: f.categoria, categoriaManual: true });
  }
  fecharFolha();
}

function formBoleto(b = {}) {
  const nova = !b.id;
  const cats = store.dados().categorias.saida.map(c => c.nome);
  const padraoCat = cats.includes('Boletos') ? 'Boletos' : cats[0];
  abrirFolha(`<h3>${nova ? 'Novo boleto / conta' : 'Editar boleto'}</h3>
    <label class="campo"><span>Descrição</span><input name="descricao" value="${esc(b.descricao || '')}" placeholder="Ex.: Aluguel, Escola, IPVA" required></label>
    <div class="lado">
      <label class="campo campo-valor"><span>Valor (R$)</span><input name="valor" inputmode="decimal" value="${campoValor(b.valor)}" placeholder="0,00"></label>
      <label class="campo"><span>Dia do vencimento</span><input name="dia" type="number" min="1" max="31" inputmode="numeric" value="${b.dia || 10}"></label>
    </div>
    <label class="campo"><span>Categoria</span><select name="categoria">${opcoesCategorias('saida', b.categoria ?? padraoCat, false, false)}</select></label>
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
  if (!item) return formBoleto({ ...store.dados().boletos.find(b => b.id === id) });
  const b = item.boleto;
  abrirFolha(`<h3>${esc(b.descricao)}${item.parcela ? ` <small class="sub">${item.parcela}</small>` : ''}</h3>
    <div class="info-banco"><b>${brl(item.valor)}</b>vence ${dataCurta(item.vencimento)} · ${esc(b.categoria)}
      ${item.pagamento ? `<br>Pago em ${dataCurta(item.pagamento.data)}${item.pagamento.transacaoId ? ' (identificado no extrato do banco)' : ' (marcado à mão)'}` : ''}</div>
    ${item.pagamento
      ? `<div class="botoes"><button class="botao sec" data-acao="desfazer-pagamento" data-id="${esc(b.id)}" style="flex:1">Marcar como não pago</button></div>`
      : `<label class="campo"><span>Valor pago (R$)</span><input name="valorPago" inputmode="decimal" value="${campoValor(b.valor)}"></label>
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

// ---------- compras planejadas ----------
function formCompra(it = {}) {
  const nova = !it.id;
  const parc = it.parcelas > 1;
  abrirFolha(`<h3>${nova ? 'Nova compra' : it.comprado ? 'Compra feita' : 'Editar compra'}</h3>
    <label class="campo"><span>O que você quer comprar</span><input name="nome" value="${esc(it.nome || '')}" placeholder="Ex.: Celular novo, Pneu da moto" maxlength="80"></label>
    <div class="lado">
      <label class="campo campo-valor"><span>Valor estimado (R$)</span><input name="valor" inputmode="decimal" value="${campoValor(it.valor)}" placeholder="0,00"></label>
      <label class="campo"><span>Como pagar</span><select name="forma">
        <option value="vista" ${parc ? '' : 'selected'}>À vista</option>
        <option value="parcelado" ${parc ? 'selected' : ''}>Parcelado</option></select></label>
    </div>
    <div class="lado">
      <label class="campo cp-parcelas" ${parc ? '' : 'hidden'}><span>Nº de parcelas</span><input name="parcelas" type="number" min="2" max="48" inputmode="numeric" value="${parc ? it.parcelas : 10}"></label>
      <label class="campo"><span>Quero comprar em (opcional)</span><input name="desejado" type="month" min="${store.mesAtual()}" value="${esc(it.desejado || '')}"></label>
    </div>
    ${it.comprado ? '' : '<div class="cp-previa" aria-live="polite"></div>'}
    <div class="botoes">
      <button class="botao" data-acao="salvar-compra" style="flex:1">Salvar</button>
      ${!nova && !it.comprado ? '<button class="botao sec" data-acao="comprei">✓ Comprei</button>' : ''}
      ${it.comprado ? '<button class="botao sec" data-acao="desfazer-compra">Voltar para a lista</button>' : ''}
      ${!nova ? '<button class="botao perigo" data-acao="excluir-compra">Excluir</button>' : ''}
    </div>`, raiz => {
    const previa = () => {
      const f = lerCompra(raiz);
      raiz.querySelector('.cp-parcelas').hidden = f.parcelas === 1;
      const el = raiz.querySelector('.cp-previa');
      if (!el) return;
      if (!(f.valor > 0)) { el.innerHTML = '<span class="sub">Digite o valor para ver quando cabe.</span>'; return; }
      const pr = compras.projetar({ extra: { ...f, id: it.id } });
      const p = pr.plano.find(x => x.item.id === (it.id || '__extra__'));
      const q = paginas.quandoCabe(p);
      const det = p.k === 0 ? (f.parcelas > 1 ? `A parcela de ${brl(p.parcela)} cabe todo mês.` : 'Cabe no que sobra deste mês sem atrasar o resto da lista.')
        : p.mes == null ? `Com a sobra de ${brl(pr.base.sobra)} por mês, não dá nos próximos ${compras.HORIZONTE} meses. Tente parcelar ou diminuir o valor.`
        : `${p.atraso > 0 ? 'No mês que você quer ainda não dá. ' : ''}Sobrando ≈ ${brl(pr.base.sobra)} por mês, até lá dá para ${f.parcelas > 1 ? `assumir a parcela de ${brl(p.parcela)}` : `juntar ${brl(f.valor)}`} sem atrasar o resto da lista.`;
      el.innerHTML = `<b class="status-${q.cls}">${esc(q.txt)}</b><span>${esc(det)}</span>`;
    };
    raiz.addEventListener('input', previa);
    raiz.addEventListener('change', previa);
    previa();
  });
  formCompra.atual = it;
}
function lerCompra(raiz) {
  const f = lerForm(raiz);
  return { nome: f.nome.trim(), valor: numero(f.valor), parcelas: f.forma === 'parcelado' ? Math.max(2, Math.round(Number(f.parcelas) || 2)) : 1, desejado: f.desejado || '' };
}
function salvarCompraDaFolha() {
  const f = lerCompra(folhaCorpo);
  if (!f.nome) return aviso('Diga o que você quer comprar');
  if (!(f.valor > 0)) return aviso('Informe o valor estimado');
  compras.salvarItem({ ...formCompra.atual, ...f });
  fecharFolha();
  aviso('Compra salva');
}
function formBaseCompras() {
  const c = compras.cfg();
  const auto = compras.base(undefined, { automatico: true });
  abrirFolha(`<h3>Conta da projeção</h3>
    <p class="nota">Deixe em branco para o Valora calcular sozinho. Valores de agora: entra ${brl(auto.entrada)} e sai ≈ ${brl(auto.gasto)} por mês.</p>
    <div class="lado">
      <label class="campo campo-valor"><span>Entra por mês (R$)</span><input name="entradaMensal" inputmode="decimal" value="${campoValor(c.entradaMensal)}" placeholder="${campoValor(auto.entrada) || 'automático'}"></label>
      <label class="campo campo-valor"><span>Gasto normal por mês (R$)</span><input name="gastoMensal" inputmode="decimal" value="${campoValor(c.gastoMensal)}" placeholder="${campoValor(auto.gasto) || 'automático'}"></label>
    </div>
    <label class="campo campo-valor"><span>Folga: quanto guardar todo mês antes das compras (R$)</span><input name="folga" inputmode="decimal" value="${campoValor(c.folga)}" placeholder="0,00"></label>
    <p class="nota">O gasto automático é a média das saídas dos últimos 3 meses fechados (sem o que foi para a reserva). A folga fica de fora: as compras só usam o que sobra depois dela.</p>
    <div class="botoes"><button class="botao" data-acao="salvar-base-compras" style="flex:1">Salvar</button></div>`);
}

/** Categorias: o que foi pago nesta categoria no mês (data e valor de cada pagamento) e os boletos a pagar. */
function verCategoria(nome) {
  const r = store.resumo(estado.mes);
  const c = r.categoriasSaida.find(x => x.nome === nome);
  const pagos = store.lancamentos(estado.mes, 'saida').filter(t => t.categoria === nome)
    .sort((a, b) => b.data.localeCompare(a.data) || b.valor - a.valor);
  const aPagar = store.boletosDoMes(estado.mes).filter(b => !b.pagamento && b.boleto.categoria === nome);
  const total = pagos.reduce((s, t) => s + t.valor, 0);
  abrirFolha(`<h3>${esc(nome)} <small class="sub">${esc(nomeMes(estado.mes))}</small></h3>
    <div class="info-banco"><b>${brl(total)}</b>${pagos.length} ${pagos.length === 1 ? 'pagamento' : 'pagamentos'} no mês${c?.orcamento ? ` · ${c.reserva ? 'dá para guardar' : 'estimado'} ${brl(c.orcamento)}` : ''}${aPagar.length ? ` · ${brl(aPagar.reduce((s, b) => s + b.valor, 0))} a pagar` : ''}</div>
    ${pagos.length ? `<div class="lista">${pagos.map(paginas.itemTransacao).join('')}</div>` : '<div class="vazio">Nenhum pagamento nesta categoria neste mês.</div>'}
    ${aPagar.length ? `<h4 class="sub-folha">A pagar</h4><div class="lista">${aPagar.map(paginas.itemBoleto).join('')}</div>` : ''}
    <div class="botoes"><button class="botao sec" data-acao="editar-categoria" data-tipo="saida" data-nome="${esc(nome)}" style="flex:1">${c?.reserva ? 'Como é calculada' : 'Mudar valor estimado'}</button></div>`);
}

function abrirBancos() {
  estado.cfgAba = 'bancos';
  try { localStorage.setItem('valora:cfg', 'bancos'); } catch { /* ok */ }
  irPara('config');
}

function formCategoria(tipo, nome) {
  const c = store.dados().categorias[tipo].find(x => x.nome === nome) || { nome: '', cor: store.proximaCor(tipo), orcamento: 0 };
  const campoValorCat = tipo !== 'saida' ? ''
    : c.reserva ? ''
      : `<label class="campo"><span>Gasto estimado no mês (R$)</span><input name="orcamento" inputmode="decimal" value="${campoValor(c.orcamento)}" placeholder="sem estimativa"></label>`;
  abrirFolha(`<h3>${nome ? 'Editar categoria' : 'Nova categoria'} de ${tipo === 'saida' ? 'saída' : 'entrada'}</h3>
    ${c.reserva ? (() => { const rr = store.resumo(estado.mes).reserva; return `<p class="nota">A reserva mostra quanto dá para guardar no mês: <b>salário − tudo o que as outras categorias levam</b> (gasto + boletos a pagar). Aplicações, RDB, CDB e poupança caem aqui pelas regras e contam como “Guardado”.</p>${rr ? `<div class="info-banco"><b>${rr.sobra < 0 ? `Este mês não sobra: passou ${brl(-rr.sobra)}` : `${brl(rr.ideal)} dá para guardar`}</b>${brl(rr.base)} de salário − ${brl(rr.outras)} das outras categorias · ${brl(rr.guardado)} já guardado</div>` : ''}`; })() : ''}
    <label class="campo"><span>Nome</span><input name="nome" value="${esc(c.nome)}"></label>
    <div class="lado">
      <label class="campo"><span>Cor</span><input name="cor" type="color" value="${c.cor}" class="cor"></label>
      ${campoValorCat}
    </div>
    <div class="botoes">
      <button class="botao" data-acao="salvar-categoria" data-tipo="${tipo}" data-nome="${esc(nome || '')}" style="flex:1">Salvar</button>
      ${nome && !c.reserva ? `<button class="botao perigo" data-acao="excluir-categoria" data-tipo="${tipo}" data-nome="${esc(nome)}">Excluir</button>` : ''}
    </div>`, corpo => {
  });
}

function formRegra() {
  const d = store.dados();
  const opts = tipo => [...d.categorias[tipo].map(c => c.nome), NAO_CONTAR].map(n => `<option>${esc(n)}</option>`).join('');
  abrirFolha(`<h3>Nova regra</h3>
    <label class="campo"><span>Se a descrição contém</span><input name="texto" placeholder="Ex.: UBER"></label>
    <label class="campo"><span>Vale para</span><select name="tipo"><option value="saida">Saídas</option><option value="entrada">Entradas</option><option value="ambos">As duas</option></select></label>
    <label class="campo"><span>Categoria</span><select name="categoria">${opts('saida')}</select></label>
    <label class="campo"><span>Só do banco (opcional)</span><select name="conta">${opcoesBancos('')}</select></label>
    <button class="botao largo" data-acao="salvar-regra">Salvar regra</button>`, corpo => {
    corpo.querySelector('[name=tipo]').addEventListener('change', e => {
      corpo.querySelector('[name=categoria]').innerHTML = opts(e.target.value === 'entrada' ? 'entrada' : 'saida');
    });
  });
}

const dataLonga = iso => (iso ? iso.split('-').reverse().join('/') : '');

/** Período da fatura informado à mão: início, fechamento e vencimento (vale mais que o banco). */
function formPeriodoFatura(conta, chave) {
  const fat = store.faturasDoCartao(conta).find(x => x.chave === chave) || null;
  const periodos = store.periodosFatura(conta);
  const editando = fat?.manual ? periodos.find(p => p.fim === fat.fechamento) : null;
  const ultimo = periodos.at(-1);
  const inicio = editando ? editando.inicio : ultimo ? store.somarDias(ultimo.fim, 1) : (fat?.inicio || '');
  const banco = store.infoCartao(conta);
  abrirFolha(`<h3>Período da fatura</h3>
    <p class="nota"><b>${esc(conta)}</b>. ${editando ? 'Corrija as datas desta fatura.' : periodos.length ? 'O início já vem do fechamento anterior: informe só o fechamento (e o vencimento, se quiser).' : 'Primeira vez: informe o início e o fechamento da fatura. Nas próximas, o início vem sozinho.'}
      As compras do início até o fechamento (inclusive) ficam nesta fatura. O vencimento é só o dia de pagar.</p>
    <div class="lado">
      <label class="campo"><span>Início</span><input name="inicio" type="date" value="${inicio}" ${periodos.length && !editando ? 'readonly' : ''}></label>
      <label class="campo"><span>Fechamento</span><input name="fim" type="date" value="${editando?.fim || ''}"></label>
    </div>
    <label class="campo"><span>Vencimento (opcional)</span><input name="vencimento" type="date" value="${editando?.vencimento || ''}"></label>
    <p class="nota" id="periodo-erro"></p>
    <div class="botoes">
      <button class="botao" data-acao="salvar-periodo" data-conta="${esc(conta)}" data-substituir="${esc(editando?.fim || '')}" style="flex:1">Salvar</button>
      ${editando ? `<button class="botao perigo" data-acao="remover-periodo" data-conta="${esc(conta)}" data-fim="${esc(editando.fim)}">Excluir período</button>` : ''}
    </div>
    ${periodos.length ? `<h4 class="sal-titulo">Períodos informados</h4>${[...periodos].reverse().map(p => `<div class="linha-cfg"><span>${dataLonga(p.inicio)} a ${dataLonga(p.fim)}<small>${p.vencimento ? `vence ${dataLonga(p.vencimento)}` : 'sem vencimento'}</small></span></div>`).join('')}` : ''}
    <p class="nota">O banco informou na última busca: fechamento ${banco?.fechamento ? dataLonga(banco.fechamento) : 'não informado'} · vencimento ${banco?.vencimento ? dataLonga(banco.vencimento) : 'não informado'} · ${(banco?.faturas || []).length} faturas fechadas.</p>`);
}

function formRegrasLote() {
  const cats = [...store.dados().categorias.saida, ...store.dados().categorias.entrada].map(c => c.nome);
  abrirFolha(`<h3>Colar várias regras</h3>
    <p class="nota">Uma regra por linha: <b>texto da descrição -> Categoria</b>. Se é de entrada ou saída sai da categoria. Ficam só nos seus dados cifrados.</p>
    <label class="campo"><span>Regras</span><textarea name="lote" rows="8" spellcheck="false" placeholder="UBER -> Moto&#10;NETFLIX -> Diversão"></textarea></label>
    <p class="nota" id="lote-erros"></p>
    <p class="nota">Categorias: ${cats.map(esc).join(', ')}.</p>
    <button class="botao largo" data-acao="salvar-regras-lote">Criar regras</button>`);
}

/** Bancos que o Valora conhece: os conectados e os que aparecem nos lançamentos. */
function opcoesBancos(sel) {
  const nomes = [...new Set([...store.conexoes().map(c => c.nome), ...store.contasDisponiveis().filter(c => c !== 'Boleto')])];
  if (sel && !nomes.includes(sel)) nomes.push(sel);
  return `<option value="">Qualquer banco</option>` + nomes.map(n => `<option ${n === sel ? 'selected' : ''}>${esc(n)}</option>`).join('');
}

function formConfig() {
  const c = store.dados().config;
  abrirFolha(`<h3>Meus dados</h3>
    <label class="campo"><span>Como quer ser chamado</span><input name="nome" value="${esc(c.nome || '')}" placeholder="Seu nome" maxlength="40"></label>
    <button class="botao largo" data-acao="salvar-config">Salvar</button>`);
}

function formTitular() {
  abrirFolha(`<h3>Transferências entre minhas contas</h3>
    <p class="nota">Dinheiro que só muda de um banco seu para outro não é entrada nem gasto. Com seu nome completo, o Valora marca como “Não contar” todo lançamento que citar você (ex.: “Transferência recebida | Seu Nome”). Além disso, ele casa sozinho a saída de um banco com a entrada do mesmo valor em outro banco seu em até 2 dias.</p>
    <label class="campo"><span>Seu nome completo (como aparece no extrato)</span><input name="titular" value="${esc(store.dados().config.titular || '')}" placeholder="Nome Sobrenome" maxlength="80" autocomplete="name"></label>
    <p class="nota">Fica só nos seus dados cifrados.</p>
    <button class="botao largo" data-acao="salvar-titular">Salvar</button>`);
}

function formSalario() {
  const s = store.salarioCfg();
  abrirFolha(`<h3>Salário</h3>
    <p class="nota">O que cair com o texto abaixo, no banco escolhido, vira Salário sozinho. Ao tocar num lançamento de salário você vê o que devia cair, o que caiu, e se veio a mais ou faltando.</p>
    <label class="campo campo-valor"><span>Salário (contrato, R$)</span><input name="valor" inputmode="decimal" value="${campoValor(s.valor)}" placeholder="0,00"></label>
    <div class="lado">
      <label class="campo"><span>Adiantamento (R$)</span><input name="adiantamento" inputmode="decimal" value="${campoValor(s.adiantamento)}" placeholder="0,00"></label>
      <label class="campo"><span>Cai por volta do dia</span><input name="diaAdiantamento" type="number" min="1" max="31" inputmode="numeric" value="${s.diaAdiantamento}"></label>
    </div>
    <div class="lado">
      <label class="campo"><span>Líquido do pagamento (R$)</span><input name="liquido" inputmode="decimal" value="${campoValor(s.liquido)}" placeholder="0,00"></label>
      <label class="campo"><span>Cai por volta do dia</span><input name="diaPagamento" type="number" min="1" max="31" inputmode="numeric" value="${s.diaPagamento}"></label>
    </div>
    <div class="lado">
      <label class="campo"><span>Texto no extrato</span><input name="texto" value="${esc(s.texto)}" placeholder="Ex.: NOME DA EMPRESA"></label>
      <label class="campo"><span>Banco</span><select name="conta">${opcoesBancos(s.conta)}</select></label>
    </div>
    <div class="info-banco" id="previa-salario"></div>
    <button class="botao largo" data-acao="salvar-salario">Salvar</button>`, corpo => {
    const previa = corpo.querySelector('#previa-salario');
    const atualizar = () => {
      const f = lerForm(corpo);
      const a = numero(f.adiantamento) || 0, l = numero(f.liquido) || 0, v = numero(f.valor) || 0;
      previa.innerHTML = a + l
        ? `<b>${brl(a + l)} por mês na conta</b>${a ? `${brl(a)} de adiantamento + ` : ''}${brl(l)} no pagamento${v > a + l ? ` · ${brl(v - a - l)} de descontos sobre o contrato` : ''}`
        : v ? `<b>${brl(v)} por mês</b>Sem adiantamento informado` : 'Informe os valores';
    };
    corpo.addEventListener('input', atualizar); atualizar();
  });
}

/** Detalhe do salário do mês: o que devia cair x o que caiu. */
function verSalario(mes, t) {
  const r = store.salarioDoMes(mes);
  const sit = {
    certo: ['pos', 'Certo'], extra: ['pos', 'Veio a mais'], faltando: ['neg', 'Veio faltando'],
    'a-receber': ['', 'A receber'], 'nao-caiu': ['neg', 'Não caiu'], sem: ['', '—'],
  };
  const linha = (rot, p) => p.situacao === 'sem' ? '' : `<div class="sal-linha">
      <span><b>${rot}</b><small>esperado ${brl(p.esperado)}${p.quando ? ` · por volta de ${dataCurta(p.quando)}` : ''}</small></span>
      <span class="sal-valor"><b>${p.recebido ? brl(p.recebido) : '—'}</b><small class="${sit[p.situacao][0]}">${sit[p.situacao][1]}${p.recebido && p.diferenca ? ` ${p.diferenca > 0 ? '+' : '−'} ${brl(Math.abs(p.diferenca))}` : ''}</small></span>
    </div>`;
  const semCfg = !r.esperado;
  abrirFolha(`<h3>Salário · ${esc(nomeMes(mes))}</h3>
    ${semCfg ? `<p class="nota">Informe em Configurações o adiantamento e o líquido para comparar o que devia cair com o que caiu.</p>` : `
    <div class="sal-resumo">
      <div><span>Devia cair</span><b>${brl(r.esperado)}</b></div>
      <div><span>Caiu</span><b>${brl(r.recebido)}</b></div>
      <div><span>${r.diferenca > 0 ? 'Extra' : r.diferenca < 0 ? 'Faltando' : 'Diferença'}</span><b class="${r.diferenca > 0 ? 'pos' : r.diferenca < 0 ? 'neg' : ''}">${r.diferenca ? brl(Math.abs(r.diferenca)) : brl(0)}</b></div>
    </div>
    ${linha('Adiantamento', r.adiantamento)}
    ${linha('Pagamento (líquido)', r.pagamento)}
    ${r.descontos > 0 ? `<p class="nota">Salário de contrato ${brl(r.cfg.valor)}: ${brl(r.descontos)} ficam em descontos (INSS, IR, benefícios…).</p>` : ''}
    ${r.diferenca < 0 && r.pagamento.situacao === 'a-receber' ? `<p class="nota">O pagamento ainda não caiu neste mês.</p>` : ''}`}
    ${r.itens.length ? `<h4 class="sal-titulo">Lançamentos de salário no mês</h4><div class="lista">${r.itens.map(i => `<button class="item" data-acao="editar-lancamento" data-id="${esc(i.id)}">
      <span class="item-meio"><span class="item-desc">${esc(i.descricao)}</span><span class="item-sub">${i.parte === 'adiantamento' ? 'adiantamento (conta neste mês)' : 'pagamento'} · ${esc(i.conta)} · ${dataCurta(i.data)}</span></span>
      <span class="item-valor pos">+ ${brl(i.valor)}</span></button>`).join('')}</div>` : ''}
    <div class="botoes">
      <button class="botao sec" data-acao="editar-salario" style="flex:1">Ajustar valores</button>
      ${t ? `<button class="botao sec" data-acao="editar-lancamento" data-id="${esc(t.id)}">Mudar categoria</button>` : ''}
    </div>`);
}

function formTrocarSenha() {
  abrirFolha(`<h3>Trocar senha</h3>
    <p class="nota">Seus dados continuam os mesmos e o código de recuperação continua valendo.</p>
    <label class="campo"><span>Senha atual</span><input name="atual" type="password" autocomplete="current-password"></label>
    <label class="campo"><span>Nova senha (mínimo 10 caracteres)</span><input name="nova" type="password" autocomplete="new-password"></label>
    <label class="campo"><span>Repita a nova senha</span><input name="repete" type="password" autocomplete="new-password"></label>
    <button class="botao largo" data-acao="salvar-senha">Trocar senha</button>`);
}

// ---------- Open Finance ----------
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formConexao(c = {}) {
  const nova = !c.id;
  abrirFolha(`<h3>${nova ? 'Conectar banco' : 'Editar conexão'}</h3>
    ${nova ? `<p class="nota">Jeito manual: cole o <b>Item ID</b> do banco que aparece no painel da Pluggy. Ele fica guardado cifrado, como o resto dos seus dados. O jeito fácil é o <a href="#" data-acao="conectar-banco">Conectar com o Meu Pluggy</a>.</p>` : ''}
    <label class="campo"><span>Nome no Valora</span><input name="nome" value="${esc(c.nome || '')}" placeholder="Ex.: Nubank, Itaú" maxlength="30"></label>
    <label class="campo"><span>Item ID (Pluggy)</span><input name="itemId" value="${esc(c.itemId || '')}" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" autocomplete="off" spellcheck="false" style="font-family:var(--f-mono);font-size:14px"></label>
    <div class="botoes">
      <button class="botao" data-acao="salvar-conexao" style="flex:1">${nova ? 'Conectar e buscar' : 'Salvar'}</button>
      ${!nova ? '<button class="botao perigo" data-acao="remover-conexao">Remover</button>' : ''}
    </div>
    ${!nova ? `<p class="nota">Faltou algo? Buscar de novo os últimos 3 meses não duplica nada.</p>
    <button class="botao sec largo" data-acao="rebuscar-conexao" data-id="${esc(c.id)}">↻ Buscar os últimos 3 meses de novo</button>` : ''}`);
  formConexao.atual = c;
}

async function salvarConexaoDaFolha(el) {
  const f = lerForm(folhaCorpo);
  const nome = f.nome.trim(), itemId = f.itemId.trim().toLowerCase();
  if (!nome) return aviso('Dê um nome (ex.: Nubank)');
  if (!UUID.test(itemId)) return aviso('O Item ID tem o formato xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx');
  if (store.conexoes().some(c => c.itemId === itemId && c.id !== formConexao.atual.id)) return aviso('Esse banco já está conectado');
  el.disabled = true; el.textContent = 'Conferindo…';
  try {
    const tipo = formConexao.atual.id ? openfinance.chaveDaConexao(formConexao.atual) : openfinance.chaveNova(of());
    const info = await chamarOF({ acao: 'conexao', itemId }, tipo);
    const c = store.salvarConexao({ ...formConexao.atual, nome, itemId, banco: info.banco, status: info.status, atualizadoNoBanco: info.atualizadoEm, ...(formConexao.atual.id ? {} : { chave: tipo }) });
    fecharFolha();
    await buscarConexao(c.id);
  } catch (e) {
    aviso(e.message); el.disabled = false; el.textContent = 'Tentar de novo';
  }
}

// ---------- Acesso ao Open Finance: convite, chave própria e freio de emergência ----------
const of = () => store.dados().config.openFinance || {};
const salvarOF = parcial => store.salvarConfig({ openFinance: { ...of(), ...parcial } });
const MEU_PLUGGY = 'https://meu.pluggy.ai';
const PAINEL_PLUGGY = 'https://dashboard.pluggy.ai';

/**
 * Chama o intermediário com o convite e a chave certa. Se a Pluggy (ou o administrador) frear,
 * guarda a pausa: o Valora para de buscar sozinho até alguém tentar de novo. Nada é apagado.
 */
async function chamarOF(corpo, tipo = 'compartilhada') {
  try {
    const r = await openfinance.chamar(sessao.nuvem, openfinance.montarCorpo(corpo, of(), tipo));
    if (of().pausa?.[tipo]) { const pausa = { ...of().pausa }; delete pausa[tipo]; salvarOF({ pausa }); }
    return r;
  } catch (e) {
    if (openfinance.CODIGOS_PAUSA.includes(e.codigo) && sessao?.aberta) {
      salvarOF({ pausa: { ...(of().pausa || {}), [tipo]: { codigo: e.codigo, msg: e.message, desde: new Date().toISOString() } } });
    }
    throw e;
  }
}

/** Descobre uma vez se esta conta é a dona (mostra "Convidar pessoas"). Silencioso: sem conexões, nem pergunta. */
async function descobrirPapel(s) {
  if (of().papel || !store.conexoes().length) return;
  try { const st = await chamarOF({ acao: 'status' }); if (sessao === s && st.papel) salvarOF({ papel: st.papel }); } catch { /* tenta de novo na próxima vez */ }
}

/** Convite vindo do link (?convite=…): guardado até a pessoa entrar, depois vai cifrado nas configurações. */
function adotarConviteDoLink() {
  const c = localStorage.getItem('valora:convite');
  if (!c) return;
  if (!of().convite) salvarOF({ convite: c });
  localStorage.removeItem('valora:convite');
}

// Assistente "Conectar banco": convite (se precisar) → Meu Pluggy → janela da Pluggy → pronto.
const assistente = { passo: '', banco: '', erro: '' };
async function abrirAssistente(passo) {
  if (passo) { assistente.passo = passo; return desenharAssistente(); }
  assistente.passo = 'conferindo'; assistente.erro = '';
  desenharAssistente();
  try {
    const st = await chamarOF({ acao: 'status' }, openfinance.chaveNova(of()));
    if (st.papel && st.papel !== of().papel) salvarOF({ papel: st.papel });
    assistente.passo = store.conexoes().length ? 'conectar' : 'meupluggy';
  } catch (e) {
    assistente.erro = e.message;
    assistente.passo = e.codigo === 'NAO_LIBERADO' ? 'convite' : openfinance.CODIGOS_PAUSA.includes(e.codigo) ? 'pausa' : 'erro';
  }
  if (!folha.hidden && folhaCorpo.querySelector('.assistente')) desenharAssistente();
}

function desenharAssistente() {
  const p = assistente.passo;
  const rodape = `<p class="as-rodape"><a href="#" data-acao="conexao-manual">Colar o Item ID</a> · <a href="#" data-acao="chave-propria">Usar minha chave da Pluggy</a></p>`;
  const etapa = (n, t) => `<div class="as-etapa"><span>Passo ${n} de 2</span><b>${t}</b></div>`;
  let html;
  if (p === 'conferindo') html = `<h3>Conectar banco</h3><p class="nota">Preparando…</p>`;
  else if (p === 'convite') html = `<h3>Conectar banco</h3>
    <p class="nota">Para ler seus bancos, o Valora precisa do <b>código de convite</b> que você recebeu.</p>
    <label class="campo"><span>Código de convite</span><input name="convite" value="${esc(of().convite || '')}" autocomplete="off" spellcheck="false" autocapitalize="characters" style="font-family:var(--f-mono)"></label>
    ${assistente.erro && of().convite ? `<p class="as-erro">${esc(assistente.erro)}</p>` : ''}
    <button class="botao largo" data-acao="salvar-convite">Continuar</button>
    <p class="as-rodape"><a href="#" data-acao="chave-propria">Tenho minha própria chave da Pluggy</a></p>`;
  else if (p === 'meupluggy') html = `<h3>Conectar banco</h3>${etapa(1, 'Seus bancos no Meu Pluggy')}
    <p class="nota">O Valora lê seus bancos pelo <b>Open Finance</b>, usando o <b>Meu Pluggy</b> (grátis). Lá você cria uma conta e autoriza cada banco pelo app do próprio banco. Leva uns 3 minutos e é só uma vez.</p>
    <a class="botao largo" href="${MEU_PLUGGY}" target="_blank" rel="noopener">Abrir o Meu Pluggy ↗</a>
    <button class="botao sec largo" data-acao="assistente" data-passo="conectar">Já conectei meus bancos →</button>
    ${rodape}`;
  else if (p === 'conectar') html = `<h3>Conectar banco</h3>${etapa(2, 'Trazer para o Valora')}
    <p class="nota">Abra a janela da Pluggy, escolha <b>Meu Pluggy</b>, entre com a sua conta e autorize o banco. O Valora recebe a conexão sozinho e já busca os últimos 3 meses.</p>
    ${assistente.erro ? `<p class="as-erro">${esc(assistente.erro)}</p>` : ''}
    <button class="botao largo" data-acao="abrir-pluggy">Conectar com o Meu Pluggy</button>
    <p class="as-rodape"><a href="#" data-acao="assistente" data-passo="meupluggy">Ainda não conectei no Meu Pluggy</a></p>
    ${rodape}`;
  else if (p === 'pronto') html = `<h3>Pronto!</h3>
    <div class="as-ok"><span aria-hidden="true">✓</span><b>${esc(assistente.banco)} conectado</b><small>Buscando os lançamentos dos últimos 3 meses…</small></div>
    <p class="nota">Tem outro banco autorizado no Meu Pluggy? Conecte também; cada banco é uma autorização.</p>
    <div class="botoes"><button class="botao sec" data-acao="assistente" data-passo="conectar" style="flex:1">Conectar outro banco</button>
    <button class="botao" data-acao="fechar-folha" style="flex:1">Concluir</button></div>`;
  else if (p === 'pausa') { const t = openfinance.textoPausa(of().pausa?.[openfinance.chaveNova(of())]?.codigo, of().papel); html = `<h3>${esc(t.titulo)}</h3>
    <p class="nota">${esc(t.texto)}</p><p class="nota">Seus lançamentos, categorias e regras continuam aqui. Dá para lançar à mão normalmente.</p>
    <button class="botao largo" data-acao="chave-propria">Usar minha chave da Pluggy</button>
    <button class="botao sec largo" data-acao="conectar-banco">Tentar de novo</button>`; }
  else html = `<h3>Conectar banco</h3><p class="as-erro">${esc(assistente.erro || 'Não deu certo.')}</p>
    <button class="botao largo" data-acao="conectar-banco">Tentar de novo</button>${rodape}`;
  const montada = !folha.hidden && folhaCorpo.querySelector('.assistente');
  if (montada) { folhaCorpo.querySelector('.assistente').innerHTML = html; folhaCorpo.querySelector('input')?.focus?.({ preventScroll: true }); }
  else abrirFolha(`<div class="assistente">${html}</div>`);
}

/** Abre a janela da Pluggy (Pluggy Connect) dentro do Valora e cria a conexão com o que ela devolver. */
async function abrirPluggy(el) {
  const tipo = openfinance.chaveNova(of());
  el.disabled = true; el.textContent = 'Abrindo…'; assistente.erro = '';
  const fim = () => { if (el.isConnected) { el.disabled = false; el.textContent = 'Conectar com o Meu Pluggy'; } };
  try {
    if (sessao.nuvem.demonstracao) { // demonstração: sem Pluggy de verdade
      await chamarOF({ acao: 'token' }, tipo);
      return await conexaoRecebida(crypto.randomUUID(), tipo);
    }
    const { accessToken } = await chamarOF({ acao: 'token' }, tipo);
    const { PluggyConnect } = await import('./vendor/pluggy-connect.js');
    let recebido = false;
    const pc = new PluggyConnect({
      connectToken: accessToken,
      language: 'pt',
      theme: modoEscuro() ? 'dark' : 'light',
      onSuccess: ({ item }) => { recebido = true; conexaoRecebida(item.id, tipo).catch(e => { assistente.erro = e.message; desenharAssistente(); }); },
      onError: ({ message }) => { assistente.erro = message || 'A Pluggy não conseguiu conectar.'; },
      onClose: () => { fim(); if (!recebido && assistente.erro) desenharAssistente(); },
    });
    await pc.init();
  } catch (e) {
    assistente.erro = e.message;
    if (openfinance.CODIGOS_PAUSA.includes(e.codigo)) assistente.passo = 'pausa';
    desenharAssistente();
  } finally { fim(); }
}

async function conexaoRecebida(itemId, tipo) {
  itemId = String(itemId).toLowerCase();
  const ja = store.conexoes().find(c => c.itemId === itemId);
  if (ja) { assistente.banco = ja.nome; assistente.passo = 'pronto'; desenharAssistente(); return; }
  const info = await chamarOF({ acao: 'conexao', itemId }, tipo);
  let nome = openfinance.nomeCurtoBanco(info.banco);
  const usados = new Set(store.conexoes().map(c => c.nome));
  for (let i = 2; usados.has(nome); i++) nome = `${openfinance.nomeCurtoBanco(info.banco)} ${i}`;
  const c = store.salvarConexao({ nome, itemId, banco: info.banco, status: info.status, atualizadoNoBanco: info.atualizadoEm, chave: tipo, viaConnect: true });
  assistente.banco = nome; assistente.passo = 'pronto';
  if (!folha.hidden) desenharAssistente();
  buscarConexao(c.id);
}

/** Chave própria da Pluggy (opcional): fica cifrada nas suas configurações e só vale para conexões novas. */
function formChavePropria() {
  const o = of(), tem = !!o.propria?.clientId;
  abrirFolha(`<h3>Minha chave da Pluggy</h3>
    <p class="nota">Opcional. Normalmente o Valora usa a chave dele. Com a sua, os dados passam só pela <b>sua</b> aplicação na Pluggy.</p>
    <ol class="as-lista"><li>Entre em <a href="${PAINEL_PLUGGY}" target="_blank" rel="noopener">dashboard.pluggy.ai</a> com a conta do Meu Pluggy.</li>
      <li>Crie uma aplicação (grátis) e copie o <b>Client ID</b> e o <b>Client Secret</b>.</li></ol>
    <label class="campo"><span>Client ID</span><input name="clientId" value="${esc(o.propria?.clientId || '')}" autocomplete="off" spellcheck="false" style="font-family:var(--f-mono);font-size:14px"></label>
    <label class="campo"><span>Client Secret</span><input name="clientSecret" type="password" value="${esc(o.propria?.clientSecret || '')}" autocomplete="off" spellcheck="false"></label>
    <label class="check"><input type="checkbox" name="usar" ${o.usarPropria || !tem ? 'checked' : ''}> Usar a minha chave nas conexões novas</label>
    <p class="nota">Fica guardada cifrada, como o resto dos seus dados. Bancos já conectados continuam com a chave em que foram conectados; para mudar, remova e conecte de novo.</p>
    <div class="botoes"><button class="botao" data-acao="salvar-chave-propria" style="flex:1">Testar e salvar</button>
    ${tem ? '<button class="botao perigo" data-acao="remover-chave-propria">Remover</button>' : ''}</div>`);
}
async function salvarChavePropria(el) {
  const f = lerForm(folhaCorpo);
  const propria = { clientId: f.clientId.trim().toLowerCase(), clientSecret: f.clientSecret.trim() };
  if (!UUID.test(propria.clientId)) return aviso('O Client ID tem o formato xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx');
  if (propria.clientSecret.length < 10) return aviso('Cole o Client Secret');
  el.disabled = true; el.textContent = 'Testando…';
  try {
    await openfinance.chamar(sessao.nuvem, openfinance.montarCorpo({ acao: 'status' }, { ...of(), propria }, 'propria'));
    const pausa = { ...(of().pausa || {}) }; delete pausa.propria;
    salvarOF({ propria, usarPropria: !!f.usar, pausa });
    fecharFolha(); aviso('Chave da Pluggy salva');
  } catch (e) { aviso(e.message); el.disabled = false; el.textContent = 'Testar e salvar'; }
}

// ---------- Convites (só o dono): o intermediário assina o código; a lista fica cifrada nas suas configurações ----------
const linkConvite = c => `${location.origin}/?convite=${encodeURIComponent(c.codigo)}`;
const mensagemConvite = c => `Oi${c.nome ? ', ' + c.nome : ''}! Te convidei para o Valora, um app de controle financeiro que lê os bancos pelo Open Finance. Crie sua conta por este link: ${linkConvite(c)}`;
function formConvite() {
  abrirFolha(`<h3>Convidar pessoa</h3>
    <p class="nota">Gere um convite e mande o link. A pessoa cria a própria conta e conecta os próprios bancos.</p>
    <label class="campo"><span>Nome (só para você lembrar)</span><input name="nome" maxlength="40" placeholder="Ex.: Ana"></label>
    <button class="botao largo" data-acao="gerar-convite">Gerar convite</button>`);
}
async function gerarConvite(el) {
  const nome = (lerForm(folhaCorpo).nome || '').trim();
  el.disabled = true; el.textContent = 'Gerando…';
  try {
    const r = await chamarOF({ acao: 'gerar-convite' });
    const c = { id: r.id, codigo: r.codigo, nome, criadoEm: new Date().toISOString() };
    salvarOF({ convites: [...(of().convites || []), c] });
    enviarConvite(c);
  } catch (e) { aviso(e.message); el.disabled = false; el.textContent = 'Gerar convite'; }
}
function enviarConvite(c) {
  const podeCompartilhar = !!navigator.share;
  abrirFolha(`<h3>Convite${c.nome ? ' para ' + esc(c.nome) : ''}</h3>
    <p class="nota">Mande este link. Ao abrir, a pessoa cai direto em <b>Criar conta</b> e o convite já vai junto.</p>
    <div class="convite-link mono">${esc(linkConvite(c))}</div>
    <div class="botoes">
      ${podeCompartilhar ? `<button class="botao" data-acao="compartilhar-convite" data-id="${esc(c.id)}" style="flex:1">Compartilhar</button>` : ''}
      <button class="botao ${podeCompartilhar ? 'sec' : ''}" data-acao="copiar-convite" data-id="${esc(c.id)}" style="flex:1">Copiar mensagem</button>
    </div>
    <p class="nota">Código, se a pessoa precisar digitar: <b class="mono">${esc(c.codigo)}</b></p>`);
}
const conviteDe = el => (of().convites || []).find(c => c.id === el.dataset.id);
function revogarConvite(el) {
  const c = conviteDe(el); if (!c) return;
  if (!confirm(`Tirar o acesso${c.nome ? ' de ' + c.nome : ''}? Os dados da pessoa continuam com ela; só o Open Finance para.`)) return;
  salvarOF({ convites: (of().convites || []).filter(x => x.id !== c.id) });
  abrirFolha(`<h3>Falta um passo no Supabase</h3>
    <p class="nota">Por segurança, o Valora não grava convites no servidor. Para anular de vez, no Supabase em <b>Edge Functions → Secrets</b>, acrescente este id ao segredo <b>VALORA_CONVITES_REVOGADOS</b> (vários separados por vírgula):</p>
    <div class="convite-link mono">${esc(c.id)}</div>
    <button class="botao largo" data-acao="copiar-texto" data-texto="${esc(c.id)}">Copiar id</button>`);
}
async function copiar(texto, msg = 'Copiado') {
  try { await navigator.clipboard.writeText(texto); aviso(msg); } catch { prompt('Copie:', texto); }
}

/** Aviso de pausa (Início e Open Finance): o que houve e o que dá para fazer. */
function verPausa() {
  const p = openfinance.pausaGeral(of(), store.conexoes());
  if (!p) return aviso('O Open Finance está funcionando');
  const t = openfinance.textoPausa(p.codigo, of().papel);
  abrirFolha(`<h3>${esc(t.titulo)}</h3>
    <p class="nota">${esc(t.texto)}</p>
    <p class="nota">Desde ${esc(new Date(p.desde).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }))}. Seus lançamentos, categorias e regras continuam aqui, e dá para lançar à mão normalmente.</p>
    <button class="botao largo" data-acao="tentar-of">Tentar de novo agora</button>
    ${p.tipo === 'compartilhada' ? '<button class="botao sec largo" data-acao="chave-propria">Usar minha chave da Pluggy</button>' : '<button class="botao sec largo" data-acao="voltar-chave-valora">Voltar para a chave do Valora</button>'}`);
}

/** Busca os lançamentos de uma conexão, aplica as regras e salva (cifrado). */
async function buscarConexao(id, { silencioso = false, completo = false } = {}) {
  const c = store.conexoes().find(x => x.id === id);
  if (!c || estado.buscando.has(id)) return null;
  estado.buscando.add(id); render();
  try {
    const de = completo ? openfinance.buscarDesde({}) : openfinance.buscarDesde(c);
    const resp = await chamarOF({ acao: 'transacoes', itemId: c.itemId, de }, openfinance.chaveDaConexao(c));
    if (!sessao.aberta) return null; // bloqueou no meio da busca: não mexe nos dados
    const contas = openfinance.resumoContas(resp, c.nome);
    const r = store.importarTransacoes(openfinance.converter(resp, c.nome), { contas: contas.map(k => k.nome), desde: de });
    store.salvarConexao({
      id, banco: resp.conexao.banco, status: resp.conexao.status, atualizadoNoBanco: resp.conexao.atualizadoEm,
      ultimaBusca: new Date().toISOString(), ultimaTentativa: new Date().toISOString(), ultimoErro: null, ultimasNovas: r.novas,
      contas, buscouDesde: de,
    });
    if (!silencioso || r.novas) aviso(`${c.nome}: ${r.novas ? `${r.novas} ${r.novas === 1 ? 'lançamento novo' : 'lançamentos novos'}` : 'nada novo'}${r.vinculadas ? ` · ${r.vinculadas} boleto(s) pago(s)` : ''}`);
    return r;
  } catch (e) {
    if (!sessao.aberta) return null;
    store.salvarConexao({ id, ultimoErro: e.message, ultimaTentativa: new Date().toISOString() });
    if (!silencioso) aviso(`${c.nome}: ${e.message}`);
    return null;
  } finally {
    estado.buscando.delete(id);
    if (document.body.dataset.modo === 'app') render();
  }
}

/**
 * Busca automática logo depois que o MeuPluggy lê cada banco (veja openfinance.precisaBuscar).
 * Os dados são cifrados no aparelho, então quem busca é o site: se estiver aberto na hora busca na hora;
 * se abrir depois, busca o que perdeu.
 */
async function buscarAoAbrir() {
  const tentouAgora = c => c.ultimoErro && c.ultimaTentativa && Date.now() - new Date(c.ultimaTentativa) < 30 * 60e3; // erro: espera 30 min
  const atrasadas = store.conexoes().filter(c => openfinance.precisaBuscar(c) && !tentouAgora(c)
    && !openfinance.pausaAtiva(of(), openfinance.chaveDaConexao(c))); // em pausa: não insiste com a Pluggy
  for (const c of atrasadas) await buscarConexao(c.id, { silencioso: true });
}
let relogioBusca = null;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && sessao?.aberta && document.body.dataset.modo === 'app') buscarAoAbrir();
});
function ligarBuscaAutomatica(s) {
  clearInterval(relogioBusca);
  relogioBusca = setInterval(() => { if (sessao === s && s.aberta) buscarAoAbrir(); else clearInterval(relogioBusca); }, 60_000);
}

/** Lista do que entra em cada número do resumo do mês: descrição, categoria, valor e banco. */
const PARTES_RESUMO = {
  entradas: 'Entradas', saidas: 'Saídas', cartoes: 'Cartões', boletos: 'Boletos',
  transferencias: 'Pix e transferências', guardado: 'Guardado', saldo: 'Saldo do mês',
};
function verResumo(parte) {
  const r = store.resumo(estado.mes);
  const L = r.listas;
  const tabela = (lista, titulo, total, sinal = '') => `
    ${titulo ? `<div class="dia resumo-sub"><span>${esc(titulo)} · ${lista.length}</span><span>${sinal}${brl(total)}</span></div>` : ''}
    ${lista.length ? `<div class="tabela-rolagem"><table class="tabela tabela-resumo">
      <thead><tr><th>Descrição</th><th>Categoria</th><th class="num">Valor</th><th>Banco</th></tr></thead>
      <tbody>${[...lista].sort((a, b) => b.data.localeCompare(a.data) || b.valor - a.valor).map(t => `<tr data-acao="editar-transacao" data-id="${esc(t.id)}">
        <td><b>${esc(t.descricao)}</b><small>${dataCurta(t.data)}${t.pendente ? ' · pendente' : ''}<span class="banco-movel"> · ${esc(t.conta || '—')}</span></small></td>
        <td>${esc(t.categoria || 'A classificar')}</td>
        <td class="num">${brl(t.valor)}</td>
        <td>${esc(t.conta || '—')}</td></tr>`).join('')}</tbody>
    </table></div>` : '<div class="vazio">Nada neste mês.</div>'}`;
  let corpo;
  if (parte === 'saidas' || parte === 'saldo') {
    const blocosSaida = [['cartoes', 'Cartões'], ['boletos', 'Boletos'], ['transferencias', 'Pix e transferências']]
      .map(([k, t]) => tabela(L[k], t, r.partes[k], '− ')).join('');
    corpo = parte === 'saldo'
      ? `<div class="conta-calc">
          <span>Entradas</span><span>${brl(r.entradas)}</span>
          <span>Saídas</span><span>− ${brl(r.saidas)}</span>
          <span class="total">Saldo do mês</span><span class="total">${brl(r.saldo)}</span>
        </div>${tabela(L.entradas, 'Entradas', r.entradas, '+ ')}${blocosSaida}`
      : blocosSaida;
  } else {
    corpo = tabela(L[parte] || [], '', 0);
  }
  const total = parte === 'saldo' ? r.saldo : parte === 'entradas' ? r.entradas : parte === 'saidas' ? r.saidas : parte === 'guardado' ? r.guardado : r.partes[parte];
  const n = parte === 'saldo' ? L.entradas.length + L.saidas.length : (L[parte] || []).length;
  const explica = {
    entradas: 'Salários e o que você recebe de outras pessoas. O que está como “Não contar” fica fora.',
    saidas: 'Compras dos cartões + boletos + Pix e transferências para outras pessoas. Pagamento de fatura, aplicações e cartões fora dos resumos não entram.',
    cartoes: 'Compras dos cartões no mês (sem os cartões marcados como fora dos resumos).',
    boletos: 'Boletos pagos no mês: os cadastrados no Valora e os pagamentos de boleto que vieram do banco.',
    transferencias: 'Pix, transferências e outros pagamentos que saíram das suas contas para outras pessoas.',
    guardado: 'Aplicações, RDB, CDB e poupança do mês (categoria Reserva de emergência).',
    saldo: 'Entradas − Saídas. O que você guarda em aplicações não entra.',
  }[parte];
  abrirFolha(`<h3>${esc(PARTES_RESUMO[parte] || '')} <small class="sub">${esc(nomeMes(estado.mes))}</small></h3>
    <div class="info-banco"><b>${brl(total)}</b>${n} ${n === 1 ? 'lançamento' : 'lançamentos'} · ${explica}</div>
    ${corpo}
    <p class="nota">Clique num lançamento para mudar a categoria ou marcar como “Não contar”.</p>`, null, { larga: true });
}

/** Explica a conta do "Ainda posso gastar". */
function verConta() {
  const r = store.resumo(estado.mes);
  const l = (rot, v, cls = '') => `<span class="${cls}">${rot}</span><span class="${cls}">${v}</span>`;
  abrirFolha(`<h3>Como é calculado</h3>
    <p class="nota">${esc(nomeMes(estado.mes))}. Sem IA: é só a conta abaixo.</p>
    <div class="conta-calc">
      ${l('Entradas do mês', brl(r.entradas))}
      ${r.salarioAReceber ? l('Salário ainda a receber', '+ ' + brl(r.salarioAReceber)) : ''}
      ${l('Saídas já feitas (cartões, boletos, Pix)', '− ' + brl(r.saidas))}
      ${l('Boletos a pagar', '− ' + brl(r.aPagar))}
      ${l('Ainda posso gastar', brl(r.disponivel), 'total')}
      ${r.porDia != null && r.disponivel > 0 ? l(`Por dia (${r.diasRestantes} ${r.diasRestantes === 1 ? 'dia' : 'dias'})`, brl(r.porDia)) : ''}
    </div>
    ${r.guardado ? `<p class="nota">O que você guardou em aplicações (${brl(r.guardado)}) não entra nesta conta: não é saída.</p>` : ''}
    <button class="botao largo sec" data-acao="fechar-folha">Entendi</button>`);
}

// ---------- ações ----------
const acoes = {
  'mes-anterior': () => { estado.mes = store.somarMes(estado.mes, -1); render(); },
  'mes-proximo': () => { estado.mes = store.somarMes(estado.mes, 1); render(); },
  'mes-hoje': () => { estado.mes = store.mesAtual(); render(); },
  'recolher': () => {
    const fechada = document.body.classList.toggle('lateral-fechada');
    try { localStorage.setItem('valora:lateral', fechada ? 'fechada' : 'aberta'); } catch { /* ok */ }
    setTimeout(() => paginas.desenharGraficos(conteudo, estado), 220);
  },
  'trocar-tema': () => trocarTema(),
  'ocultar-valores': () => alternarValores(),
  'abrir-menu': () => document.body.classList.add('menu-aberto'),
  'fechar-menu': () => document.body.classList.remove('menu-aberto'),
  'fechar-folha': fecharFolha,
  'novo': () => estado.pagina === 'config' && estado.cfgAba === 'bancos' ? formBoleto() : estado.pagina === 'compras' ? formCompra() : escolherNovo(),
  'abrir-bancos': () => abrirBancos(),
  'ver-categoria': el => verCategoria(el.dataset.nome),
  'ver-resumo': el => verResumo(el.dataset.parte),
  'fat-cartao': el => { estado.fat = { conta: el.dataset.conta, chave: '', busca: '' }; render(); },
  'fat-escolher': el => { estado.fat.chave = el.dataset.chave; estado.fat.busca = ''; render(); },
  'nova-transacao': el => formTransacao({ tipo: el.dataset.tipo }),
  'novo-boleto': () => formBoleto(),
  'nova-compra': () => formCompra(),
  'editar-compra': el => formCompra({ ...compras.cfg().itens.find(x => x.id === el.dataset.id) }),
  'salvar-compra': salvarCompraDaFolha,
  'mover-compra': el => compras.mover(el.dataset.id, Number(el.dataset.passo)),
  'comprei': () => { compras.marcarComprado(formCompra.atual.id); fecharFolha(); aviso('Marcada como comprada'); },
  'desfazer-compra': () => { compras.marcarComprado(formCompra.atual.id, false); fecharFolha(); aviso('Voltou para a lista'); },
  'excluir-compra': () => { compras.removerItem(formCompra.atual.id); fecharFolha(); aviso('Compra excluída'); },
  'base-compras': formBaseCompras,
  'salvar-base-compras': () => {
    const f = lerForm(folhaCorpo);
    const v = x => (String(x).trim() === '' ? null : numero(x));
    compras.salvarBase({ entradaMensal: v(f.entradaMensal), gastoMensal: v(f.gastoMensal), folga: v(f.folga) });
    fecharFolha(); aviso('Conta atualizada');
  },
  'ver-conta': verConta,
  'conectar-banco': () => abrirAssistente(),
  'conexao-manual': () => formConexao(),
  'assistente': el => { assistente.erro = ''; abrirAssistente(el.dataset.passo); },
  'abrir-pluggy': abrirPluggy,
  'salvar-convite': async () => {
    const c = (lerForm(folhaCorpo).convite || '').trim();
    if (!c) return aviso('Digite o código de convite');
    salvarOF({ convite: c });
    await abrirAssistente();
  },
  'chave-propria': formChavePropria,
  'salvar-chave-propria': salvarChavePropria,
  'remover-chave-propria': () => {
    if (!confirm('Remover sua chave da Pluggy? Bancos conectados com ela deixam de ser lidos até você conectar de novo.')) return;
    const pausa = { ...(of().pausa || {}) }; delete pausa.propria;
    salvarOF({ propria: null, usarPropria: false, pausa }); fecharFolha();
  },
  'voltar-chave-valora': () => { salvarOF({ usarPropria: false }); fecharFolha(); abrirAssistente(); },
  'ver-pausa': verPausa,
  'novo-convite': formConvite,
  'gerar-convite': gerarConvite,
  'enviar-convite': el => { const c = conviteDe(el); if (c) enviarConvite(c); },
  'copiar-convite': el => { const c = conviteDe(el); if (c) copiar(mensagemConvite(c), 'Mensagem copiada'); },
  'compartilhar-convite': el => { const c = conviteDe(el); if (c) navigator.share({ title: 'Valora', text: mensagemConvite(c) }).catch(() => {}); },
  'revogar-convite': revogarConvite,
  'copiar-texto': el => copiar(el.dataset.texto),
  'tentar-of': async el => {
    el.disabled = true; el.textContent = 'Tentando…';
    const p = openfinance.pausaGeral(of(), store.conexoes());
    const alvo = store.conexoes().filter(c => !p || openfinance.chaveDaConexao(c) === p.tipo);
    fecharFolha();
    if (!alvo.length) return abrirAssistente();
    for (const c of alvo) await buscarConexao(c.id);
  },
  'editar-conexao': el => formConexao({ ...store.conexoes().find(c => c.id === el.dataset.id) }),
  'salvar-conexao': salvarConexaoDaFolha,
  'remover-conexao': () => {
    if (!confirm('Remover esta conexão? Os lançamentos que já vieram do banco continuam no Valora.')) return;
    const c = formConexao.atual;
    // conexões feitas pela janela da Pluggy também saem da Pluggy (melhor esforço; se falhar, some só daqui)
    if (c.viaConnect) chamarOF({ acao: 'desconectar', itemId: c.itemId }, openfinance.chaveDaConexao(c)).catch(() => {});
    store.removerConexao(c.id); fecharFolha();
  },
  'buscar-conexao': el => buscarConexao(el.dataset.id),
  'rebuscar-conexao': el => { fecharFolha(); buscarConexao(el.dataset.id, { completo: true }); },
  'buscar-todos': async () => {
    if (!store.conexoes().length) return abrirBancos();
    for (const c of store.conexoes()) await buscarConexao(c.id);
  },
  'tipo-mov': el => { estado.mov.tipo = el.dataset.tipo; estado.mov.cat = null; render(); window.scrollTo(0, 0); },
  'periodo-fatura': el => formPeriodoFatura(el.dataset.conta, el.dataset.chave),
  'salvar-periodo': el => {
    const f = lerForm(folhaCorpo);
    const conta = el.dataset.conta;
    if (!f.fim) return (folhaCorpo.querySelector('#periodo-erro').textContent = 'Informe a data de fechamento.');
    const ini = f.inicio ? dataLonga(f.inicio) : '(dia seguinte ao fechamento anterior)';
    if (!confirm(`Tem certeza?\n\n${conta}: fatura de ${ini} a ${dataLonga(f.fim)}${f.vencimento ? `, vencendo em ${dataLonga(f.vencimento)}` : ''}.\nAs compras desse período passam a ficar nesta fatura.`)) return;
    const erro = store.salvarPeriodoFatura(conta, f, el.dataset.substituir || null);
    if (erro) return (folhaCorpo.querySelector('#periodo-erro').textContent = erro);
    fecharFolha(); aviso('Período da fatura salvo');
  },
  'remover-periodo': el => {
    if (!confirm(`Tem certeza? Excluir o período que fecha em ${dataLonga(el.dataset.fim)}? As compras voltam a ser separadas pelas datas do banco ou pelo mês.`)) return;
    store.removerPeriodoFatura(el.dataset.conta, el.dataset.fim); fecharFolha(); aviso('Período excluído');
  },
  'baixar-fatura': el => {
    const f = store.faturasDoCartao(el.dataset.conta).find(x => x.chave === el.dataset.chave);
    if (!f) return;
    const sinal = t => (t.tipo === 'saida' ? -t.valor : t.valor);
    const linhas = [...f.itens].sort((a, b) => a.data.localeCompare(b.data))
      .map(t => [t.data, t.descricao, t.categoria === NAO_CONTAR ? 'Não contar' : t.categoria || 'A classificar', t.pendente ? 'Pendente' : 'Confirmada', Math.round(sinal(t) * 100) / 100]);
    const lado = [['VALOR TOTAL:', Math.round(-f.total * 100) / 100], ['FATURA:', paginas.rotuloFatura(f).replace(/<[^>]+>/g, '')], ['CARTÃO:', f.conta]];
    const nome = `fatura-${store.normalizar(f.conta).replace(/[^A-Z0-9]+/g, '-').toLowerCase()}-fecha-${f.fechamento}.xlsx`;
    baixar(nome, gerarXlsx({ aba: `Fatura ${f.fechamento.split('-').reverse().join('-')}`, colunas: ['Data', 'Descrição', 'Categoria', 'Situação', 'Valor'], linhas, numericas: [4], lado }), TIPO_XLSX);
  },
  'baixar-boletos': () => {
    const meses = store.boletosPagos(store.mesAtual(), paginas.MESES_FATURAS);
    const itens = meses.flatMap(m => m.itens).sort((a, b) => a.data.localeCompare(b.data));
    const linhas = itens.map(t => [t.data, t.descricao, t.categoria || 'A classificar', t.conta || '', -t.valor]);
    const total = Math.round(-itens.reduce((s, t) => s + t.valor, 0) * 100) / 100;
    const periodo = `${nomeMes(meses.at(-1).mes)} a ${nomeMes(meses[0].mes)}`;
    baixar(`boletos-pagos-${meses.at(-1).mes}-a-${meses[0].mes}.xlsx`, gerarXlsx({ aba: 'Boletos pagos', colunas: ['Data', 'Descrição', 'Categoria', 'Conta', 'Valor'], linhas, numericas: [4], lado: [['VALOR TOTAL:', total], ['PERÍODO:', periodo], ['BOLETOS:', String(itens.length)]] }), TIPO_XLSX);
  },
  'cartao-conta': el => {
    store.marcarCartaoFora(el.dataset.conta, !el.checked);
    aviso(el.checked ? `${el.dataset.conta} volta a contar nos resumos` : `${el.dataset.conta} fora dos resumos`);
    render();
  },
  'ver-faturas-cartao': el => { estado.fat = { conta: el.dataset.conta, chave: '', busca: '' }; irPara('faturas'); },
  'aba-config': el => {
    estado.cfgAba = el.dataset.aba;
    try { localStorage.setItem('valora:cfg', estado.cfgAba); } catch { /* ok */ }
    render();
  },
  'regras-lote': formRegrasLote,
  'salvar-regras-lote': () => {
    const r = store.adicionarRegrasEmLote(lerForm(folhaCorpo).lote || '');
    if (!r.criadas && !r.erros.length) return aviso('Cole pelo menos uma linha');
    if (r.erros.length) {
      folhaCorpo.querySelector('[name=lote]').value = r.erros.join('\n');
      folhaCorpo.querySelector('#lote-erros').innerHTML = `<b>${r.criadas} ${r.criadas === 1 ? 'regra criada' : 'regras criadas'}.</b> As linhas que ficaram no campo não deram certo: confira o “->” e se a categoria existe com esse nome.`;
      return;
    }
    fecharFolha(); aviso(`${r.criadas} ${r.criadas === 1 ? 'regra criada' : 'regras criadas'} e aplicadas`);
  },
  'filtrar': el => {
    const cat = el.dataset.cat;
    estado.mov.tipo = el.dataset.tipo;
    estado.mov.cat = cat === '__todas' ? null : cat;
    if (estado.pagina === 'movimentos') render(); else irPara('movimentos');
  },
  'ver-classificar': () => {
    const temSaida = store.lancamentos(estado.mes, 'saida').some(t => !t.categoria);
    estado.mov = { tipo: temSaida ? 'saida' : 'entrada', cat: '', busca: '' };
    irPara('movimentos');
  },
  'editar-transacao': el => {
    const id = el.dataset.id;
    if (id.startsWith('boleto:')) return abrirBoleto(id.slice(7));
    const t = store.dados().transacoes.find(x => x.id === id);
    if (!t) return;
    if (t.tipo === 'entrada' && t.categoria === 'Salário') return verSalario(store.mesDoLancamento(t), t);
    formTransacao({ ...t });
  },
  'editar-lancamento': el => {
    const t = store.dados().transacoes.find(x => x.id === el.dataset.id);
    if (t) formTransacao({ ...t });
  },
  'ver-salario': () => verSalario(estado.mes),
  'editar-salario': formSalario,
  'salvar-salario': () => {
    const f = lerForm(folhaCorpo);
    const dia = v => Math.min(31, Math.max(1, Number(v) || 1));
    const n = store.salvarSalario({
      valor: numero(f.valor) || 0, adiantamento: numero(f.adiantamento) || 0, liquido: numero(f.liquido) || 0,
      diaAdiantamento: dia(f.diaAdiantamento), diaPagamento: dia(f.diaPagamento), texto: f.texto.trim().slice(0, 60), conta: f.conta,
    });
    fecharFolha(); aviso(n ? `Salário salvo · ${n} lançamentos reclassificados` : 'Salário salvo');
  },
  'editar-titular': formTitular,
  'salvar-titular': () => {
    const n = store.salvarTitular(lerForm(folhaCorpo).titular);
    fecharFolha(); aviso(n ? `${n} lançamentos marcados como transferência entre suas contas` : 'Salvo');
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
    const original = el.dataset.nome;
    if (f.nome.trim() !== original && store.dados().categorias[el.dataset.tipo].some(c => c.nome === f.nome.trim())) return aviso('Já existe uma categoria com esse nome');
    store.salvarCategoria(el.dataset.tipo, original, { nome: f.nome, cor: f.cor, orcamento: numero(f.orcamento), percentualSalario: f.percentualSalario });
    fecharFolha();
  },
  'excluir-categoria': el => { if (confirm(`Excluir "${el.dataset.nome}"? Os lançamentos dela voltam para "A classificar".`)) { store.removerCategoria(el.dataset.tipo, el.dataset.nome); fecharFolha(); } },
  'usar-sugeridas': () => {
    const n = store.aplicarCategoriasSugeridas();
    aviso(n ? 'Categorias e regras sugeridas incluídas' : 'Você já tem todas as sugeridas');
  },
  'nova-regra': formRegra,
  'salvar-regra': () => {
    const f = lerForm(folhaCorpo);
    if (!f.texto.trim()) return aviso('Informe o texto');
    store.adicionarRegra(f); fecharFolha(); aviso(f.conta ? `Regra criada (só ${f.conta})` : 'Regra criada');
  },
  'remover-regra': el => store.removerRegra(el.dataset.id),
  'reaplicar-regras': () => {
    if (!confirm('Reaplicar as regras em todos os lançamentos do banco? Os que você classificou à mão ficam como estão.')) return;
    aviso(`${store.reaplicarRegras(false)} lançamentos atualizados`);
  },
  'editar-config': formConfig,
  'salvar-config': () => {
    const f = lerForm(folhaCorpo);
    store.salvarConfig({ nome: f.nome.trim().slice(0, 40) });
    fecharFolha();
  },
  'trocar-senha': formTrocarSenha,
  'salvar-senha': async el => {
    const f = lerForm(folhaCorpo);
    if (f.nova.length < 10) return aviso('A nova senha precisa ter pelo menos 10 caracteres');
    if (f.nova !== f.repete) return aviso('As senhas novas não são iguais');
    el.disabled = true; el.textContent = 'Trocando…';
    try { await sessao.trocarSenha(f.atual, f.nova); fecharFolha(); aviso('Senha trocada'); }
    catch (e) { aviso(e.message); el.disabled = false; el.textContent = 'Trocar senha'; }
  },
  'ativar-digital': () => abrirFolha(`<h3>Entrar com a digital</h3>
    <p class="nota">Confirme a senha uma vez. Depois o aparelho pede a sua digital (ou rosto / PIN) e cria uma <b>chave de acesso do Valora</b>.
      Nas próximas vezes, a digital abre o app. A senha não fica salva e os dados continuam cifrados.</p>
    <input type="email" autocomplete="username" value="${esc(sessao.usuario?.email || '')}" hidden>
    <label class="campo"><span>Senha</span><input name="senha" type="password" autocomplete="current-password"></label>
    <button class="botao largo" data-acao="confirmar-digital">Ativar digital</button>`),
  'confirmar-digital': async el => {
    const { senha } = lerForm(folhaCorpo);
    if (!senha) return aviso('Digite a senha');
    el.disabled = true; el.textContent = 'Aguardando a digital…';
    try { await sessao.ativarDigital(senha); fecharFolha(); aviso('Digital ativada neste aparelho'); render(); }
    catch (e) { const { mensagemErro } = await import('./digital.js'); aviso(mensagemErro(e)); el.disabled = false; el.textContent = 'Ativar digital'; }
  },
  'desativar-digital': () => {
    if (!confirm('Desativar a digital neste aparelho? Para abrir o Valora vai precisar da senha.')) return;
    sessao.desativarDigital(); aviso('Digital desativada neste aparelho'); render();
  },
  'bloquear': () => aoSair?.('bloquear'),
  'sair': () => { if (confirm('Sair da conta neste aparelho?')) aoSair?.('sair'); },
  // relatórios
  'fatura-conta': el => {
    const conta = el.dataset.conta;
    if (store.ehCartao(conta)) { estado.fat = { conta, chave: '', busca: '' }; return irPara('faturas'); }
    estado.mov = { tipo: 'todos', cat: null, busca: conta };
    irPara('movimentos');
  },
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
    store.carregarExemplo(); estado.mes = store.mesAtual(); irPara('inicio'); aviso('Dados de exemplo carregados');
  },
  'remover-exemplo': () => {
    if (!confirm('Remover os lançamentos e boletos de exemplo? Seus lançamentos reais, bancos conectados, categorias e regras ficam.')) return;
    const r = store.removerExemplo(); irPara(estado.pagina || 'inicio');
    aviso(`Exemplo removido: ${r.lancamentos} lançamentos e ${r.boletos} boletos`);
  },
  'apagar-tudo': () => { if (confirm('Apagar todos os lançamentos, boletos e ajustes da sua conta (em todos os aparelhos)?')) { store.apagarTudo(); irPara('inicio'); } },
};

function baixar(nome, texto, tipo) {
  const url = URL.createObjectURL(new Blob([texto], { type: tipo }));
  Object.assign(document.createElement('a'), { href: url, download: nome }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.addEventListener('click', e => {
  if (document.body.dataset.modo !== 'app') return;
  const pg = e.target.closest('[data-pagina]');
  if (pg && PAGINAS[pg.dataset.pagina]) {
    if (pg.closest('.menu, .abas') && pg.dataset.pagina === 'movimentos' && estado.pagina === 'movimentos') estado.mov = { tipo: 'todos', cat: null, busca: '' };
    return irPara(pg.dataset.pagina);
  }
  const el = e.target.closest('[data-acao]');
  if (el && acoes[el.dataset.acao]) {
    if (el.tagName === 'A' && el.getAttribute('href') === '#') e.preventDefault();
    acoes[el.dataset.acao](el);
  }
});
// Busca nos movimentos: atualiza só a lista (sem perder o foco do campo)
conteudo.addEventListener('input', e => {
  if (e.target.id === 'busca-fat') {
    estado.fat.busca = e.target.value;
    $('#fat-detalhe').innerHTML = paginas.listaAtual(estado);
    return;
  }
  if (e.target.id !== 'busca-mov') return;
  estado.mov.busca = e.target.value;
  $('#mov-lista').innerHTML = paginas.listaAtual(estado);
});
// Saudação do Início: relógio a cada minuto (e troca bom dia / boa tarde / boa noite)
setInterval(() => {
  const ola = document.getElementById('saudacao-ola');
  if (!ola) return;
  const s = paginas.textoSaudacao();
  ola.textContent = s.ola;
  document.getElementById('saudacao-hora').textContent = s.hora;
}, 15000);
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!folha.hidden) fecharFolha();
  document.body.classList.remove('menu-aberto');
});

let aoSair = null;
let ligado = false;

/** Mostra o app depois que o cofre foi aberto. */
export function mostrarApp(s, { sair }) {
  sessao = s;
  aoSair = sair;
  if (!ligado) { store.assinar(() => { if (document.body.dataset.modo === 'app') render(); }); ligado = true; }
  estado.mes = store.mesAtual();
  estado.fat = { conta: '', chave: '', busca: '' };
  estado.buscando.clear();
  estado.digitalOk = false;
  if (!s.nuvem.demonstracao) s.digitalSuportada().then(v => { estado.digitalOk = v; if (estado.pagina === 'config') render(); });
  fecharFolha();
  store.migrar();
  adotarConviteDoLink();
  render();
  setTimeout(() => { if (sessao === s && s.aberta) { buscarAoAbrir(); ligarBuscaAutomatica(s); descobrirPapel(s); } }, 1500);
}
export { fecharFolha };
