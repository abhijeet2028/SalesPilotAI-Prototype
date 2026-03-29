
ALTER TABLE public.campaigns
ADD COLUMN follow_up_at TIMESTAMPTZ,
ADD COLUMN follow_up_subject TEXT,
ADD COLUMN follow_up_body TEXT,
ADD COLUMN follow_up_sent_at TIMESTAMPTZ;
