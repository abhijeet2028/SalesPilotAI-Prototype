-- Enable pg_cron extension
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Grant usage of cron to the postgres user
GRANT USAGE ON SCHEMA cron TO postgres;

-- Grant all on the cron.job table to the postgres user
GRANT ALL ON cron.job TO postgres;

-- Schedule the send-follow-ups function to run every 5 minutes
SELECT cron.schedule(
    'send-follow-ups',
    '*/5 * * * *', -- every 5 minutes
    $$
    SELECT net.http_post(
        url:='https://rxhrjffhsjcjwyjjcgwe.supabase.co/functions/v1/send-follow-ups',
        headers:='{"Authorization": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJ4aHJqZmZoc2pjand5ampjZ3dlIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc1OTQ4MzkwOSwiZXhwIjoyMDc1MDU5OTA5fQ.t2B-TG_e0C1jfN1v5cKoCH-wu_4LLQ_PoomlAEFgV-Y"}'
    )
    $$
);
