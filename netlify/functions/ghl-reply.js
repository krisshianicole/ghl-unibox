// Send an SMS reply in a GHL conversation
const GHL_BASE = 'https://services.leadconnectorhq.com'

function ghlHeaders(apiKey) {
  return {
    Authorization:  `Bearer ${apiKey}`,
    Version:        '2021-07-28',
    'Content-Type': 'application/json',
  }
}

exports.handler = async (event) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: cors, body: '' }
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: cors, body: '{}' }

  try {
    const { conversationId, contactId, message } = JSON.parse(event.body || '{}')
    if (!conversationId || !message?.trim()) throw new Error('conversationId and message required')

    const apiKey = process.env.GHL_API_KEY
    if (!apiKey) throw new Error('GHL credentials not configured')

    const payload = {
      type:           'SMS',
      conversationId,
      message:        message.trim(),
    }
    if (contactId) payload.contactId = contactId

    const res  = await fetch(`${GHL_BASE}/conversations/messages`, {
      method:  'POST',
      headers: ghlHeaders(apiKey),
      body:    JSON.stringify(payload),
      signal:  AbortSignal.timeout(12000),
    })
    const text = await res.text()
    const json = JSON.parse(text)

    if (!res.ok) throw new Error(json.message || json.error || `GHL returned ${res.status}`)

    return {
      statusCode: 200,
      headers: cors,
      body: JSON.stringify({
        ok: true,
        messageId: json.id || json.messageId || null,
      }),
    }
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message }),
    }
  }
}
