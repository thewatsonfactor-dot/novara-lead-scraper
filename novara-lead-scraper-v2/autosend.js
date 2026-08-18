/**
 * Novara Build Group — Auto Send
 * Fires emails automatically with 1-3 minute delays
 * Daily limit: 40 emails
 * Run: node autosend.js
 * Stop anytime with Control+C — progress is saved
 */

import nodemailer from "nodemailer";
import Anthropic from "@anthropic-ai/sdk";
import fs from "fs";
import dotenv from "dotenv";
dotenv.config();

const OUTREACH_FILE = "./data/outreach_queue.json";
const SENT_LOG_FILE = "./data/sent_log.json";
const SEND_LIMIT_FILE = "./data/send_limit.json";
const DAILY_LIMIT = 40;
const MIN_DELAY_MS = 60 * 1000;   // 1 minute
const MAX_DELAY_MS = 180 * 1000;  // 3 minutes

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const transporter = nodemailer.createTransport({
  host: "mail.privateemail.com",
  port: 465,
  secure: true,
  auth: {
    user: process.env.GMAIL_ADDRESS,
    pass: process.env.GMAIL_APP_PASSWORD,
  },
});

// ─── Daily limit ──────────────────────────────────────────────────────────────
function getTodayCount() {
  const today = new Date().toISOString().split("T")[0];
  if (!fs.existsSync(SEND_LIMIT_FILE)) return { date: today, count: 0 };
  const data = JSON.parse(fs.readFileSync(SEND_LIMIT_FILE, "utf8"));
  if (data.date !== today) return { date: today, count: 0 };
  return data;
}

function incrementCount() {
  const data = getTodayCount();
  data.count++;
  fs.writeFileSync(SEND_LIMIT_FILE, JSON.stringify(data, null, 2));
  return data.count;
}

// ─── Random delay ─────────────────────────────────────────────────────────────
function randomDelay() {
  return Math.floor(Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS + 1)) + MIN_DELAY_MS;
}

function formatMs(ms) {
  const secs = Math.round(ms / 1000);
  return secs >= 60 ? `${Math.floor(secs/60)}m ${secs%60}s` : `${secs}s`;
}

// ─── Vary email slightly via Claude ──────────────────────────────────────────
async function varyEmail(subject, body) {
  try {
    const message = await anthropic.messages.create({
      model: "claude-sonnet-4-20250514",
      max_tokens: 600,
      messages: [{
        role: "user",
        content: `Slightly rewrite this cold email to avoid spam filters. Keep all key facts (HomeRepair Protect, homerepair.tech, 60% less coordination time, 40% fewer emergency costs, Daniel Watson, (210) 810-7476, daniel@homerepair.tech) AND keep the same hook/angle. Change some wording and sentence structure but keep it short, direct, and professional. Do NOT make it longer. Do NOT change the sign-off details.

Subject: ${subject}
Body: ${body}

Return ONLY valid JSON: {"subject": "...", "body": "... with \\n for line breaks"}`
      }]
    });
    const clean = message.content[0].text.trim().replace(/```json|```/g, "").trim();
    return JSON.parse(clean);
  } catch {
    return { subject, body };
  }
}

// ─── Send one email ───────────────────────────────────────────────────────────
async function sendOne(lead) {
  const body = lead.email_body.replace(/\\n/g, "\n");
  const varied = await varyEmail(lead.email_subject, body);

  await transporter.sendMail({
    from: `Daniel Watson | Novara Build Group <${process.env.GMAIL_ADDRESS}>`,
    to: lead.contact_email,
    subject: varied.subject,
    text: varied.body,
  });

  return varied;
}

function loadQueue() {
  if (!fs.existsSync(OUTREACH_FILE)) return [];
  return JSON.parse(fs.readFileSync(OUTREACH_FILE, "utf8"));
}

function saveQueue(queue) {
  fs.writeFileSync(OUTREACH_FILE, JSON.stringify(queue, null, 2));
}

