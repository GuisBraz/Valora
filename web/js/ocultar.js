// Olhinho do topo: esconde os valores em reais em todas as telas (fica salvo neste aparelho).
const CHAVE = 'valora-ocultar';
const DINHEIRO = /[-−+]?\s?R\$\s?[-−]?\s?[\d.,]+(?:\s?mil)?/g;
const PULAR = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'OPTION', 'TITLE']);

/** Marca os valores em reais de um trecho da página com a classe "din" (o CSS borra quando está oculto). */
function marcar(raiz) {
  const andar = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, {
    acceptNode: n => {
      const p = n.parentElement;
      if (!p || PULAR.has(p.tagName) || p.closest('.din')) return NodeFilter.FILTER_REJECT;
      DINHEIRO.lastIndex = 0;
      return DINHEIRO.test(n.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    },
  });
  const nos = [];
  while (andar.nextNode()) nos.push(andar.currentNode);
  for (const n of nos) {
    const p = n.parentElement;
    // SVG ou texto que é só o valor: marca o próprio elemento.
    if (p instanceof SVGElement || n.nodeValue.trim().replace(DINHEIRO, '').trim() === '') { p.classList.add('din'); continue; }
    const frag = document.createDocumentFragment();
    let ultimo = 0;
    n.nodeValue.replace(DINHEIRO, (m, i) => {
      if (i > ultimo) frag.append(n.nodeValue.slice(ultimo, i));
      const s = document.createElement('span');
      s.className = 'din';
      s.textContent = m;
      frag.append(s);
      ultimo = i + m.length;
    });
    if (ultimo < n.nodeValue.length) frag.append(n.nodeValue.slice(ultimo));
    n.replaceWith(frag);
  }
}

export const valoresOcultos = () => document.body.classList.contains('ocultar-valores');

function aplicar(oculto) {
  document.body.classList.toggle('ocultar-valores', oculto);
  for (const b of document.querySelectorAll('[data-acao="ocultar-valores"]')) {
    b.setAttribute('aria-pressed', String(oculto));
    b.title = oculto ? 'Mostrar valores' : 'Ocultar valores';
  }
}

export function alternarValores() {
  const oculto = !valoresOcultos();
  try { localStorage.setItem(CHAVE, oculto ? '1' : '0'); } catch { /* sem armazenamento */ }
  aplicar(oculto);
}

export function iniciarOcultar() {
  let salvo = false;
  try { salvo = localStorage.getItem(CHAVE) === '1'; } catch { /* sem armazenamento */ }
  aplicar(salvo);
  marcar(document.body);
  new MutationObserver(lista => {
    for (const m of lista) {
      if (m.type === 'characterData') { if (m.target.parentElement) marcar(m.target.parentElement); continue; }
      for (const n of m.addedNodes) {
        if (n.nodeType === 1) marcar(n);
        else if (n.nodeType === 3 && n.parentElement) marcar(n.parentElement);
      }
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
