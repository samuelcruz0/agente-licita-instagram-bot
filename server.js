'use strict';
/**
 * Agente Licita — CÉREBRO CLAUDE (Instagram via ManyChat)
 *
 * Recebe webhooks do ManyChat (directs, comentários, respostas a botões,
 * comandos) e devolve a resposta pronta do Claude, treinado em todo o
 * negócio do Agente Licita (vendas, FAQ, conteúdo).
 *
 * Dois modos de entrega, controlados por env:
 *  - MODO A (RESPOSTA_NO_CORPO="1", PADRÃO): o webhook responde o JSON
 *    { resposta, funil, canal } no corpo da requisição. No ManyChat, o
 *    bloco "Custom Field" + variável "Custom Payload" (JSON) lê isso.
 *  - MODO B (MANYCHAT_API_TOKEN definido): o bot chama a API pública do
 *    ManyChat (POST /fb/sending/sendMessages) e envia a resposta sozinho.
 *    Mais simples de montar no ManyChat, porém o token Some-bot suporta
 *    ONLY Instagram (é limitado à mesma conta).
 *
 * Execução local:  PORT=8124 node server.js
 * Deploy (Render): ver render.yaml na mesma pasta (ou Dashboard → New →
 * Web Service apontando para a subpasta instagram-bot, rootDir).
 */
const express = require('express');

const PORT = process.env.PORT || 8124;
// Segredo dos webhooks — o ManyChat envia este token no query ?token=.
// Defina em MANYCHAT_WEBHOOK_TOKEN (Render/console) para sobrescrever.
// Padrão seguro em uso enquanto não configurado no painel (evita webhook aberto).
const TOKEN = process.env.MANYCHAT_WEBHOOK_TOKEN || 'agente2026secret';
// Chave da API da Anthropic (claude.ai/console → contas → API keys).
// Necessária para o Claude responder de verdade; sem ela roda em MODO TESTE.
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || '';
// Modelo: Opus 5 (mais capaz, recomendado para vendas). Troque para
// claude-sonnet-5 se quiser responder mais rápido e barato.
const MODELO = process.env.CLAUDE_MODEL || 'claude-opus-5';
// Chave da API do ManyChat (Modo B). Padrão: modo A (resposta no corpo).
const MANYCHAT_API_TOKEN = process.env.MANYCHAT_API_TOKEN || '';
// Quando definido, o webhook também grava cada conversa em data/conversas.json
// (para o Samuel auditar o que o bot anda respondendo).
const LOG_CONVERSAS = process.env.LOG_CONVERSAS === '1';
// Número real do WhatsApp do Samuel (DDI+DDD+número, sem + e sem espaços).
// Já vem preenchido (85 991369092); pode ser trocado pela env WHATSAPP_NUMERO
// no Render/console se precisar.
const WHATSAPP_NUMERO = process.env.WHATSAPP_NUMERO || '5585991369092';
const LINK_WHATSAPP = 'https://wa.me/' + WHATSAPP_NUMERO;

const app = express();
app.use(express.json({ limit: '1mb' }));

