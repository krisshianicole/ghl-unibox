// Returns the phone numbers registered to the GHL location
const GHL_BASE = 'https://services.leadconnectorhq.com'

function ghlHeaders(apiKey) {
  return { Authorization: `Bearer ${apiKey}`, Version: '2021-07-28', 'Content-Type': 'application/json' }
}

exports.handler = async (event) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' }
  if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers: cors, body: '' }

  try {
    const apiKey     = process.env.GHL_API_KEY
    const locationId = process.env.GHL_LOCATION_ID
    if (!apiKey || !locationId) throw new Error('GHL credentials not configured')

    // Try the phone-numbers endpoint first
    const res  = await fetch(`${GHL_BASE}/phone-numbers/?locationId=${locationId}`, {
      headers: ghlHeaders(apiKey),
      signal:  AbortSignal.timeout(8000),
    })
    const text = await res.text()
    const json = JSON.parse(text)

    const numbers = (json.phoneNumbers || json.phones || json.data || []).map(p => ({
      id:     p.id,
      number: p.phoneNumber || p.number || p.phone || '',
      name:   p.friendlyName || p.name || '',
    })).filter(p => p.number)

    return {
      statusCode: 200,
      headers: cors,
      body: JSON.stringify({ numbers }),
    }
  } catch (err) {
    return {
      statusCode: 200, // don't hard-fail — just return empty
      headers: { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' },
      body: JSON.stringify({ numbers: [], error: err.message }),
    }
  }
}
