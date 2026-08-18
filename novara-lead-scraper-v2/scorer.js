/**
 * Novara Build Group — AI Lead Scorer (Sprint 1)
 * Sends each raw lead through Claude for qualification
 * Scores: HIGH / MEDIUM / LOW
 * Tags: residential, commercial, HOA, multifamily
 */

import Anthropic from "@anthropic-ai/sdk";
import fs from "fs";
import dotenv from "dotenv";
dotenv.config();

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const RAW_FILE = "./data/raw_leads.json";
const SCORED_FILE = "./data/scored_leads.json";

// ─── Scoring prompt ───────────────────────────────────────────────────────────
function buildPrompt(lead) {
  return `You are a lead qualification specialist for Novara Build Group LLC, a Texas-based general contractor.

Novara specializes in:
- Exterior repairs (siding, trim, paint, roofing)
- Unit turns and maintenance scopes for multifamily
- HOA property work
- Commercial tenant improvement and property repairs
- Fast-approval pricing ($1,050–$1,250 for small scopes)
- Target markets: Austin, San Marcos, Kyle, Buda, New Braunfels, Seguin, Round Rock, Cedar Park TX

Evaluate this lead and return ONLY valid JSON. No markdown. No explanation outside the JSON.

Lead data:
Name: ${lead.name}
Address: ${lead.address}
Market: ${lead.market}
Website: ${lead.website || "unknown"}
Phone: ${lead.phone || "unknown"}
Google rating: ${lead.rating || "no rating"} (${lead.review_count} reviews)
Business types: ${lead.types?.join(", ") || "unknown"}
Found via search: "${lead.query_source}"

Return this exact JSON structure:
{
  "score": "HIGH" | "MEDIUM" | "LOW",
  "score_reason": "1-2 sentence explanation",
  "property_types": ["residential", "commercial", "HOA", "multifamily"] (include all that apply),
  "likely_decision_maker_title": "Property Manager" | "Assistant Property Manager" | "Vendor Coordinator" | "Owner" | "HOA Board" | "Unknown",
  "estimated_portfolio_size": "small (1-10)" | "medium (11-50)" | "large (50+)" | "unknown",
  "outreach_angle": "1 sentence — the specific pain point or angle to lead with in cold outreach",
  "skip": true | false,
  "skip_reason": "only if skip is true, brief reason"
}

Score HIGH if: manages 10+ units or properties, active in Novara's service area, multifamily/commercial/HOA focus
Score MEDIUM if: smaller portfolio, residential only, or limited info available
Score LOW if: out of area, not a property manager, or clearly not a fit
Set skip=true if: the business is not a property management company at all`;
}

// ─── Score a single lead ──────────────────────────────────────────────────────
async function scoreLead(lead) {
  try {
    const message = await client.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 500,
      messages: [{ role: "user", content: buildPrompt(lead) }],
    });

    const raw = message.content[0].text.trim();

    // Strip any accidental markdown fences
    const clean = raw.replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(clean);

    return {
      ...lead,
      ai_score: parsed.score,
      ai_score_reason: parsed.score_reason,
      property_types: parsed.property_types,
      likely_decision_maker: parsed.likely_decision_maker_title,
      estimated_portfolio: parsed.estimated_portfolio_size,
      outreach_angle: parsed.outreach_angle,
      skip: parsed.skip || false,
      skip_reason: parsed.skip_reason || null,
      scored_at: new Date().toISOString(),
    };
  } catch (err) {
    console.error(`\n  Score failed for ${lead.name}: ${err.message}`);
    return {
      ...lead,
      ai_score: "ERROR",
      ai_score_reason: err.message,
      skip: false,
      scored_at: new Date().toISOString(),
    };
  }
}

// ─── Main scoring loop ────────────────────────────────────────────────────────
async function scoreAll() {
  console.log("=== Novara AI Scorer ===");

  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("ERROR: ANTHROPIC_API_KEY not set in .env");
    process.exit(1);
  }

  if (!fs.existsSync(RAW_FILE)) {
    console.error(`ERROR: ${RAW_FILE} not found. Run scraper.js first.`);
    process.exit(1);
  }

  const raw = JSON.parse(fs.readFileSync(RAW_FILE, "utf8"));
  console.log(`Scoring ${raw.length} leads...\n`);

  const scored = [];
  let highCount = 0;
  let medCount = 0;
  let lowCount = 0;
  let skipCount = 0;

  for (let i = 0; i < raw.length; i++) {
    const lead = raw[i];
    process.stdout.write(`\r  [${i + 1}/${raw.length}] ${lead.name.substring(0, 45).padEnd(45)}`);

    const result = await scoreLead(lead);
    scored.push(result);

    if (result.skip) skipCount++;
    else if (result.ai_score === "HIGH") highCount++;
    else if (result.ai_score === "MEDIUM") medCount++;
    else if (result.ai_score === "LOW") lowCount++;

    // Save incrementally every 10 leads so you don't lose progress
    if ((i + 1) % 10 === 0) {
      fs.writeFileSync(SCORED_FILE, JSON.stringify(scored, null, 2));
    }

    // Respect Claude rate limits
    await new Promise((r) => setTimeout(r, 300));
  }

  // Final save
  fs.writeFileSync(SCORED_FILE, JSON.stringify(scored, null, 2));

  console.log("\n\n=== Scoring Complete ===");
  console.log(`  HIGH:    ${highCount}`);
  console.log(`  MEDIUM:  ${medCount}`);
  console.log(`  LOW:     ${lowCount}`);
  console.log(`  Skipped: ${skipCount}`);
  console.log(`\n💾 Saved → ${SCORED_FILE}`);

  return scored;
}

export { scoreAll };

if (process.argv[1].endsWith("scorer.js")) {
  scoreAll().catch(console.error);
}
