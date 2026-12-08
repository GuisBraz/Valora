// 2.5: planilha .xlsx formatada (zip válido, sem grade, cabeçalho grande, R$ e datas)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gerarXlsx } from '../web/js/planilha.js';

const texto = (bytes, nome) => {
  const s = new TextDecoder().decode(bytes);
  const i = s.indexOf(nome);
  assert.ok(i > 0, `falta ${nome}`);
  return s.slice(i);
};

test('xlsx com formatação e quadro ao lado', () => {
  const b = gerarXlsx({ aba: 'Fatura', colunas: ['Data', 'Descrição', 'Valor'], linhas: [['2026-11-04', 'LOJA & CIA', -54.6], ['2026-11-05', 'OUTRA', -10]], numericas: [2], lado: [['VALOR TOTAL:', -54.6]] });
  assert.deepEqual([...b.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
  const folha = texto(b, 'xl/worksheets/sheet1.xml<?xml');
  assert.match(folha, /showGridLines="0"/);
  assert.match(folha, /<c r="A2" s="\d+"><v>46330<\/v><\/c>/); // 04/11/2026 como data do Excel
  assert.match(folha, /LOJA &amp; CIA/);
  assert.match(folha, /<c r="E2" s="\d+" t="inlineStr"><is><t xml:space="preserve">VALOR TOTAL:/);
  const estilos = texto(b, 'xl/styles.xml<?xml');
  assert.match(estilos, /<sz val="16"\/>/);
  assert.match(estilos, /style="dotted"/);
  assert.match(estilos, /style="medium"/);
});
