// Compras planejadas: a lista do que você quer comprar e a projeção de quando cada coisa cabe no orçamento.
// Fica em config.compras (criptografado como o resto): { itens, entradaMensal, gastoMensal, folga }.
import * as store from './store.js';

export const HORIZONTE = 24;          // meses mostrados ("não cabe em 2 anos")
const H = 36;                         // meses simulados (parcelas que passam do horizonte)
const centavos = v => Math.round(v * 100) / 100;
const difMeses = (de, ate) => { const [a1, m1] = de.split('-').map(Number); const [a2, m2] = ate.split('-').map(Number); return (a2 - a1) * 12 + (m2 - m1); };
const novoId = () => 'cp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

export function cfg() {
  const c = store.dados().config.compras || {};
  return { itens: Array.isArray(c.itens) ? c.itens : [], entradaMensal: c.entradaMensal ?? null, gastoMensal: c.gastoMensal ?? null, folga: Number(c.folga) || 0 };
}
function gravar(parcial) { store.salvarConfig({ compras: { ...cfg(), ...parcial } }); }

export const pendentes = () => cfg().itens.filter(i => !i.comprado);
export const compradas = () => cfg().itens.filter(i => i.comprado).sort((a, b) => b.comprado.data.localeCompare(a.comprado.data));

export function salvarItem(item) {
  const itens = cfg().itens.slice();
  const limpo = {
    nome: String(item.nome || '').trim().slice(0, 80),
    valor: centavos(Number(item.valor) || 0),
    parcelas: Math.min(48, Math.max(1, Math.round(Number(item.parcelas) || 1))),
    desejado: /^\d{4}-\d{2}$/.test(item.desejado || '') ? item.desejado : '',
  };
  const i = itens.findIndex(x => x.id === item.id);
  if (i >= 0) itens[i] = { ...itens[i], ...limpo };
  else itens.push({ id: novoId(), criadoEm: store.hojeISO(), comprado: null, ...limpo });
  gravar({ itens });
  return i >= 0 ? itens[i] : itens[itens.length - 1];
}
export function removerItem(id) { gravar({ itens: cfg().itens.filter(x => x.id !== id) }); }
export function marcarComprado(id, comprado = true) {
  const hoje = store.hojeISO();
  gravar({ itens: cfg().itens.map(x => (x.id === id ? { ...x, comprado: comprado ? { data: hoje, mes: hoje.slice(0, 7) } : null } : x)) });
}
/** Muda a prioridade: a ordem da lista é a ordem em que o dinheiro é reservado. */
export function mover(id, passo) {
  const itens = cfg().itens.slice();
  const ord = itens.filter(x => !x.comprado);
  const a = ord.findIndex(x => x.id === id), b = a + passo;
  if (a < 0 || b < 0 || b >= ord.length) return;
  const ia = itens.indexOf(ord[a]), ib = itens.indexOf(ord[b]);
  [itens[ia], itens[ib]] = [itens[ib], itens[ia]];
  gravar({ itens });
}
export function salvarBase({ entradaMensal, gastoMensal, folga }) {
  const n = v => (v === '' || v == null || !(Number(v) >= 0) ? null : centavos(Number(v)));
  gravar({ entradaMensal: n(entradaMensal), gastoMensal: n(gastoMensal), folga: n(folga) || 0 });
}

/**
 * Quanto entra e quanto sai num mês normal.
 * Entrada: o salário informado (ou a média do que entrou). Gasto: a média dos últimos 3 meses fechados com movimento
 * (ou a soma dos valores estimados das categorias). Os dois podem ser trocados à mão.
 */
export function base(atual = store.mesAtual(), { automatico = false } = {}) {
  const c = automatico ? { ...cfg(), entradaMensal: null, gastoMensal: null } : cfg();
  const serie = store.serieMeses(store.somarMes(atual, -1), 6).filter(m => m.saidas > 0 || m.entradas > 0).slice(-3);
  const media = k => (serie.length ? centavos(serie.reduce((s, m) => s + m[k], 0) / serie.length) : 0);
  const meses = serie.map(m => m.mes);

  let entrada, fonteEntrada;
  if (c.entradaMensal != null) { entrada = c.entradaMensal; fonteEntrada = 'manual'; }
  else if (store.salarioEsperado() > 0) { entrada = store.salarioEsperado(); fonteEntrada = 'salario'; }
  else { entrada = media('entradas'); fonteEntrada = meses.length ? 'media' : 'sem'; }

  let gasto, fonteGasto;
  const estimado = centavos(store.dados().categorias.saida.filter(x => !x.reserva).reduce((s, x) => s + (Number(x.orcamento) || 0), 0));
  if (c.gastoMensal != null) { gasto = c.gastoMensal; fonteGasto = 'manual'; }
  else if (meses.length) { gasto = media('saidas'); fonteGasto = 'media'; }
  else if (estimado > 0) { gasto = estimado; fonteGasto = 'estimado'; }
  else { gasto = 0; fonteGasto = 'sem'; }

  return { entrada, gasto, folga: c.folga, sobra: centavos(entrada - gasto - c.folga), fonteEntrada, fonteGasto, meses };
}

