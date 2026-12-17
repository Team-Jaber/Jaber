const openai = "https://api.openai.com/v1/chat/completions";
const gemini =
  "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const retryable = (status) =>
  [401, 402, 403, 404, 408, 429].includes(status) || status >= 500;

async function call(url, key, body) {
  return fetch(url, {
    method: "POST",
    redirect: "manual",
    signal: AbortSignal.timeout(11000),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key.trim(),
    },
    body: JSON.stringify(body),
  });
}
export default {
  async fetch(request, env) {
    const route = new URL(request.url).pathname;
    if (route === "/health")
      return Response.json({
        ok: true,
        openaiConfigured: Boolean(
          env.OPENAI_API_KEY && env.JABER_GATEWAY_TOKEN,
        ),
        geminiConfigured: Boolean(env.GEMINI_API_KEY),
      });
    if (route !== "/v1/chat/completions")
      return new Response(null, { status: 404 });
    if (
      request.method !== "POST" ||
      !env.JABER_GATEWAY_TOKEN ||
      request.headers.get("Authorization") !==
        "Bearer " + env.JABER_GATEWAY_TOKEN
    )
      return new Response(null, { status: 401 });
    const body = await request.json();
    if (body.model !== "gpt-5.4-mini" || !Array.isArray(body.messages))
      return new Response(null, { status: 400 });
    let response;
    try {
      response = env.OPENAI_API_KEY
        ? await call(openai, env.OPENAI_API_KEY, body)
        : new Response(null, { status: 503 });
    } catch {
      response = new Response(null, { status: 504 });
    }
    let provider = "openai";
    let primaryStatus;
    if (retryable(response.status) && env.GEMINI_API_KEY) {
      primaryStatus = response.status;
      provider = "gemini";
      await response.body?.cancel();
      const { reasoning_effort, max_completion_tokens, ...compatible } = body;
      try {
        response = await call(gemini, env.GEMINI_API_KEY, {
          ...compatible,
          model: env.GEMINI_FALLBACK_MODEL || "gemini-3.1-flash-lite",
          max_tokens: max_completion_tokens,
        });
      } catch {
        response = new Response(null, { status: 504 });
      }
    }
    return new Response(response.body, {
      status: response.status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Jaber-Provider": provider,
        ...(primaryStatus
          ? { "X-Jaber-Primary-Status": String(primaryStatus) }
          : {}),
      },
    });
  },
};
