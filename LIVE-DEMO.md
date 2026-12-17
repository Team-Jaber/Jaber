# Jaber Cloudflare demo

The hosted demo runs independently of the local Express server. The demo workspace is shared and allows role selection. Use synthetic photos and avoid private data. Provider usage may incur charges.

## Local development

Keep the Gemini example in .env.example or set AI_PROVIDER=openai, AI_MODEL=gpt-5.4-mini and OPENAI_API_KEY in your private .env. When configured, Gemini receives requests automatically on retryable OpenAI failures. Send a photo alone or add a written or dictated description. The demo-test-images directory contains synthetic examples.

## Rebuilding the hosted demo

1. Run npm ci. Save the official Mitsubishi OBH634 PDF as OBH634.local.pdf and run node scripts/import-manual.js OBH634.local.pdf in a clean demo checkout. This resets the local demo workspace.
2. Deploy cloudflare-worker.js as a separate gateway Worker. Set OPENAI_API_KEY, GEMINI_API_KEY and a random JABER_GATEWAY_TOKEN as Cloudflare secrets.
3. Set AI_URL to the gateway HTTPS endpoint ending in /v1/chat/completions. Set AI_KEY to the matching gateway token and JABER_DEPLOY_ORIGIN to your own application Worker HTTPS origin without a trailing slash. Never use a provider key as AI_KEY for this deployment.
4. For installation only, set INSTALL_ENABLED to true in cloud/worker.js. Run node --env-file=.env cloud/build.mjs. Deploy data/jaber-worker.mjs as an ES module with nodejs_compat and compatibility date 2026-05-01. Bind GATEWAY to the gateway service and JABER to the Jaber Durable Object class with a new SQLite class migration on first deployment.
5. Verify the target origin before running node --env-file=.env cloud/build.mjs --upload. This sends public assets, the manual, seed data and the private gateway token to the application Worker. Restore INSTALL_ENABLED to false and rebuild and redeploy immediately. The same input files must be used throughout.
6. Check the demo login, QR, PDF and a sample photo. Verify that PUT /install/index.html returns 403. The application uses the Cloudflare state already stored after initialization. Rebuilding alone does not reset it.

Run npm test for automated checks. With Chrome installed on Windows, run node smoke.js, node scripts/photo-smoke.js and node scripts/workflows-smoke.js separately. The latter tests use isolated local data.
