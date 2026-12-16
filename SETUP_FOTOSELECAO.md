# Guia de Configuração — FOTOSELECAO (Separado + Cloudflare R2)

Este projeto é 100% independente do seu site atual (o `origin` antigo do Git já foi removido e toda a parte do site pessoal foi retirada).

## 1. Criar Novo Projeto Firebase (Auth + Firestore)
1. Acesse [console.firebase.google.com](https://console.firebase.google.com) e clique em **Adicionar projeto** (ex: `fotoselecao-app`).
2. Ative **Authentication → Método de login → E-mail/senha**.
3. Ative **Firestore Database** (modo produção, região `southamerica-east1` ou `us-central1`).
4. Na aba **Regras (Rules)** do Firestore, cole o conteúdo de `firestore.rules` e publique.
5. Em **Configurações do Projeto → Seus aplicativos → Web**, copie as chaves para `frontend/.env.local` e para a Vercel.
   *(Não é necessário ativar Firebase Storage!)*

## 2. Criar Bucket no Cloudflare R2 (10 GB Grátis)
1. Acesse [dash.cloudflare.com](https://dash.cloudflare.com) → menu **R2 Object Storage**.
2. Clique em **Create bucket** → nome: `fotoselecao-media` (região automática).
3. Na aba **Settings** do bucket:
   - **Public Access (R2.dev subdomain):** ative e copie a URL `https://pub-xxxx.r2.dev` (ou conecte um domínio próprio, ex: `cdn.fotoselecao.com.br`). Essa URL vai em `R2_PUBLIC_URL`.
   - **CORS Policy:** cole a política abaixo para permitir upload direto do navegador:
     ```json
     [
       {
         "AllowedOrigins": [
           "http://localhost:5173",
           "https://*.vercel.app",
           "https://fotoselecao.com.br",
           "https://www.fotoselecao.com.br"
         ],
         "AllowedMethods": ["GET", "PUT", "HEAD"],
         "AllowedHeaders": ["*"],
         "ExposeHeaders": ["ETag"],
         "MaxAgeSeconds": 3600
       }
     ]
     ```
4. No menu **R2 → Overview → Manage R2 API Tokens → Create API Token**:
   - Permissão: **Object Read & Write** apenas no bucket `fotoselecao-media`.
   - Copie `Access Key ID` (`R2_ACCESS_KEY_ID`), `Secret Access Key` (`R2_SECRET_ACCESS_KEY`) e o seu `Account ID` (`R2_ACCOUNT_ID`).

## 3. Como funciona o isolamento e os planos
- **Storage R2 (Modelo B):** cada fotógrafo grava e exclui estritamente dentro de `photographers/{uid}/eventos/...` e `photographers/{uid}/branding/...`. O servidor `/api/r2` valida o token Firebase do fotógrafo antes de emitir qualquer Presigned URL ou exclusão.
- **Planos (`frontend/src/lib/plans.js`):**
  - `starter`: Grátis · 500 MB · até 3 galerias ativas
  - `pro`: R$ 49,90/mês · 3 GB · galerias ilimitadas · logo/cores · Mercado Pago · Álbum · E-mails
  - `studio`: R$ 99,90/mês · 10 GB · tudo do Pro + Modo Turma/Formatura + Reconhecimento Facial + WhatsApp Oficial
- **Alterar o plano de um fotógrafo:** no Firestore, abra `photographers/{uid}` e mude o campo `plan` para `"pro"` ou `"studio"` (e opcionalmente `storage_limit_bytes`).

## 4. Deploy na Vercel (Novo Projeto)
1. Crie um **novo repositório** no GitHub (ex: `wilksonac/fotoselecao`) e conecte esta pasta:
   ```bash
   git remote add origin https://github.com/wilksonac/fotoselecao.git
   git add .
   git commit -m "feat: FOTOSELECAO SaaS multi-fotografo com Cloudflare R2"
   git push -u origin main
   ```
2. Na Vercel, importe o novo repositório com **Root Directory = `frontend`**.
3. Cadastre as variáveis de `frontend/.env.example` nas **Environment Variables** da Vercel e faça o deploy!

## 5. Upgrade Automático (Mercado Pago) + Ciclo de Vida R2 (Congelamento e Limpeza)
Para ativar o upgrade automático de planos/créditos via Webhook e o Cron diário de congelamento/limpeza no R2 (`/api/r2-lifecycle`, agendado em `vercel.json`), cadastre também na Vercel:
- `MP_PLATFORM_ACCESS_TOKEN`: Access Token de produção da sua conta Mercado Pago (recebedor do SaaS).
- `FIREBASE_SERVICE_ACCOUNT_JSON`: JSON da chave de Conta de Serviço do projeto Firebase (Configurações do Projeto → Contas de serviço → Gerar nova chave privada).
- `APP_PUBLIC_URL`: URL oficial do SaaS (ex: `https://fotoselecao.com.br`).
- `CRON_SECRET` *(opcional)*: segredo para proteger chamadas GET ao `/api/r2-lifecycle`.

**Regras de Retenção configuradas:**
- **Mensal (`storage` / `hybrid`):** enquanto pago e dentro do espaço, nunca expira. Se parar de pagar (> 5 dias de carência), congela por **6 meses (180 dias)** e só então limpa no R2. Se voltar a pagar antes dos 6 meses, o webhook descongela automaticamente.
- **Créditos (`credits`):** cada galeria fica ativa por **12 meses (365 dias)** → congela por **6 meses (180 dias)** (descongelável por valor menor: **30% em créditos**, mín. 50 créditos, renovando por +12 meses) → após 6 meses congelada, limpa no R2.
