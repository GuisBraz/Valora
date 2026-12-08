// Desbloqueio pela digital (ou rosto / PIN do aparelho) com chave de acesso (passkey, WebAuthn + extensão PRF).
//
// Como funciona:
//   1. Ao ativar, o aparelho cria uma chave de acesso do Valora (fica no chip de segurança / gerenciador de senhas).
//   2. A extensão PRF devolve um segredo de 32 bytes que só sai depois da digital. Ele nunca é guardado.
//   3. Esse segredo cifra o segredo do cofre (o mesmo que a senha abre); o resultado cifrado fica só neste aparelho.
//   4. Para desbloquear: digital → PRF → decifra o segredo do cofre → abre os dados.
// A senha não fica salva em lugar nenhum, e o servidor continua vendo só texto embaralhado.
import { paraB64, deB64 } from './cripto.js';

const PREFIXO = 'valora:digital:';
const b64url = bytes => paraB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const deB64url = s => deB64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
const aleatorio = n => crypto.getRandomValues(new Uint8Array(n));

/** Este aparelho tem leitor de digital/rosto/PIN que o navegador pode usar? */
export async function suportado() {
  try {
    return Boolean(window.PublicKeyCredential && window.isSecureContext
      && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch { return false; }
}

export function salvo(userId) {
  try { return JSON.parse(localStorage.getItem(PREFIXO + userId) || 'null'); } catch { return null; }
}
export const ativa = userId => Boolean(salvo(userId));
export function esquecer(userId) { try { localStorage.removeItem(PREFIXO + userId); } catch { /* ok */ } }
export function guardar(userId, dados) { localStorage.setItem(PREFIXO + userId, JSON.stringify(dados)); }

const prfDe = cred => {
  const r = cred?.getClientExtensionResults?.().prf?.results?.first;
  return r ? new Uint8Array(r) : null;
};

/** Pede a digital e devolve o segredo PRF (32 bytes) da chave de acesso. */
export async function lerSegredo({ credId, sal }) {
  const cred = await navigator.credentials.get({
    publicKey: {
      challenge: aleatorio(32),
      rpId: location.hostname,
      allowCredentials: [{ type: 'public-key', id: deB64url(credId) }],
      userVerification: 'required',
      timeout: 60_000,
      extensions: { prf: { eval: { first: deB64(sal) } } },
    },
  });
  const prf = prfDe(cred);
  if (!prf) throw new Error('Este aparelho não liberou a chave da digital para o Valora.');
  return prf;
}

/** Cria a chave de acesso do Valora neste aparelho. Devolve { credId, sal, prf }. */
export async function criar({ email }) {
  const sal = aleatorio(32);
  const cred = await navigator.credentials.create({
    publicKey: {
      challenge: aleatorio(32),
      rp: { name: 'Valora', id: location.hostname },
      user: { id: aleatorio(16), name: email, displayName: email },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'preferred' },
      timeout: 60_000,
      attestation: 'none',
      extensions: { prf: { eval: { first: sal } } },
    },
  });
  const ext = cred.getClientExtensionResults?.() || {};
  if (ext.prf && ext.prf.enabled === false) throw new Error('A digital deste aparelho não oferece o recurso que o Valora precisa (PRF).');
  const credId = b64url(new Uint8Array(cred.rawId));
  // Alguns aparelhos já devolvem o segredo na criação; os outros pedem a digital mais uma vez.
  const prf = prfDe(cred) || await lerSegredo({ credId, sal: paraB64(sal) });
  return { credId, sal: paraB64(sal), prf };
}

/** Mensagem amigável para os erros do WebAuthn. */
export function mensagemErro(e) {
  if (e?.name === 'NotAllowedError') return 'Digital cancelada ou não reconhecida.';
  if (e?.name === 'InvalidStateError') return 'Já existe uma chave do Valora neste aparelho. Tente de novo.';
  if (e?.name === 'SecurityError') return 'A digital só funciona no endereço oficial do Valora.';
  return e?.message || String(e);
}
