// Aviso de app desatualizado (APK do Android e Valora.exe do PC).
//
// Os apps abrem o próprio site, então telas e funções já vêm sempre na versão mais nova.
// O que pode ficar velho é o "casco" instalado (ícone, tela de abertura, atualizador do PC).
// O app informa quem é na primeira URL (?app=android&v=1.1); o site compara com downloads/versao.json
// e, se houver casco novo, mostra um aviso com o botão para baixar. No Android a instalação sempre
// pede confirmação (regra do sistema); no PC o próprio .exe já se atualiza ao abrir.
const CHAVE = 'valora:app';
const PACOTE_ANDROID = 'android-app://br.app.valora';

const numero = v => String(v || '0').split('.').map(n => parseInt(n, 10) || 0);
function maisNova(a, b) {
  const x = numero(a), y = numero(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  }
  return false;
}

/** Que app está abrindo o site: { plataforma: 'android' | 'pc', versao } ou null (navegador comum). */
export function appAtual() {
  const p = new URLSearchParams(location.search);
  let info = null;
  if (p.get('app') === 'android' || p.get('app') === 'pc') info = { plataforma: p.get('app'), versao: p.get('v') || '1.0' };
  else if (document.referrer.startsWith(PACOTE_ANDROID)) info = { plataforma: 'android', versao: '1.0' };
  try {
    if (info) sessionStorage.setItem(CHAVE, JSON.stringify(info));
    else info = JSON.parse(sessionStorage.getItem(CHAVE) || 'null');
  } catch { /* ok */ }
  if (p.has('app')) {
    p.delete('app'); p.delete('v');
    history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p : '') + location.hash);
  }
  return info;
}

export async function verificarApp() {
  const app = appAtual();
  if (!app) return;
  let info;
  try { info = (await (await fetch('downloads/versao.json', { cache: 'no-store' })).json())[app.plataforma]; } catch { return; }
  if (!info || !maisNova(info.versao, app.versao)) return;
  if (sessionStorage.getItem('valora:app-adiado') === info.versao) return;
  const nome = app.plataforma === 'android' ? 'app do celular' : 'app do PC';
  const aviso = document.createElement('div');
  aviso.className = 'aviso-app';
  aviso.setAttribute('role', 'status');
  aviso.innerHTML = `<span><b>Nova versão do ${nome}</b> (${info.versao}). ${app.plataforma === 'android' ? 'Baixe e toque em Instalar.' : 'Baixe e substitua o Valora.exe.'}</span>
    <a class="botao peq" href="${info.arquivo}" download>Atualizar</a>
    <button class="link" type="button">Depois</button>`;
  aviso.querySelector('button').addEventListener('click', () => {
    try { sessionStorage.setItem('valora:app-adiado', info.versao); } catch { /* ok */ }
    aviso.remove();
  });
  document.body.append(aviso);
}
