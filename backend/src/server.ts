import 'dotenv/config';
import express from 'express';
import { sendEmail, canSendEmail, logEmail } from './email';
import cors from 'cors';
import { createClient } from '@supabase/supabase-js'; // ✅ Import Supabase client

const app = express();
const port = process.env.PORT || 5000;

app.use(express.json());
app.use(cors({
  origin: 'http://localhost:8080'
}));

// ✅ Initialize Supabase client (needed for verifyTables)
const supabaseUrl = process.env.SUPABASE_URL!;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY!;
const supabase = createClient(supabaseUrl, supabaseAnonKey);

// ✅ Table verification before server starts
async function verifyTables() {
  const tables = ['senders', 'email_logs'];
  for (const table of tables) {
    const { error } = await supabase.from(table).select('id', { count: 'exact', head: true });
    if (error) console.warn(`⚠️ Warning: ${table} may not exist or be inaccessible.`, error.message);
    else console.log(`✅ Table "${table}" is accessible.`);
  }
}
verifyTables();

app.post('/api/send-email', async (req, res) => {
  const { userId, to, subject, text } = req.body;

  if (!userId || !to || !subject || !text) {
    return res.status(400).json({ success: false, message: 'Missing required email parameters.' });
  }

  try {
    const allowedToSend = await canSendEmail(userId);
    if (!allowedToSend) {
      return res.status(429).json({ success: false, message: 'Email sending limit reached for today.' });
    }

    const emailSent = await sendEmail(userId, to, subject, text);
    if (emailSent) {
      await logEmail(userId, to, subject);
      res.status(200).json({ success: true, message: 'Email sent successfully.' });
    } else {
      res.status(500).json({ success: false, message: 'Failed to send email.' });
    }
  } catch (error: any) {
    console.error('Error in /api/send-email:', error);
    res.status(500).json({ success: false, message: error.message || 'Internal server error.' });
  }
});

app.listen(port, () => {
  console.log(`🚀 Backend server listening at http://localhost:${port}`);
});