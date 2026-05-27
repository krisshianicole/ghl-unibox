// Real-time GHL webhook receiver.
// Every time GHL sends, delivers, fails, or receives an SMS it fires this endpoint.
// We store each event in ghl_messages so analytics are always accurate without syncing.
//
// Setup (one-time):
//   GHL → Settings → Integrations → Webhooks → Add Webhook
//   URL: https://ccmdashboard.netlify.app/.netlify/functions/ghl-webhook
//   Events to select: OutboundMessage, InboundMessage, ConversationUnreadUpdate (optional)

const { createClient } = require('@supabase/supabase-js')

exports.handler = async (event) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: cors, body: '' }
  if (event.httpMethod !== 'POST') return { statusCode: 405, headers: cors, body: JSON.stringify({ error: 'Method not allowed' }) }

  try {
    const payload = JSON.parse(event.body || '{}')
    const type    = payload.type || payload.event || ''

    // Only process message events — ignore everything else silently
    const isOutbound = type === 'OutboundMessage' || type === 'outbound_message'
    const isInbound  = type === 'InboundMessage'  || type === 'inbound_message'
    if (!isOutbound && !isInbound) {
      return { statusCode: 200, headers: cors, body: JSON.stringify({ ok: true, skipped: type }) }
    }

    // GHL wraps the real data under different keys depending on version
    const msg  = payload.message || payload.data || payload
    const conv = payload.conversation || {}

    const locationId     = msg.locationId  || conv.locationId  || payload.locationId  || process.env.GHL_LOCATION_ID
    const messageId      = msg.messageId   || msg.id           || payload.messageId
    const conversationId = msg.conversationId || conv.id        || payload.conversationId
    const contactId      = msg.contactId   || conv.contactId   || payload.contactId   || ''
    const direction      = isInbound ? 'inbound' : 'outbound'
    const status         = (msg.status || '').toLowerCase() || (isInbound ? 'received' : 'sent')
    const body           = msg.body || msg.message || msg.text || ''
    const dateAdded      = msg.dateAdded || msg.createdAt || new Date().toISOString()
    const campaign       = msg.campaignName || msg.workflowName || conv.campaignName || conv.workflowName || null

    if (!messageId || !locationId) {
      // Can't store without these — return 200 so GHL doesn't retry endlessly
      console.warn('GHL webhook: missing messageId or locationId', JSON.stringify(payload).slice(0, 300))
      return { statusCode: 200, headers: cors, body: JSON.stringify({ ok: true, warning: 'missing ids' }) }
    }

    const supabase = createClient(
      process.env.VITE_SUPABASE_URL,
      process.env.SUPABASE_SERVICE_ROLE_KEY
    )

    // Upsert so re-deliveries / status updates overwrite stale rows
    const { error } = await supabase
      .from('ghl_messages')
      .upsert({
        location_id:      locationId,
        message_id:       messageId,
        conversation_id:  conversationId,
        contact_id:       contactId,
        direction,
        status,
        body,
        campaign:         campaign || null,
        date_sent:        new Date(dateAdded).toISOString(),
      }, { onConflict: 'location_id,message_id' })

    if (error) {
      console.error('GHL webhook upsert error:', error.message)
      // Still return 200 so GHL doesn't keep retrying (we log the error)
    }

    return { statusCode: 200, headers: cors, body: JSON.stringify({ ok: true }) }
  } catch (err) {
    console.error('GHL webhook error:', err.message)
    return { statusCode: 200, headers: cors, body: JSON.stringify({ ok: true, warning: err.message }) }
  }
}
