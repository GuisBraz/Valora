// Página de download: mostra versão, tamanho e data de cada app (de downloads/versao.json)
// e destaca o do aparelho que está abrindo a página.
(async () => {
  const mb = b => (b / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' MB';
  const data = iso => new Date(iso).toLocaleDateString('pt-BR');
  const seu = /Android/i.test(navigator.userAgent) ? 'android' : /Windows/i.test(navigator.userAgent) ? 'pc' : '';
  if (seu) {
    const c = document.getElementById(seu);
    c.classList.add('destaque');
    c.querySelector('h2').insertAdjacentHTML('beforeend', '<span class="seu">seu aparelho</span>');
    c.parentElement.prepend(c);
  }
  try {
    const v = await (await fetch('../downloads/versao.json', { cache: 'no-store' })).json();
    for (const k of ['android', 'pc']) {
      const el = document.querySelector(`[data-meta="${k}"]`);
      const link = document.querySelector(`[data-baixar="${k}"]`);
      if (!v[k]) { el.textContent = 'ainda não disponível'; link.setAttribute('aria-disabled', 'true'); continue; }
      el.textContent = `VERSÃO ${v[k].versao} · ${mb(v[k].tamanho)} · ${data(v[k].publicadoEm)}`;
      link.href = /^https?:/.test(v[k].arquivo) ? v[k].arquivo : '../' + v[k].arquivo;
    }
  } catch {
    document.querySelectorAll('[data-meta]').forEach(el => { el.textContent = ''; });
  }
})();
