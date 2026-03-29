
# Full Postfix Mail Server Setup Guide

This guide provides instructions for configuring a Postfix server to act as a complete mail exchange for both sending and receiving emails for your domain.

**DISCLAIMER:** Running a mail server carries significant security responsibilities. Misconfiguration can lead to an open relay, which can be exploited for sending spam. Please follow these instructions carefully and ensure you understand the implications of each setting.

## 1. Postfix Configuration

These changes should be made in `/etc/postfix/main.cf` and `/etc/postfix/master.cf`.

### 1.1. `/etc/postfix/main.cf`

Replace the existing configuration with the following, making sure to replace `yourdomain.com` and `mail.yourdomain.com` with your actual domain and mail server hostname.

```
# See /usr/share/postfix/main.cf.dist for a commented, more complete version

smtpd_banner = $myhostname ESMTP $mail_name (Ubuntu)
biff = no

# appending .domain is the MUA's job.
append_dot_mydomain = no

# Uncomment the next line to generate "delayed mail" warnings
#delay_warning_time = 4h

readme_directory = no

# See http://www.postfix.org/COMPATIBILITY_README.html -- default to 3.6
compatibility_level = 3.6

# TLS parameters
smtpd_tls_cert_file=/etc/ssl/certs/ssl-cert-snakeoil.pem
smtpd_tls_key_file=/etc/ssl/private/ssl-cert-snakeoil.key
smtpd_tls_security_level=may

smtp_tls_security_level=may

# Hostname and domain settings
myhostname = mail.yourdomain.com
mydomain = yourdomain.com
myorigin = $mydomain
mydestination = $myhostname, localhost.$mydomain, localhost, $mydomain
relayhost =
mynetworks = 127.0.0.0/8 [::ffff:127.0.0.0]/104 [::1]/128
mailbox_size_limit = 0
recipient_delimiter = +
inet_interfaces = all
inet_protocols = all

# SMTP-Auth settings
smtpd_sasl_type = dovecot
smtpd_sasl_path = private/auth
smtpd_sasl_auth_enable = yes
smtpd_recipient_restrictions =
    permit_sasl_authenticated,
    permit_mynetworks,
    reject_unauth_destination
```

### 1.2. `/etc/postfix/master.cf`

You need to enable the `submission` (port 587) and `smtps` (port 465) services. Uncomment the following lines in `/etc/postfix/master.cf`:

```
submission inet n       -       y       -       -       smtpd
  -o syslog_name=postfix/submission
  -o smtpd_tls_security_level=encrypt
  -o smtpd_sasl_auth_enable=yes
  -o smtpd_reject_unlisted_recipient=no
  # -o smtpd_client_restrictions=$mua_client_restrictions
  # -o smtpd_helo_restrictions=$mua_helo_restrictions
  # -o smtpd_sender_restrictions=$mua_sender_restrictions
  -o smtpd_recipient_restrictions=permit_sasl_authenticated,reject
  -o milter_macro_daemon_name=ORIGINATING

smtps     inet  n       -       y       -       -       smtpd
  -o syslog_name=postfix/smtps
  -o smtpd_tls_wrappermode=yes
  -o smtpd_sasl_auth_enable=yes
  -o smtpd_reject_unlisted_recipient=no
  # -o smtpd_client_restrictions=$mua_client_restrictions
  # -o smtpd_helo_restrictions=$mua_helo_restrictions
  # -o smtpd_sender_restrictions=$mua_sender_restrictions
  -o smtpd_recipient_restrictions=permit_sasl_authenticated,reject
  -o milter_macro_daemon_name=ORIGINATING
```

After making these changes, restart Postfix:
`sudo systemctl restart postfix`

## 2. DNS Configuration

For your server to receive email, you must configure your domain's DNS records.

*   **A Record:** Create an `A` record for `mail.yourdomain.com` that points to the public IP address of your server.
*   **MX Record:** Create an `MX` record for `yourdomain.com` that points to `mail.yourdomain.com`.

### 2.1. Email Authentication (SPF, DKIM, DMARC)

To avoid your emails being marked as spam, you must set up these DNS records:

*   **SPF (Sender Policy Framework):** A `TXT` record that specifies which mail servers are allowed to send email on behalf of your domain.
    *   Example: `v=spf1 mx -all`

*   **DKIM (DomainKeys Identified Mail):** Provides a way to verify that an email was sent from an authorized server. This is more complex to set up and involves generating keys.

*   **DMARC (Domain-based Message Authentication, Reporting, and Conformance):** A `TXT` record that tells receiving mail servers what to do with emails that fail SPF or DKIM checks.

## 3. Application Configuration

Finally, update your application to use the new Postfix server.

In `supabase/functions/send-campaign/index.ts`, the connection details are fetched from the `senders` table. You need to update the sender's details in your Supabase database to match your new Postfix server:

*   `smtp_host`: `mail.yourdomain.com`
*   `smtp_port`: `587`
*   `smtp_password`: The password for the authenticated user.
*   `email`: The email address of the authenticated user.

The same applies to `backend/src/email.ts` if you are using it:

```typescript
const transporter = nodemailer.createTransport({
  host: 'mail.yourdomain.com',
  port: 587,
  secure: false, // true for 465, false for other ports
  auth: {
    user: 'your_username',
    pass: 'your_password',
  },
});
```
