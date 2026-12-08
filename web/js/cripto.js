// Criptografia ponta a ponta do Valora. Só usa a Web Crypto API (navegador e Node 18+).
// O esquema completo está em docs/CRIPTOGRAFIA.md. O app em Python precisa seguir exatamente o mesmo.
//
//  senha + e-mail ──PBKDF2 (600 mil voltas)──► chave mestra (nunca sai do aparelho)
//     chave mestra ──HKDF "valora:auth"──► senha de login enviada ao Supabase (não serve para decifrar nada)
//     chave mestra ──HKDF "valora:kek"───► chave que abre o cofre
//  cofre = segredo aleatório de 32 bytes, guardado no Supabase cifrado duas vezes:
//     com a chave da senha e com o código de recuperação
//  segredo ──HKDF "valora:dados"──► AES-256-GCM que cifra cada registro
//  segredo ──HKDF "valora:ids"────► HMAC que gera os ids dos registros (não revela nada)

const sutil = globalThis.crypto.subtle;
const cod = new TextEncoder();
const decod = new TextDecoder();

export const ITERACOES_PBKDF2 = 600_000;
const SAL_VAZIO = new Uint8Array(0);

// ---------- utilidades ----------
export function paraB64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export function deB64(texto) {
  const s = atob(texto);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
const paraB64url = b => paraB64(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const aleatorio = n => globalThis.crypto.getRandomValues(new Uint8Array(n));
const juntar = (a, b) => { const o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };

export const normalizarEmail = e => String(e || '').trim().toLowerCase();

const hkdfBase = bytes => sutil.importKey('raw', bytes, 'HKDF', false, ['deriveBits', 'deriveKey']);
const paramsHkdf = info => ({ name: 'HKDF', hash: 'SHA-256', salt: SAL_VAZIO, info: cod.encode(info) });
const derivarAes = (base, info) => sutil.deriveKey(paramsHkdf(info), base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);

// ---------- AES-256-GCM: resultado = base64(iv de 12 bytes || texto cifrado com tag) ----------
export async function cifrar(chave, bytes, contexto) {
  const iv = aleatorio(12);
  const ct = new Uint8Array(await sutil.encrypt({ name: 'AES-GCM', iv, additionalData: cod.encode(contexto) }, chave, bytes));
  return paraB64(juntar(iv, ct));
}
export async function decifrar(chave, texto, contexto) {
  const tudo = deB64(texto);
  const iv = tudo.subarray(0, 12);
  return new Uint8Array(await sutil.decrypt({ name: 'AES-GCM', iv, additionalData: cod.encode(contexto) }, chave, tudo.subarray(12)));
}

// ---------- senha ----------
/** Deriva da senha: a senha de login do Supabase e a chave que abre o cofre. */
export async function derivarDaSenha(email, senha, iteracoes = ITERACOES_PBKDF2) {
  const base = await sutil.importKey('raw', cod.encode(String(senha).normalize('NFC')), 'PBKDF2', false, ['deriveBits']);
  const mestra = new Uint8Array(await sutil.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: cod.encode('valora:v1:' + normalizarEmail(email)), iterations: iteracoes }, base, 256));
  const hk = await hkdfBase(mestra);
  mestra.fill(0);
  const auth = new Uint8Array(await sutil.deriveBits(paramsHkdf('valora:auth'), hk, 256));
  return { senhaLogin: paraB64url(auth), chaveCofre: await derivarAes(hk, 'valora:kek') };
}

