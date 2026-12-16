# Jaber demo status — 16 December 2026

The real-manual local-search workflow is implemented and tested. Live Groq/Gemini answers are **not validated yet** because no API key is configured. Do not present the local-search screenshots, walkthrough, or retrieval results as live AI or diagnostic accuracy.

| Team task | Current status | What remains |
|---|---|---|
| Connect a real AI model and test dialect descriptions | Groq/Gemini adapter and dialect-to-English search translation implemented; no credential configured | Add an API key, restart, run live evaluation, and inspect Arabic explanations against the original PDF |
| Replace the synthetic manual with a real split-AC service manual | Completed in the local demo: Mitsubishi OBH634, 36 pages, MSZ-GF60VE / MSZ-GF71VE | Each new checkout/deployment must run the manual importer; local database state is not committed |
| Verify source pages and unsupported answers | Local PDF identity, passage/page consistency, and unsupported-code cases checked; fabricated-quote rejection covered by tests | Review actual model answers after API setup; exact quote matching alone does not establish faithful Arabic interpretation |
| Supply slide 4 numbers | Development retrieval results saved: 13/16 top-three page hits (81.25%), versus 1/16 without the dialect glossary (6.25%); 6/6 unsupported cases had no hits | Collect unseen technician descriptions before claiming external validation; no diagnostic accuracy or live-model accuracy is available |
| Supply slide 3 screenshot | Real-manual screenshot saved in local-search mode | Replace with a successful live-model answer capture after API setup if the slide claims live AI |
| Record the full backup demo | Silent screenshot walkthrough of local fallback prepared | Record a continuous full live-model demo with the question, model label, clicked original page, and an unsupported question |
| Stop coding tonight | Feature work is complete for this pass | Credentials, validation, capture, submission and rehearsal only |

## What is verified

- 60 automated tests pass.
- The local demo contains one real manufacturer PDF and no synthetic demo document.
- The served PDF bytes match the manufacturer file, and the cited passages belong to their assigned PDF pages.
- Development retrieval results are reproducible from the committed cases. These cases were used during refinement, so they are not an independent test set.
- No actual technician interviews or external-user trial has been recorded.

## Start on another teammate's machine

Use Node.js 24. From the repository folder:

```sh
npm ci
cp .env.example .env
npm run manual:import
npm start
```

Open http://127.0.0.1:3090. The import downloads the manufacturer PDF and resets the **demo workspace only**, including demo chats and assets. Run it before collecting demo work you need to retain. The PDF, local database and keys are not included in Git.

## Finish the missing AI setup

1. Create a key in your own account at [Google AI Studio](https://aistudio.google.com/apikey).
2. In `.env`, set `GEMINI_API_KEY` to the private key. The template selects `AI_PROVIDER=gemini` and `AI_MODEL=gemini-3.1-flash-lite`; if Google rejects that model, change `AI_MODEL` to one listed for your key.
3. Stop the running server with Ctrl+C and run `npm start` again.
4. Run `npm run evaluate -- --live`. This command refuses to run without model configuration. Keep provider errors separate from legitimate unsupported-answer abstentions.
5. Review every returned Arabic claim against the clicked original page. Capture the model name in the UI; a local-search label is not a successful AI answer.
6. Record the continuous full demo and take a fresh slide 3 screenshot. On macOS, Shift+Command+5 opens screen recording.

Never put keys in Git, screenshots, or chat. Groq can also be configured using `AI_PROVIDER=groq`, `GROQ_API_KEY` and `AI_MODEL=openai/gpt-oss-120b`; see [HACKATHON.md](HACKATHON.md).

## Saved evidence

- [Full development cases and results](docs/demo/real-manual-development-results.json)
- [Real-manual local-search screenshot](docs/demo/real-manual-local-search.jpg)
- [Unsupported-code screenshot](docs/demo/unsupported-code-not-found.jpg)
- [Silent screenshot walkthrough of local search](docs/demo/local-search-screenshot-walkthrough.mp4)

The video is assembled from real application screenshots. It is not a continuous recording and does not demonstrate a successful live-model call.
