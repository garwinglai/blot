#!/usr/bin/env node
/**
 * Playbook freshness review — lists all playbooks by review status.
 * Run: node scripts/playbook-review.js
 *
 * Reads PLAYBOOK_META from each file via regex (no import needed).
 */

const fs = require("fs");
const path = require("path");

const PLAYBOOKS_DIR = path.join(__dirname, "..", "playbooks");

function extractMeta(source) {
  // Match lastReviewed and nextReviewDue from PLAYBOOK_META
  const lastMatch = source.match(/lastReviewed:\s*["']([^"']+)["']/);
  const nextMatch = source.match(/nextReviewDue:\s*["']([^"']+)["']/);
  const verifyMatch = source.match(/valuesToVerify:\s*\[([^\]]*)\]/);

  if (!lastMatch || !nextMatch) return null;

  const valuesToVerify = verifyMatch
    ? verifyMatch[1].match(/["']([^"']+)["']/g)?.map((s) => s.replace(/["']/g, "")) || []
    : [];

  return {
    lastReviewed: lastMatch[1],
    nextReviewDue: nextMatch[1],
    valuesToVerify,
  };
}

function main() {
  const files = fs.readdirSync(PLAYBOOKS_DIR).filter((f) => f.endsWith(".js")).sort();
  const now = new Date();
  const overdue = [];
  const upcoming = [];
  const noMeta = [];

  for (const file of files) {
    const source = fs.readFileSync(path.join(PLAYBOOKS_DIR, file), "utf-8");
    const meta = extractMeta(source);

    if (!meta) {
      noMeta.push(file);
      continue;
    }

    const due = new Date(meta.nextReviewDue);
    const daysUntilDue = Math.ceil((due - now) / (1000 * 60 * 60 * 24));
    const entry = { file, ...meta, daysUntilDue };

    if (daysUntilDue <= 0) overdue.push(entry);
    else upcoming.push(entry);
  }

  console.log(`\n  Playbook Freshness Review — ${now.toISOString().slice(0, 10)}\n`);
  console.log(`  ${files.length} playbooks total\n`);

  if (overdue.length) {
    console.log("  OVERDUE");
    console.log("  " + "─".repeat(60));
    for (const e of overdue) {
      console.log(`  ${e.file}`);
      console.log(`    Last reviewed: ${e.lastReviewed}  |  Overdue by ${Math.abs(e.daysUntilDue)} days`);
      if (e.valuesToVerify.length) console.log(`    Verify: ${e.valuesToVerify.join(", ")}`);
    }
    console.log();
  }

  if (upcoming.length) {
    console.log("  UPCOMING");
    console.log("  " + "─".repeat(60));
    for (const e of upcoming) {
      const urgency = e.daysUntilDue <= 14 ? " (soon)" : "";
      console.log(`  ${e.file}${urgency}`);
      console.log(`    Last reviewed: ${e.lastReviewed}  |  Due in ${e.daysUntilDue} days (${e.nextReviewDue})`);
      if (e.valuesToVerify.length) console.log(`    Verify: ${e.valuesToVerify.join(", ")}`);
    }
    console.log();
  }

  if (noMeta.length) {
    console.log("  NO METADATA");
    console.log("  " + "─".repeat(60));
    for (const f of noMeta) console.log(`  ${f}`);
    console.log();
  }

  if (overdue.length) {
    console.log(`  ${overdue.length} playbook(s) overdue for review.\n`);
    process.exit(1);
  } else {
    console.log("  All playbooks up to date.\n");
  }
}

main();
