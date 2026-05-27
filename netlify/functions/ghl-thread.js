// Fetches the full message thread + full contact details for one conversation.
const GHL_BASE = 'https://services.leadconnectorhq.com'

function ghlHeaders(apiKey) {
  return {
    Authorization:  `Bearer ${apiKey}`,
    Version:        '2021-07-28',
    'Content-Type': 'application/json',
  }
}
async function ghlGet(path, apiKey, params = {}) {
  const url = new URL(GHL_BASE + path)
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null) url.searchParams.set(k, v)
  })
  const res  = await fetch(url.toString(), { headers: ghlHeaders(apiKey), signal: AbortSignal.timeout(10000) })
  const text = await res.text()
  try { return JSON.parse(text) } catch { return { _raw: text } }
}

exports.handler = async (event) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: cors, body: '' }

  try {
    const { conversationId, contactId } = JSON.parse(event.body || '{}')
    if (!conversationId) throw new Error('conversationId required')

    const apiKey = process.env.GHL_API_KEY

    // Fetch conversation, messages, and full contact details in parallel
    const [convRes, msgRes, contactRes] = await Promise.allSettled([
      ghlGet(`/conversations/${conversationId}`, apiKey),
      ghlGet(`/conversations/${conversationId}/messages`, apiKey, { limit: 100 }),
      contactId ? ghlGet(`/contacts/${contactId}`, apiKey) : Promise.resolve({}),
    ])

    const conv        = convRes.status     === 'fulfilled' ? (convRes.value     || {}) : {}
    const msgRaw      = msgRes.status      === 'fulfilled' ? (msgRes.value      || {}) : {}
    const contactRaw  = contactRes.status  === 'fulfilled' ? (contactRes.value  || {}) : {}

    // GHL nests messages differently depending on API version
    const msgList = Array.isArray(msgRaw.messages)           ? msgRaw.messages
                  : Array.isArray(msgRaw.messages?.messages) ? msgRaw.messages.messages
                  : Array.isArray(msgRaw.data)               ? msgRaw.data
                  : Array.isArray(msgRaw.lastMessages)        ? msgRaw.lastMessages
                  : []

    const sorted = [...msgList].sort((a, b) => {
      const ta = typeof a.dateAdded === 'number' ? a.dateAdded : new Date(a.dateAdded || 0).getTime()
      const tb = typeof b.dateAdded === 'number' ? b.dateAdded : new Date(b.dateAdded || 0).getTime()
      return ta - tb
    })

    const messages = sorted.map(m => ({
      id:        m.id,
      direction: (m.direction || '').toString().toLowerCase(),
      body:      m.body || m.message || m.text || '',
      status:    (m.status || '').toLowerCase(),
      dateAdded: m.dateAdded || m.createdAt || null,
      type:      m.type || '',
      attachments: m.attachments || [],
    }))

    // Build full contact object from /contacts/{id} response
    const c = contactRaw.contact || contactRaw
    const customFields = (c.customFields || c.customField || []).map(f => ({
      id:    f.id || f.fieldKey || '',
      key:   f.fieldKey || f.key || f.name || '',
      value: f.value || '',
    })).filter(f => f.key && f.value)

    const contact = {
      id:          c.id || conv.contactId || contactId || '',
      firstName:   c.firstName || '',
      lastName:    c.lastName  || '',
      name:        c.contactName || c.fullName || [c.firstName, c.lastName].filter(Boolean).join(' ') || '—',
      email:       c.email       || '',
      phone:       c.phone       || '',
      companyName: c.companyName || '',
      address:     c.address1    || '',
      city:        c.city        || '',
      state:       c.state       || '',
      country:     c.country     || '',
      postalCode:  c.postalCode  || '',
      timezone:    c.timezone    || '',
      source:      c.source      || '',
      tags:        c.tags        || [],
      dnd:         !!(c.dnd || c.contactDnd),
      dateAdded:   c.dateAdded   || c.createdAt || null,
      customFields,
    }

    return {
      statusCode: 200,
      headers: cors,
      body: JSON.stringify({ messages, contact }),
    }
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message }),
    }
  }
}
