# 🤖 Cérebro Claude do Agente Licita — Guia de montagem (Instagram)

Deixa o **Claude responder no seu Instagram** pelo ManyChat: directs, comentários e
ajuda de conteúdo. Você atende no WhatsApp, o bot atende o resto.

```
Instagram Business → ManyChat → (webhook) → Cérebro Claude (este código) → resposta
```

São 3 pedaços:

1. **Este código** — o "cérebro": um servidor Node que fala com a API da Anthropic.
2. **Render** — onde esse servidor fica no ar (deploy).
3. **ManyChat** — o intermediário que lê/entrega as mensagens do Instagram.

> ⏱ Tempo total: **~1h30** na primeira vez. Depois que montar, é só usar.

---

## O que você precisa (antes de começar)

| Item | Onde | Custo |
|---|---|---|
| Conta Instagram **profissional** (negócios/criador) | App do Instagram → Configurações → Tipo de conta | Grátis |
| Conta no **ManyChat** | manychat.com (grátis) | Grátis |
| Conta no **Render** | render.com (grátis) | Grátis |
| Conta no **GitHub** | github.com (grátis) | Grátis |
| **Chave da API da Anthropic** | claude.ai/console → API keys | Paga (ver abaixo) |
| Repositório no GitHub com este código | Passo 1 | Grátis |

### ⚠️ A chave da Anthropic é paga (importante)

O Claude **de verdade** (24/7 respondendo vendas) precisa de uma chave da API da
Anthropic. Criar a chave **exige um cartão de crédito** no cadastro.

- Sem chave: o bot sobe e responde **em modo teste** (mensagem fixa) — bom para
  validar a integração, de graça.
- Com chave: o Claude real responde. **Custo:** só o que você usar. Cada conversa
  de vendas custa centavos. R$ 5–10 de crédito inicial duram dias de atendimento.

**Se quiser começar sem gastar:** faça todo o guia com o modo teste, confirme que
o fluxo funciona, e só então ative a chave.

---

## Passo 0 — Suba o código para o GitHub

1. Crie um repositório novo (público ou privado) no GitHub.
2. Copie **a pasta `instagram-bot` inteira** para dentro do repositório
   (na raiz: `instagram-bot/server.js`, `instagram-bot/package.json`, etc.).
   Se o repositório já tem o código do app, é só adicionar a pasta dentro dele.
3. Suba (git push).

> Este código já vem com `.gitignore` (não sobe `node_modules`/`data`). O `npm install`
> acontece no Render na hora do deploy.

---

## Passo 1 — Deploy no Render (o cérebro no ar)

**Opção A (mais fácil, recomendada):** Dashboard → **New → Web Service** →
conectar o GitHub → escolher o repositório →
**Root Directory: digite `instagram-bot`** →
**Build:** `npm install` → **Start:** `node server.js` → **Health Check Path:** `/health`.

**Opção B (blueprint):** use o `render.yaml` que acompanha a pasta
(Dashboard → New → Blueprint → escolher o repositório). Ele já cria o serviço com
as variáveis abaixo.

### Variáveis de ambiente (Render → seu serviço → Environment)

| Variável | Valor | Obrigatória? |
|---|---|---|
| `ANTHROPIC_API_KEY` | Sua chave de claude.ai/console | Para o Claude real (sem ela, modo teste) |
| `MANYCHAT_WEBHOOK_TOKEN` | Uma senha que você inventar (ex.: `agente2026secret`) | Sim (segurança) |
| `WHATSAPP_NUMERO` | Seu número, DDI+DDD+número, sem + e sem espaços — já vem preenchido `5585991369092` (85 99136 9092) | Sim (os links de venda) |
| `CLAUDE_MODEL` | `claude-opus-5` (padrão) ou `claude-sonnet-5` | Opcional |
| `MANYCHAT_API_TOKEN` | Token do Some-bot (passo 4, Modo B) | Opcional |
| `LOG_CONVERSAS` | `0` (padrão) ou `1` | Opcional |

> **Plano de fundo:** os preços de venda (Teste grátis, Mensal R$ 39,90 e pacotes
> com desconto progressivo 3m/10% · 6m/20% · 12m/30%) ficam **dentro do `server.js`**.
> Ao mudar os preços, edite lá e faça novo deploy.

Depois de salvar, o Render faz o deploy. **Aguarde a URL** (ex.:
`https://agente-licita-instagram-bot.onrender.com`) aparecer como "Live".

