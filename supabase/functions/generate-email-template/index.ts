// @ts-nocheck
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const GEMINI_MODEL = 'gemini-2.5-flash';
const NOTICE_TEXT = 'Ignore if you already saw this.';
const CALENDLY_LINK = Deno.env.get('CALENDLY_LINK') || 'https://calendly.com/your-handle/intro-call';

type FollowUpPayload = {
  isFollowUp: true;
  originalEmail: {
    subject?: string;
    preheader?: string;
    bodyText?: string;
    bodyHtml?: string;
  };
  delayDescription?: string;
  followUpAtIso?: string;
};

type InitialPayload = {
  tone?: string;
  targetAudience?: string;
  productService?: string;
  goal?: string;
  customFields?: string[];
  prompt?: string;
};

const defaultFields = ['{{first_name}}', '{{company}}', '{{role}}', '{{calendly_link}}'];

const ensureNoticeText = (value?: string | null) => {
  const content = (value ?? '').trim();
  if (!content) {
    return NOTICE_TEXT;
  }
  return content.toLowerCase().includes(NOTICE_TEXT.toLowerCase())
    ? content
    : `${content}\n\n${NOTICE_TEXT}`;
};

const ensureNoticeHtml = (value?: string | null) => {
  const trimmed = (value ?? '').trim();
  if (!trimmed) {
    return `<p>${NOTICE_TEXT}</p>`;
  }
  if (trimmed.toLowerCase().includes(NOTICE_TEXT.toLowerCase())) {
    return trimmed;
  }
  if (trimmed.includes('<')) {
    return `${trimmed}<p>${NOTICE_TEXT}</p>`;
  }
  const paragraphised = `<p>${trimmed.replace(/\n/g, '</p><p>')}</p>`;
  return `${paragraphised}<p>${NOTICE_TEXT}</p>`;
};

const formatDelay = (payload: FollowUpPayload) => {
  if (payload.delayDescription) {
    return payload.delayDescription;
  }
  if (!payload.followUpAtIso) {
    return 'soon after the initial outreach';
  }
  try {
    const date = new Date(payload.followUpAtIso);
    return `on ${date.toUTCString()}`;
  } catch (_) {
    return 'soon after the initial outreach';
  }
};

const buildInitialPrompt = (payload: InitialPayload) => {
  const fields = Array.isArray(payload.customFields) && payload.customFields.length > 0
    ? payload.customFields
    : defaultFields;
  if (payload.prompt) {
    return `${payload.prompt}\n\nRespond with JSON using the keys subject, preheader, bodyText, bodyHtml.`;
  }
  const tone = payload.tone || 'professional';
  const audience = payload.targetAudience || 'busy decision makers';
  const product = payload.productService || 'our solution';
  const goal = payload.goal || 'book_meeting';
  return `Generate a cold outreach email with the following context:

Tone: ${tone}
Target Audience: ${audience}
Product/Service: ${product}
Primary Goal: ${goal}
Available personalization tokens: ${fields.join(', ')}

Return JSON with keys subject, preheader, bodyText, bodyHtml.
Keep the email concise (150-200 words), include a clear CTA pointing to ${CALENDLY_LINK} (no placeholders), avoid sounding spammy, and add an unsubscribe placeholder.`;
};

const buildFollowUpPrompt = (payload: FollowUpPayload) => {
  const original = payload.originalEmail || {};
  const subject = original.subject ? `Subject: ${original.subject}` : '';
  const preheader = original.preheader ? `Preheader: ${original.preheader}` : '';
  const bodyText = original.bodyText ? `Body:\n${original.bodyText}` : '';
  const bodyHtml = original.bodyHtml ? `HTML:\n${original.bodyHtml}` : '';
  const assembled = [subject, preheader, bodyText, bodyHtml].filter(Boolean).join('\n\n');
  const timing = formatDelay(payload);
  return `You previously wrote the email below for a cold outreach campaign:

${assembled || 'The original email introduced our solution in a concise way.'}

Now craft a follow-up email that will be sent ${timing}.
Requirements:
- Assume the recipient likely saw the original message.
- Reference the earlier email politely and add a helpful new insight.
- Keep it under 150 words and include one clear call to action.
- Personalization tokens available: {{first_name}}, {{company}}, {{role}}.
- Use ${CALENDLY_LINK} as the meeting scheduling link directly (do not leave placeholders).
- Close with the exact sentence "${NOTICE_TEXT}".

Return JSON with keys subject, preheader, bodyText, bodyHtml.`;
};

