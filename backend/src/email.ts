import * as nodemailer from 'nodemailer';
import { createClient } from '@supabase/supabase-js';

// Supabase client for logging and sender info
const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY!;
const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Fetch sender info dynamically from Supabase
async function getSender(userId: string) {
  //console.log('DEBUG: Using Supabase URL:', process.env.SUPABASE_URL);
  //console.log('DEBUG: Fetching sender for userId:', userId);
  const { data, error } = await supabase
    .from('senders')
    .select('email, display_name, smtp_host, smtp_port, smtp_password')
    .eq('user_id', userId)
    .eq('is_validated', true)
    .limit(1)
    //.single();
    .maybeSingle(); // Returns null if no rows, doesn't throw error

  if (error || !data) {
    console.error('Failed to fetch sender from Supabase:', error);
    throw new Error(`No valid sender credentials for user ${userId}`);
  }

  return data;
}

export async function sendEmail(userId: string, to: string, subject: string, text: string) {
  const sender = await getSender(userId);

  const transporter = nodemailer.createTransport({
    host: sender.smtp_host,
    port: parseInt(sender.smtp_port),
    secure: sender.smtp_port === '465', // true if port is 465
    auth: {
      user: sender.email,
      pass: sender.smtp_password,
    },
  });

  const mailOptions = {
    from: `"${sender.display_name}" <${sender.email}>`,
    to,
    subject,
    text,
  };

  try {
    const info = await transporter.sendMail(mailOptions);
    console.log(`Email sent to ${to} with subject: ${subject}`);
    return true;
  } catch (error) {
    console.error('Email sending error:', error);
    throw error;
  }
}

export async function canSendEmail(userId: string): Promise<boolean> {
  const maxEmailsPerDay = 10;

  const { data, error, count } = await supabase
    .from('email_logs')
    .select('*', { count: 'exact' })
    .eq('user_id', userId)
    .gte('sent_at', new Date(new Date().setHours(0, 0, 0, 0)).toISOString());

  if (error) {
    console.error('Supabase query error for canSendEmail:', error);
    throw error;
  }

  return (count ?? 0) < maxEmailsPerDay;
}

export async function logEmail(userId: string, to: string, subject: string) {
  const { error } = await supabase.from('email_logs').insert([{
    user_id: userId,
    to_email: to,
    subject,
    sent_at: new Date().toISOString()
  }]);

  if (error) {
    console.error('Supabase logging error:', error);
    throw error;
  }
  console.log(`Email logged for user ${userId} to ${to}`);
}
