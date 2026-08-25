'use strict';
/**
 * Smoke test do "cérebro Claude" do Agente Licita.
 * Sobe o servidor em modo teste (sem ANTHROPIC_API_KEY), chama /health e o
 * webhook /webhook/manychat e valida o roteamento e o payload.
 *
 * Uso: node test-smoke.js   (ou: npm test)
 */
const { spawn } = require('child_process');

const PORT = 8125;
const servidor = spawn(process.execPath, ['server.js'], {
  env: { ...process.env, PORT: String(PORT), MANYCHAT_WEBHOOK_TOKEN: 'segredo-teste' },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let saiu = false;   // true quando o teste termina (passa ou falha)
let terminado = false; // true quando o kill no final foi intencional
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

// Aguarda o servidor responder o /health (com retry — o boot pode demorar
// alguns segundos no primeiro webhook, por causa do require do SDK).
async function aguardarSaude(porta, tentativas = 20) {
  for (let i = 0; i < tentativas; i++) {
    try {
      const r = await fetch(`http://localhost:${porta}/health`);
      if (r.ok) return r;
    } catch (e) {
      /* ainda não subiu */
    }
    await esperar(500);
  }
  throw new Error('servidor não respondeu /health a tempo');
}

function falhar(msg) {
  saiu = true;
  console.error('✗ ' + msg);
  servidor.kill();
  process.exit(1);
}

async function main() {
  try {
    const h = await (await aguardarSaude(PORT)).json();
    if (h.ok !== true) throw new Error('healthcheck não retornou ok=true');
    if (h.modoTeste !== true) throw new Error('esperava modo teste (sem chave)');
    console.log('✓ /health — ok, modo teste detectado');

    // 2) Webhook sem token → deve dar 403
    const r403 = await fetch(`http://localhost:${PORT}/webhook/manychat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: { message: { text: 'oi' } } }),
    });
    if (r403.status !== 403) throw new Error('esperava 403 sem token, veio ' + r403.status);
    console.log('✓ sem token → 403 (proteção ok)');

    // 3) Webhook com token, mensagem normal → resposta de modo teste
    const r = await fetch(
      `http://localhost:${PORT}/webhook/manychat?token=segredo-teste`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { message: { text: 'quero o teste grátis' } } }),
      }
    ).then((x) => x.json());
    if (!r.resposta || !r.resposta.includes('modo teste')) {
      throw new Error('resposta de modo teste não veio: ' + JSON.stringify(r));
    }
    if (r.funil !== 'teste') throw new Error('funil esperado: teste');
    console.log('✓ webhook com mensagem → resposta de modo teste');

    // 4) Webhook com mensagem de venda (mesmo em modo teste, o funil é detectado)
    const r2 = await fetch(
      `http://localhost:${PORT}/webhook/manychat?token=segredo-teste`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: { message: { text: 'quanto custa o plano mensal?' } } }),
      }
    ).then((x) => x.json());
    // Em modo teste o funil é 'teste' (resposta fixa); a classificação real
    // só roda com chave. Checamos apenas se não quebrou:
    if (r2.resposta === undefined) throw new Error('resposta ausente');
    console.log('✓ webhook com pergunta de preço → não quebrou (modo teste)');

    console.log('\n✓ Smoke test passou. Servidor está saudável em modo teste.');
  } catch (e) {
    falhar(e.message);
  } finally {
    terminado = true;
    if (!saiu) servidor.kill();
  }
}

servidor.stdout.on('data', (d) => process.stdout.write('[server] ' + d));
servidor.stderr.on('data', (d) => process.stderr.write('[server!] ' + d));
servidor.on('exit', () => {
  // Encerramento proposital (kill no finally) não é erro.
  if (terminado && saiu) process.exit(1);
  if (!terminado && !saiu) {
    console.error('✗ Servidor caiu sozinho durante o teste.');
    process.exit(1);
  }
});

main();
