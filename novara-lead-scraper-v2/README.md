# Novara Build Group — Lead Scraper Pipeline
## Sprint 1: Scrape → Score → Email → Alert

Automatically finds, qualifies, and generates outreach for property management
companies across Central Texas (Austin, San Marcos, Kyle, Buda, New Braunfels,
Seguin, Round Rock, Cedar Park).

Covers both **residential** and **commercial** PM companies.

---

## What it does

1. **Scraper** — hits Google Maps Places API across 8 markets × 7 search queries
2. **AI Scorer** — Claude qualifies each lead: HIGH / MEDIUM / LOW with reasoning
3. **Email Generator** — Claude writes a personalized cold email per HIGH/MEDIUM lead
4. **SMS Alerts** — Twilio texts you when HIGH leads are found or prospects reply

---

## Setup (10 minutes)

### 1. Install Node.js 18+
Download from https://nodejs.org

### 2. Clone / download this folder, then install dependencies
```bash
cd novara-lead-scraper
npm install
```

### 3. Get your API keys

**Google Maps Places API** (free up to ~$200/mo usage)
- Go to https://console.cloud.google.com
- Create a project → Enable "Places API"
- Create an API key → copy it

**Anthropic API** (you already have this)
- https://console.anthropic.com → API Keys

**Twilio SMS** (optional but recommended — $15 free credit)
- Sign up at https://console.twilio.com
- Get Account SID, Auth Token, and buy a phone number (~$1/mo)

### 4. Configure environment
```bash
cp .env.example .env
# Edit .env and fill in your keys
```

### 5. Run

Full pipeline (scrape → score → email → alert):
```bash
npm start
```

Individual stages:
```bash
npm run scrape    # just scrape Google Maps
npm run score     # score existing raw leads
npm run email     # generate emails from scored leads
npm run report    # print summary without running anything
```

---

## Output files (saved in ./data/)

| File | Contents |
|------|----------|
| `raw_leads.json` | All scraped companies with contact info |
| `scored_leads.json` | Every lead with AI score, reasoning, and outreach angle |
| `outreach_queue.json` | Personalized emails ready to send |

---

## Typical run results (estimate)

- ~300–500 raw leads across 8 markets
- ~60–100 HIGH scored leads
- ~100–150 MEDIUM scored leads
- Runtime: ~20–30 minutes for a full run

---

## Next steps (Sprint 2)

- Gmail API integration to send emails directly from pipeline
- AppFolio vendor portal auto-submission
- Reply classifier — when a PM responds, Claude classifies intent
  and drafts your follow-up automatically
- Lead dashboard (web UI showing status, score, outreach history)

---

## File structure

```
novara-lead-scraper/
├── pipeline.js      — master runner (start here)
├── scraper.js       — Google Maps Places scraper
├── scorer.js        — Claude AI lead qualifier
├── outreach.js      — personalized email generator
├── alerts.js        — Twilio SMS notifications
├── .env.example     — config template
├── package.json
└── data/            — created on first run
    ├── raw_leads.json
    ├── scored_leads.json
    └── outreach_queue.json
```