/** Parcela do item no mês k (0 = mês atual) se a compra começar no mês s. */
const parcelaEm = (item, s, k) => (k >= s && k < s + item.parcelas ? item.valor / item.parcelas : 0);

/**
 * Projeção: livre de cada mês (entra − sai − folga) e, na ordem da lista, o primeiro mês em que cada compra cabe
 * sem deixar o dinheiro acumulado negativo em nenhum mês dali para frente. O que sobra de um mês passa para o seguinte.
 * Mês atual: o que já entrou e ainda vai entrar − o maior entre o gasto normal e o que já saiu/está a pagar.
 * `extra` simula um item a mais (o formulário mostra a resposta enquanto você digita).
 */
export function projetar({ extra = null, atual = store.mesAtual() } = {}) {
  const b = base(atual);
  const r = store.resumo(atual);
  const meses = Array.from({ length: H }, (_, k) => store.somarMes(atual, k));
  const todos = cfg().itens;

  // compras já feitas: as parcelas que ainda vêm nos próximos meses (o mês atual já está no extrato ou no gasto previsto)
  const fixas = new Array(H).fill(0);
  let compradoNoMes = 0;
  for (const it of todos.filter(x => x.comprado)) {
    const s = difMeses(atual, it.comprado.mes);
    for (let k = 0; k < H; k++) {
      const p = parcelaEm(it, s, k);
      if (!p) continue;
      if (k === 0) compradoNoMes += p; else fixas[k] += p;
    }
  }
  const entra0 = Math.max(r.entradas + r.salarioAReceber, b.entrada);
  const sai0 = Math.max(b.gasto + compradoNoMes, r.saidas + r.aPagar);
  const livre = meses.map((_, k) => centavos(k === 0 ? entra0 - sai0 - b.folga : b.sobra - fixas[k]));

  const usado = new Array(H).fill(0);
  const fila = todos.filter(x => !x.comprado);
  if (extra) {
    // editando: a versão do formulário toma o lugar do item (mantém a prioridade); nova: entra no fim da lista
    const e = { ...extra, id: extra.id || '__extra__' };
    const i = fila.findIndex(x => x.id === e.id);
    if (i >= 0) fila[i] = e; else fila.push(e);
  }
  const plano = [];
  for (const it of fila) {
    const ini = it.desejado ? Math.max(0, difMeses(atual, it.desejado)) : 0;
    let mes = null;
    if (it.valor > 0) {
      for (let s = ini; s < HORIZONTE && mes == null; s++) {
        let acum = 0, ok = true;
        for (let k = 0; k < H; k++) {
          acum += livre[k] - usado[k] - parcelaEm(it, s, k);
          if (k >= s && acum < -0.004) { ok = false; break; }
        }
        if (ok) mes = s;
      }
    }
    if (mes != null) for (let k = mes; k < Math.min(H, mes + it.parcelas); k++) usado[k] += parcelaEm(it, mes, k);
    const desejadoK = it.desejado ? difMeses(atual, it.desejado) : null;
    plano.push({
      item: it, k: mes, mes: mes == null ? null : meses[mes],
      atraso: mes != null && desejadoK != null && desejadoK >= 0 ? mes - desejadoK : 0,
      parcela: centavos(it.valor / it.parcelas),
    });
  }
  // dinheiro acumulado no fim de cada mês, já descontadas as compras planejadas
  let acum = 0;
  const linha = meses.slice(0, HORIZONTE).map((m, k) => {
    acum = centavos(acum + livre[k] - usado[k]);
    return { mes: m, livre: livre[k], compras: centavos(usado[k]), acumulado: acum };
  });
  // quanto ainda dá para gastar este mês sem atrasar nada da lista
  let folgaHoje = Infinity, a = 0;
  for (let k = 0; k < H; k++) { a += livre[k] - usado[k]; folgaHoje = Math.min(folgaHoje, a); }
  return { base: b, livre, plano, linha, cabeHoje: centavos(Math.max(0, folgaHoje)), entra0, sai0 };
}