const invokeGemini = async (prompt: string) => {
  const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY');
  if (!GEMINI_API_KEY) {
    throw new Error('GEMINI_API_KEY is not configured');
  }

  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [
            { text: prompt }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.7,
      }
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error('Gemini API error:', response.status, errorText);
    throw new Error(`Gemini API error: ${response.status} - ${errorText}`);
  }

  const data = await response.json();
  const generatedContent = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!generatedContent) {
    throw new Error('No content generated from Gemini API');
  }
  return generatedContent as string;
};

const parseTemplate = (content: string) => {
  try {
    const jsonMatch = content.match(/```json\n([\s\S]*?)\n```/) ||
      content.match(/```\n([\s\S]*?)\n```/) ||
      [null, content];
    return JSON.parse(jsonMatch[1]);
  } catch (error) {
    console.error('Failed to parse AI response as JSON:', error);
    return {
      subject: 'Follow-up on our outreach',
      preheader: 'Checking back in with a quick note',
      bodyText: content,
      bodyHtml: `<p>${content.replace(/\n/g, '</p><p>')}</p>`,
    };
  }
};

const injectCalendlyLink = (value?: string | null, asHtml = false) => {
  if (!value) return value;
  const withLink = value
    .replace(/\[your link here\]/gi, CALENDLY_LINK)
    .replace(/{{\s*calendly_link\s*}}/gi, CALENDLY_LINK)
    .replace(/{{\s*calendly-url\s*}}/gi, CALENDLY_LINK);

  if (!asHtml) {
    return withLink;
  }

  if (withLink.includes('href=')) {
    return withLink;
  }

  const escaped = CALENDLY_LINK.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const linkRegex = new RegExp(escaped, 'g');
  return withLink.replace(linkRegex, `<a href="${CALENDLY_LINK}" target="_blank" rel="noopener">${CALENDLY_LINK}</a>`);
};

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const payload = await req.json() as (FollowUpPayload | (InitialPayload & { isFollowUp?: false }));

    const prompt = 'isFollowUp' in payload && payload.isFollowUp
      ? buildFollowUpPrompt(payload)
      : buildInitialPrompt(payload);

    console.log('Generating email template with Gemini...');
    const rawContent = await invokeGemini(prompt);
    const emailTemplate = parseTemplate(rawContent);

    emailTemplate.bodyText = injectCalendlyLink(emailTemplate.bodyText);
    emailTemplate.bodyHtml = injectCalendlyLink(emailTemplate.bodyHtml, true);

    if ('isFollowUp' in payload && payload.isFollowUp) {
      emailTemplate.bodyText = ensureNoticeText(emailTemplate.bodyText);
      emailTemplate.bodyHtml = ensureNoticeHtml(emailTemplate.bodyHtml);
      emailTemplate.bodyText = injectCalendlyLink(emailTemplate.bodyText);
      emailTemplate.bodyHtml = injectCalendlyLink(emailTemplate.bodyHtml, true);
    }

    console.log('Email template generated successfully with Gemini');
    return new Response(
      JSON.stringify(emailTemplate),
      {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );

  } catch (error) {
    console.error('Error in generate-email-template:', error);
    return new Response(
      JSON.stringify({
        error: error instanceof Error ? error.message : 'Unknown error occurred'
      }),
      {
        status: 500,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      }
    );
  }
});
