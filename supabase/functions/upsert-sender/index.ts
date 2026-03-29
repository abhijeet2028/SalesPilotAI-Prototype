import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import * as djb from "https://deno.land/x/djwt@v2.8/mod.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.58.0"; // Import createClient

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function getKey(): CryptoKey {
  const secret = Deno.env.get('SENDER_SECRET');
  if (!secret) throw new Error('SENDER_SECRET missing');
  const bytes = new TextEncoder().encode(secret);
  return crypto.subtle.importKey('raw', bytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function encrypt(text: string): Promise<string> {
  const key = await getKey();
  const payload = { v: text };
  // Use JWT as simple tamper-evident envelope; not real encryption but concealment
  return await djb.create({ alg: 'HS256', typ: 'JWT' }, payload, key);
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    if (!url || !anonKey) throw new Error('Missing Supabase env');

    const authHeader = req.headers.get('Authorization') || `Bearer ${anonKey}`; // Use user's JWT or anon key as fallback
    console.log('Auth Header received by Edge Function:', authHeader);

    const body = await req.json();
    const { user_id, email, display_name, smtp_host, smtp_port, smtp_password, daily_quota, per_minute_limit } = body;
    console.log('User ID from request body:', user_id);

    if (!user_id || !email || !smtp_password) {
      return new Response(JSON.stringify({ error: 'user_id, email, smtp_password required' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // To get auth.uid() within the Edge Function, we need to initialize a Supabase client
    // within the function using the received JWT.
    const supabaseClient = createClient(url, anonKey, {
      global: {
        headers: { Authorization: authHeader },
      },
    });
    const { data: { user: edgeFunctionUser } } = await supabaseClient.auth.getUser();
    console.log('Auth.uid() within Edge Function:', edgeFunctionUser?.id);

    const encPass = await encrypt(smtp_password);
    const res = await fetch(`${url}/rest/v1/senders`, {
      method: 'POST',
      headers: { apiKey: anonKey, Authorization: authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ user_id, email, display_name, smtp_host, smtp_port, smtp_password: encPass, daily_quota, per_minute_limit })
    });
    if (!res.ok) {
      const t = await res.text();
      throw new Error(`Failed to upsert sender: ${t}`);
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (error) {
    console.error('upsert-sender error:', error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
