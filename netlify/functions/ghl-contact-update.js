// Updates a GHL contact in real time via PUT /contacts/{id}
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
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: cors, body: JSON.stringify({ error: 'Method not allowed' }) }

  try {
    const { contactId, updates } = JSON.parse(event.body || '{}')
    if (!contactId) throw new Error('contactId required')
    if (!updates || !Object.keys(updates).length) throw new Error('updates required')

    const apiKey = process.env.GHL_API_KEY
    if (!apiKey) throw new Error('GHL credentials not configured')

    const res  = await fetch(`${GHL_BASE}/contacts/${contactId}`, {
      method:  'PUT',
      headers: ghlHeaders(apiKey),
      body:    JSON.stringify(updates),
      signal:  AbortSignal.timeout(10000),
    })
    const text = await res.text()
    const json = JSON.parse(text)

    if (!res.ok) throw new Error(json.message || json.error || `GHL returned ${res.status}`)

    const c = json.contact || json
    return {
      statusCode: 200,
      headers: cors,
      body: JSON.stringify({
        ok: true,
        contact: {
          id:          c.id,
          firstName:   c.firstName   || '',
          lastName:    c.lastName    || '',
          name:        c.contactName || [c.firstName, c.lastName].filter(Boolean).join(' ') || '',
          email:       c.email       || '',
          phone:       c.phone       || '',
          companyName: c.companyName || '',
          tags:        c.tags        || [],
          dnd:         !!(c.dnd || c.contactDnd),
        },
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