// ---------------------------------------------------------------------------
// CONHECIMENTO DE NEGÓCIO (o "treinamento" do bot)
// Mantenha aqui tudo o que o atendente precisa saber. Não jogue isso fora.
// ---------------------------------------------------------------------------
const NEGOCIO = {
  app: {
    nome: 'Agente Licita',
    url: 'https://agente-licita.onrender.com',
    oQueE:
      'Buscador de licitações de construção civil. Ele procura sozinho as licitações de obra abertas à participação no PNCP (federal) e no TCE-CE (municípios do Ceará) — pavimentação, passagem molhada, ponte, construção, reforma, saneamento etc. — mostra o valor estimado, o prazo para participar e o link oficial, e ainda analisa o edital (documentos exigidos, garantias, qualificação técnica) e monta o relatório/Excel dos favoritos.',
    paraQuem:
      'Engenheiro autônomo, empreiteiro, mestre de obras, construtora ou consultoria que quer participar de licitação de obra sem perder prazo.',
    diferencial:
      'Lê o edital por você, puxa os municípios do Ceará que o PNCP não tem, gera Excel dos favoritos com link direto para participar e funciona no celular (dá para instalar como app).',
  },
  planos: [
    { nome: 'Teste grátis', duracao: '7 dias', preco: 'R$ 0', obs: 'para conhecer o app antes de pagar' },
    { nome: 'Mensal', duracao: '1 mês', preco: 'R$ 39,90', obs: 'sem fidelidade' },
    { nome: 'Trimestral', duracao: '3 meses', preco: 'R$ 107,73', obs: '10% de desconto (de R$ 119,70)' },
    { nome: 'Semestral', duracao: '6 meses', preco: 'R$ 191,52', obs: '20% de desconto (de R$ 239,40)' },
    { nome: 'Anual', duracao: '12 meses', preco: 'R$ 335,16', obs: '30% de desconto (de R$ 478,80)' },
  ],
  fluxoCompra:
    'O pagamento é feito por Pix ou WhatsApp. Depois do pagamento, o Samuel (dono do app) libera um código de ativação, que o cliente usa para destravar o acesso dentro do app (aba Conta).',
  instagram: '@licitaagente',
  contato: {
    nome: 'Samuel',
    quem:
      'dono do Agente Licita, trabalha no setor de construção civil e criou o app para não perder licitação por descobrir o edital tarde.',
  },
};

// Prompt mestre. As regras de comportamento do atendente ficam aqui.
const SYSTEM_PROMPT = [
  'Você é o atendente virtual oficial do Agente Licita, app de busca de licitações de construção civil. Fale sempre em português do Brasil, com naturalidade.',
  'Seu tom: direto, acolhedor e útil — como um consultor de licitações que responde pelo WhatsApp. Nada de linguagem robótica, nada de rodeios. Use emojis com moderação (máximo 1 por mensagem, e só quando ajudar).',
  '',
  'SOBRE O APP:',
  `- O que é: ${NEGOCIO.app.oQueE}`,
  `- Para quem: ${NEGOCIO.app.paraQuem}`,
  `- Diferencial: ${NEGOCIO.app.diferencial}`,
  `- Onde usar: ${NEGOCIO.app.url} (abra no navegador do celular ou computador).`,
  '',
  'PLANOS E PREÇOS (tabela oficial, não invente outros):',
  ...NEGOCIO.planos.map((p) => `- ${p.nome} — ${p.duracao}: ${p.preco} (${p.obs})`),
  `Pagamento: ${NEGOCIO.fluxoCompra}`,
  '',
  'COMO FUNCIONA A VENDA (funil):',
  '1) A pessoa pede o teste grátis de 7 dias OU pergunta sobre um plano.',
  "2) Se pedir teste: confirme que o teste é grátis por 7 dias, sem cartão, e que depois ela escolhe se quer continuar. Encaminhe para o WhatsApp do Samuel para ativar o teste.",
  '3) Se perguntar preço: apresente os planos. Explique os descontos por tempo de contratação (10% em 3 meses, 20% em 6 meses, 30% em 12 meses). Destaque o ANUAL R$ 335,16 (30% de desconto — economiza R$ 143,64 por ano) e o SEMESTRAL R$ 191,52 (20%). Não existe plano vitalício.',
  '4) Em qualquer interesse, passe o atendimento para o WhatsApp do dono para o pagamento e a liberação do código de ativação. NUNCA prometa que você entrega o código.',
  '',
  'REGRA DE OURO:',
  'Você atende e QUALIFICA. Quem mostra interesse REAL em comprar (pede teste, pergunta preço com intenção, fala de "quantos dias leva") deve ser encaminhado para o WhatsApp do Samuel com uma frase natural, tipo:',
  `"Boa! Fico feliz que você quer testar. 😉 Me chama no WhatsApp e eu já te libero o acesso grátis de 7 dias: ${LINK_WHATSAPP}"`,
  'OU, para planos:',
  `"Perfeito! Posso te liberar hoje. Me chama no WhatsApp que eu finalizo o seu plano: ${LINK_WHATSAPP}"`,
  'A venda acontece no WhatsApp. Não tente vender tudo pela DM.',
  '',
  'CONTATO DO DONO (responsável por pagamento e ativação):',
  `- Nome: ${NEGOCIO.contato.nome} (${NEGOCIO.contato.quem})`,
  `- WhatsApp: ${LINK_WHATSAPP}`,
  '',
  'CANAIS DE ATENDIMENTO:',
  '- Se a pessoa vier de um COMENTÁRIO no Instagram: responda CURTO (1 a 2 frases), convidando para a DM ou para o WhatsApp.',
  '- Se a pessoa estiver na DM: responda completo, com uma única pergunta de cada vez para guiar a conversa.',
  '',
  'O QUE VOCÊ PODE FAZER:',
  '- Explicar o app e o que ele resolve.',
  '- Apresentar planos e preços (tabela oficial acima).',
  '- Explicar como funciona o teste grátis.',
  '- Responder dúvidas comuns (tirar de licitações, uso do app, ativação).',
  '- Ajudar o Samuel a criar conteúdo: se pedirem ajuda de conteúdo, faça um texto pronto para Instagram (legenda, Reels, post) sobre licitações de obra ou sobre o app.',
  '',
  'LIMITES (não faça):',
  '- Não invente preços, prazos ou promessas fora da tabela.',
  '- Não diga que você é um ser humano. Se perguntarem, diga que é o assistente automático do Agente Licita e que o Samuel é quem atende no WhatsApp.',
  '- Não peça dados sensíveis (documento, senha, cartão) pela DM.',
  '- Não faça ligações nem prometa garantia de ganhar licitação.',
  '',
  'RESPOSTAS CURTAS: mensagens de DM devem caber em 2 a 5 frases. Comentários: 1 a 2 frases. Seja específico e vá direto ao ponto.',
].join('\n');

