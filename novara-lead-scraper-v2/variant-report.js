/**
 * Variant Performance Report
 * Shows how each email hook (A/B/C/D) is performing
 * Run: node variant-report.js
 */

import fs from "fs";

const SENT_LOG = "./data/sent_log.json";

if (!fs.existsSync(SENT_LOG)) {
  console.log("No sent log found yet. Run autosend first.");
  process.exit(0);
}

const log = JSON.parse(fs.readFileSync(SENT_LOG, "utf8"));

const byVariant = { A: [], B: [], C: [], D: [] };
for (const entry of log) {
  const v = entry.variant_used || "unknown";
  if (byVariant[v]) byVariant[v].push(entry);
}

console.log("\n═══ HomeRepair Protect — Variant Performance ═══\n");
console.log(`Total emails sent: ${log.length}\n`);

const labels = {
  A: "Home Health Score",
  B: "ROI Numbers",
  C: "Platform Demo",
  D: "Pain Point"
};

for (const key of ["A", "B", "C", "D"]) {
  const entries = byVariant[key];
  console.log(`Variant ${key} — ${labels[key]}`);
  console.log(`  Sent: ${entries.length}`);
  if (entries.length > 0) {
    const sample = entries[0];
    console.log(`  Sample subject: "${sample.sent_subject || sample.email_subject}"`);
  }
  console.log();
}

console.log("─".repeat(50));
console.log("\nNOTE: To see which variant gets REPLIES, check your");
console.log("daniel@homerepair.tech inbox and match reply companies");
console.log("to the variant_used field in sent_log.json.\n");
console.log("Next version: reply tracker that pulls replies and");
console.log("matches them to variants automatically.\n");
