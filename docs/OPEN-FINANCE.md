# Open Finance no Valora

O Valora lê os extratos dos seus bancos pelo **MeuPluggy**, o plano gratuito da Pluggy para uso pessoal. Não há IA: os lançamentos chegam, passam pelas suas regras de categoria e são cifrados no seu aparelho antes de ir para a nuvem.

## Como funciona

```
Banco ──Open Finance──> MeuPluggy ──> API da Pluggy
                                          │  (chave secreta só aqui)
                         Supabase Edge Function "open-finance"
                                          │  confere seu login, não guarda nada
                         Navegador (Valora) ─ converte, aplica regras, cifra ─> Supabase
```

- A chave secreta da Pluggy fica **só** nos segredos do Supabase. Ela nunca vai para o site.
- O intermediário só atende você (`VALORA_USUARIOS`) e quem tem convite (`VALORA_CONVITES`), e só os sites do Valora.
- Ele não grava nem registra nenhum valor. Quem guarda é o navegador, já cifrado.
- O **Item ID** de cada banco fica salvo cifrado, como o resto dos seus dados.
- Os bancos atualizam no MeuPluggy **uma vez por dia**. O Valora busca sozinho ao abrir (se a última busca tiver mais de 6 h) ou quando você clica em **Buscar**.
- Lançamentos pendentes são ignorados até serem confirmados. Buscar de novo nunca duplica nada.

## Passo a passo (uma vez só)

> Os nomes dos menus da Pluggy podem mudar um pouco; a ideia é a mesma.

### 1. Conecte os bancos no MeuPluggy
1. Crie sua conta em **https://meu.pluggy.ai**.
2. Conecte os 2 bancos. A autorização é feita no app do próprio banco (consentimento do Open Finance).

### 2. Crie a aplicação na Pluggy
1. Entre em **https://dashboard.pluggy.ai** com a mesma conta.
2. Crie uma **Application** de desenvolvimento (gratuita).
3. Anote o **Client ID** e o **Client Secret**. O Secret é como uma senha: não mande para ninguém, nem cole no chat.
4. Na aplicação, conecte o conector **MeuPluggy** e autorize. Cada banco vira um **Item**. Copie o **Item ID** de cada um (formato `xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx`).

### 3. Prepare o Supabase
1. **SQL Editor** → cole `supabase/migrations/0002_conexoes.sql` → **Run**. Sem isso, as conexões não sincronizam.
2. **Authentication → Users** → copie o **UID** do seu usuário.
3. **Edge Functions** → crie a função `open-finance` com o conteúdo de `supabase/functions/open-finance/index.ts` e publique. Deixe a verificação de JWT ligada.
   - Pelo terminal, se tiver a CLI do Supabase: `supabase functions deploy open-finance --project-ref jxrlrfcgauutphxwxwpg`
4. **Edge Functions → Secrets** (você mesmo digita):

   | Nome | Valor |
   |---|---|
   | `PLUGGY_CLIENT_ID` | Client ID da Pluggy |
   | `PLUGGY_CLIENT_SECRET` | Client Secret da Pluggy |
   | `VALORA_USUARIOS` | seu UID (se tiver mais de um, separe por vírgula) |

### 4. Conecte no Valora
1. Abra **Open Finance** → **+ Conectar banco**.
2. Clique em **Conectar com o Meu Pluggy**. Na janela da Pluggy, escolha **Meu Pluggy**, entre e autorize o banco.
3. O Valora recebe a conexão sozinho e busca os últimos 3 meses. Repita para cada banco.

Jeito manual (se a janela não oferecer o Meu Pluggy): **Colar o Item ID** no rodapé do assistente.

## Convidar outras pessoas (desde a 2.12)

Uso pessoal, sem fins comerciais, para poucas pessoas próximas.

1. No Valora, **Configurações → Open Finance → Convidar pessoas → + Convidar**. Dê um nome (só para você) e toque em **Gerar convite**.
2. Toque em **Compartilhar** (celular) ou **Copiar mensagem** e mande para a pessoa. O link abre direto em **Criar conta**, com o convite junto.

Uma vez: rode `supabase/migrations/0003_convites.sql` no SQL Editor do Supabase.