// ---------- código de recuperação (160 bits em base32, ex.: ABCD-EFGH-...) ----------
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function paraBase32(bytes) {
  let bits = 0, valor = 0, out = '';
  for (const b of bytes) {
    valor = (valor << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(valor >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(valor << (5 - bits)) & 31];
  return out;
}
function deBase32(texto) {
  const out = [];
  let bits = 0, valor = 0;
  for (const ch of texto) {
    const i = B32.indexOf(ch);
    if (i < 0) throw new Error('Código de recuperação inválido.');
    valor = (valor << 5) | i; bits += 5;
    if (bits >= 8) { out.push((valor >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
}
export function gerarCodigoRecuperacao() {
  return paraBase32(aleatorio(20)).match(/.{4}/g).join('-');
}
export function lerCodigoRecuperacao(texto) {
  const limpo = String(texto || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/0/g, 'O').replace(/1/g, 'I').replace(/8/g, 'B');
  if (limpo.length !== 32) throw new Error('O código de recuperação tem 32 letras e números.');
  return deBase32(limpo);
}
const chaveDoCodigo = async texto => derivarAes(await hkdfBase(lerCodigoRecuperacao(texto)), 'valora:recuperacao');

// ---------- cofre ----------
const CTX_SENHA = 'valora:cofre:senha';
const CTX_REC = 'valora:cofre:recuperacao';

async function chavesDoSegredo(segredo) {
  const hk = await hkdfBase(segredo);
  return {
    dados: await derivarAes(hk, 'valora:dados'),
    ids: await sutil.deriveKey(paramsHkdf('valora:ids'), hk, { name: 'HMAC', hash: 'SHA-256', length: 256 }, false, ['sign']),
  };
}

/** Cria um cofre novo. Devolve o que vai para o Supabase, o código de recuperação e as chaves já abertas. */
export async function criarCofre(chaveCofre) {
  const segredo = aleatorio(32);
  const codigo = gerarCodigoRecuperacao();
  const cofre = {
    cofre_senha: await cifrar(chaveCofre, segredo, CTX_SENHA),
    cofre_recuperacao: await cifrar(await chaveDoCodigo(codigo), segredo, CTX_REC),
  };
  const chaves = await chavesDoSegredo(segredo);
  segredo.fill(0);
  return { cofre, codigo, chaves };
}

/** Abre o cofre com a senha. Lança erro se a senha estiver errada. */
export async function abrirComSenha(chaveCofre, cofre) {
  const segredo = await decifrar(chaveCofre, cofre.cofre_senha, CTX_SENHA);
  try { return await chavesDoSegredo(segredo); } finally { segredo.fill(0); }
}

// ---------- digital (chave de acesso com PRF; ver digital.js) ----------
const CTX_DIGITAL = 'valora:cofre:digital';
const chaveDaDigital = async prf => derivarAes(await hkdfBase(prf), 'valora:digital');

/** Abre o segredo do cofre com a senha e cifra de novo com o segredo da digital (fica só no aparelho). */
export async function cofreParaDigital(chaveCofre, cofre, prf) {
  const segredo = await decifrar(chaveCofre, cofre.cofre_senha, CTX_SENHA);
  try { return await cifrar(await chaveDaDigital(prf), segredo, CTX_DIGITAL); } finally { segredo.fill(0); }
}

/** Abre o cofre com o segredo da digital. Lança erro se não bater. */
export async function abrirComDigital(prf, cofreDigital) {
  const segredo = await decifrar(await chaveDaDigital(prf), cofreDigital, CTX_DIGITAL);
  try { return await chavesDoSegredo(segredo); } finally { segredo.fill(0); }
}

/** Troca a senha: abre com a antiga (ou com o código) e cifra de novo com a nova. */
export async function recifrarCofre({ chaveAntiga, codigo, cofre, chaveNova }) {
  const segredo = chaveAntiga
    ? await decifrar(chaveAntiga, cofre.cofre_senha, CTX_SENHA)
    : await decifrar(await chaveDoCodigo(codigo), cofre.cofre_recuperacao, CTX_REC);
  try {
    return { cofre_senha: await cifrar(chaveNova, segredo, CTX_SENHA), chaves: await chavesDoSegredo(segredo) };
  } finally { segredo.fill(0); }
}

// ---------- registros ----------
/** Id do registro no banco: HMAC(colecao:idLocal) em formato UUID. O banco nunca vê o id real. */
export async function idDoRegistro(chaves, colecao, idLocal) {
  const mac = new Uint8Array(await sutil.sign('HMAC', chaves.ids, cod.encode(`${colecao}:${idLocal}`)));
  const h = [...mac.subarray(0, 16)].map(b => b.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}
const ctxRegistro = (colecao, id) => `valora:registro:${colecao}:${id}`;

export async function cifrarRegistro(chaves, colecao, id, objeto) {
  return cifrar(chaves.dados, cod.encode(JSON.stringify(objeto)), ctxRegistro(colecao, id));
}
export async function decifrarRegistro(chaves, colecao, id, texto) {
  return JSON.parse(decod.decode(await decifrar(chaves.dados, texto, ctxRegistro(colecao, id))));
}
