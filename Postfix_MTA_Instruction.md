
# I want to host it on my local server (run project on my laptop) so make changes to it so it runs locally, handles errors and mails/day/user with policies.

Here is the updated detailed instruction manual adapted for running Postfix MTA with your TypeScript + React project on a local server (your laptop). It includes local hosting specifics, error handling, mail sending policies (mails per day/user), and is ready to be formatted as a Markdown (.md) file.

***

# Using Postfix as MTA in a Local TypeScript + React Project with Supabase

## Overview

This guide helps run your React + TypeScript app locally (on your laptop) with Postfix as an MTA for sending emails. It covers local Postfix setup, backend integration, error handling, user mail policies, and database logging with Supabase.

***

## Step 1: Install and Configure Postfix Locally

- Install Postfix on your local machine:
    - Use your operating system's package manager (Ubuntu example):

```
sudo apt-get install postfix
```

- Edit Postfix main config `/etc/postfix/main.cf` for local use:

```
myhostname = localhost
mydomain = localdomain
myorigin = $mydomain
inet_interfaces = loopback-only
inet_protocols = ipv4
mydestination = $myhostname, localhost.$mydomain, localhost
mynetworks = 127.0.0.0/8
```

- Restrict Postfix to listen only on localhost (`inet_interfaces = loopback-only`) for safe local development.
- Restart Postfix:

```
sudo systemctl restart postfix
```


***

## Step 2: Backend Setup (Node.js + Express + Nodemailer)

- Set up an Express server in TypeScript to handle email requests.
- Use Nodemailer with local Postfix on port 25:

```typescript
import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
  host: 'localhost',
  port: 25,
  secure: false,
});

export async function sendEmail(to: string, subject: string, text: string) {
  const mailOptions = {
    from: '"Local App" <no-reply@localdomain>',
    to,
    subject,
    text,
  };

  try {
    await transporter.sendMail(mailOptions);
    return true;
  } catch (error) {
    console.error('Email sending error:', error);
    throw error;
  }
}
```

- Expose an API endpoint `/api/send-email` to receive email send requests from your React app.

***

## Step 3: React Frontend Integration

- Create a form UI to collect email recipient, subject, and message.
- Send POST request locally to backend:

```typescript
async function sendMail(data: {to: string, subject: string, message: string}) {
  const response = await fetch('http://localhost:5000/api/send-email', { 
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(data),
  });
  if (!response.ok) throw new Error('Failed to send email');
  const result = await response.json();
  return result.success;
}
```

- Set your Express server to listen on port 5000 (or preferred local port).

***

## Step 4: Integrate Supabase Locally for Email Logging and Policies

- Use Supabase to log email sends and enforce policies (e.g., emails/day/user).
- Example schema for `email_logs` table:
    - `id` (UUID)
    - `user_id` (text or UUID)
    - `to_email` (text)
    - `subject` (text)
    - `sent_at` (timestamp)
- Backend check for emails per user per day before sending:

```typescript
import { createClient } from '@supabase/supabase-js';

const supabase = createClient('https://your-project.supabase.co', 'public-anon-key');

async function canSendEmail(userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('email_logs')
    .select('*', { count: 'exact' })
    .eq('user_id', userId)
    .gte('sent_at', new Date(new Date().setHours(0, 0, 0, 0)).toISOString()); // Today from midnight

  if (error) {
    console.error('Supabase query error', error);
    throw error;
  }

  const maxEmailsPerDay = 10; // example limit
  return (data?.length ?? 0) < maxEmailsPerDay;
}
```

- Log emails after successful send:

```typescript
async function logEmail(userId: string, to: string, subject: string) {
  await supabase.from('email_logs').insert([{ user_id: userId, to_email: to, subject, sent_at: new Date() }]);
}
```


***

## Step 5: Error Handling and Common Postfix Issues on Local

| Error | Cause | Fix |
| :-- | :-- | :-- |
| Connection refused to SMTP port | Postfix not running or blocked | Start Postfix: `sudo systemctl start postfix`; check firewall is disabled for port 25 |
| Cannot send email from Nodemailer | Wrong SMTP config | Use `host: 'localhost'` and port `25`, ensure no authentication required locally |
| Mail queue clogging | Network/DNS issues (not local) | On local dev, mostly safe; clear queue `postqueue -f` |
| Permission issues writing to log | User permissions on `/var/log` | Check Postfix logs directory permissions |

- Always check logs:

```
tail -f /var/log/mail.log
```

- Use the backend API proper error catching and return meaningful messages for the frontend.

***

## Step 6: Running Locally

- Start Postfix:

```
sudo systemctl start postfix
```

- Start backend server (example port 5000):

```
npm run start:backend
```

- Start React frontend app:

```
npm start
```

- Send emails via frontend form which calls backend API, which relays through Postfix on your laptop.

***

## Example Folder Structure

```
/my-email-app
  /backend
    /src
      server.ts      # Express server with email API
      email.ts       # Nodemailer setup and sendEmail function
    package.json
  /frontend
    /src
      App.tsx       # React with sendMail function calling backend
    package.json
  README.md        # This instruction manual in markdown
```


***

# Full Markdown File Content

```markdown
# Using Postfix as MTA in a Local TypeScript + React Project with Supabase

## Overview

This guide helps run your React + TypeScript app locally...

## Step 1: Install and Configure Postfix Locally

- Install Postfix...
...

## Step 2: Backend Setup (Node.js + Express + Nodemailer)

- Set up Express...
...

## Step 3: React Frontend Integration

- Create a form UI...
...

## Step 4: Integrate Supabase Locally for Email Logging and Policies

- Use Supabase...
...

## Step 5: Error Handling and Common Postfix Issues on Local

| Error                              | Cause                            | Fix                                                                                   |
|-----------------------------------|---------------------------------|---------------------------------------------------------------------------------------|
| Connection refused to SMTP port   | Postfix not running or blocked  | Start Postfix: `sudo systemctl start postfix`...                                     |

...

## Step 6: Running Locally

- Start Postfix...
...

## Example Folder Structure

```

/my-email-app
...

```
```


***
