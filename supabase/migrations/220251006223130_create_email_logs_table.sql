-- Create email_logs table
CREATE TABLE email_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id TEXT NOT NULL,
  to_email TEXT NOT NULL,
  subject TEXT,
  sent_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Optional: Add RLS policy for email_logs if needed
-- For local development, you might not need strict RLS, but it's good practice.
-- ALTER TABLE email_logs ENABLE ROW LEVEL SECURITY;

-- CREATE POLICY "Users can view their own email logs" ON email_logs
--   FOR SELECT USING (auth.uid()::text = user_id);

-- CREATE POLICY "Users can insert their own email logs" ON email_logs
--   FOR INSERT WITH CHECK (auth.uid()::text = user_id);
