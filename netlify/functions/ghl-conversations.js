// Live conversation list for the Unibox.
// Scans enough GHL pages to return TARGET_RESULTS filtered conversations.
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

const SMS_TYPES = new Set(['TYPE_PHONE', 'SMS'])
const POSITIVE_KEYWORDS = [
  'yes', 'yeah', 'yep', 'yup', "i'm in", 'im in', 'sure', 'okay', 'ok ',
  'absolutely', 'definitely', 'interested', 'sounds good', 'sounds great',
  'tell me more', 'more info', 'how much', "what's the price", 'pricing',
  'schedule', 'book', 'call me', "let's talk", 'lets talk',
  'love to', 'want to', 'sign me up', 'count me in',
  'i want', "i'd like", 'id like', 'send me', 'when can', 'available',
  'sign up', 'join', 'please', 'great', 'awesome', 'perfect',
]
function isPositive(text) {
  if (!text) return false
  const l = text.toLowerCase()
  return POSITIVE_KEYWORDS.some(kw => l.includes(kw))
}
function matchesFilter(c, filter) {
  const lastBody = c.lastMessageBody || c.lastMessage || ''
  if (filter === 'positive')  return (c.lastMessageDirection === 'inbound' || c.contactLastMessage) && isPositive(lastBody)
  if (filter === 'replied')   return c.lastMessageDirection === 'inbound' || c.contactLastMessage || c.unreadCount > 0
  if (filter === 'noreply')   return c.lastMessageDirection !== 'inbound' && !c.contactLastMessage
  if (filter === 'optedout')  return !!(c.contactDnd || c.dnd)
  return true  // 'all'
}

exports.handler = async (event) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: cors, body: '' }

  try {
    const { lastId, filter = 'all', search = '', tagFilter = '' } = JSON.parse(event.body || '{}')
    const apiKey     = process.env.GHL_API_KEY
    const locationId = process.env.GHL_LOCATION_ID

    const TARGET   = 40                        // how many filtered results to collect
    // Scan more pages for filters that are rare; tag filters need deep scanning too
    const MAX_PAGES = filter === 'positive'  ? 30
                    : filter === 'optedout'  ? 10
                    : filter === 'noreply'   ? 15
                    : filter === 'replied'   ? 10
                    : tagFilter              ? 25  // tag-based filters can be sparse
                    : 5
    const DEADLINE  = Date.now() + 12000       // 12 s hard limit

    let matched      = []
    let currentLastId = lastId || null
    let hasMorePages  = true
    let pagesRead     = 0

    while (pagesRead < MAX_PAGES && matched.length < TARGET && hasMorePages && Date.now() < DEADLINE) {
      const params = { locationId, limit: 100 }
      if (currentLastId) params.lastId = currentLastId
      if (search)        params.query  = search

      const raw  = await ghlGet('/conversations/search', apiKey, params)
      const page = raw.conversations || raw.data || []
      if (!page.length) { hasMorePages = false; break }

      for (const c of page) {
        if (SMS_TYPES.has(c.type) || SMS_TYPES.has(c.lastMessageType)) {
          if (matchesFilter(c, filter)) {
            // Tag filter: skip if tagFilter is set and contact doesn't have the tag
            if (tagFilter) {
              const tags = (c.tags || c.contactTags || []).map(t => t.toLowerCase())
              if (!tags.includes(tagFilter.toLowerCase())) continue
            }
            matched.push(c)
          }
        }
      }

      currentLastId = page[page.length - 1]?.id || null
      pagesRead++
      if (page.length < 100) { hasMorePages = false; break }
    }

    // hasMore: true if GHL has more pages beyond what we scanned (regardless of match count)
    const hasMore = hasMorePages

    const conversations = matched.slice(0, TARGET).map(c => {
      const lastBody = c.lastMessageBody || c.lastMessage || ''
      return {
        id:            c.id,
        contactId:     c.contactId     || '',
        contactName:   c.contactName   || c.fullName || '—',
        contactPhone:  c.phone         || c.contactPhone || '',
        contactEmail:  c.email         || c.contactEmail || '',
        companyName:   c.companyName   || '',
        lastMessage:   lastBody,
        lastDate:      c.lastMessageDate || c.dateUpdated || null,
        lastDirection: c.lastMessageDirection || '',
        unreadCount:   c.unreadCount   || 0,
        dnd:           !!(c.contactDnd || c.dnd),
        isPositive:    isPositive(lastBody) && (c.lastMessageDirection === 'inbound' || !!c.contactLastMessage),
        tags:          c.tags          || c.contactTags || [],
        assignedTo:    c.assignedTo    || c.userId || '',
        type:          c.type          || c.lastMessageType || 'SMS',
      }
    })

    return {
      statusCode: 200,
      headers: cors,
      body: JSON.stringify({ conversations, hasMore, nextLastId: currentLastId }),
    }
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message }),
    }
  }
}
