// Supabase Client Configuration for StockSprint Pro
require('./env');
const { createClient } = require('@supabase/supabase-js');

const rawUrl = (process.env.SUPABASE_URL || '').trim();
const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();

const isPlaceholder = (val) =>
  !val ||
  val.includes('your-project-id') ||
  val.includes('your-supabase-');

const supabaseUrl = isPlaceholder(rawUrl) ? '' : rawUrl;
const supabaseKey = !isPlaceholder(serviceKey)
  ? serviceKey
  : (!isPlaceholder(anonKey) ? anonKey : '');

let supabase = null;

if (supabaseUrl && supabaseKey) {
  try {
    supabase = createClient(supabaseUrl, supabaseKey, {
      auth: { persistSession: false },
    });
    console.log('✅ Supabase Client initialized successfully.');
  } catch (err) {
    console.warn('⚠️ Failed to initialize Supabase client:', err.message);
  }
} else {
  console.log('ℹ️ Supabase credentials not provided in .env (Running in Local Mode with Supabase Cloud Sync capability).');
}

module.exports = {
  supabase,
  supabaseUrl,
  hasServiceRole: !isPlaceholder(serviceKey),
  isConfigured: () => !!supabase,
};
