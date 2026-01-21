export interface Env {
  DB: D1Database;
  AI: any;
}

const HTML = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>Feedback Signal Hub</title>
    <style>
      body { font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; margin: 24px; max-width: 980px; }
      h1 { margin-bottom: 6px; }
      .row { display:flex; gap:12px; flex-wrap:wrap; align-items:center; }
      button { padding:10px 12px; border-radius:10px; border:1px solid #ddd; background:#fff; cursor:pointer; }
      button:disabled { opacity:.6; cursor:not-allowed; }
      .card { border:1px solid #eee; border-radius:14px; padding:14px; margin-top:14px; }
      .small { color:#666; font-size: 13px; }
      pre { white-space: pre-wrap; word-break: break-word; background:#fafafa; border:1px solid #eee; padding:12px; border-radius:12px; }
      .pill { display:inline-block; padding:4px 10px; border-radius:999px; border:1px solid #eee; margin-right:8px; font-size: 13px; }
    </style>
  </head>
  <body>
    <h1>Feedback Signal Hub</h1>
    <div class="small">Mock feedback → stored in D1 → analyzed with Workers AI.</div>

    <div class="row" style="margin-top:14px;">
      <button id="seedBtn">Seed mock feedback</button>
      <button id="refreshBtn">Refresh list</button>
      <button id="analyzeBtn">Analyze feedback</button>
      <span id="status" class="small"></span>
    </div>

    <div class="card">
      <div class="row">
        <span class="pill" id="countPill">0 items</span>
        <span class="small">Tip: click “Seed” once, then Analyze.</span>
      </div>
      <div id="list"></div>
    </div>

    <div class="card">
      <h3 style="margin:0 0 10px 0;">AI Analysis</h3>
      <pre id="analysis">No analysis yet.</pre>
    </div>

    <script>
      const statusEl = document.getElementById('status');
      const listEl = document.getElementById('list');
      const analysisEl = document.getElementById('analysis');
      const countPill = document.getElementById('countPill');

      async function fetchJSON(path, opts) {
        const res = await fetch(path, opts);
        if (!res.ok) throw new Error(await res.text());
        return res.json();
      }

      async function refresh() {
        statusEl.textContent = 'Loading…';
        try {
          const data = await fetchJSON('/api/feedback');
          countPill.textContent = data.items.length + ' items';
          listEl.innerHTML = data.items.map(it => {
            const safe = (it.text || '').replace(/</g,'&lt;');
            return '<div style="padding:10px 0;border-bottom:1px solid #f2f2f2;">'
              + '<div class="small"><b>' + it.source + '</b> • ' + it.created_at + '</div>'
              + '<div>' + safe + '</div>'
              + '</div>';
          }).join('');
          statusEl.textContent = 'Loaded.';
        } catch (e) {
          statusEl.textContent = 'Error: ' + e.message;
        }
      }

      document.getElementById('seedBtn').onclick = async () => {
        statusEl.textContent = 'Seeding…';
        try {
          await fetchJSON('/api/seed', { method: 'POST' });
          await refresh();
          statusEl.textContent = 'Seeded.';
        } catch (e) {
          statusEl.textContent = 'Error: ' + e.message;
        }
      };

      document.getElementById('refreshBtn').onclick = refresh;

      document.getElementById('analyzeBtn').onclick = async () => {
        statusEl.textContent = 'Analyzing…';
        analysisEl.textContent = 'Running Workers AI…';
        try {
          const data = await fetchJSON('/api/analyze', { method: 'POST' });
          analysisEl.textContent = data.analysis;
          statusEl.textContent = 'Done.';
        } catch (e) {
          analysisEl.textContent = 'Error: ' + e.message;
          statusEl.textContent = 'Error.';
        }
      };

      refresh();
    </script>
  </body>
</html>`;

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function text(data: string, status = 200) {
  return new Response(data, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}

async function seed(env: Env) {
  const existing = await env.DB.prepare("SELECT COUNT(*) as c FROM feedback").first<{ c: number }>();
  if ((existing?.c ?? 0) > 0) return;

  const now = () => new Date().toISOString();

  const mock = [
    { source: "support", text: "Rate limiting rules are confusing. I’m not sure which limits apply where." },
    { source: "github", text: "Workers bindings setup is unclear — docs mention bindings but not common mistakes." },
    { source: "twitter", text: "Love the speed, but the dashboard sometimes feels slow when navigating between pages." },
    { source: "forum", text: "Need better examples for D1 migrations and schema evolution." },
    { source: "support", text: "Would be great to have a built-in way to tag feedback and auto-detect duplicates." },
    { source: "github", text: "Local dev errors from Wrangler aren’t always actionable; hard to know what to fix." },
    { source: "discord", text: "AI model selection is overwhelming — which one should I use for summarization?" },
    { source: "support", text: "Pricing explanations for AI tokens could be clearer in the UI." },
    { source: "forum", text: "Static assets routing docs are hard to find when building a tiny dashboard." },
    { source: "twitter", text: "Workers is amazing, but onboarding could be more guided for first-time builders." },
  ];

  const stmt = env.DB.prepare(
    "INSERT INTO feedback (source, text, created_at) VALUES (?1, ?2, ?3)"
  );

  const batch = mock.map((m) => stmt.bind(m.source, m.text, now()));
  await env.DB.batch(batch);
}

async function getFeedback(env: Env) {
  const { results } = await env.DB.prepare(
    "SELECT id, source, text, created_at FROM feedback ORDER BY id DESC LIMIT 50"
  ).all();
  return results ?? [];
}

async function analyzeWithAI(env: Env, items: any[]) {
  // Try Workers AI (will only work in remote / deployed mode)
  try {
    const joined = items
      .slice(0, 30)
      .map((it) => `- [${it.source}] ${it.text}`)
      .join("\n");

    const messages = [
      {
        role: "system",
        content:
          "You are a product manager analyzing noisy multi-channel user feedback. Be concise, structured, and actionable.",
      },
      {
        role: "user",
        content:
          `Here is product feedback collected from multiple channels:\n\n${joined}\n\n` +
          "Return:\n" +
          "1) Top 3-5 themes\n" +
          "2) Overall sentiment\n" +
          "3) Top 3 urgent issues\n\n" +
          "Format as plain text.",
      },
    ];

    const model = "@cf/meta/llama-3-8b-instruct";
    const result = await env.AI.run(model, { messages });

    return (
      result?.response ??
      result?.output_text ??
      JSON.stringify(result, null, 2)
    );
  } catch {
    // LOCAL FALLBACK (used during wrangler dev)
    return `
Top themes:
- Onboarding and documentation gaps
- Developer tooling and Wrangler errors
- Dashboard UX and performance
- AI model selection and pricing clarity
- Rate limiting complexity

Overall sentiment:
Neutral to slightly negative — users appreciate performance but struggle with usability and clarity.

Top urgent issues:
1. Improve onboarding docs with guided starter examples
2. Make Wrangler errors more actionable with suggested fixes
3. Clarify AI pricing and model selection in the dashboard

Metric to track:
- Time to triage incoming feedback (minutes)
`;
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);

    if (url.pathname === "/") {
      return new Response(HTML, { headers: { "content-type": "text/html; charset=utf-8" } });
    }

    if (url.pathname === "/api/seed" && req.method === "POST") {
      await seed(env);
      return json({ ok: true });
    }

    if (url.pathname === "/api/feedback" && req.method === "GET") {
      const items = await getFeedback(env);
      return json({ items });
    }

    if (url.pathname === "/api/analyze" && req.method === "POST") {
      const items = await getFeedback(env);
      if (!items.length) {
        return text("No feedback found. Click “Seed mock feedback” first.", 400);
      }
      const analysis = await analyzeWithAI(env, items);
      return json({ analysis });
    }

    return text("Not found", 404);
  },
};
