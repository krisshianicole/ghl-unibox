const { createClient } = require('@supabase/supabase-js')

const GHL_BASE = 'https://services.leadconnectorhq.com'

function ghlHeaders(apiKey) {
  return {
    Authorization: `Bearer ${apiKey}`,
    Version: '2021-07-28',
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
    signal: AbortSignal.timeout(8000),
  })
  const text = await res.text()
  try { return JSON.parse(text) } catch { return { _raw: text } }
}

async function ghlPost(path, apiKey, body = {}) {
  const res = await fetch(GHL_BASE + path, {
    method: 'POST',
    headers: ghlHeaders(apiKey),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  })
  const text = await res.text()
  try { return JSON.parse(text) } catch { return { _raw: text } }
}

const SMS_TYPES = new Set(['TYPE_PHONE', 'SMS', 'WHATSAPP'])
function isSms(conv) {
  return SMS_TYPES.has(conv.type) || SMS_TYPES.has(conv.lastMessageType)
}

exports.handler = async (event) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: cors, body: '' }

  try {
    const body      = JSON.parse(event.body || '{}')
    const { startDate, endDate } = body

    const apiKey     = process.env.GHL_API_KEY
    const locationId = process.env.GHL_LOCATION_ID

    if (!apiKey || !locationId) {
      return { statusCode: 500, headers: cors, body: JSON.stringify({ error: 'GHL credentials not set' }) }
    }

    const supabase = createClient(
      process.env.VITE_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    )

    const startTs  = new Date(startDate + 'T00:00:00Z').getTime()
    const endTs    = new Date(endDate   + 'T23:59:59Z').getTime()
    // Leave 4s buffer: 2s for upserts + 2s slack
    const deadline = Date.now() + 20000

    // ── Phase 1: Collect SMS conversations active in date range ──────────────
    const smsConvs = []
    let lastId     = null
    let keepGoing  = true
    let pages      = 0
    let partial    = false

    while (keepGoing && Date.now() < deadline) {
      const params = { locationId, limit: 100 }
      if (lastId) params.lastId = lastId

      const data = await ghlGet('/conversations/search', apiKey, params)
      const convs = data.conversations || data.data || []
      if (!convs.length) break

      for (const conv of convs) {
        const raw = conv.lastMessageDate || conv.dateUpdated || 0
        const ts  = typeof raw === 'number' ? raw : new Date(raw).getTime()
        if (ts < startTs) { keepGoing = false; break }
        if (ts > endTs || !isSms(conv)) continue
        smsConvs.push(conv)
      }

      if (convs.length < 100) keepGoing = false
      lastId = convs[convs.length - 1]?.id
      pages++
    }

    if (!smsConvs.length) {
      // Nothing found — write a zero row so the date appears in the table
      await supabase.from('ghl_sms_daily').upsert(
        { location_id: locationId, date: startDate, sent: 0, delivered: 0, failed: 0, replied: 0, opted_out: 0 },
        { onConflict: 'location_id,date' }
      )
      return {
        statusCode: 200, headers: cors,
        body: JSON.stringify({ conversations: 0, appointments: 0, pages, partial }),
      }
    }

    // ── Phase 2: Fetch messages per conversation in batches of 8 ─────────────
    // This gives us real message counts + delivery status (delivered / failed)
    // instead of counting 1 per conversation.
    let sent = 0, delivered = 0, failed = 0, replied = 0, optedOut = 0
    const campaignMap = {}

    const BATCH = 8
    for (let i = 0; i < smsConvs.length && Date.now() < deadline; i += BATCH) {
      const batch = smsConvs.slice(i, i + BATCH)

      const results = await Promise.allSettled(
        batch.map(c => ghlGet(`/conversations/${c.id}/messages`, apiKey, { limit: 100 }))
      )

      results.forEach((result, idx) => {
        const conv = batch[idx]
        const cam  = conv.campaignName || conv.workflowName || conv.sourceName || 'Uncategorised'
        if (!campaignMap[cam]) campaignMap[cam] = { sent: 0, delivered: 0, failed: 0, replied: 0, optedOut: 0 }

        if (conv.contactDnd || conv.dnd) {
          optedOut++
          campaignMap[cam].optedOut++
        }

        if (result.status === 'fulfilled') {
          const raw = result.value || {}
          const messages = Array.isArray(raw.messages)      ? raw.messages
                         : Array.isArray(raw.data)          ? raw.data
                         : Array.isArray(raw.lastMessages)  ? raw.lastMessages
                         : []
          let convSentCount = 0

          for (const m of messages) {
            const msgTs = typeof m.dateAdded === 'number' ? m.dateAdded : new Date(m.dateAdded || 0).getTime()
            if (msgTs < startTs || msgTs > endTs) continue

            const dir   = (m.direction || '').toString().toLowerCase()
            const isOut = dir === 'outbound' || m.direction === 1
            const isIn  = dir === 'inbound'  || m.direction === 0

            if (isOut) {
              sent++; convSentCount++; campaignMap[cam].sent++
              const st = (m.status || '').toLowerCase()
              if (st === 'delivered' || st === 'read') {
                delivered++
                campaignMap[cam].delivered++
              } else if (st === 'failed' || st === 'undelivered' || st === 'error') {
                failed++
                campaignMap[cam].failed++
              }
            }
            if (isIn) {
              replied++
              campaignMap[cam].replied++
            }
          }

          // If the messages endpoint returned data but nothing fell in this date range,
          // the conversation timestamps are mismatched — count 1 as fallback.
          if (convSentCount === 0) {
            sent++; campaignMap[cam].sent++
            if (conv.lastMessageDirection === 'inbound' || conv.contactLastMessage) {
              replied++; campaignMap[cam].replied++
            }
          }
        } else {
          // Message fetch timed out or errored — fall back to conversation-level count
          sent++; campaignMap[cam].sent++
          if (conv.lastMessageDirection === 'inbound' || conv.contactLastMessage) {
            replied++; campaignMap[cam].replied++
          }
        }
      })
    }

    // Mark partial if we didn't get through all convs before the deadline
    if (smsConvs.length > 0 && sent < smsConvs.length * 0.5) partial = true

    // ── Phase 3: Upsert daily summary ────────────────────────────────────────
    const { error: dailyErr } = await supabase
      .from('ghl_sms_daily')
      .upsert({
        location_id: locationId,
        date:        startDate,
        sent,
        delivered,
        failed,
        replied,
        opted_out:   optedOut,
      }, { onConflict: 'location_id,date' })

    if (dailyErr) throw new Error(`daily upsert: ${dailyErr.message}`)

    // ── Phase 4: Upsert campaign rows ─────────────────────────────────────────
    const campRows = Object.entries(campaignMap).map(([campaign, s]) => ({
      location_id: locationId,
      date:        startDate,
      campaign,
      sent:        s.sent,
      delivered:   s.delivered || 0,
      failed:      s.failed    || 0,
      replied:     s.replied,
      opted_out:   s.optedOut,
    }))

    if (campRows.length > 0) {
      const { error: campErr } = await supabase
        .from('ghl_sms_by_campaign')
        .upsert(campRows, { onConflict: 'location_id,date,campaign' })
      if (campErr) throw new Error(`campaign upsert: ${campErr.message}`)
    }

    // ── Phase 5: Appointments ─────────────────────────────────────────────────
    const apptData = await fetchAppointments(apiKey, locationId, startTs, endTs)
    const apptRows = apptData.map(e => {
      const rawStart = e.startTime || e.date || null
      return {
        location_id:    locationId,
        appointment_id: e.id,
        date:           rawStart ? new Date(rawStart).toISOString().slice(0, 10) : startDate,
        contact_name:   e.title || e.contactName || e.name || null,
        contact_id:     e.contactId || null,
        contact_email:  e.email || e.contactEmail || null,
        contact_phone:  e.phone || e.contactPhone || null,
        calendar:       e.calendarName || e.calendarId || null,
        start_time:     rawStart ? new Date(rawStart).toISOString() : null,
        status:         e.appointmentStatus || e.status || null,
      }
    })

    if (apptRows.length > 0) {
      await supabase
        .from('ghl_appointments')
        .upsert(apptRows, { onConflict: 'location_id,appointment_id' })
    }

    console.log(`GHL sync ${startDate}: convs=${smsConvs.length} sent=${sent} delivered=${delivered} failed=${failed} replied=${replied} campaigns=${campRows.length} appts=${apptRows.length} pages=${pages} partial=${partial}`)

    return {
      statusCode: 200,
      headers: cors,
      body: JSON.stringify({
        conversations: smsConvs.length,
        appointments:  apptRows.length,
        pages,
        partial,
      }),
    }
  } catch (err) {
    console.error('GHL sync error:', err.message)
    return {
      statusCode: 500,
      headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: err.message }),
    }
  }
}

async function fetchAppointments(apiKey, locationId, startTs, endTs) {
  try {
    const d = await ghlPost('/calendars/events/appointments', apiKey, { locationId, startTime: startTs, endTime: endTs })
    const e = d.events || d.appointments || d.data || []
    if (e.length) return e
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
