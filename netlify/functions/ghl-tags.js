// Fetches GHL contacts that have specific SMS tags.
// Uses POST /contacts/search with tag filter — the correct GHL v2 approach.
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
  const res  = await fetch(url.toString(), { headers: ghlHeaders(apiKey), signal: AbortSignal.timeout(12000) })
  const text = await res.text()
  try { return JSON.parse(text) } catch { return { _raw: text } }
}

async function ghlPost(path, apiKey, body) {
  const res  = await fetch(GHL_BASE + path, {
    method:  'POST',
    headers: ghlHeaders(apiKey),
    body:    JSON.stringify(body),
    signal:  AbortSignal.timeout(12000),
  })
  const text = await res.text()
  try { return JSON.parse(text) } catch { return { _raw: text } }
}

// Try multiple strategies to fetch contacts by tag
async function fetchContactsByTag(apiKey, locationId, tag) {

  // ── Strategy 1: POST /contacts/search with filter ────────────────────────
  try {
    const allContacts = []
    let page = 1
    let keepGoing = true
    while (keepGoing && page <= 5) {
      const data = await ghlPost('/contacts/search', apiKey, {
        locationId,
        page,
        pageLimit: 100,
        filters: [{ field: 'tags', operator: '=', value: tag }],
        sort: [{ field: 'dateAdded', direction: 'desc' }],
      })
      const batch = data.contacts || data.data || []
      if (batch.length) {
        allContacts.push(...batch)
        if (batch.length < 100) keepGoing = false
        page++
      } else {
        keepGoing = false
      }
      // stop if we got a clear error response
      if (data.msg || data.message || data._raw) { keepGoing = false }
    }
    if (allContacts.length > 0) return { contacts: allContacts, strategy: 'post-search' }
  } catch (_) {}

  // ── Strategy 2: POST with "contains" operator ────────────────────────────
  try {
    const data = await ghlPost('/contacts/search', apiKey, {
      locationId,
      page:      1,
      pageLimit: 100,
      filters:   [{ field: 'tags', operator: 'contains', value: tag }],
    })
    const batch = data.contacts || data.data || []
    if (batch.length > 0) return { contacts: batch, strategy: 'post-contains' }
  } catch (_) {}

  // ── Strategy 3: GET /contacts/ with tags[] array param ──────────────────
  try {
    const url  = new URL(GHL_BASE + '/contacts/')
    url.searchParams.set('locationId', locationId)
    url.searchParams.set('limit', '100')
    url.searchParams.append('tags[]', tag)
    const res  = await fetch(url.toString(), { headers: ghlHeaders(apiKey), signal: AbortSignal.timeout(12000) })
    const data = await res.json()
    const batch = data.contacts || data.data || []
    if (batch.length > 0) return { contacts: batch, strategy: 'get-array' }
  } catch (_) {}

  // ── Strategy 4: GET with plain tags param ────────────────────────────────
  try {
    const data  = await ghlGet('/contacts/', apiKey, { locationId, limit: 100, tags: tag })
    const batch = data.contacts || data.data || []
    if (batch.length > 0) return { contacts: batch, strategy: 'get-plain' }

    // Return raw debug even if empty so we can diagnose
    return { contacts: [], strategy: 'get-plain-empty', debug: data }
  } catch (err) {
    return { contacts: [], strategy: 'error', debug: err.message }
  }
}

const SMS_TAGS = ['sms workflow', 'sms replied', 'sms booked']

exports.handler = async (event) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: cors, body: '' }

  try {
    const apiKey     = process.env.GHL_API_KEY
    const locationId = process.env.GHL_LOCATION_ID
    if (!apiKey || !locationId) throw new Error('GHL credentials not configured')

    // Fetch each tag in parallel
    const results = await Promise.allSettled(
      SMS_TAGS.map(tag => fetchContactsByTag(apiKey, locationId, tag))
    )

    const tagData = SMS_TAGS.map((tag, i) => {
      const res      = results[i].status === 'fulfilled' ? results[i].value : { contacts: [], strategy: 'failed' }
      const contacts = res.contacts || []

      const contactList = contacts.slice(0, 100).map(c => ({
        id:        c.id,
        name:      [c.firstName, c.lastName].filter(Boolean).join(' ') || c.contactName || '—',
        phone:     c.phone    || '',
        email:     c.email    || '',
        dateAdded: c.dateAdded || c.createdAt || c.dateCreated || null,
        tags:      c.tags     || [],
      }))

      contactList.sort((a, b) => {
        const ta = a.dateAdded ? new Date(a.dateAdded).getTime() : 0
        const tb = b.dateAdded ? new Date(b.dateAdded).getTime() : 0
        return tb - ta
      })

      return {
        tag,
        count:    contacts.length,
        contacts: contactList,
        strategy: res.strategy,   // visible in browser DevTools network tab for debugging
        _debug:   res.debug || null,
      }
    })

    return {
      statusCode: 200,
      headers: cors,
      body: JSON.stringify({ tags: tagData }),
    }
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message }),
    }
  }
}
