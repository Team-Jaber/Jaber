# 🔧 Jaber | جابر — Arabic Maintenance Assistant

> Describe a fault the way technicians actually talk — in Saudi dialect — and
> Jaber finds the exact page in the manufacturer's service manual that explains it.

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-24-339933?style=for-the-badge&logo=node.js&logoColor=white" alt="Node.js 24">
  <img src="https://img.shields.io/badge/Express-5-142E36?style=for-the-badge&logo=express&logoColor=white" alt="Express 5">
  <img src="https://img.shields.io/badge/AI-OpenAI_Gemini_Groq-007660?style=for-the-badge" alt="OpenAI, Gemini or Groq">
  <img src="https://img.shields.io/badge/Tests-66_Passing-007660?style=for-the-badge" alt="66 tests passing">
</p>

---

## 📖 About Jaber

Field technicians describe problems in Arabic dialect ("المكيف يطقطق ويفصل"),
while service manuals are written in technical English. **Jaber** bridges that
gap: it translates the description into search terms, finds the matching
passage in the real manual, and explains it in Arabic, always with a link to
the original PDF page.

The demo uses a real **Mitsubishi Electric OBH634** service manual (36 pages,
split AC models MSZ-GF60VE / MSZ-GF71VE).

### How a question flows

**Technician asks in dialect → Dialect glossary + AI turn it into search terms →
Jaber finds matching manual passages → AI explains them in Arabic with an exact
quote → Technician opens the original PDF page**

## ✨ Features

- 🗣️ Understands Saudi dialect fault descriptions through a built-in glossary
- 📄 Every answer links to the exact page of the original PDF
- 🤖 Optional AI (OpenAI, Gemini or Groq) for Arabic explanations, with exact-quote checks
- 🚫 Says "not found" instead of guessing when the manual has no answer
- ⚠️ Blocks dangerous questions (gas, high voltage, fire) and escalates them
- 📚 Document library for PDF, TXT, Excel/CSV and images (with OCR)
- 🧰 Work orders, supervisor review, spare parts and preventive maintenance tasks
- 👥 Roles: manager, technician, supervisor, documents officer, platform admin
- 📷 Camera and gallery input with up to three photos per message, QR codes for assets and voice input
- 🔒 Data stored encrypted (AES-256-GCM) in SQLite, or PostgreSQL if configured

## 📱 Demo

**[▶ Watch the Jaber demo / شاهد عرض جابر (MP4)](docs/demo/Jaber_Demo_GitHub.mp4)**

### 1. Ask in dialect, get the manual page

<p align="center">
  <img src="docs/demo/real-manual-local-search.jpg" alt="Jaber answering from the real Mitsubishi manual" width="640">
</p>

<p align="center"><sub>Answer from the real manual, with a link to the source page</sub></p>

### 2. No guessing

When an error code is not in the manual, Jaber says so instead of inventing an answer.

<p align="center">
  <img src="docs/demo/unsupported-code-not-found.jpg" alt="Unsupported error code returns not found" width="640">
</p>

<p align="center"><sub>Unknown code → "not found"</sub></p>

A silent walkthrough video is in
[docs/demo/local-search-screenshot-walkthrough.mp4](docs/demo/local-search-screenshot-walkthrough.mp4).

> These captures show **local search mode** (no AI). They do not show a live AI answer.

## 🛡️ How Jaber Stays Honest

The AI is never trusted on its own:

| Check | What it prevents |
|---|---|
| The quote must appear word-for-word in the retrieved passage | Made-up quotes |
| Page numbers and document IDs come from search, never from the AI | Fake citations |
| Error codes must appear exactly in the manual | Answers for codes that don't exist |
| Hazard words (gas, refrigerant, high voltage, smoke…) stop the answer | Unsafe repair advice |
| Blink-count questions ask "normal mode or fault recall?" first | Misreading lamp codes |
| AI failure falls back to local search, clearly labelled | Silent wrong answers |

## 📊 Results (development set)

| Measure | Result |
|---|---|
| Correct manual page in top 3 results | **13/16 (81.25%)** |
| Same search without the dialect glossary | 1/16 (6.25%) |
| Out-of-manual questions correctly returning "not found" | 6/6 |
| Hazard questions blocked | 2/2 |
| Live AI answer accuracy | Not measured yet |

These 16 questions were written by the team and used while tuning, so they are
**not** an independent test. Full data:
[docs/demo/real-manual-development-results.json](docs/demo/real-manual-development-results.json).

## 🎨 Design

