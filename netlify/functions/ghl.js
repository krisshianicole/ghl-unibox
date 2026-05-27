// Analytics — counts from GHL conversation objects.
// "Sent"   = conversations whose dateCreated/dateAdded falls in the selected range
//            (i.e., the outbound SMS was first sent on that date).
// "Replied" = conversations where lastMessageDirection === 'inbound'
//             AND lastMessageDate falls in the selected range.
// This avoids inflating "sent" with old conversations that only received a reply in range.

const GHL_BASE = 'https://services.leadconnectorhq.com'

function ghlHeaders(apiKey) {
  return {
    Authorization: `Bearer ${apiKey}`,
    Version:       '2021-07-28',
    'Content-Type': 'application/json',
  }
}

async function ghlGet(path, apiKey, params = {}) {
  const url = new URL(GHL_BASE + path)
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null) url.searchParams.set(k, v)
  })
  const res = await fetch(url.toString(), {
    headers: ghlHeaders(apiKey),
    signal:  AbortSignal.timeout(9000),
  })
  const text = await res.text()
  try { return JSON.parse(text) } catch { return { _raw: text } }
}

const SMS_TYPES = new Set(['TYPE_PHONE', 'SMS'])
function isSms(conv) {
  return SMS_TYPES.has(conv.type) || SMS_TYPES.has(conv.lastMessageType)
}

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
  const lower = text.toLowerCase()
  return POSITIVE_KEYWORDS.some(kw => lower.includes(kw))
}

// Safe timestamp coercion
function toTs(raw) {
  if (!raw) return null
  const n = typeof raw === 'number' ? raw : new Date(raw).getTime()
  return isNaN(n) ? null : n
}