function logSent(lead, varied) {
  const log = fs.existsSync(SENT_LOG_FILE)
    ? JSON.parse(fs.readFileSync(SENT_LOG_FILE, "utf8"))
    : [];
  log.push({
    ...lead,
    sent_subject: varied.subject,
    sent_body: varied.body,
    variant_used: lead.email_variant || "unknown",
    variant_label: lead.email_variant_label || "unknown",
    sent_at: new Date().toISOString()
  });
  fs.writeFileSync(SENT_LOG_FILE, JSON.stringify(log, null, 2));
}

// ─── Countdown display ────────────────────────────────────────────────────────
async function countdown(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const remaining = Math.ceil((end - Date.now()) / 1000);
    process.stdout.write(`\r  Next email in: ${remaining}s...   `);
    await new Promise(r => setTimeout(r, 1000));
  }
  process.stdout.write("\r                              \r");
}

// ─── Main auto-send loop ──────────────────────────────────────────────────────
async function autoSend() {
  console.log("=== Novara Auto-Send ===");
  console.log(`Daily limit: ${DAILY_LIMIT} emails`);
  console.log(`Delay: 1–3 minutes between sends`);
  console.log(`Variation: ON`);
  console.log(`Press Control+C anytime to stop — progress is saved\n`);

  const queue = loadQueue();
  const pending = queue.filter(l => l.outreach_status === "ready" && l.contact_email);

  const todayData = getTodayCount();
  const remaining = DAILY_LIMIT - todayData.count;

  console.log(`Pending emails:    ${pending.length}`);
  console.log(`Sent today:        ${todayData.count}`);
  console.log(`Remaining today:   ${remaining}`);

  if (remaining <= 0) {
    console.log("\nDaily limit reached. Come back tomorrow.");
    return;
  }

  if (pending.length === 0) {
    console.log("\nNo pending emails. Run npm run email-only to generate more.");
    return;
  }

  const toSend = pending.slice(0, remaining);
  console.log(`\nSending ${toSend.length} emails today...\n`);
  console.log("─".repeat(60));

  let successCount = 0;
  let failCount = 0;

  for (let i = 0; i < toSend.length; i++) {
    const lead = toSend[i];
    const num = i + 1;

    console.log(`\n[${num}/${toSend.length}] ${lead.name} (${lead.market}) — Variant ${lead.email_variant || "?"} (${lead.email_variant_label || "unknown"})`);
    console.log(`  To:      ${lead.contact_email}`);
    console.log(`  Score:   ${lead.ai_score}`);
    process.stdout.write(`  Status:  Varying email...`);

    try {
      const varied = await sendOne(lead);

      // Mark as sent
      const idx = queue.findIndex(l => l.place_id === lead.place_id);
      if (idx !== -1) {
        queue[idx].outreach_status = "sent";
        queue[idx].sent_at = new Date().toISOString();
      }
      saveQueue(queue);
      logSent(lead, varied);
      incrementCount();
      successCount++;

      console.log(`\r  Status:  ✅ Sent — "${varied.subject}"`);

      // Delay before next email (skip delay after last one)
      if (i < toSend.length - 1) {
        const delay = randomDelay();
        console.log(`  Delay:   ${formatMs(delay)}`);
        await countdown(delay);
      }

    } catch (err) {
      failCount++;
      console.log(`\r  Status:  ❌ Failed — ${err.message}`);

      // Mark as error
      const idx = queue.findIndex(l => l.place_id === lead.place_id);
      if (idx !== -1) queue[idx].outreach_status = "error";
      saveQueue(queue);
    }
  }

  console.log("\n" + "─".repeat(60));
  console.log(`\n=== Auto-Send Complete ===`);
  console.log(`  Sent:    ${successCount}`);
  console.log(`  Failed:  ${failCount}`);
  console.log(`  Total sent today: ${getTodayCount().count}/${DAILY_LIMIT}`);
  console.log(`\nCome back tomorrow to send the next batch.`);
}

autoSend().catch(console.error);