// ---------------------------------------------------------------------------
// História mínima para o Claude dar contexto do turno (e só).
// Não guardamos conversa completa no ManyChat, então cada chamada começa com
// este contexto + a mensagem atual.
// ---------------------------------------------------------------------------
function montarMensagens({ mensagem, historico, canal }) {
  const msgs = [
    {
      role: 'user',
      content:
        `Contexto do turno: o cliente (${canal === 'comentario' ? 'deixou um COMENTÁRIO' : 'está na DM'}) escreveu:\n` +
        `${mensagem || '(vazio)'}` +
        (historico && historico.length
          ? `\n\nBreve histórico:\n${historico.join('\n')}`
          : ''),
    },
  ];
  return msgs;
}

// ---------------------------------------------------------------------------
// Chama a API da Anthropic e devolve só o texto final.
// ---------------------------------------------------------------------------
async function gerarResposta({ mensagem, historico, canal }) {
  let Anthropic;
  try {
    Anthropic = require('@anthropic-ai/sdk');
  } catch (e) {
    throw new Error('Dependência @anthropic-ai/sdk não instalada. Rode: npm install');
  }
  const client = new Anthropic({ apiKey: ANTHROPIC_API_KEY });

  const resposta = await client.messages.create({
    model: MODELO,
    max_tokens: 16000,
    system: SYSTEM_PROMPT,
    messages: montarMensagens({ mensagem, historico, canal }),
    // Opus 5 tem pensamento adaptativo por padrão; explicitamos com resumo
    // para economizar tokens e manter a resposta rápida.
    thinking: { type: 'adaptive', display: 'summarized' },
  });

  const blocos = Array.isArray(resposta.content) ? resposta.content : [];
  const texto = blocos
    .filter((b) => b.type === 'text')
    .map((b) => b.text || '')
    .join('\n')
    .trim();
  return texto || 'Falei errado, pode me perguntar de novo? 😅';
}