exports.handler = async (event) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: cors, body: '' }

  try {
    const { startDate, endDate } = JSON.parse(event.body || '{}')
    const apiKey     = process.env.GHL_API_KEY
    const locationId = process.env.GHL_LOCATION_ID
    if (!apiKey || !locationId) throw new Error('GHL credentials not configured')

    const startTs = new Date(startDate + 'T00:00:00Z').getTime()
    const endTs   = new Date(endDate   + 'T23:59:59Z').getTime()

    // We search a slightly wider window than requested so we catch conversations
    // SENT in the range whose last message date slips just outside (e.g. reply
    // came in a few days after range end). We filter strictly below.
    const searchStartTs = startTs
    const searchEndTs   = endTs + 7 * 24 * 60 * 60 * 1000  // +7 days
    const deadline      = Date.now() + 23000

    // ── Page through GHL conversations (sorted by lastMessageDate desc) ───────
    const smsConvs = []
    let lastId    = null
    let keepGoing = true
    let pages     = 0
    let partial   = false

    while (keepGoing && Date.now() < deadline) {
      const params = { locationId, limit: 100 }
      if (lastId) params.lastId = lastId

      const data = await ghlGet('/conversations/search', apiKey, params)
      const convs = data.conversations || data.data || []
      if (!convs.length) break

      for (const conv of convs) {
        const ts = toTs(conv.lastMessageDate || conv.dateUpdated)
        // Stop when we've gone past the search window
        if (ts !== null && ts < searchStartTs) { keepGoing = false; break }
        if (!isSms(conv)) continue
        // Only keep if lastMessageDate is within the broader window
        if (ts === null || ts > searchEndTs) continue
        smsConvs.push(conv)
      }

      if (convs.length < 100) keepGoing = false
      lastId = convs[convs.length - 1]?.id
      pages++
    }

    if (Date.now() > deadline) partial = true

    // ── Count accurately ──────────────────────────────────────────────────────
    // "Sent"   → use conversation dateCreated/dateAdded (when the outbound first went out)
    // "Replied"→ use lastMessageDate when lastMessageDirection is inbound
    // Both must fall within the user's strict date range.

    let totalSent = 0, totalReplied = 0, totalPositive = 0, totalOptedOut = 0
    const dailyMap    = {}
    const campaignMap = {}

    function ensureDay(d) {
      if (!dailyMap[d]) dailyMap[d] = { date: d, sent: 0, replied: 0, positive: 0, optedOut: 0 }
    }
    function ensureCamp(name) {
      if (!campaignMap[name]) campaignMap[name] = { campaign: name, sent: 0, replied: 0, positive: 0, optedOut: 0 }
    }

    for (const conv of smsConvs) {
      // ── Sent date: when the conversation/SMS was first created ──────────────
      const createdTs = toTs(conv.dateCreated || conv.dateAdded || conv.createdAt)
      const wasSentInRange = createdTs !== null && createdTs >= startTs && createdTs <= endTs
      const sentDay = wasSentInRange ? new Date(createdTs).toISOString().slice(0, 10) : null

      // ── Reply date: last inbound message date ──────────────────────────────
      const lastMsgTs  = toTs(conv.lastMessageDate || conv.dateUpdated)
      const isInbound  = conv.lastMessageDirection === 'inbound' || !!conv.contactLastMessage
      const hadReplyInRange = isInbound && lastMsgTs !== null && lastMsgTs >= startTs && lastMsgTs <= endTs
      const replyDay = hadReplyInRange ? new Date(lastMsgTs).toISOString().slice(0, 10) : null

      // Skip if this conv is neither sent-in-range nor replied-in-range
      if (!wasSentInRange && !hadReplyInRange) continue

      // ── Attribution ────────────────────────────────────────────────────────
      // Try every field GHL might use for workflow/campaign attribution.
      const cam = (
        conv.workflow?.name        ||
        conv.workflowName          ||
        conv.sourceName            ||
        conv.campaignName          ||
        conv.origin                ||
        conv.medium                ||
        conv.attributionSource?.url ||
        ''
      ).trim() || 'Other'

      const lastBody   = conv.lastMessageBody || conv.lastMessage || ''
      const isDnd      = !!(conv.contactDnd || conv.dnd)
      const isPosLead  = hadReplyInRange && isPositive(lastBody)

      // ── Accumulate sent ────────────────────────────────────────────────────
      if (wasSentInRange) {
        totalSent++
        ensureDay(sentDay)
        dailyMap[sentDay].sent++
        ensureCamp(cam)
        campaignMap[cam].sent++
      }

      // ── Accumulate replied ─────────────────────────────────────────────────
      if (hadReplyInRange) {
        totalReplied++
        ensureDay(replyDay)
        dailyMap[replyDay].replied++
        ensureCamp(cam)
        campaignMap[cam].replied++

        if (isPosLead) {
          totalPositive++
          dailyMap[replyDay].positive++
          campaignMap[cam].positive++
        }
      }

      // ── Opted out: attribute to whichever day we have ─────────────────────
      if (isDnd) {
        totalOptedOut++
        const dndDay = sentDay || replyDay
        if (dndDay) {
          ensureDay(dndDay)
          dailyMap[dndDay].optedOut++
        }
        ensureCamp(cam)
        campaignMap[cam].optedOut++
      }
    }

    const replyRate = totalSent > 0 ? ((totalReplied / totalSent) * 100).toFixed(1) : '0.0'

    const daily     = Object.values(dailyMap).sort((a, b) => b.date.localeCompare(a.date))
    const campaigns = Object.values(campaignMap)
      .filter(c => c.campaign !== 'Other' || c.sent > 0)
      .sort((a, b) => b.sent - a.sent)

    // ── Appointments ──────────────────────────────────────────────────────────
    const thirtyDaysBefore = startTs - 30 * 24 * 60 * 60 * 1000
    const sixMonthsAhead   = endTs   + 180 * 24 * 60 * 60 * 1000
    const apptData = await fetchAppointments(apiKey, locationId, thirtyDaysBefore, sixMonthsAhead)

    function apptTs(raw) {
      const n = toTs(raw)
      return n
    }
    function relevantToRange(e) {
      const created = apptTs(e.createdAt || e.dateAdded || e.dateCreated)
      if (created && created >= startTs && created <= endTs) return true
      const start = apptTs(e.startTime || e.date)
      if (start && start >= startTs && start <= endTs) return true
      return false
    }

    const relevantAppts = apptData.filter(relevantToRange)
    const smsContactIds = new Set(smsConvs.map(c => c.contactId).filter(Boolean))

    const meetings = relevantAppts.map(e => {
      const rawStart   = e.startTime  || e.date      || null
      const rawCreated = e.createdAt  || e.dateAdded || e.dateCreated || null
      const contactId  = e.contactId  || e.contact_id || ''
      return {
        id:           e.id,
        contactId,
        contactName:  e.title        || e.contactName  || e.name  || '—',
        contactEmail: e.email        || e.contactEmail || '',
        contactPhone: e.phone        || e.contactPhone || '',
        calendar:     e.calendarName || (e.calendarId && !e.calendarId.match(/^[A-Za-z0-9_-]{15,}$/) ? e.calendarId : '') || '',
        bookedAt:     rawCreated ? new Date(rawCreated).toISOString() : '',
        startTime:    rawStart   ? new Date(rawStart).toISOString()   : '',
        status:       e.appointmentStatus || e.status || '',
        fromSms:      smsContactIds.has(contactId),
      }
    }).sort((a, b) => {
      const ta = a.bookedAt || a.startTime
      const tb = b.bookedAt || b.startTime
      return new Date(tb) - new Date(ta)
    })

    return {
      statusCode: 200,
      headers: cors,
      body: JSON.stringify({
        stats: {
          total:       smsConvs.length,
          sent:        totalSent,
          replied:     totalReplied,
          positive:    totalPositive,
          optedOut:    totalOptedOut,
          booked:      meetings.length,
          replyRate,
        },
        daily,
        campaigns,
        meetings,
        locationId,
        partial,
        debug: { conversations: smsConvs.length, pages, source: 'live-conversations' },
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

async function fetchAppointments(apiKey, locationId, startTs, endTs) {
  try {
    const calsData  = await ghlGet('/calendars/', apiKey, { locationId })
    const calendars = (calsData.calendars || calsData.data || []).slice(0, 15)
    if (calendars.length > 0) {
      const results = await Promise.allSettled(
        calendars.map(cal =>
          ghlGet('/calendars/events', apiKey, {
            locationId,
            calendarId: cal.id,
            startTime:  startTs,
            endTime:    endTs,
          })
        )
      )
      const all = []
      for (const r of results) {
        if (r.status === 'fulfilled') {
          const ev = r.value.events || r.value.appointments || r.value.data || []
          all.push(...ev)
        }
      }
      if (all.length) return all
    }
  } catch (_) {}

  try {
    const d = await ghlGet('/calendars/events', apiKey, { locationId, startTime: startTs, endTime: endTs })
    const e = d.events || d.appointments || d.data || []
    if (e.length) return e
  } catch (_) {}

  try {
    const d = await ghlGet('/appointments/', apiKey, {
      locationId,
      startDate: new Date(startTs).toISOString(),
      endDate:   new Date(endTs).toISOString(),
    })
    const e = d.appointments || d.data || d.events || []
    if (e.length) return e
  } catch (_) {}

  return []
}