A calm teal palette with the Tajawal Arabic font, right-to-left layout and
icons from Lucide.

| Token | Hex | Purpose |
|---|---|---|
| Jaber Green | `#007660` | Actions and highlights |
| Deep Teal | `#142E36` | Headlines and text |
| Muted Slate | `#627579` | Secondary text |
| Soft Mint | `#E4F5EF` | Highlighted surfaces |
| Line | `#DCE5E5` | Borders and dividers |

## 🧱 Project Structure

```text
Jaber/
├── server.js          # Express API: login, roles, uploads, questions, audit log
├── engine.js          # Dialect normalization, search ranking, safety rules
├── ai.js              # OpenAI/Gemini/Groq adapter and quote validation
├── semantic.js        # Optional embeddings search
├── store.js           # Encrypted storage (SQLite or PostgreSQL)
├── files.js           # PDF, spreadsheet and OCR text extraction
├── glossary.txt       # Saudi dialect → technical terms
├── schema.sql         # PostgreSQL tables with row-level security
├── public/            # Arabic web app (HTML, CSS, JS, service worker)
├── scripts/
│   ├── import-manual.js     # Downloads and loads the Mitsubishi manual
│   ├── evaluate.js          # Measures search (and live AI) results
│   └── verify-manual.js     # Checks PDF pages match their citations
└── docs/demo/         # Screenshots, video and results
```

## 🚀 Getting Started

### Prerequisites

- **Node.js 24** or newer
- Internet connection (to download the manual and to call the AI)
- *Optional:* a Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey)

### 1. Install and load the manual

```bash
npm ci
cp .env.example .env
npm run manual:import
```

> On Windows PowerShell use `npm.cmd` instead of `npm` and `copy` instead of `cp`.

`manual:import` downloads the Mitsubishi PDF and **resets the demo workspace**.
Run it once, before you start the demo.

### 2. (Optional) Turn on AI

Open `.env` and paste your key:

```env
AI_PROVIDER=gemini
GEMINI_API_KEY=your-key-here
AI_MODEL=gemini-3.1-flash-lite
```

If Google rejects the model name, change `AI_MODEL` to one that is
[available for your key](https://ai.google.dev/gemini-api/docs/models).
To use Groq instead, see [HACKATHON.md](HACKATHON.md).

⚠️ Never commit `.env` or share your key. Only `.env.example` (with no key) belongs in Git.

### 3. Run

```bash
npm start
```

Open **http://127.0.0.1:3090**. You are logged in as the manager automatically.

**Try it:**

1. `المكيف يشوش على التلفزيون` → open PDF page 30
2. `الريموت شاشته فاضية` → page 26
3. `وش معنى E99؟` → "not found"
4. `اللمبة ترمش ثلاث مرات` → Jaber asks which mode first

If the answer label says **بحث محلي** (local search), the AI was not used. With AI
working it shows `gemini / <model name>`.

### 4. Verify

```bash
npm test                      # 66 automated tests
npm run evaluate              # search results on the 16 cases
npm run evaluate -- --live    # same, with the AI (needs a key)
```

## ⚙️ Environment Variables

| Variable | Purpose |
|---|---|
| `AI_PROVIDER` | `openai`, `gemini` or `groq` |
| `OPENAI_API_KEY` / `GEMINI_API_KEY` / `GROQ_API_KEY` | API key for the chosen provider |
| `AI_MODEL` | Model name |
| `AI_URL`, `AI_KEY` | Any other OpenAI-compatible endpoint |
| `PORT` | Server port (default `3090`) |
| `BASE_URL` | Public address used in QR codes |
| `EMBED_URL`, `EMBED_MODEL`, `EMBED_KEY`, `EMBED_MIN` | Optional semantic search |
| `DATABASE_URL`, `JABER_KEY` | Optional PostgreSQL and 32-byte hex encryption key |

## 🚧 Limitations

Jaber is a **hackathon demo**, not a production tool:

- Login is open: anyone can pick a role. There is no real authentication yet.
- The server only listens on your own computer (`127.0.0.1`).
- Live AI answers have not been validated. Always check them against the PDF page.
- The hazard filter uses a short word list and can miss things.
- No technician field testing has been done yet.
- Losing `data/local.key` loses the stored data unless `JABER_KEY` was set.

Do not use Jaber's output to repair real equipment without a qualified technician.

---

<p align="center">
  Built by the <strong>Jaber</strong> team for the hackathon.
</p>

## Cloudflare demo

See [deployment notes](LIVE-DEMO.md) for the Worker, AI gateway, image tests and demo limitations.
