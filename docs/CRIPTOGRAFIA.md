# Criptografia do Valora

Os dados financeiros são cifrados **no aparelho** antes de ir para o Supabase. O servidor guarda apenas textos embaralhados e não tem como abri-los, nem com acesso total ao banco. A implementação de referência está em [`web/js/cripto.js`](../web/js/cripto.js). Qualquer outro cliente (o futuro app em Python) precisa seguir **exatamente** este documento para ler e gravar os mesmos dados.

## Algoritmos

| Uso | Algoritmo |
|---|---|
| Senha → chave mestra | PBKDF2-HMAC-SHA256, **600.000** iterações, 32 bytes |
| Derivação de subchaves | HKDF-SHA256, sal vazio (equivale a 32 bytes zero), 32 bytes |
| Cifra | AES-256-GCM, IV aleatório de 12 bytes, tag de 16 bytes |
| Ids de registro | HMAC-SHA256 |
| Codificação | base64 padrão (base64url sem `=` só na senha de login) |

## Passo a passo

### 1. Da senha às chaves
```
email_n     = minúsculas(sem espaços nas pontas(email))
mestra      = PBKDF2(senha em UTF-8 normalizada NFC, sal = "valora:v1:" + email_n, 600000, 32)
senha_login = base64url_sem_padding( HKDF(mestra, info="valora:auth") )      → enviada ao Supabase Auth
chave_cofre = HKDF(mestra, info="valora:kek")                                → nunca sai do aparelho
```
O Supabase só conhece `senha_login`. Ela não serve para derivar `chave_cofre`, porque as duas saem de HKDF com `info` diferente.

> Consequência: trocar o e-mail da conta exige recifrar o cofre (ainda não suportado).

### 2. Cofre (tabela `cofres`)
Na criação da conta é sorteado um `segredo` de 32 bytes, que é a raiz de tudo. Ele é guardado cifrado duas vezes:
```
cofre_senha       = AES-GCM(chave_cofre, segredo, aad="valora:cofre:senha")
cofre_recuperacao = AES-GCM(HKDF(bytes_do_codigo, info="valora:recuperacao"), segredo, aad="valora:cofre:recuperacao")
```
Formato de cada valor: `base64( iv[12] || texto_cifrado || tag[16] )`.

**Código de recuperação:** 20 bytes aleatórios em base32 (RFC 4648, alfabeto `A–Z2–7`, sem `=`), mostrado em 8 grupos de 4: `ABCD-EFGH-…`. Ao ler o código digitado: maiúsculas, remove tudo que não for letra ou número, e troca `0→O`, `1→I`, `8→B`.

### 3. Chaves de dados
```
chave_dados = HKDF(segredo, info="valora:dados")   (AES-256-GCM)
chave_ids   = HKDF(segredo, info="valora:ids")     (HMAC-SHA256)
```

### 4. Registros (tabela `registros`)
| colecao | id_local | conteúdo (JSON) |
|---|---|---|
| `config` | `config` | `{ salarioPrevisto, metaPoupanca }` |
| `categorias` | `categorias` | `{ entrada: [...], saida: [...] }` |
| `regras` | `regras` | `{ lista: [...] }` |
| `transacao` | id da transação | objeto da transação |
| `boleto` | id do boleto | objeto do boleto |

```
id    = UUID formado pelos 16 primeiros bytes de HMAC(chave_ids, colecao + ":" + id_local)
dados = AES-GCM(chave_dados, JSON em UTF-8, aad = "valora:registro:" + colecao + ":" + id)
```
O `aad` amarra o conteúdo à linha. Copiar o `dados` de uma linha para outra faz a decifragem falhar.

Exclusão é lógica: `excluido = true` e `dados = ''`. Assim o tempo real avisa os outros aparelhos.

## O que o servidor vê
- e-mail, `senha_login` (o Supabase guarda só o hash bcrypt dela)
- quantidade de registros, a coleção de cada um e quando mudou
- tamanho aproximado de cada registro

**Não vê:** valores, descrições, categorias, datas das transações, nomes de boletos, regras, metas.

## Vetor de teste
PBKDF2 com **1.000** iterações (só para teste), e-mail `teste@valora.app`, senha `correto cavalo bateria grampo`:
```
senha_login = X2A2aiWqscohkqSiPNSk4Ea20qBgIZ8wHAXfKpGXSQs
```
Conferido em JavaScript ([`tests/cripto.test.mjs`](../tests/cripto.test.mjs)) e em Python só com a biblioteca padrão ([`tests/referencia_python.py`](../tests/referencia_python.py)). No Python, AES-GCM e HKDF ficam na biblioteca `cryptography`.

## Limites conhecidos
- A senha e o código de recuperação são as únicas chaves. Se perder os dois, os dados não voltam.
- O código JavaScript que faz a criptografia é servido pelo próprio site. Quem controlar a hospedagem poderia trocá-lo. É o limite de qualquer app web; um app instalado reduz esse risco.
- Os arquivos exportados (CSV e backup) saem sem criptografia.

## Desbloqueio pela digital (desde a 2.10)

Opcional e por aparelho. Usa uma chave de acesso (passkey, WebAuthn) com a extensão **PRF**:

1. Ao ativar, a pessoa confirma a senha. O app cria uma chave de acesso do Valora (`rp.id` = domínio do site, `userVerification: required`) e pede o PRF com um sal aleatório de 32 bytes.
2. O resultado do PRF (32 bytes, só sai depois da digital/rosto/PIN) passa por HKDF `"valora:digital"` e vira uma chave AES-256-GCM.
3. Essa chave cifra o **segredo do cofre** (contexto `"valora:cofre:digital"`). O resultado, o id da chave de acesso e o sal ficam **só no aparelho** (`localStorage`, `valora:digital:<id do usuário>`). Nada disso vai ao servidor.
4. Para desbloquear, o app pede a chave de acesso com o mesmo sal, refaz a chave AES a partir do PRF e abre o segredo do cofre.

A senha nunca é guardada. Trocar a senha não invalida a digital, porque o segredo do cofre não muda. Sair da conta apaga a digital do aparelho. Ela só serve para desbloquear uma sessão já logada; para entrar do zero, a senha continua sendo necessária.