Regras:
- **Só você gera convites.** O intermediário recusa `gerar-convite` de quem não está em `VALORA_USUARIOS`, e o cartão nem aparece para convidados.
- **Cada convite vale para uma conta só.** A primeira conta que usar fica com ele (tabela `convites_uso`); se o link for repassado, a outra conta recebe "Este convite já foi usado por outra conta".

O código é assinado pelo intermediário (HMAC), então nada novo é gravado no servidor e você não precisa mexer no Supabase para convidar. O cartão só aparece para quem está em `VALORA_USUARIOS`.

- Tirar o acesso de alguém: toque em ✕ no convite e acrescente o id mostrado ao segredo `VALORA_CONVITES_REVOGADOS`.
- Anular todos de uma vez: crie ou troque o segredo `VALORA_CHAVE_CONVITES` (por padrão a assinatura usa a chave da Pluggy, então trocar a chave da Pluggy também anula todos).
- Código fixo, sem o app: `python scripts/convite.py` e acrescente em `VALORA_CONVITES`.

O que a pessoa faz: cria a conta no Valora, cria a conta no Meu Pluggy e autoriza os bancos, e toca em **Conectar com o Meu Pluggy**.

Proteções:
- Cada conexão é marcada na Pluggy com um identificador opaco da pessoa (um hash, não o e-mail). O intermediário só devolve conexões da própria pessoa; ninguém lê os bancos de outro, nem você.
- Para tirar o acesso de alguém, apague o código dela de `VALORA_CONVITES`.
- Quem preferir pode usar a **própria chave da Pluggy** (Open Finance → "Chave da Pluggy: usar a minha"). Ela fica cifrada nas configurações da pessoa e o intermediário não a grava.

## Protocolo de emergência (a Pluggy reclamou, avisou ou bloqueou)

O Valora já reage sozinho: se a Pluggy recusar a chave (401/403) ou pedir tempo (429), o intermediário devolve um código (`PLUGGY_BLOQUEOU`, `LIMITE`) e o app **para de buscar sozinho**, mostra a faixa "Seus dados estão salvos" e oferece usar a chave própria. Nada é apagado: lançamentos, categorias e regras ficam cifrados no Supabase.

O que você faz, na ordem:

1. **Frear na hora.** Supabase → Edge Functions → Secrets → crie `OPEN_FINANCE_PAUSA`:
   - `convidados`: só os convidados param de usar a chave do Valora; você continua.
   - `tudo`: ninguém busca nada (nem com chave própria).
   Para voltar ao normal, apague o segredo.
2. **Responder à Pluggy** explicando o uso (pessoal, poucas pessoas, sem fins comerciais) e perguntar o que eles preferem.
3. **Se pedirem para parar com terceiros:** deixe `OPEN_FINANCE_PAUSA=convidados` e avise as pessoas para usarem a própria chave (cada uma conecta de novo; leva uns 2 minutos). Quem remover uma conexão feita pela janela da Pluggy também a apaga da sua aplicação na Pluggy.
4. **Se bloquearem a sua aplicação:** crie uma aplicação nova no painel da Pluggy, troque `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET` e reconecte seus bancos. Ou use você também a chave própria.

| Código | Quem gera | O app faz |
|---|---|---|
| `PLUGGY_BLOQUEOU` | Pluggy recusou a chave do Valora | Para de buscar até alguém tocar em "Tentar de novo" |
| `PAUSADO` | Você (`OPEN_FINANCE_PAUSA`) | Para de buscar até alguém tocar em "Tentar de novo" |
| `CHAVE_PROPRIA_RECUSADA` | Pluggy recusou a chave da pessoa | Para só as conexões dessa chave |
| `LIMITE` | Pluggy pediu tempo (429) | Espera 6 h e tenta sozinho |
| `NAO_LIBERADO` | Sem convite válido | Pede o código de convite |

## Problemas comuns

| Mensagem | O que fazer |
|---|---|
| "O intermediário do Open Finance ainda não foi publicado" | Publique a função `open-finance` (passo 3.3). |
| "Falta o código de convite" / "Código de convite inválido" | Confira o UID em `VALORA_USUARIOS` (você) ou o código em `VALORA_CONVITES` (convidados). |
| "Faltam os segredos da Pluggy no Supabase" | Cadastre `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET`. |
| Status "Autorização vencida" ou "Desatualizado" | Renove o consentimento do banco no MeuPluggy. |
| Lançamento na categoria errada | Crie uma regra em Configurações; os próximos já entram certos. |
