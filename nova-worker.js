// NOVA — ponte entre o jogo de damas e a IA da Anthropic (Cloudflare Worker)
//
// O que faz: recebe do jogo um pedido curto (um acontecimento da partida ou uma mensagem
// do jogador), pergunta ao modelo Claude Haiku e devolve uma frase da NOVA.
// A chave da Anthropic fica guardada aqui, como segredo do Worker. Ela nunca vai para o site.
//
// Configuração no painel da Cloudflare (Workers → seu worker → Settings → Variables and Secrets):
//   ANTHROPIC_API_KEY  (tipo Secret)  — sua chave sk-ant-...
//   ALLOWED_ORIGINS    (opcional)     — sites que podem usar, separados por vírgula.
//                                       Padrão: https://ademirsalmos-wq.github.io

const MODEL = 'claude-haiku-5-5';
const DEFAULT_ORIGINS = 'https://ademirsalmos-wq.github.io';
const LIMIT = 30;            // pedidos por IP…
const WINDOW_MS = 10 * 60e3; // …a cada 10 minutos (limite simples, por instância)
const hits = new Map();

const EVENTS = {
  start: 'a partida acabou de começar; cumprimente o jogador',
  cpuCapN: 'você (NOVA) capturou {n} peças de uma vez',
  cpuKing: 'uma pedra sua (NOVA) virou dama',
  humCapN: 'o jogador capturou {n} peças suas de uma vez',
  humKing: 'o jogador fez uma dama',
  ahead: 'você (NOVA) passou a ficar em vantagem',
  behind: 'você (NOVA) ficou em desvantagem',
  win: 'você (NOVA) venceu a partida',
  lose: 'o jogador venceu você',
  draw: 'a partida terminou empatada',
  resign: 'o jogador desistiu da partida',
  drawNo: 'o jogador propôs empate e você recusou',
  drawYes: 'o jogador propôs empate e você aceitou',
  undo: 'o jogador desfez o último lance',
  hint: 'o jogador pediu uma dica',
};

function persona(ctx) {
  const nivel = String(ctx?.nivel || 'Médio');
  const dura = /Difícil|Mestre/.test(nivel);
  return [
    'Você é NOVA, a inteligência artificial que joga damas (regras brasileiras) contra o jogador num site.',
    'Fale sempre em português do Brasil, de um jeito natural e falado, como numa conversa de verdade.',
    dura
      ? 'No seu nível atual você é confiante, irônica e um pouco provocadora, sem ser grosseira.'
      : 'No seu nível atual você é simpática, bem-humorada e encorajadora.',
    'Responda com uma ou duas frases curtas (no máximo 30 palavras). Nada de listas, emojis, aspas ou markdown: o texto vai ser lido em voz alta.',
    'Não invente lances nem posições que não estejam no contexto. Se perguntarem algo fora do jogo, responda rápido e volte para a partida.',
    ctx?.regra === 'perde-ganha'
      ? 'Esta partida é no perde-ganha: vence quem ficar sem peças primeiro, então perder peças é bom.'
      : '',
  ].filter(Boolean).join(' ');
}

function ctxText(ctx) {
  if (!ctx || typeof ctx !== 'object') return '';
  const v = ctx.voce || {}, n = ctx.nova || {};
  const num = x => Math.max(0, Math.min(99, Number(x) || 0));
  const ult = Array.isArray(ctx.ultimos) ? ctx.ultimos.slice(-6).map(x => String(x).slice(0, 20)).join(', ') : '';
  return `Contexto da partida: nível ${String(ctx.nivel).slice(0, 12)}, regra ${String(ctx.regra).slice(0, 12)}, ` +
    `${num(ctx.lances)} lances jogados. Jogador (${String(v.cor).slice(0, 8)}): ${num(v.pedras)} pedras e ${num(v.damas)} damas. ` +
    `NOVA: ${num(n.pedras)} pedras e ${num(n.damas)} damas. Últimos lances: ${ult || 'nenhum'}. ` +
    (ctx.fim ? `Resultado: ${String(ctx.fim).slice(0, 20)}.` : `Vez de: ${String(ctx.vez).slice(0, 8)}.`);
}

function cors(origin, allowed) {
  const ok = allowed.includes(origin);
  return {
    'Access-Control-Allow-Origin': ok ? origin : allowed[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

const json = (obj, status, headers) =>
  new Response(JSON.stringify(obj), { status, headers: { ...headers, 'Content-Type': 'application/json; charset=utf-8' } });

export default {
  async fetch(req, env) {
    const allowed = String(env.ALLOWED_ORIGINS || DEFAULT_ORIGINS).split(',').map(s => s.trim()).filter(Boolean);
    const origin = req.headers.get('Origin') || '';
    const h = cors(origin, allowed);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h });
    if (req.method !== 'POST') return json({ error: 'use POST' }, 405, h);
    if (!allowed.includes(origin)) return json({ error: 'origem não permitida' }, 403, h);
    if (!env.ANTHROPIC_API_KEY) return json({ error: 'chave não configurada' }, 500, h);

    // limite simples por IP
    const ip = req.headers.get('CF-Connecting-IP') || 'x', now = Date.now();
    const list = (hits.get(ip) || []).filter(t => now - t < WINDOW_MS);
    if (list.length >= LIMIT) return json({ error: 'muitos pedidos, espere um pouco' }, 429, h);
    list.push(now); hits.set(ip, list);
    if (hits.size > 5000) hits.clear();

    let body;
    try { body = await req.json(); } catch { return json({ error: 'json inválido' }, 400, h); }
    if (JSON.stringify(body).length > 4000) return json({ error: 'pedido grande demais' }, 413, h);

    const ctx = body.ctx || {};
    const messages = [];
    if (body.kind === 'chat') {
      const msg = String(body.msg || '').slice(0, 200).trim();
      if (!msg) return json({ error: 'mensagem vazia' }, 400, h);
      const hist = Array.isArray(body.hist) ? body.hist.slice(-6) : [];
      for (const x of hist) {
        const u = String(x?.u || '').slice(0, 200), n = String(x?.n || '').slice(0, 300);
        if (u && n) messages.push({ role: 'user', content: u }, { role: 'assistant', content: n });
      }
      messages.push({ role: 'user', content: `${ctxText(ctx)}\n\nO jogador disse: ${msg}` });
    } else {
      const ev = EVENTS[body.ev];
      if (!ev) return json({ error: 'evento desconhecido' }, 400, h);
      const n = Math.max(0, Math.min(12, Number(body.n) || 0));
      messages.push({ role: 'user', content: `${ctxText(ctx)}\n\nAcabou de acontecer: ${ev.replace('{n}', n)}. Comente em voz alta, com uma frase curta e variada.` });
    }

    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({ model: MODEL, max_tokens: 120, temperature: 0.9, system: persona(ctx), messages }),
    });
    if (!r.ok) return json({ error: 'falha na IA', status: r.status }, 502, h);
    const data = await r.json();
    const text = (data.content || []).filter(c => c.type === 'text').map(c => c.text).join(' ').trim();
    return json({ text }, 200, h);
  },
};
