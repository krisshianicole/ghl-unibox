// Mark a GHL conversation as read or unread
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

  try {
    const { conversationId, read = true } = JSON.parse(event.body || '{}')
    if (!conversationId) throw new Error('conversationId required')

    const apiKey = process.env.GHL_API_KEY
    if (!apiKey) throw new Error('GHL credentials not configured')

    // GHL v2: PUT /conversations/{id} with unreadCount to mark as read/unread
    const res = await fetch(`${GHL_BASE}/conversations/${conversationId}`, {
      method:  'PUT',
      headers: ghlHeaders(apiKey),
      body:    JSON.stringify({ unreadCount: read ? 0 : 1 }),
      signal:  AbortSignal.timeout(10000),
    })
    const text = await res.text()
    const json = JSON.parse(text)

    if (!res.ok) throw new Error(json.message || json.error || `GHL returned ${res.status}`)

    return {
      statusCode: 200,
      headers: cors,
      body: JSON.stringify({ ok: true, read }),
    }
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message }),
    }
  }
}
