// @ts-nocheck
import { createClient } from '@supabase/supabase-js'
import { Resend } from 'resend'

const supabase = createClient(
  process.env.SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

const resend = new Resend(process.env.RESEND_API_KEY)
const NOTICE_TEXT = 'Ignore if you already saw this.'

const toHtml = (body?: string | null) => {
  if (!body) {
    return ''
  }
  if (/<[a-z][\s\S]*>/i.test(body)) {
    return body
  }
  return `<p>${body.replace(/\n/g, '</p><p>')}</p>`
}

const addNoticeHtml = (body?: string | null) => {
  const html = toHtml(body)
  if (!html) {
    return `<p>${NOTICE_TEXT}</p>`
  }
  return html.toLowerCase().includes(NOTICE_TEXT.toLowerCase())
    ? html
    : `${html}<p>${NOTICE_TEXT}</p>`
}

const stripTags = (value: string) => value.replace(/<[^>]*>/g, '')

const addNoticeText = (body?: string | null) => {
  const text = (body ?? '').trim()
  if (!text) {
    return NOTICE_TEXT
  }
  return text.toLowerCase().includes(NOTICE_TEXT.toLowerCase())
    ? text
    : `${text}\n\n${NOTICE_TEXT}`
}

addEventListener('fetch', event => {
  event.respondWith(handleRequest(event.request))
})

async function handleRequest(request: Request) {
  const nowIso = new Date().toISOString()
  const { data: campaigns, error } = await supabase
    .from('campaigns')
    .select('*, sender:senders(*)')
    .eq('status', 'completed')
    .is('follow_up_sent_at', null)
    .not('follow_up_at', 'is', null)
    .lte('follow_up_at', nowIso)

  if (error) {
    console.error('Error fetching campaigns:', error)
    return new Response(JSON.stringify({ error: 'Failed to fetch campaigns' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    })
  }

  for (const campaign of campaigns) {
    if (!campaign.sender) {
      console.error(`Campaign ${campaign.id} has no sender loaded; skipping follow-up dispatch.`)
      continue
    }
    const { data: contacts, error: contactsError } = await supabase
      .from('contacts')
      .select('*')
      .eq('campaign_id', campaign.id)

    if (contactsError) {
      console.error(`Error fetching contacts for campaign ${campaign.id}:`, contactsError)
      continue
    }

    const subject = campaign.follow_up_subject || `[Follow-up] ${campaign.subject}`
    const senderName = campaign.sender.display_name || campaign.sender.email
    const htmlTemplate = addNoticeHtml(campaign.follow_up_body)
    const textTemplate = addNoticeText(stripTags(htmlTemplate))

    for (const contact of contacts) {
      try {
        await resend.emails.send({
          from: `${senderName} <${campaign.sender.email}>`,
          to: contact.email,
          subject,
          html: htmlTemplate,
          text: textTemplate,
        })
      } catch (error) {
        console.error(`Error sending follow-up to ${contact.email}:`, error)
      }
    }

    await supabase
      .from('campaigns')
      .update({ follow_up_sent_at: nowIso })
      .eq('id', campaign.id)
  }

  return new Response(JSON.stringify({ message: 'Follow-ups sent successfully' }), {
    headers: { 'Content-Type': 'application/json' },
  })
}
