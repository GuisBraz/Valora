// Formatação e pequenos utilitários de tela (sem dependências).
import { PALETA } from './store.js';

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const BRL0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
export const brl = v => BRL.format(v || 0);
/** Valor curto para eixos: R$ 1,2 mil, R$ 850. */
export const brlCurto = v => {
  const a = Math.abs(v);
  if (a >= 1000) return (v < 0 ? '−' : '') + 'R$ ' + (a / 1000).toLocaleString('pt-BR', { maximumFractionDigits: a >= 10000 ? 0 : 1 }) + ' mil';
  return BRL0.format(v).replace('-', '−');
};
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const maiuscula = s => s.charAt(0).toUpperCase() + s.slice(1);
const dataDe = mes => { const [a, m] = mes.split('-').map(Number); return new Date(a, m - 1, 1); };
export const nomeMes = mes => maiuscula(dataDe(mes).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }));
export const mesCurto = mes => maiuscula(dataDe(mes).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', ''));
export const dataCurta = iso => { const [a, m, d] = iso.split('-').map(Number); return new Date(a, m - 1, d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }); };
export const diaLongo = iso => { const [a, m, d] = iso.split('-').map(Number); return maiuscula(new Date(a, m - 1, d).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })); };
export const nomeCat = c => (c === '' ? 'A classificar' : c);
export const iniciais = s => (s || '?').replace(/[^\p{L}\p{N} ]/gu, '').trim().slice(0, 2).toUpperCase() || '?';
export const pct = p => Math.round(p * 100) + '%';
/** Variação entre dois valores: "+12%" / "−5%" (ou null se não dá para comparar). */
export const variacao = (agora, antes) => (antes > 0 ? (agora - antes) / antes : null);

// Modo escuro: cada cor da paleta tem o seu par escolhido para fundo escuro (não é inversão automática).
const PALETA_ESCURA = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
const escuro = window.matchMedia?.('(prefers-color-scheme: dark)');
export const modoEscuro = () => !!escuro?.matches;
export const aoTrocarTema = fn => escuro?.addEventListener?.('change', fn);
export const corTema = cor => {
  if (!modoEscuro()) return cor;
  const i = PALETA.indexOf(String(cor).toLowerCase());
  return i >= 0 ? PALETA_ESCURA[i] : cor;
};
