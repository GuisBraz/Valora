# Valora

Controle financeiro pessoal com **criptografia ponta a ponta**. Funciona como uma planilha de custos que se preenche sozinha: entradas (salário, investimentos, extras), saídas por categoria com limite mensal e boletos fora da fatura. As categorias vêm de regras simples ("contém POSTO → Gasolina"), sem IA.

## Etapas

1. **Site com login e layout** ✅ (esta versão)
   - conta com e-mail e senha; o Supabase nunca recebe a senha real
   - dados cifrados no aparelho (AES-256-GCM) e sincronizados em tempo real entre aparelhos
   - código de recuperação, troca de senha, bloqueio automático após 5 min em segundo plano
2. **Open Finance com 2 bancos** ✅ código pronto: leitura via MeuPluggy (grátis), dados cifrados no aparelho. Configuração em [docs/OPEN-FINANCE.md](docs/OPEN-FINANCE.md)
3. **App de celular em Python** conversando em tempo real com o site (mesmo Supabase, mesma criptografia: veja [docs/CRIPTOGRAFIA.md](docs/CRIPTOGRAFIA.md))

## Estrutura

```
web/                    site (HTML/CSS/JS puro, sem build)
  js/cripto.js          criptografia (Web Crypto API)
  js/sessao.js          login, cofre e sincronização cifrada
  js/nuvem-supabase.js  acesso ao Supabase
  js/nuvem-demo.js      nuvem em memória (demonstração e testes)
  js/store.js           regras de negócio e cálculos do mês
  js/main.js            telas de acesso (entrar, criar conta, recuperar)
  js/app.js             menu lateral, navegação, formulários e ações
  js/paginas.js         páginas: Início, Entradas e saídas, Custos, Open Finance, Relatórios, Configurações
  js/graficos.js        gráficos em SVG (evolução, rosca, minigráficos) com dica ao passar o mouse
  js/openfinance.js     conversão dos extratos da Pluggy em lançamentos
  js/util.js            formatação (R$, datas) e cores do modo escuro
  vendor/supabase.js    @supabase/supabase-js 2.119.2 (UMD)
supabase/migrations/    tabelas e regras de segurança (RLS)
supabase/functions/     intermediário do Open Finance (guarda a chave da Pluggy)
docs/CRIPTOGRAFIA.md    especificação da criptografia
docs/OPEN-FINANCE.md    passo a passo para ligar os bancos
tests/                  testes (node --test) e referência em Python
```

## Ligar ao Supabase

1. Crie um projeto em https://supabase.com (plano gratuito). Região sugerida: São Paulo.
2. **SQL Editor** → cole o conteúdo de `supabase/migrations/0001_inicial.sql` → **Run**.
3. **Authentication → URL Configuration**:
   - *Site URL*: `https://valora-gb.web.app/`
   - *Redirect URLs*: o mesmo endereço e `http://localhost:5220/` para testes
4. **Project Settings → API**: copie a *Project URL* e a *anon public key* para `web/js/config.js`. Essa chave é pública por natureza: a proteção vem das regras RLS e da criptografia.

## Publicação

Site no ar em **https://valora-gb.web.app** (Firebase Hosting, projeto `valora-gb`, com cabeçalhos de segurança em `firebase.json`). Para publicar uma versão nova:

```powershell
npx firebase-tools deploy --only hosting --project valora-gb
```

## Rodar no PC

```powershell
npm run serve
```
Abra http://localhost:5220. Sem o Supabase configurado, o botão **Ver demonstração** roda tudo em memória.

## Testes

```powershell
npm test
python tests/referencia_python.py
```
