# Jaber: real-manual demo handoff

## What is implemented

- Real Mitsubishi Electric OBH634 service manual (36 PDF pages), models MSZ-GF60VE / MSZ-GF71VE, replaces synthetic records in the local demo workspace.
- Original manufacturer PDF: https://library.mitsubishielectric.co.uk/pdf/download_full/934
- Groq/Gemini OpenAI-compatible model configuration. The server translates dialect descriptions for search and asks the model for an Arabic explanation backed by exact quotations.
- Every returned document ID and page number comes from retrieved metadata, never the model. Fabricated quotations and invalid indexes are rejected. This does not prove the Arabic paraphrase is faithful; human review is still required.
- Explicit local-search labeling when no API key is configured. Provider failures and quota limits are visible. Local excerpts are not presented as AI diagnoses.
- Unknown error codes must appear exactly in the source; hazard questions escalate. Flash counts without operating/recall mode trigger clarification.
- PDF passages retain context instead of splitting connector/model numbers into isolated lines.
- Dialect glossary improvements; reproducible evaluation and source-integrity scripts.

## Start (Node.js 24)

From the project folder:

```sh
npm ci
cp .env.example .env
npm run manual:import
npm start
```

Open http://127.0.0.1:3090. The import command downloads the manufacturer manual. To use a local copy instead:

```sh
npm run manual:import -- /absolute/path/to/OBH634.pdf
```

The importer **resets the demo workspace** (demo chats, assets, docs, parts and tasks). It does not reset other organizations. Run it once, before the demo; do not run it after collecting work you want to keep in that workspace. Manuals and state are stored under ignored `data/`; never commit that directory.

## The one missing setup item: an API key

An API key is a private password allowing the app to call an AI provider. It is not a normal ChatGPT/Gemini subscription login.

1. Open https://aistudio.google.com/apikey and sign in. Create an API key in your own account.
2. Open the project's `.env` file in a text editor.
3. Paste the key after `GEMINI_API_KEY=`. Keep `AI_PROVIDER=gemini` and the `AI_MODEL` from the template (`gemini-3.1-flash-lite`).
4. Save. Stop the server with Ctrl+C in the terminal that launched it, then run `npm start` again.
5. Ask a new question. The answer should identify `gemini / <AI_MODEL>` as its mode. “بحث محلي” means no successful model answer was used.
6. If the provider rejects the model, check the models available to your key at https://ai.google.dev/gemini-api/docs/models and update `AI_MODEL`. HTTP/auth/quota errors must be fixed before claiming live-model validation.

Do not paste keys into chat, screenshots, GitHub, or the browser console. The repository ignores `.env` files. You can use Groq instead: set `AI_PROVIDER=groq`, `GROQ_API_KEY=...` (from https://console.groq.com/keys), and `AI_MODEL=openai/gpt-oss-120b`; remove any conflicting AI_URL/AI_KEY overrides. Provider API usage can be billed by the provider.

References: https://ai.google.dev/gemini-api/docs/openai and https://console.groq.com/docs/openai

## Test and measure

```sh
npm test
npm run evaluate
npm run evaluate -- --live
TEST_URL=http://127.0.0.1:3090 node scripts/verify-manual.js /absolute/path/to/OBH634.pdf
```

The live command refuses to run without credentials. Keep provider failures separate from genuine abstentions. The verification script creates test chats in the demo workspace and checks served PDF bytes, page-text consistency, and unsupported questions.

The committed test questions are team-authored **development cases**, not an independent test and not collected from technicians. The glossary and retrieval were revised while using this set. Add unseen technician descriptions and label their expected pages before the next evaluation.

Results from the current development set:

| Measure                                                | Result                        |
| ------------------------------------------------------ | ----------------------------- |
| Supported descriptions with expected PDF page in top 3 | 13/16 = 81.25%                |
| Same search with dialect glossary disabled             | 1/16 = 6.25%                  |
| Unsupported queries returning no lexical matches       | 6/6                           |
| Hazard descriptions blocked                            | 2/2                           |
| Automated tests                                        | 60 passed                     |
| Live model accuracy / Arabic answer faithfulness       | Not measured: API key missing |

Slide 4 suggested Arabic wording:

> اختبار تطويري على 16 وصفًا أعدّها الفريق: ظهرت صفحة مرجعية متوقعة ضمن أول 3 نتائج في 13 حالة (81.25%)، مقابل حالة واحدة (6.25%) دون قاموس اللهجة. أرجع البحث «غير موجود» في 6 أسئلة خارج الدليل. هذه نتيجة استرجاع وليست دقة تشخيص أو اختبارًا ميدانيًا.

Do not keep the older 100% / 31% deck claim as a result of this real manual.

## Demo and backup

1. Select MSZ-GF60VE and confirm the document library contains the real OBH634 PDF.
2. Ask: `المكيف يشوش على التلفزيون` and open PDF page 30.
3. Ask: `الريموت شاشته فاضية` and inspect page 26. The PDF is a flowchart: read the arrows in the original rather than assuming extracted text order establishes a diagnosis.
4. Start a new chat and ask `وش معنى E99؟`: no supported code should be returned.
5. Ask `اللمبة ترمش ثلاث مرات`: specify normal operation or failure recall before interpreting it.
6. After adding the key, run live evaluation and manually review every Arabic claim. Then record a full live-model demonstration. On macOS, Shift+Command+5 opens screen recording; select the app/browser area, record these steps, and stop via the menu-bar recording control. Capture the model name and clicked original page.

The supplied MP4 is a **silent screenshot walkthrough of the local-search fallback**, assembled from genuine UI captures. It is not a continuous recording, a live-model run, or proof of model accuracy. It covers the question, retrieved source, original PDF and unsupported-code result. The screenshot likewise shows the real manual in local-search mode. Replace both with a successful live-model capture after API setup.

ElevenLabs is not required for this text/source demo. No new features are needed before the deadline. Coding is finished for this pass; remaining work is credentials, live verification, technician feedback, recording and rehearsal.
