# Smaran — AI Email Assistant

A full-stack **Smaran** Smart AI Email Assistant with automated email categorization, an Overall Inbox Digest report, a tool-backed search/action chatbot with safe reply-draft previews, local Ollama auto-start, per-user dashboard mail/SMTP secrets, and Speech-to-Text (STT) + Text-to-Speech (TTS) voice controls.

Runs out-of-the-box in **Demo / Mock Inbox Mode** (no OAuth or LLM API key required) and supports **real Gmail API (OAuth 2.0)** + **OpenAI / Google Gemini** structured JSON classification.

---

## Project Structure

```text
smart_Mailer/
├── .env.example                 # Environment variable template
├── README.md                    # Setup & usage instructions
├── backend/
│   ├── requirements.txt         # Python dependencies
│   ├── app/
│   │   ├── main.py              # FastAPI routes & startup auto-seed
│   │   ├── config.py            # Pydantic settings
│   │   ├── models.py            # Schemas (EmailRecord, Digest, Draft, Chat)
│   │   ├── database.py          # SQLite storage, deduplication & queries
│   │   ├── connectors/
│   │   │   ├── base.py          # EmailConnector abstraction
│   │   │   ├── mock_connector.py# Realistic 13-email Demo / Mock Inbox
│   │   │   └── gmail_connector.py# Gmail OAuth 2.0 connector
│   │   └── services/
│   │       ├── llm_client.py    # OpenAI / Gemini / Fallback client
│   │       ├── classifier.py    # Structured JSON triage & entity extraction
│   │       ├── digest_service.py# Overall Inbox Digest generator
│   │       └── chat_service.py  # Tool-enabled Search & Action Chatbot
│   └── tests/
│       └── test_api.py          # Pytest integration tests
└── frontend/
    ├── package.json
    ├── vite.config.ts           # Proxies /api -> http://localhost:8000
    └── src/
        ├── App.tsx              # Main dashboard layout & state
        ├── api.ts               # Typed API client
        ├── types.ts             # TypeScript interfaces
        ├── utils/speech.ts      # Web Speech API STT + normalized TTS
        └── components/
            ├── DigestCard.tsx   # Overall Inbox Digest + TTS Read Aloud
            ├── EmailCard.tsx    # Categorized email card with extracted metadata
            ├── EmailModal.tsx   # Full email view + task toggles + Draft Reply
            ├── DeadlinesTracker.tsx # Action item tracker with completion toggles
            └── ChatPanel.tsx    # Search/Action chatbot, STT mic, TTS, Draft preview
```

---

## Quick Start (Demo / Mock Inbox Mode)

### 1. Configure Environment (Optional for Demo Mode)
Copy `.env.example` to `.env` if you want to customize settings or add API keys:

```bash
cp .env.example .env
```

### 2. Start the Backend (FastAPI)

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

The backend automatically initializes `smart_mailer.db` and seeds the 13-email Demo Inbox on first startup.

### 3. Start the Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Open **http://localhost:5173** in your browser (Chrome or Edge recommended for Web Speech API STT/TTS).

---

## Optional: Enable Real LLM & Gmail OAuth 2.0

1. **LLM Classification & Synthesis**:
   - Set `OPENAI_API_KEY` or `GEMINI_API_KEY` in `.env` (with `LLM_PROVIDER=auto`, `openai`, or `gemini`).
   - Without an API key, the app uses a built-in deterministic triage and tool-routing engine.
2. **Gmail OAuth 2.0**:
   - Create OAuth 2.0 Web Client credentials in Google Cloud Console with redirect URI `http://localhost:8000/api/auth/gmail/callback` and Gmail API enabled.
   - Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env`.
   - Click **Connect Gmail** in the top bar of the dashboard, or set `EMAIL_MODE=gmail`.

---

## Running Tests

```bash
cd backend
.venv\Scripts\pytest.exe tests/test_api.py -v
```
