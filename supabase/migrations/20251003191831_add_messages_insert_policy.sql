CREATE POLICY "Users can insert messages for own campaigns"
  ON public.messages FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.campaigns
      WHERE campaigns.id = messages.campaign_id
      AND campaigns.user_id = auth.uid()
    )
  );
