// Standalone script to seed backend/data/seed.json into Supabase PostgreSQL
require('../config/env');
const fs = require('fs');
const path = require('path');
const { isConfigured, supabaseUrl, hasServiceRole } = require('../config/supabase');
const supabaseService = require('../services/supabaseService');

async function runSeed() {
  console.log('🌱 StockSprint Pro — Supabase Dataset Seeder');

  if (!isConfigured()) {
    console.error('❌ Supabase is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY (or SUPABASE_SERVICE_ROLE_KEY) in .env.');
    process.exit(1);
  }

  console.log(`🔗 Target URL: ${supabaseUrl}`);
  console.log(`🔑 Auth mode: ${hasServiceRole ? 'SERVICE_ROLE (full access)' : 'ANON / PUBLISHABLE KEY'}`);

  const useDb = process.argv.includes('--from-db');
  const sourcePath = path.resolve(__dirname, useDb ? '../data/db.json' : '../data/seed.json');
  const data = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));

  console.log(`📦 Reading dataset from: ${path.relative(process.cwd(), sourcePath)}`);

  const summary = await supabaseService.syncAll(data);
  let failures = 0;

  for (const [collection, res] of Object.entries(summary)) {
    if (res.error) {
      failures++;
      console.error(`  ❌ ${collection}: ${res.error}`);
    } else {
      console.log(`  ✅ ${collection}: upserted ${res.count} row(s)`);
    }
  }

  if (failures > 0) {
    console.error('\n⚠️ Some tables failed to seed.');
    console.error('Make sure you ran supabase_schema.sql in your Supabase SQL Editor first.');
    if (!hasServiceRole) {
      console.error('If Row Level Security (RLS) is enabled on your tables, add SUPABASE_SERVICE_ROLE_KEY to .env.');
    }
    process.exit(1);
  }

  const status = await supabaseService.getStatus();
  console.log('\n🎉 Seed completed!', JSON.stringify(status, null, 2));
}

runSeed().catch((err) => {
  console.error('Fatal seed error:', err);
  process.exit(1);
});