### Teste rápido

Abra no navegador: `https://SEU-SERVICO.onrender.com/health`
→ deve retornar `{"ok":true,...}`.

Sem a chave, verá `"modoTeste": true`. Com a chave, `"modoTeste": false`.

### ❄️ O plano grátis "dorme" (cold start)

O Render free hiberna depois de ~15 min sem uso. A **primeira** mensagem depois de
um tempo vai demorar ~30–50s para ser respondida (o servidor acorda). Soluções:

- **Depois que tiver clientes, pague o plano mínimo** do Render (~US$ 7/mês) — o
  bot fica quente e responde na hora.
- **Enquanto isso, monitore de graça:** crie conta no **UptimeRobot** (free), adicione
  monitor HTTP na URL `/health` com intervalo de 5 min. Ele acessa o `/health` a cada
  5 min e **mantém o servidor acordado** o dia todo — o custo disso é praticamente
  zero porque o `/health` não chama o Claude.

---

## Passo 2 — Instagram profissional + ManyChat

1. No app do Instagram: **Configurações → Tipo de conta → Profissional** (escolha
   "Empresa" ou "Criador"). Precisa ser uma conta profissional para o ManyChat
   conseguir conectar.
2. Crie a conta no **manychat.com** (grátis). Escolha o canal **Instagram**.
3. **ManyChat → Instagram → Connect** → autorize com o login do Instagram.
   O ManyChat vai pedir que você escolha a página/negócio conectado à conta.

> Dica: use o **Instagram profissional** da marca `@licitaagente` (ou a conta que
> você já criou no playbook de marketing).

---

## Passo 3 — O fluxo de DIRECTS (vendas) no ManyChat

A ideia: qualquer mensagem que chega na DM cai num fluxo que **manda para o cérebro
Claude** e mostra a resposta.

1. **ManyChat → Automation → Flow builder** → criar novo fluxo → nome:
   `Claude - DM`.
2. **Entrada do fluxo:** clique no primeiro bloco → adicione a ação
   **"Trigger by keyword"** → `text` → **em branco (vazio)**. Isso captura
   **qualquer mensagem** que chega. Salve.
   *(Ou, se preferir, faça um botão de "Abrir chat" nos destaques com a trigger*
   *`Entrada`)**
3. No fluxo, **depois do trigger**, clique no `+` → **Integrations → Webhook**.
   - **URL:** `https://SEU-SERVICO.onrender.com/webhook/manychat?token=SEU-TOKEN`
     (substitua pelos valores do Passo 1).
   - **Method:** POST.
4. **Mapear as variáveis que o ManyChat envia** (na aba "Data" do webhook):
   - `data.message.text` ← a variável **`{{message.text}}`** (a mensagem do cliente).
   - `data.user_ref` ← **`{{user_ref}}`** ou `{{ig_id}}` (identificação da pessoa).
   - `data.message.type` ← `{{message.type}}` (dm, etc.).
5. Agora crie uma **Custom Field** para receber a resposta. Em
   **ManyChat → Settings → Custom Fields → Add**:
   - Nome: `claude_resposta` — Tipo: `Text`.
6. Volte ao fluxo, adicione a ação **"Custom Field"**:
   - Campo: `claude_resposta`
   - Value: `{{custom_payload.response}}` ← a resposta que o webhook devolve no corpo.
     *(Se o webhook devolver `{ resposta, funil }`, o `response` mapeia o texto.)*
7. Adicione a ação **"Send Message"**:
   - Type: **Text**
   - Content: `{{claude_resposta}}`
   - Marque **"Reply to the message"** (se quiser que responda direto à DM).

**Resultado:** o cliente manda DM → ManyChat envia para o cérebro → Claude responde
→ a resposta aparece na conversa.

### Ajustes finos

- **Botão de começar (Opcional):** crie um fluxo separado com um **botão** no início
  ("Quero o teste grátis" / "Ver planos" / "Falar com o Samuel"). Cada botão pode
  mandar uma mensagem pré-pronta para o webhook com uma palavra-chave
  (ex.: `teste`, `planos`).
- **Limite de mensagens:** o plano grátis do ManyChat limita conversas ativas.
  Use a versão **Free/Pro** conforme a sua necessidade.

---

## Passo 4 — Comentários (responder automaticamente)

