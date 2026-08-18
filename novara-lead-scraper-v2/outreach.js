/**
 * HomeRepair Protect — Outreach Generator (A/B/C/D Test Mode)
 * 4 email variants randomly assigned, each with a different hook
 * Tracks which variant was used per lead for performance analysis
 */

import Anthropic from "@anthropic-ai/sdk";
import fs from "fs";
import dotenv from "dotenv";
dotenv.config();

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const SCORED_FILE = "./data/enriched_leads.json";
const OUTREACH_FILE = "./data/outreach_queue.json";

const HOOKS = {
  A: {
    label: "Home Health Score",
    direction: "Lead with a soft, data-driven hook: offer a free Home Health Score assessment on one of their properties. Frame it as an objective condition rating — like a credit score for the home. Low friction, curiosity-driven."
  },
  B: {
    label: "ROI Numbers",
    direction: "Lead with hard ROI numbers: 60% less coordination time, 40% fewer emergency repair costs. Direct and numbers-first. Show you understand the cost of reactive maintenance."
  },
  C: {
    label: "Platform Demo",
    direction: "Lead with the platform demo: 'Watch a 10-minute walkthrough of how it works.' Low-commitment, shows the product. Good for visual/analytical buyers."
  },
  D: {
    label: "Pain Point",
    direction: "Lead with the raw pain: 15 to 25 hours a week lost coordinating repairs, chasing vendors, updating owners. Name the problem specifically. Make them nod."
  }
};

const variantKeys = Object.keys(HOOKS);
function pickVariant() { return variantKeys[Math.floor(Math.random() * variantKeys.length)]; }

function buildEmailPrompt(lead, variant) {
  const hook = HOOKS[variant];
  return `You are writing a cold outreach email on behalf of Daniel Watson, founder of HomeRepair Protect (a product by Novara Build Group LLC).

About HomeRepair Protect:
- AI-powered property maintenance platform at homerepair.tech
- Subscription SaaS - not one-time service
- Combines Carfax-for-your-house + predictive maintenance AI + work order dispatch in one dashboard
- Four role-based dashboards: Owner, Property Manager, Tenant, Technician - all on one login
- AI Home Health Score rates every property's condition in real time
- Predictive engine tells PMs what will break next quarter so they can budget instead of getting blindsided
- Work orders submitted by tenants in 30 seconds with photos, auto-dispatched to vendors
- Cuts PM coordination time by 60%, reduces emergency repair costs by 40%
- Built for Central Texas - Austin, San Antonio, surrounding markets
- Website: homerepair.tech (PM landing: homerepair.tech/pm)
- Contact: Daniel Watson - daniel@homerepair.tech - (210) 810-7476

Lead info:
Company: ${lead.name}
Location: ${lead.market}, TX
Property types: ${lead.property_types?.join(", ") || "unknown"}
Portfolio size: ${lead.estimated_portfolio || "unknown"}
Contact name: ${lead.contact_first_name || "unknown"} ${lead.contact_last_name || ""}
Contact title: ${lead.contact_position || "Property Manager"}

HOOK FOR THIS EMAIL (Variant ${variant} - ${hook.label}):
${hook.direction}

Write the cold email following these rules exactly:

1. NO generic greeting - if contact first name exists (${lead.contact_first_name || "none"}), start with the first name on its own line followed by a comma; otherwise open straight into the sentence
2. First sentence: direct, specific to the hook assigned
3. Keep it to 3 short paragraphs max - no fluff
4. Mention HomeRepair Protect by name in the body
5. Closing: ONE low-friction CTA - reply to get a link to homerepair.tech/pm, request a 10-min demo, or try the free Home Health Score at homerepair.tech/checkyourhomescore. Do NOT say "book a call" or "schedule a meeting"
6. Sign-off exactly:
Daniel Watson
HomeRepair Protect by Novara Build Group
(210) 810-7476
daniel@homerepair.tech
homerepair.tech

7. Tone: confident, direct, Texas professional - operator not salesperson
8. NEVER use: streamline, leverage, solutions, touch base, hope this finds you well, I wanted to reach out, circle back, synergy
9. Use: work order not ticket, property not asset, tenant not occupant

Return ONLY valid JSON. No markdown.
{"subject": "subject line", "body": "email body with \\n for line breaks", "personalization_note": "1 sentence"}`;
}

async function generateEmail(lead) {
  const variant = pickVariant();
  try {
    const message = await client.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 800,
      messages: [{ role: "user", content: buildEmailPrompt(lead, variant) }],
    });
    const clean = message.content[0].text.trim().replace(/```json|```/g, "").trim();
    const parsed = JSON.parse(clean);
    return {
      ...lead,
      email_subject: parsed.subject,
      email_body: parsed.body,
      email_variant: variant,
      email_variant_label: HOOKS[variant].label,
      personalization_note: parsed.personalization_note,
      email_generated_at: new Date().toISOString(),
      outreach_status: "ready",
    };
  } catch (err) {
    console.error(`\n  Email gen failed for ${lead.name}: ${err.message}`);
    return { ...lead, outreach_status: "error", email_error: err.message, email_variant: variant };
  }
}

async function generateOutreach(scoreFilter = ["HIGH", "MEDIUM"]) {
  console.log("=== HomeRepair Protect Outreach (A/B/C/D Test) ===");
  for (const key of variantKeys) console.log(`  ${key}: ${HOOKS[key].label}`);
  console.log("");

  if (!fs.existsSync(SCORED_FILE)) {
    console.error(`ERROR: ${SCORED_FILE} not found.`);
    process.exit(1);
  }

  const scored = JSON.parse(fs.readFileSync(SCORED_FILE, "utf8"));
  const targets = scored.filter(
    l => scoreFilter.includes(l.ai_score) && !l.skip && l.email_verified && l.contact_email
  );

  console.log(`Generating ${targets.length} emails...\n`);

  const queue = [];
  const counts = { A: 0, B: 0, C: 0, D: 0 };

  for (let i = 0; i < targets.length; i++) {
    const lead = targets[i];
    process.stdout.write(`\r  [${i + 1}/${targets.length}] ${lead.name.substring(0, 45).padEnd(45)}`);
    const result = await generateEmail(lead);
    if (result.email_variant) counts[result.email_variant]++;
    queue.push(result);
    if ((i + 1) % 5 === 0) fs.writeFileSync(OUTREACH_FILE, JSON.stringify(queue, null, 2));
    await new Promise(r => setTimeout(r, 400));
  }

  fs.writeFileSync(OUTREACH_FILE, JSON.stringify(queue, null, 2));
  console.log(`\n\n${queue.length} emails ready → ${OUTREACH_FILE}`);
  console.log("\nVariant distribution:");
  for (const key of variantKeys) console.log(`  ${key} (${HOOKS[key].label}): ${counts[key]}`);

  console.log("\n── Samples ──");
  for (const key of variantKeys) {
    const s = queue.find(q => q.email_variant === key && q.outreach_status === "ready");
    if (s) {
      console.log(`\n[${key} - ${HOOKS[key].label}]`);
      console.log(`Subject: ${s.email_subject}`);
      console.log(s.email_body.replace(/\\n/g, "\n"));
      console.log("─".repeat(50));
    }
  }

  return queue;
}

export { generateOutreach };
if (process.argv[1].endsWith("outreach.js")) generateOutreach().catch(console.error);
