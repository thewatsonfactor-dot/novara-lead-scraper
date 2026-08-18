/**
 * Novara Build Group — Pipeline Runner (Updated with Hunter Enrichment)
 *
 * Stages:
 * 1. Scrape    — Google Maps → raw_leads.json
 * 2. Score     — Claude AI → scored_leads.json
 * 3. Enrich    — Hunter.io → enriched_leads.json (verified emails only)
 * 4. Outreach  — Claude AI → outreach_queue.json
 * 5. Alert     — Twilio SMS summary
 *
 * Usage:
 *   node pipeline.js                — full run
 *   node pipeline.js --score-only   — re-score existing raw leads
 *   node pipeline.js --enrich-only  — re-enrich scored leads
 *   node pipeline.js --email-only   — regenerate emails from enriched leads
 *   node pipeline.js --report       — print report
 */

import { scrape } from "./scraper.js";
import { scoreAll } from "./scorer.js";
import { enrichLeads } from "./enricher.js";
import { generateOutreach } from "./outreach.js";
import { alertDailySummary } from "./alerts.js";
import fs from "fs";

const args = process.argv.slice(2);

function printReport() {
  const enrichedPath = "./data/enriched_leads.json";
  const outreachPath = "./data/outreach_queue.json";
  const scoredPath = "./data/scored_leads.json";

  if (!fs.existsSync(scoredPath)) {
    console.log("No scored leads found. Run pipeline first.");
    return;
  }

  const scored = JSON.parse(fs.readFileSync(scoredPath, "utf8"));
  const enriched = fs.existsSync(enrichedPath)
    ? JSON.parse(fs.readFileSync(enrichedPath, "utf8"))
    : [];
  const outreach = fs.existsSync(outreachPath)
    ? JSON.parse(fs.readFileSync(outreachPath, "utf8"))
    : [];

  const high = scored.filter(l => l.ai_score === "HIGH" && !l.skip);
  const verified = enriched.filter(l => l.email_verified);
  const emailsReady = outreach.filter(l => l.outreach_status === "ready");
  const sent = outreach.filter(l => l.outreach_status === "sent");

  console.log("\n╔══════════════════════════════════════════════════════╗");
  console.log("║         NOVARA BUILD GROUP — LEAD PIPELINE           ║");
  console.log("╚══════════════════════════════════════════════════════╝\n");
  console.log(`Total scraped:        ${scored.length}`);
  console.log(`HIGH value:           ${high.length}`);
  console.log(`Verified emails:      ${verified.length}`);
  console.log(`Emails ready:         ${emailsReady.length}`);
  console.log(`Emails sent:          ${sent.length}`);
}

async function run() {
  const startTime = Date.now();

  if (args.includes("--report")) {
    printReport();
    return;
  }

  try {
    // Stage 1: Scrape
    if (!args.includes("--score-only") && !args.includes("--enrich-only") && !args.includes("--email-only")) {
      console.log("\n[Stage 1/4] Scraping property management companies...\n");
      await scrape();
    }

    // Stage 2: Score
    if (!args.includes("--enrich-only") && !args.includes("--email-only")) {
      console.log("\n[Stage 2/4] Scoring leads with AI...\n");
      await scoreAll();
    }

    // Stage 3: Enrich with Hunter
    if (!args.includes("--email-only")) {
      console.log("\n[Stage 3/4] Enriching leads with verified emails (Hunter.io)...\n");
      await enrichLeads(["HIGH", "MEDIUM"]);
    }

    // Stage 4: Generate emails (using enriched leads with verified emails)
    console.log("\n[Stage 4/4] Generating personalized outreach emails...\n");
    await generateOutreach(["HIGH", "MEDIUM"]);

    // Summary alert
    const enriched = fs.existsSync("./data/enriched_leads.json")
      ? JSON.parse(fs.readFileSync("./data/enriched_leads.json", "utf8"))
      : [];
    const outreach = fs.existsSync("./data/outreach_queue.json")
      ? JSON.parse(fs.readFileSync("./data/outreach_queue.json", "utf8"))
      : [];

    await alertDailySummary({
      high: enriched.filter(l => l.ai_score === "HIGH" && !l.skip).length,
      medium: enriched.filter(l => l.ai_score === "MEDIUM" && !l.skip).length,
      emailsReady: outreach.filter(l => l.outreach_status === "ready").length,
      replies: 0,
    });

    const elapsed = ((Date.now() - startTime) / 1000 / 60).toFixed(1);
    console.log(`\n✅ Pipeline complete in ${elapsed} minutes`);
    printReport();

  } catch (err) {
    console.error("\nPipeline failed:", err);
    process.exit(1);
  }
}

run();
