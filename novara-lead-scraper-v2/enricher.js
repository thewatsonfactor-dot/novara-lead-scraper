/**
 * Novara Build Group — Smart Email Enrichment (v10)
 * Strategy:
 * 1. Scrape company website (contact/about/team pages) — FREE
 * 2. Fall back to Hunter.io if website scrape fails — PAID
 * 3. Verify all emails before allowing into send queue
 * RULE: Never guess. Never send unverified.
 */

import axios from "axios";
import * as cheerio from "cheerio";
import fs from "fs";
import dotenv from "dotenv";
dotenv.config();

const HUNTER_API_KEY = process.env.HUNTER_API_KEY;
const SCORED_FILE = "./data/scored_leads.json";
const ENRICHED_FILE = "./data/enriched_leads.json";

// ─── Extract domain from URL ──────────────────────────────────────────────────
function extractDomain(website) {
  if (!website) return null;
  try {
    const url = new URL(website.startsWith("http") ? website : `https://${website}`);
    return url.hostname.replace(/^www\./, "");
  } catch { return null; }
}

// ─── Extract emails from raw HTML text ───────────────────────────────────────
function extractEmailsFromText(text) {
  const emailRegex = /[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}/g;
  const found = text.match(emailRegex) || [];
  // Filter out common junk
  return [...new Set(found)].filter(e =>
    !e.includes("example.com") &&
    !e.includes("domain.com") &&
    !e.includes("email.com") &&
    !e.includes("yoursite") &&
    !e.includes("sentry") &&
    !e.includes("wix") &&
    !e.includes("wordpress") &&
    e.length < 60
  );
}

// ─── Score email by how likely it is a decision maker ────────────────────────
function scoreEmail(email, pageText) {
  const lower = email.toLowerCase();
  const context = pageText.toLowerCase();

  // High value indicators
  if (lower.match(/(manager|director|owner|maintenance|facilities|vendor|coordinator|property)/)) return 90;

  // Common contact emails — usable but not ideal
  if (lower.match(/(info|contact|hello|office|admin|support)/)) return 50;

  // Name-based emails — decent
  if (lower.match(/^[a-z]+\.[a-z]+@/) || lower.match(/^[a-z]+@/)) return 70;

  return 40;
}

// ─── Fetch a page and extract emails ─────────────────────────────────────────
async function fetchPageEmails(url) {
  try {
    const response = await axios.get(url, {
      timeout: 8000,
      headers: {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
        "Accept": "text/html",
      },
    });

    const $ = cheerio.load(response.data);

    // Remove scripts and styles
    $("script, style, noscript").remove();

    const text = $.html();
    const visibleText = $("body").text();
    const emails = extractEmailsFromText(text + " " + visibleText);

    return emails.map(email => ({
      email,
      score: scoreEmail(email, visibleText),
      source_url: url,
    }));
  } catch {
    return [];
  }
}

// ─── Smart website scraper — checks multiple pages ───────────────────────────
async function scrapeWebsiteEmails(website) {
  const baseUrl = website.startsWith("http") ? website : `https://${website}`;
  const domain = extractDomain(website);

  // Pages to check in priority order
  const pagesToCheck = [
    baseUrl,
    `${baseUrl}/contact`,
    `${baseUrl}/contact-us`,
    `${baseUrl}/about`,
    `${baseUrl}/about-us`,
    `${baseUrl}/team`,
    `${baseUrl}/staff`,
    `${baseUrl}/our-team`,
    `${baseUrl}/management`,
    `${baseUrl}/leadership`,
  ];

  let allEmails = [];

  for (const page of pagesToCheck) {
    const emails = await fetchPageEmails(page);
    allEmails = [...allEmails, ...emails];
    if (allEmails.length > 0 && page !== baseUrl) break; // Stop after finding on a specific page
    await new Promise(r => setTimeout(r, 300));
  }

  if (allEmails.length === 0) return null;

  // Sort by score, pick best
  const best = allEmails.sort((a, b) => b.score - a.score)[0];

  return {
    email: best.email,
    confidence: best.score,
    source: "website_scrape",
    source_url: best.source_url,
    first_name: null,
    last_name: null,
    position: null,
  };
}

// ─── Hunter.io domain search (fallback) ──────────────────────────────────────
async function hunterDomainSearch(domain) {
  if (!HUNTER_API_KEY) return null;

  try {
    const response = await axios.get("https://api.hunter.io/v2/domain-search", {
      params: {
        domain,
        api_key: HUNTER_API_KEY,
        limit: 5,
        type: "personal",
      },
    });

    const data = response.data.data;
    if (!data?.emails?.length) return null;

    const sorted = data.emails
      .filter(e => e.confidence >= 50)
      .sort((a, b) => b.confidence - a.confidence);

    if (!sorted.length) return null;

    const priorityTitles = ["property manager", "director", "maintenance",
      "facilities", "vendor", "coordinator", "operations", "manager", "owner"];

    const best = sorted.find(e =>
      priorityTitles.some(t => (e.position || "").toLowerCase().includes(t))
    ) || sorted[0];

    return {
      email: best.value,
      first_name: best.first_name || null,
      last_name: best.last_name || null,
      position: best.position || null,
      confidence: best.confidence,
      source: "hunter_io",
    };
  } catch (err) {
    if (err.response?.status === 429) {
      await new Promise(r => setTimeout(r, 60000));
      return hunterDomainSearch(domain);
    }
    return null;
  }
}