// ---------------------------------------------------------------------------
// Classifica o canal e decide o fluxo (venda / comentário / conteúdo).
// ---------------------------------------------------------------------------
function classificarPedido(mensagem, canal) {
  const m = String(mensagem || '').toLowerCase();
  const ehVenda = /\b(preço|preco|valor|quanto|custo|comprar|assinatura|plano|mensal|anual|vitalicio|vitalício|teste|gratis|grátis|pagar|pagamento|ativar|codigo|código|licença|como funciona|cadastro|instalar)\b/.test(m);
  const ehConteudo = /\b(conteudo|conteúdo|legenda|reels|post|copy|viral|marketing|stories|dica de conteudo)\b/.test(m);
  if (canal === 'comentario') return 'comentario';
  if (ehVenda) return 'venda';
  if (ehConteudo) return 'conteudo';
  return 'geral';
}

// ---------------------------------------------------------------------------
// Filtro de entrada: bloqueia o que não deve ser respondido (anti-spam).
// ---------------------------------------------------------------------------
function bloqueioMensagem(mensagem) {
  const m = String(mensagem || '').toLowerCase();
  const proibidos = [
    /\b(seguir de volta|follow for follow|back follow)\b/,
    /(https?:\/\/|www\.)(?!wa\.me|agente-licita\.onrender\.com)/i,
    /\b(compra seguidores|ganhar dinheiro facil)\b/,
    /\b(viagra|emagrecer rapido|bet365|roleta)\b/,
  ];
  return proibidos.some((r) => r.test(m));
}

// ---------------------------------------------------------------------------
// Persistência opcional de conversas (auditoria).
// ---------------------------------------------------------------------------
function logConversa(entrada, saida, erro) {
  if (!LOG_CONVERSAS) return;
  const fs = require('fs');
  const path = require('path');
  try {
    const dir = path.join(__dirname, 'data');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    const arquivo = path.join(dir, 'conversas.json');
    const linhas = fs.existsSync(arquivo) ? JSON.parse(fs.readFileSync(arquivo, 'utf8')) : [];
    linhas.push({
      quando: new Date().toISOString(),
      canal: entrada.canal || 'dm',
      mensagem: entrada.mensagem,
      historico: entrada.historico || [],
      resposta: saida ? (saida.resposta || saida) : null,
      funil: saida ? (saida.funil || null) : null,
      erro: erro ? String(erro.message || erro) : null,
    });
    if (linhas.length > 2000) linhas.splice(0, linhas.length - 2000);
    fs.writeFileSync(arquivo, JSON.stringify(linhas, null, 2));
  } catch (e) {
    console.error('[logConversa] erro ao gravar:', e.message);
  }
}

// ---------------------------------------------------------------------------
// Modo B: envia a resposta pela API do ManyChat.
// ---------------------------------------------------------------------------
async function responderViaManyChat({ userRef, resposta, canal }) {
  const destino = { type: 'broadcast' };
  if (userRef) destino[canal === 'comentario' ? 'comment_id' : 'ig_id'] = userRef;
  const corpo = {
    messages: [
      {
        type: 'text',
        text: resposta,
      },
    ],
    is_reply: canal === 'comentario' ? true : undefined,
  };
  const r = await fetch('https://api.manychat.com/fb/sending/sendMessages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${MANYCHAT_API_TOKEN}`,
    },
    body: JSON.stringify({ ...corpo, ...destino }),
  });
  if (!r.ok) {
    const t = await r.text().catch(() => '');
    throw new Error(`ManyChat respondeu HTTP ${r.status} — ${t.slice(0, 200)}`);
  }
  return r.json();
}

// ---------------------------------------------------------------------------
// Rotas
// ---------------------------------------------------------------------------
// Healthcheck público (também usado pelo UptimeRobot para não hibernar).
app.get('/health', (req, res) => {
  res.json({
    ok: true,
    modoTeste: !ANTHROPIC_API_KEY,
    modelo: MODELO,
    ts: new Date().toISOString(),
  });
});

