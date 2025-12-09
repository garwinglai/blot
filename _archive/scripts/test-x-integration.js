/**
 * Test Script for X Integration Setup
 * Run: node test-x-integration.js
 */

console.log('🧪 Testing X Integration Setup...\n');

// Check environment variables
const checks = {
  'X_CLIENT_ID': process.env.X_CLIENT_ID,
  'X_CLIENT_SECRET': process.env.X_CLIENT_SECRET,
  'NEXT_PUBLIC_APP_URL': process.env.NEXT_PUBLIC_APP_URL,
  'NEXT_PUBLIC_SUPABASE_URL': process.env.NEXT_PUBLIC_SUPABASE_URL,
  'NEXT_PUBLIC_SUPABASE_ANON_KEY': process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
};

let allGood = true;

console.log('Environment Variables Check:\n');
Object.entries(checks).forEach(([key, value]) => {
  if (value) {
    console.log(`✅ ${key}: ${key.includes('SECRET') ? '***' + value.slice(-4) : value.slice(0, 20) + '...'}`);
  } else {
    console.log(`❌ ${key}: NOT SET`);
    allGood = false;
  }
});

console.log('\n' + '='.repeat(60) + '\n');

if (allGood) {
  console.log('✅ All required environment variables are set!');
  console.log('\n📋 Next steps:');
  console.log('1. Run database migration:');
  console.log('   npx supabase db push');
  console.log('   OR run the SQL manually in Supabase SQL Editor');
  console.log('\n2. Update X Developer Portal with callback URL:');
  console.log(`   ${process.env.NEXT_PUBLIC_APP_URL}/api/integrations/x/callback`);
  console.log('\n3. Start dev server and test:');
  console.log('   npm run dev');
  console.log('   Go to http://localhost:3000/integrations');
  console.log('   Click "Connect X"');
} else {
  console.log('❌ Some environment variables are missing!');
  console.log('\n📝 Add them to .env.local:');
  console.log('X_CLIENT_ID=your_x_client_id');
  console.log('X_CLIENT_SECRET=your_x_client_secret');
  console.log('NEXT_PUBLIC_APP_URL=http://localhost:3000');
}

console.log('\n' + '='.repeat(60) + '\n');

// Check if migration file exists
const fs = require('fs');
const path = require('path');
const migrationPath = path.join(__dirname, 'supabase', 'migrations', '20251012_create_integrations_tables.sql');

if (fs.existsSync(migrationPath)) {
  console.log('✅ Database migration file found');
  console.log('   Location: supabase/migrations/20251012_create_integrations_tables.sql');
} else {
  console.log('❌ Migration file not found!');
}

console.log('\n📖 See X_INTEGRATION_SETUP.md for full setup guide');
console.log('\n');

