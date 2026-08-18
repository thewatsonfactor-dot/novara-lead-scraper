#!/usr/bin/env node
/**
 * A/B TEST BATCH — Divide prospects into 4 groups, test new hooks
 * Usage: node ab-test-batch.js [count] [startIndex]
 */

import fs from 'fs';
import { generateEmail, getHookIds } from './hooks-v2.js';

const SENT_LOG = './data/sent_log.json';
const ENRICHED = './data/enriched_leads.json';
const TEST_OUTPUT = './data/ab_test_batch.json';

async function main() {
  const count = parseInt(process.argv[2]) || 20; // default 20 prospects
  const startIdx = parseInt(process.argv[3]) || 0;

  console.log(`\n📊 A/B TEST BATCH SETUP`);
  console.log(`${'='.repeat(60)}`);

  // Load leads
  const enriched = JSON.parse(fs.readFileSync(ENRICHED, 'utf8'));
  const sent = JSON.parse(fs.readFileSync(SENT_LOG, 'utf8'));

  // Find leads that haven't been sent to yet
  const sentNames = new Set(sent.map(s => s.name));
  const unsent = enriched.filter(
    (lead) => !sentNames.has(lead.name) && lead.skip !== true
  );

  console.log(`\nAvailable unsent prospects: ${unsent.length}`);
  console.log(`Requesting: ${count} prospects`);

  if (unsent.length < count) {
    console.warn(`⚠️  Only ${unsent.length} unsent leads available. Using those.`);
  }

  const selected = unsent.slice(startIdx, startIdx + count);
  console.log(`Selected: ${selected.length}\n`);

  // Divide into 4 groups (or fewer if not enough leads)
  const hookIds = getHookIds();
  const groupSize = Math.ceil(selected.length / hookIds.length);

  const batch = {
    testId: `ab-test-${Date.now()}`,
    createdAt: new Date().toISOString(),
    totalProspects: selected.length,
    hooks: hookIds,
    groups: {},
  };

  hookIds.forEach((hookId, idx) => {
    const groupStart = idx * groupSize;
    const groupEnd = Math.min(groupStart + groupSize, selected.length);
    const groupLeads = selected.slice(groupStart, groupEnd);

    batch.groups[hookId] = {
      hookName: hookId.replace(/_/g, ' ').toUpperCase(),
      count: groupLeads.length,
      leads: groupLeads.map((lead) => {
        const email = generateEmail(lead, hookId);
        return {
          place_id: lead.place_id,
          name: lead.name,
          email_address: lead.email_address,
          phone: lead.phone,
          market: lead.market,
          ...email,
        };
      }),
    };

    console.log(
      `✉️  Group: ${batch.groups[hookId].hookName.padEnd(20)} | ${groupLeads.length} prospects`
    );
  });

  // Save batch
  fs.writeFileSync(TEST_OUTPUT, JSON.stringify(batch, null, 2));
  console.log(`\n✅ Batch saved to ${TEST_OUTPUT}`);

  // Summary
  console.log(`\n${'='.repeat(60)}`);
  console.log(`Ready to send: ${selected.length} emails across 4 hooks`);
  console.log(`Test ID: ${batch.testId}`);
  console.log(`${'='.repeat(60)}\n`);

  // Preview first email from each group
  console.log('PREVIEW — First email from each hook:\n');
  Object.entries(batch.groups).forEach(([hookId, group]) => {
    if (group.leads.length > 0) {
      const first = group.leads[0];
      console.log(`\n🔹 ${group.hookName}\n`);
      console.log(`To: ${first.name}`);
      console.log(`Subject: ${first.subject}`);
      console.log(`Body:\n${first.body.substring(0, 200)}...\n`);
    }
  });
}

main().catch(console.error);