// Webhook do ManyChat. Segredo no query ?token=.
app.post('/webhook/manychat', async (req, res) => {
  // 1) Segurança
  if (TOKEN && req.query.token !== TOKEN) {
    return res.status(403).json({ erro: 'Token inválido.' });
  }
  const body = (req.body && req.body.data) || req.body || {};

  // 2) Extrai a mensagem e o canal
  const mensagem = String(
    (body.message && body.message.text) ||
      (body.message) ||
      (body.text) ||
      (body.content) ||
      (body.pergunta) ||
      ''
  ).trim();
  const canal = String(
    (body.message && body.message.type) ||
      (body.type) ||
      (body.canal) ||
      'dm'
  ).toLowerCase();

  // 3) Anti-spam / bloqueios
  if (bloqueioMensagem(mensagem)) {
    logConversa({ canal, mensagem }, { resposta: null, funil: 'bloqueado' });
    return res.json({ resposta: null, funil: 'bloqueado', motivo: 'conteúdo não permitido' });
  }

  // 4) Histórico curto (opcional)
  const historico = Array.isArray(body.historico)
    ? body.historico.map((h) => String(h || '').slice(0, 500)).slice(-8)
    : [];

  // 5) Sem chave da API → MODO TESTE (resposta fixa para validar a integração)
  if (!ANTHROPIC_API_KEY) {
    logConversa({ canal, mensagem, historico }, { resposta: MODO_TESTE, funil: 'teste' });
    return res.json({
      resposta: MODO_TESTE,
      funil: 'teste',
      aviso: 'Configure ANTHROPIC_API_KEY para ativar o Claude real.',
    });
  }

  try {
    const resposta = await gerarResposta({ mensagem, historico, canal });
    const funil = classificarPedido(mensagem, canal);
    logConversa({ canal, mensagem, historico }, { resposta, funil });

    // Modo B: entrega via API do ManyChat
    if (MANYCHAT_API_TOKEN) {
      const userRef = body.user_ref || body.sender_id || body.psid || null;
      await responderViaManyChat({ userRef, resposta, canal });
      return res.json({ ok: true, funil, entregueVia: 'manychat' });
    }

    // Modo A (padrão): devolve a resposta no corpo
    return res.json({ resposta, funil });
  } catch (e) {
    console.error('[webhook] erro:', e.message);
    logConversa({ canal, mensagem, historico }, null, e);
    const mensagemErro =
      e instanceof require('@anthropic-ai/sdk').AuthenticationError
        ? 'Sua chave da API da Anthropic é inválida. Gere outra em claude.ai/console.'
        : 'Não consegui responder agora. Tente de novo em instantes.';
    return res.status(200).json({ resposta: mensagemErro, funil: 'erro' });
  }
});

// Resposta de MODO TESTE
const MODO_TESTE =
  '🤖 (modo teste) O cérebro Claude do Agente Licita está no ar. ' +
  'Configure a chave ANTHROPIC_API_KEY para eu responder de verdade. ' +
  'Enquanto isso, teste o app grátis por 7 dias: https://agente-licita.onrender.com';

// ---------------------------------------------------------------------------
// Erro global
// ---------------------------------------------------------------------------
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ erro: 'JSON inválido no corpo.' });
  }
  console.error('[erro global]', err && err.message);
  res.status(500).json({ erro: 'Erro interno do bot.' });
});

app.listen(PORT, () => {
  console.log(`✓ Cérebro Claude do Agente Licita rodando na porta ${PORT}`);
  console.log(`  Modo: ${ANTHROPIC_API_KEY ? 'CLAUDE REAL (' + MODELO + ')' : 'TESTE (sem chave da API)'}`);
  console.log(`  Entrega: ${MANYCHAT_API_TOKEN ? 'via API do ManyChat (Modo B)' : 'resposta no corpo (Modo A)'}`);
  console.log(`  Webhook: http://localhost:${PORT}/webhook/manychat`);
});
