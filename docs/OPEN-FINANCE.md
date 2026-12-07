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
- O intermediário só atende usuários da lista `VALORA_USUARIOS`, e só os sites do Valora.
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
2. Dê um nome (ex.: "Nubank") e cole o Item ID.
3. Clique em **Conectar e buscar**. Os últimos 90 dias entram em Entradas e saídas, já categorizados pelas suas regras.

## Problemas comuns

| Mensagem | O que fazer |
|---|---|
| "O intermediário do Open Finance ainda não foi publicado" | Publique a função `open-finance` (passo 3.3). |
| "Este usuário não está liberado…" | Confira o UID em `VALORA_USUARIOS`. |
| "Faltam os segredos da Pluggy no Supabase" | Cadastre `PLUGGY_CLIENT_ID` e `PLUGGY_CLIENT_SECRET`. |
| Status "Autorização vencida" ou "Desatualizado" | Renove o consentimento do banco no MeuPluggy. |
| Lançamento na categoria errada | Crie uma regra em Configurações; os próximos já entram certos. |