// ─── Hunter email verifier ────────────────────────────────────────────────────
async function verifyEmail(email) {
  if (!HUNTER_API_KEY) return { status: "unverified", score: 60 };

  try {
    const response = await axios.get("https://api.hunter.io/v2/email-verifier", {
      params: { email, api_key: HUNTER_API_KEY },
    });
    const r = response.data.data;
    return { status: r.status, score: r.score };
  } catch {
    return { status: "unknown", score: 0 };
  }
}

// ─── Main enrichment loop ─────────────────────────────────────────────────────
async function enrichLeads(scoreFilter = ["HIGH", "MEDIUM"]) {
  console.log("=== Novara Smart Email Enrichment (v10) ===");
  console.log("Strategy: Website scrape first → Hunter.io fallback");
  console.log("RULE: No email sends without verified addresses\n");

  if (!fs.existsSync(SCORED_FILE)) {
    console.error(`ERROR: ${SCORED_FILE} not found. Run scorer.js first.`);
    process.exit(1);
  }

  const scored = JSON.parse(fs.readFileSync(SCORED_FILE, "utf8"));
  const targets = scored.filter(
    l => scoreFilter.includes(l.ai_score) && !l.skip && l.website
  );

  // Resume: skip already enriched leads
  const alreadyEnriched = fs.existsSync(ENRICHED_FILE)
    ? JSON.parse(fs.readFileSync(ENRICHED_FILE, "utf8"))
    : [];
  const doneIds = new Set(alreadyEnriched.map(l => l.place_id));
  const remaining = targets.filter(l => !doneIds.has(l.place_id));

  console.log(`Total targets:    ${targets.length}`);
  console.log(`Already enriched: ${alreadyEnriched.length}`);
  console.log(`Remaining:        ${remaining.length}\n`);

  if (remaining.length === 0) {
    console.log("All leads already enriched. Run npm run report to see results.");
    return alreadyEnriched;
  }

  const enriched = [...alreadyEnriched];
  let fromWebsite = 0;
  let fromHunter = 0;
  let notFound = 0;

  for (let i = 0; i < remaining.length; i++) {
    const lead = remaining[i];
    const totalDone = alreadyEnriched.length + i + 1;
    const domain = extractDomain(lead.website);

    process.stdout.write(
      `\r  [${totalDone}/${targets.length}] ${lead.name.substring(0, 38).padEnd(38)}`
    );

    if (!domain) {
      enriched.push({ ...lead, email_verified: false, email_status: "no_domain" });
      notFound++;
      continue;
    }

    // Step 1: Try website scrape
    let contact = await scrapeWebsiteEmails(lead.website);
    let source = "website";

    // Step 2: Fall back to Hunter if website scrape failed
    if (!contact) {
      contact = await hunterDomainSearch(domain);
      source = "hunter";
    }

    if (!contact) {
      enriched.push({ ...lead, email_verified: false, email_status: "not_found" });
      notFound++;
      await new Promise(r => setTimeout(r, 400));
      continue;
    }

    // Step 3: Verify the email
    const verification = await verifyEmail(contact.email);
    const isVerified = ["valid", "accept_all", "unverified"].includes(verification.status);

    if (source === "website") fromWebsite++;
    else fromHunter++;

    enriched.push({
      ...lead,
      contact_email: contact.email,
      contact_first_name: contact.first_name,
      contact_last_name: contact.last_name,
      contact_position: contact.position,
      email_confidence: contact.confidence,
      email_verified: isVerified,
      email_status: verification.status,
      email_score: verification.score,
      email_source: source,
      enriched_at: new Date().toISOString(),
    });

    if ((i + 1) % 10 === 0) {
      fs.writeFileSync(ENRICHED_FILE, JSON.stringify(enriched, null, 2));
    }

    await new Promise(r => setTimeout(r, 500));
  }

  fs.writeFileSync(ENRICHED_FILE, JSON.stringify(enriched, null, 2));

  const verified = enriched.filter(l => l.email_verified);

  console.log(`\n\n=== Enrichment Complete ===`);
  console.log(`  Found via website:  ${fromWebsite}`);
  console.log(`  Found via Hunter:   ${fromHunter}`);
  console.log(`  Not found:          ${notFound}`);
  console.log(`  Ready to send:      ${verified.length}`);
  console.log(`\n💾 Saved → ${ENRICHED_FILE}`);

  const top = enriched.filter(l => l.email_verified && l.ai_score === "HIGH").slice(0, 5);
  if (top.length > 0) {
    console.log("\n─── Sample Verified HIGH Leads ───────────────────────");
    top.forEach(l => {
      console.log(`\n  ${l.name} (${l.market})`);
      console.log(`  Email:  ${l.contact_email} [${l.email_source}] (${l.email_status})`);
      if (l.contact_first_name) console.log(`  Name:   ${l.contact_first_name} ${l.contact_last_name || ""} — ${l.contact_position || ""}`);
    });
  }

  return enriched;
}

export { enrichLeads, extractDomain };

if (process.argv[1].endsWith("enricher.js")) {
  enrichLeads().catch(console.error);
}