1. Crie outro fluxo: `Claude - Comentários`.
2. **Entrada:** adicione a ação **"Trigger by Comment"**.
3. Conecte o webhook igual ao Passo 3, mas mapeando:
   - `data.message.text` ← `{{comment.text}}`
   - `data.user_ref` ← `{{comment_id}}`
   - `data.message.type` ← valor fixo `comentario`
4. Repita os passos 6–7 (Custom Field + Send Message).
   No Send Message, **deixe o texto curto** (1–2 frases) — o cérebro já é
   instruído a ser breve em comentários.

> No Instagram, responda comentários na DM para não poluir o post. Se preferir
> resposta pública, o ManyChat precisa de uma conta Pro (Instagram comentários
> públicos). Sem isso, o bot manda a resposta por DM.

---

## Passo 5 — Ajuda de conteúdo (opcional)

O cérebro também escreve **legendas, ideias de Reels, posts e CTAs** quando você
pergunta. Use a própria DM do seu Instagram (mandando mensagem pra sua conta) ou
um fluxo de comando no ManyChat com a keyword `conteudo`.

---

## Passo 6 — Modo B (bot entrega sozinho pela API ManyChat) — opcional

Se preferir **não mapear o `custom_payload`**, configure o bot para entregar a
resposta direto pela API do ManyChat:

1. Em ManyChat: **Settings → API → Generate token** → copie o token.
2. Coloque em `MANYCHAT_API_TOKEN` no Render.
3. No webhook do ManyChat, mapeie `data.user_ref` ← `{{user_ref}}` (ou `{{ig_id}}`).

O bot passa a **responder sozinho** pela API — você não precisa do bloco Custom Field.
⚠️ O token do ManyChat gerado pela API **suporta somente Instagram** e é limitado à
mesma conta. É mais simples, porém menos flexível que o Modo A.

---

## Como testar (antes de ativar para clientes)

1. Com o servidor no ar, abra no navegador:
   `https://SEU-SERVICO.onrender.com/webhook/manychat?token=SEU-TOKEN` (método GET
   retorna um erro simples — confirma que a rota existe).
2. Na DM do seu Instagram, mande: *"quero o teste grátis"*. O bot deve responder
   pedindo para chamar no WhatsApp.
3. Se responder o modo teste (sem a chave), confirme que o fluxo de webhook está
   certo — depois coloque a `ANTHROPIC_API_KEY` e reinicie o serviço.

---

## Testes locais (sem subir nada)

```bash
cd instagram-bot
npm install
npm test          # sobe em modo teste, checa /health + webhook, desce sozinho
```

Localmente sem a chave, o bot roda em **modo teste** (resposta fixa). Para testar
com o Claude de verdade:

```bash
ANTHROPIC_API_KEY=sk-ant-... npm start
# e envie via curl:
curl -X POST "http://localhost:8124/webhook/manychat?token=SEU-TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"data":{"message":{"text":"quero o teste grátis"}}}'
```

---

## Erros comuns

| Sintoma | Causa | Solução |
|---|---|---|
| Bot responde o modo teste | `ANTHROPIC_API_KEY` não setada ou errada | Coloque a chave no Render e reinicie o serviço |
| 403 "Token inválido" | Token do webhook errado | Confira `MANYCHAT_WEBHOOK_TOKEN` no Render e o `?token=` no webhook |
| Primeira resposta demora 30–50s | Render free dormindo (cold start) | UptimeRobot no `/health` (grátis) ou plano pago |
| Resposta não chega na DM | Mapeamento de variável errado | Revise `{{custom_payload.response}}` e o Custom Field |
| "Cannot connect" no ManyChat | Instagram não é profissional | Converta para conta profissional (Passo 2) |
| Respostas sem número de WhatsApp | `WHATSAPP_NUMERO` não setado | Configure e reinicie o serviço |

---

## Dicas de segurança e custo

- **Não coloque a chave no código.** Sempre nas variáveis de ambiente do Render.
- **Monitore o gasto da API** em claude.ai/console → Billing. Comece com um limite
  baixo de gasto por mês (ex.: US$ 10) enquanto ajusta.
- **A cada venda:** faça backup de `obras-licitacoes/data/db.json` (o banco de
  clientes é o ativo mais valioso).
- **Revise as conversas** de tempos em tempos (com `LOG_CONVERSAS=1` você pode ver
  o histórico em `data/conversas.json`).
