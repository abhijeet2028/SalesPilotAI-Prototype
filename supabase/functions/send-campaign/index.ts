// @ts-nocheck
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { SmtpClient } from "https://deno.land/x/smtp@v0.7.0/mod.ts"; // Import SmtpClient
import { decode } from "https://deno.land/x/djwt@v3.0.2/mod.ts"; // Import decode for JWT

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { campaignId } = await req.json();
    if (!campaignId) {
      return new Response(JSON.stringify({ error: 'campaignId is required' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const url = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    if (!url || !anonKey) {
      throw new Error('SUPABASE_URL or SUPABASE_ANON_KEY missing');
    }

    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Authorization header is required' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const client = (path: string, init?: RequestInit) => fetch(`${url}/rest/v1/${path}`, {
      ...init,
      headers: {
        apiKey: anonKey, // Keep anonKey for project identification
        Authorization: authHeader, // Use the user's JWT here
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      }
    });

    // Load campaign
    const campRes = await client(`campaigns?select=*&id=eq.${campaignId}`);
    const campaign = (await campRes.json())[0];
    if (!campaign) {
      console.error('Campaign not found for ID:', campaignId);
      throw new Error('Campaign not found');
    }
    console.log('Loaded campaign:', campaign);

    // Load sender for rate limits and SMTP credentials
    const senderRes = await client(`senders?select=per_minute_limit,id,smtp_host,smtp_port,smtp_password,email&id=eq.${campaign.sender_id}`);
    const sender = (await senderRes.json())[0];
    if (!sender) {
      console.error('Sender not found for ID:', campaign.sender_id);
      throw new Error('Sender not found');
    }
    console.log('Loaded sender:', sender);

    if (!sender.smtp_host || !sender.smtp_port || !sender.smtp_password || !sender.email) {
      console.error('Sender SMTP credentials or email missing:', sender);
      throw new Error('Sender SMTP credentials or email missing');
    }

    const perMinute: number = Math.max(1, sender?.per_minute_limit || 2);

    // Load contacts
    const contactsRes = await client(`contacts?select=id,email,first_name,last_name,company,role&campaign_id=eq.${campaignId}`);
    const contacts = await contactsRes.json();
    const total: number = contacts?.length || 0;
    let sentCount = 0;
    console.log('Loaded contacts:', contacts.length, 'total:', total);

    if (total === 0) {
      console.log('No contacts to send for campaign:', campaignId);
      return new Response(JSON.stringify({ message: 'No contacts to send' }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Mark campaign sending
    const patchRes = await client('campaigns?id=eq.' + campaignId, { method: 'PATCH', body: JSON.stringify({ status: 'sending' }) });
    console.log('Campaign status updated to sending:', patchRes.ok);
    if (!patchRes.ok) {
      const errorText = await patchRes.text();
      console.error('Failed to update campaign status to sending:', errorText);
      throw new Error('Failed to update campaign status to sending: ' + errorText);
    }

    console.log('Entering message sending loop...');

    // Helper token replacement
    const applyTokens = (template: string, contact: any) => {
      if (!template) return template;
      const tokenMap: Record<string, string> = {
        '{{first_name}}': contact.first_name || '',
        '{{last_name}}': contact.last_name || '',
        '{{company}}': contact.company || '',
        '{{role}}': contact.role || '',
        '{Name}': contact.first_name || '',
        '{Company}': contact.company || '',
        '{Designation}': contact.role || '',
      };
      let result = template;
      for (const [token, value] of Object.entries(tokenMap)) {
        result = result.split(token).join(value);
      }
      return result;
    };

    // Avoid duplicates: fetch existing message contact_ids
    const existingRes = await client(`messages?select=contact_id&campaign_id=eq.${campaignId}`);
    const existing = await existingRes.json();
    const existingSet = new Set(existing.map((m: any) => m.contact_id));

    // Batch per minute
    let index = 0;
    const batchSize = perMinute;
    while (index < total) {
      console.log(`Loop iteration: ${index}`);
      const end = Math.min(index + batchSize, total);
      const batch = contacts.slice(index, end);
      for (const contact of batch) {
        console.log(`Processing contact: ${contact.id} - ${contact.email}`);
        if (existingSet.has(contact.id)) {
          console.log(`Skipping duplicate contact: ${contact.id}`);
          continue;
        }

        const subj = applyTokens(campaign.subject, contact);
        const bodyText = applyTokens(campaign.body_text, contact);
        const bodyHtml = campaign.body_html || `<p>${bodyText.replace(/\n/g, '</p><p>')}</p>`;

        const smtpClient = new SmtpClient();
        try {
          console.log('Sender details:', {
            host: sender.smtp_host,
            port: sender.smtp_port,
            username: sender.email,
          });

          // Decode the JWT to get the actual SMTP password
          const [header, payload, signature] = decode(sender.smtp_password);
          const actualSmtpPassword = (payload as { v: string }).v; // Assuming 'v' holds the password

          if (!actualSmtpPassword) {
            throw new Error('Could not extract actual SMTP password from JWT.');
          }
          console.log('Successfully decoded SMTP password.');

          await smtpClient.connectTLS({
            hostname: sender.smtp_host,
            port: sender.smtp_port,
            username: sender.email, // Use sender's email as username
            password: actualSmtpPassword,
          });
          console.log('Successfully connected to SMTP server.');

          await smtpClient.send({
            from: sender.email,
            to: contact.email,
            subject: subj,
            content: bodyText,
            html: bodyHtml,
          });
          console.log(`Email sent to ${contact.email}`);
          sentCount++;

          // Insert message as sent into DB
          await client('messages', { method: 'POST', body: JSON.stringify({
            campaign_id: campaignId,
            contact_id: contact.id,
            sender_id: campaign.sender_id,
            subject: subj,
            body_text: bodyText,
            body_html: bodyHtml,
            status: 'sent',
            sent_at: new Date().toISOString(),
          }) });
          console.log(`Message record for contact ${contact.id} inserted as sent.`);

        } catch (smtpError) {
          console.error(`Failed to send email to ${contact.email}:`, smtpError);
          // Insert message as failed into DB
          await client('messages', { method: 'POST', body: JSON.stringify({
            campaign_id: campaignId,
            contact_id: contact.id,
            sender_id: campaign.sender_id,
            subject: subj,
            body_text: bodyText,
            body_html: bodyHtml,
            status: 'failed',
            error_message: smtpError instanceof Error ? smtpError.message : 'SMTP unknown error'
          }) });
          console.log(`Message record for contact ${contact.id} inserted as failed.`);
        } finally {
          try {
            await smtpClient.close();
            console.log('SMTP client closed.');
          } catch (closeError) {
            console.error('Error closing SMTP client:', closeError);
          }
        }
      }
      index = end;
      // Sleep 60s to respect per-minute; use smaller for demo if DEMO_FAST is set
      const fast = Deno.env.get('DEMO_FAST') === '1';
      await sleep(fast ? 1000 : 60000);
    }

    const completedAt = new Date();
    const completionPayload: Record<string, unknown> = {
      status: 'completed',
      completed_at: completedAt.toISOString(),
    };

    if (campaign.follow_up_delay_minutes && !campaign.follow_up_at) {
      const scheduledAt = new Date(completedAt.getTime() + campaign.follow_up_delay_minutes * 60000);
      completionPayload.follow_up_at = scheduledAt.toISOString();
    }

    const completeRes = await client('campaigns?id=eq.' + campaignId, { method: 'PATCH', body: JSON.stringify(completionPayload) });
    console.log('Campaign status updated to completed:', completeRes.ok);
    if (!completeRes.ok) {
      const errorText = await completeRes.text();
      console.error('Failed to update campaign status to completed:', errorText);
      // Don't throw here, as the campaign might have sent messages even if final status update fails.
    }

    return new Response(JSON.stringify({ message: 'Campaign completed', total, sent: sentCount }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (error) {
    console.error('send-campaign error:', error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : 'Unknown error' }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  }
});
