// Aplica o tema (claro/escuro) antes de desenhar a página, para não piscar.
// Sem escolha salva, segue o tema do aparelho.
(function () {
  var t = null;
  try { t = localStorage.getItem('valora:tema'); } catch (e) { /* ok */ }
  if (t !== 'claro' && t !== 'escuro') t = window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro';
  document.documentElement.dataset.tema = t;
})();
