ALTER TABLE public.campaigns
ADD COLUMN IF NOT EXISTS follow_up_delay_minutes integer,
ADD COLUMN IF NOT EXISTS completed_at timestamptz;

COMMENT ON COLUMN public.campaigns.follow_up_delay_minutes IS 'Delay (in minutes) before follow-up emails are sent once a campaign completes.';
COMMENT ON COLUMN public.campaigns.completed_at IS 'Timestamp recorded when the campaign finishes sending.';
