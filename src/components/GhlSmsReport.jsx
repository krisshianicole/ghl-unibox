import { useState, useEffect } from 'react'
import GhlUnibox from './GhlUnibox'

function today() { return new Date().toISOString().slice(0, 10) }
function daysAgo(n) {
  const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10)
}
function fmtDate(raw) {
  if (!raw) return '—'
  return new Date(raw).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
}

function StatCard({ label, value, sub, color }) {
  const colors = {
    blue:   'bg-blue-50   border-blue-200   text-blue-700',
    green:  'bg-green-50  border-green-200  text-green-700',
    orange: 'bg-orange-50 border-orange-200 text-orange-700',
    purple: 'bg-purple-50 border-purple-200 text-purple-700',
    teal:   'bg-teal-50   border-teal-200   text-teal-700',
  }
  return (
    <div className={`rounded-xl border-2 p-5 ${colors[color] || colors.blue}`}>
      <p className="text-xs font-semibold uppercase tracking-widest opacity-60">{label}</p>
      <p className="mt-2 text-4xl font-bold">{value ?? '—'}</p>
      {sub && <p className="mt-1 text-sm opacity-60">{sub}</p>}
    </div>
  )
}

function WorkflowStatusBadge({ status }) {
  const s = (status || '').toLowerCase()
  if (s === 'published' || s === 'active')
    return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700 border border-green-200">Active</span>
  if (s === 'draft')
    return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-700 border border-yellow-200">Draft</span>
  if (s === 'inactive' || s === 'paused')
    return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-500 border border-gray-200">Inactive</span>
  return status
    ? <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-500 border border-gray-200">{status}</span>
    : null
}

function ApptStatusBadge({ status }) {
  if (!status) return null
  const s = status.toLowerCase()
  if (s === 'confirmed' || s === 'booked')
    return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700 border border-green-200">Confirmed</span>
  if (s === 'cancelled' || s === 'canceled')
    return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700 border border-red-200">Cancelled</span>
  if (s === 'showed' || s === 'attended')
    return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-700 border border-blue-200">Showed</span>
  if (s === 'noshow' || s === 'no_show' || s === 'no-show')
    return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-orange-100 text-orange-700 border border-orange-200">No Show</span>
  return <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-gray-100 text-gray-500 border border-gray-200">{status}</span>
}

const TAG_COLORS = {
  'sms workflow': { bg: 'bg-blue-50',   border: 'border-blue-200',   text: 'text-blue-700',   dot: 'bg-blue-500'   },
  'sms replied':  { bg: 'bg-purple-50', border: 'border-purple-200', text: 'text-purple-700', dot: 'bg-purple-500' },
  'sms booked':   { bg: 'bg-green-50',  border: 'border-green-200',  text: 'text-green-700',  dot: 'bg-green-500'  },
}

export default function GhlSmsReport() {
  const [startDate, setStartDate] = useState(daysAgo(6))
  const [endDate,   setEndDate]   = useState(today())
  const [loading,   setLoading]   = useState(false)
  const [error,     setError]     = useState('')
  const [data,      setData]      = useState(null)
  const [search,    setSearch]    = useState('')
  const [subTab,    setSubTab]    = useState('analytics')

  const [workflows,        setWorkflows]        = useState(null)
  const [workflowsLoading, setWorkflowsLoading] = useState(false)

  const [tagData,        setTagData]        = useState(null)
  const [tagsLoading,    setTagsLoading]    = useState(false)
  const [expandedTag,    setExpandedTag]    = useState(null) // which tag's contact list is open

  async function fetchReport() {
    setLoading(true)
    setError('')
    try {
      const res  = await fetch('/.netlify/functions/ghl', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ startDate, endDate }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to fetch GHL data')
      setData(json)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (subTab === 'analytics') {
      if (workflows === null && !workflowsLoading) loadWorkflows()
      if (tagData   === null && !tagsLoading)    loadTags()
    }
  }, [subTab]) // eslint-disable-line react-hooks/exhaustive-deps

  async function loadWorkflows() {
    setWorkflowsLoading(true)
    try {
      const res  = await fetch('/.netlify/functions/ghl-workflows')
      const json = await res.json()
      setWorkflows(json.workflows || [])
    } catch (_) {
      setWorkflows([])
    } finally {
      setWorkflowsLoading(false)
    }
  }

  async function loadTags() {
    setTagsLoading(true)
    try {
      const res  = await fetch('/.netlify/functions/ghl-tags')
      const json = await res.json()
      setTagData(json.tags || [])
    } catch (_) {
      setTagData([])
    } finally {
      setTagsLoading(false)
    }
  }

  // ── Merge GHL workflows list with campaign metrics ─────────────────────────
  const mergedWorkflows = (() => {
    const wfList    = workflows || []
    const campaigns = data?.campaigns || []

    function findMetrics(workflowName) {
      const wn = workflowName.toLowerCase()
      return campaigns.find(c => {
        const cn = c.campaign.toLowerCase()
        return cn !== 'other' && (wn.includes(cn) || cn.includes(wn))
      }) || null
    }

    const rows = wfList.map(w => ({
      id:      w.id,
      name:    w.name,
      status:  w.status,
      metrics: findMetrics(w.name),
    }))

    // Append unmatched campaigns (but exclude the generic "Other" bucket)
    const matchedCampaigns = new Set(rows.map(r => r.metrics?.campaign).filter(Boolean))
    const unmatched = campaigns.filter(c => c.campaign !== 'Other' && !matchedCampaigns.has(c.campaign))
    for (const c of unmatched) {
      rows.push({ id: null, name: c.campaign, status: null, metrics: c })
    }

    return rows.sort((a, b) => (b.metrics?.sent || 0) - (a.metrics?.sent || 0))
  })()

  const rangeLabel = startDate === endDate ? startDate : `${startDate} – ${endDate}`

  const filteredMeetings = (data?.meetings || []).filter(m => {
    if (!search) return true
    const q = search.toLowerCase()
    return (
      m.contactName?.toLowerCase().includes(q)  ||
      m.contactPhone?.toLowerCase().includes(q) ||
      m.contactEmail?.toLowerCase().includes(q) ||
      m.calendar?.toLowerCase().includes(q)     ||
      m.status?.toLowerCase().includes(q)
    )
  })

  return (
    <div className="space-y-6">

      {/* Sub-tab navigation */}
      <div className="flex gap-1 border-b border-gray-200 -mb-2">
        {[
          { id: 'analytics', label: '📊 Analytics' },
          { id: 'unibox',    label: '📥 Unibox' },
        ].map(t => (
          <button key={t.id} onClick={() => setSubTab(t.id)}
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
              subTab === t.id ? 'border-blue-600 text-blue-600' : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >{t.label}</button>
        ))}
      </div>

      {/* ── Unibox ── */}
      {subTab === 'unibox' && <GhlUnibox />}

      {/* ── Analytics ── */}
      {subTab === 'analytics' && <>

        {/* Controls */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label className="text-sm text-gray-500">From</label>
            <input type="date" value={startDate} max={endDate}
              onChange={e => setStartDate(e.target.value)}
              className="bg-white border border-gray-200 text-gray-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-300"
            />
          </div>
          <div className="flex items-center gap-2">
            <label className="text-sm text-gray-500">To</label>
            <input type="date" value={endDate} min={startDate}
              onChange={e => setEndDate(e.target.value)}
              className="bg-white border border-gray-200 text-gray-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-300"
            />
          </div>
          <button onClick={fetchReport} disabled={loading}
            className="px-4 py-2 bg-ccm-primary hover:bg-ccm-primary-hover text-white text-sm font-semibold rounded-lg disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-[0_0_16px_rgba(32,92,255,0.3)]"
          >
            {loading
              ? <span className="flex items-center gap-2">
                  <svg className="animate-spin w-3.5 h-3.5" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
                  </svg>
                  Fetching from GHL…
                </span>
              : '⟳ Load Report'}
          </button>
          {error && <span className="text-sm text-red-500">{error}</span>}
          {data && (
            <span className="text-sm text-gray-400 flex items-center gap-1.5">
              {data.partial && <span title="Date range too large to fully scan" className="text-orange-400">⚠ partial</span>}
              {data.debug?.conversations} SMS convs scanned
            </span>
          )}
        </div>

        {!data && !loading && (
          <div className="rounded-xl border border-gray-200 bg-white p-12 text-center text-gray-400">
            Select a date range and click <strong>⟳ Load Report</strong> — fetched live from GHL.
          </div>
        )}

        {data && <>

          {/* ── Stat cards ── */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            <StatCard label="SMS Sent"    value={data.stats.sent}                                                    color="blue"   />
            <StatCard label="Replied"     value={data.stats.replied}     sub={`${data.stats.replyRate}% reply rate`} color="purple" />
            <StatCard label="Positive 🎯" value={data.stats.positive}    sub="interested responses"                 color="green"  />
            <StatCard label="Booked 📅"   value={data.stats.booked}      sub="appointments in range"                color="teal"   />
            <StatCard label="Opted Out"   value={data.stats.optedOut}                                               color="orange" />
          </div>

          {/* ── Daily Breakdown ── */}
          <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100">
              <h2 className="font-semibold text-gray-800">Daily Breakdown</h2>
              <p className="text-xs text-gray-400 mt-0.5">Sent = conversations started that day · Replied = inbound replies received that day</p>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-400 uppercase text-xs tracking-wide">
                <tr>
                  <th className="px-5 py-3 text-left">Date</th>
                  <th className="px-4 py-3 text-right">SMS Sent</th>
                  <th className="px-4 py-3 text-right">Replied</th>
                  <th className="px-4 py-3 text-right">Reply Rate</th>
                  <th className="px-4 py-3 text-right">Positive</th>
                  <th className="px-4 py-3 text-right">Opted Out</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {(!data.daily || data.daily.length === 0) && (
                  <tr><td colSpan={6} className="px-5 py-6 text-center text-gray-400">No data for this range.</td></tr>
                )}
                {(data.daily || []).map(row => (
                  <tr key={row.date} className="hover:bg-gray-50 transition-colors">
                    <td className="px-5 py-3 font-medium text-gray-700">{row.date}</td>
                    <td className="px-4 py-3 text-right text-gray-600">{(row.sent || 0).toLocaleString()}</td>
                    <td className="px-4 py-3 text-right text-purple-600 font-medium">{row.replied || 0}</td>
                    <td className="px-4 py-3 text-right text-gray-500">
                      {row.sent > 0 ? ((row.replied / row.sent) * 100).toFixed(1) : '0.0'}%
                    </td>
                    <td className="px-4 py-3 text-right text-green-600 font-medium">{row.positive || 0}</td>
                    <td className="px-4 py-3 text-right text-orange-600 font-medium">{row.optedOut || 0}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* ── SMS Workflows ── */}
          <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h2 className="font-semibold text-gray-800">SMS Workflows</h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  {rangeLabel} · metrics from conversations attributed to each workflow
                </p>
              </div>
              <button onClick={loadWorkflows} disabled={workflowsLoading}
                className="text-xs text-blue-600 hover:text-blue-800 disabled:opacity-40 transition-colors">
                {workflowsLoading ? 'Loading…' : '↻ Refresh'}
              </button>
            </div>
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-400 uppercase text-xs tracking-wide">
                <tr>
                  <th className="px-5 py-3 text-left">Workflow</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  <th className="px-4 py-3 text-right">Sent</th>
                  <th className="px-4 py-3 text-right">Replied</th>
                  <th className="px-4 py-3 text-right">Reply Rate</th>
                  <th className="px-4 py-3 text-right">Positive</th>
                  <th className="px-4 py-3 text-right">Opted Out</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {mergedWorkflows.length === 0 && (
                  <tr><td colSpan={7} className="px-5 py-6 text-center text-gray-400">
                    {workflowsLoading ? 'Loading workflows…' : 'No SMS workflows found.'}
                  </td></tr>
                )}
                {mergedWorkflows.map((row, i) => {
                  const m = row.metrics
                  return (
                    <tr key={row.id || i} className="hover:bg-gray-50 transition-colors">
                      <td className="px-5 py-3 font-medium text-gray-800 max-w-[240px]">
                        <p className="truncate">{row.name}</p>
                      </td>
                      <td className="px-4 py-3">
                        {row.status ? <WorkflowStatusBadge status={row.status} /> : <span className="text-gray-300 text-xs">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-600 font-medium">
                        {m ? m.sent.toLocaleString() : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right text-purple-600 font-medium">
                        {m ? m.replied : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right text-gray-500">
                        {m && m.sent > 0 ? ((m.replied / m.sent) * 100).toFixed(1) + '%' : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right text-green-600 font-medium">
                        {m ? m.positive : <span className="text-gray-300">—</span>}
                      </td>
                      <td className="px-4 py-3 text-right text-orange-600 font-medium">
                        {m ? m.optedOut : <span className="text-gray-300">—</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

        </>} {/* end data && <> */}

        {/* ── SMS Tag Tracker ── (always visible on analytics tab) */}
        <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between">
            <div>
              <h2 className="font-semibold text-gray-800">SMS Tag Tracker</h2>
              <p className="text-xs text-gray-400 mt-0.5">Contacts tagged with SMS workflow, replied, or booked tags in GHL</p>
            </div>
            <button onClick={loadTags} disabled={tagsLoading}
              className="text-xs text-blue-600 hover:text-blue-800 disabled:opacity-40 transition-colors">
              {tagsLoading ? 'Loading…' : '↻ Refresh'}
            </button>
          </div>

          {tagsLoading && (
            <div className="px-5 py-8 text-center text-gray-400 text-sm">Loading tag data from GHL…</div>
          )}

          {!tagsLoading && tagData && (
            <div className="divide-y divide-gray-100">
              {tagData.map(t => {
                const clr     = TAG_COLORS[t.tag] || TAG_COLORS['sms workflow']
                const isOpen  = expandedTag === t.tag
                return (
                  <div key={t.tag}>
                    {/* Tag summary row */}
                    <button
                      onClick={() => setExpandedTag(isOpen ? null : t.tag)}
                      className="w-full flex items-center justify-between px-5 py-4 hover:bg-gray-50 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${clr.dot}`} />
                        <span className="font-medium text-gray-800 capitalize">{t.tag}</span>
                        <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold border ${clr.bg} ${clr.border} ${clr.text}`}>
                          {t.count.toLocaleString()} contacts
                        </span>
                      </div>
                      <svg
                        className={`w-4 h-4 text-gray-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                        fill="none" stroke="currentColor" viewBox="0 0 24 24"
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7"/>
                      </svg>
                    </button>

                    {/* Expanded contact list */}
                    {isOpen && (
                      <div className="border-t border-gray-100">
                        {t.contacts.length === 0 ? (
                          <p className="px-5 py-4 text-sm text-gray-400">No contacts with this tag found.</p>
                        ) : (
                          <table className="w-full text-sm">
                            <thead className="bg-gray-50 text-gray-400 uppercase text-xs tracking-wide">
                              <tr>
                                <th className="px-5 py-2 text-left">Name</th>
                                <th className="px-4 py-2 text-left">Phone</th>
                                <th className="px-4 py-2 text-left">Email</th>
                                <th className="px-4 py-2 text-left">Date Added</th>
                                <th className="px-4 py-2 text-left">Tags</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                              {t.contacts.map((c, i) => (
                                <tr key={c.id || i} className="hover:bg-gray-50 transition-colors">
                                  <td className="px-5 py-2 font-medium text-gray-800">{c.name}</td>
                                  <td className="px-4 py-2 text-gray-500 text-xs">{c.phone || '—'}</td>
                                  <td className="px-4 py-2 text-gray-500 text-xs max-w-[180px] truncate">{c.email || '—'}</td>
                                  <td className="px-4 py-2 text-gray-500 text-xs whitespace-nowrap">{fmtDate(c.dateAdded)}</td>
                                  <td className="px-4 py-2">
                                    <div className="flex flex-wrap gap-1">
                                      {(c.tags || []).map((tag, ti) => {
                                        const tc = TAG_COLORS[tag.toLowerCase()] || null
                                        return tc ? (
                                          <span key={ti} className={`inline-flex px-1.5 py-0.5 rounded text-xs font-medium border ${tc.bg} ${tc.border} ${tc.text}`}>
                                            {tag}
                                          </span>
                                        ) : (
                                          <span key={ti} className="inline-flex px-1.5 py-0.5 rounded text-xs font-medium border bg-gray-50 border-gray-200 text-gray-500">
                                            {tag}
                                          </span>
                                        )
                                      })}
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                        {t.count > t.contacts.length && (
                          <p className="px-5 py-3 text-xs text-gray-400 border-t border-gray-100">
                            Showing first {t.contacts.length} of {t.count.toLocaleString()} contacts.
          </p>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {!tagsLoading && !tagData && (
            <div className="px-5 py-8 text-center text-gray-400 text-sm">
              Click <strong>↻ Refresh</strong> to load tag data.
            </div>
          )}
        </div>

        {/* ── Meeting Bookings ── */}
        {data && (
          <div className="rounded-xl border border-gray-200 bg-white overflow-hidden">
            <div className="px-5 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-semibold text-gray-800">
                  Meetings Booked
                  <span className="ml-2 text-sm font-normal text-gray-400">{filteredMeetings.length} total</span>
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">Appointments booked or scheduled within this date range · 📱 = contact also had an SMS conversation</p>
              </div>
              <input type="text" placeholder="Search name, calendar…"
                value={search} onChange={e => setSearch(e.target.value)}
                className="bg-gray-50 border border-gray-200 text-gray-800 placeholder-gray-400 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-blue-300 w-56"
              />
            </div>
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-400 uppercase text-xs tracking-wide">
                <tr>
                  <th className="px-5 py-3 text-left">Contact</th>
                  <th className="px-4 py-3 text-left">Calendar</th>
                  <th className="px-4 py-3 text-left">Booked On</th>
                  <th className="px-4 py-3 text-left">Appt Time</th>
                  <th className="px-4 py-3 text-left">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredMeetings.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-gray-400">
                      {data.meetings?.length === 0
                        ? 'No meetings booked by SMS contacts in this range.'
                        : 'No meetings match your search.'}
                    </td>
                  </tr>
                )}
                {filteredMeetings.map((m, i) => (
                  <tr key={m.id || i} className="hover:bg-gray-50 transition-colors">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-1.5">
                        <p className="font-medium text-gray-800">{m.contactName}</p>
                        {m.fromSms && <span title="This contact also had an SMS conversation" className="text-blue-400 text-xs">📱</span>}
                      </div>
                      <p className="text-xs text-gray-400">{m.contactPhone || m.contactEmail}</p>
                    </td>
                    <td className="px-4 py-3 text-gray-500 max-w-[140px] truncate">{m.calendar || '—'}</td>
                    <td className="px-4 py-3 text-gray-700 text-xs font-medium whitespace-nowrap">
                      {m.bookedAt ? new Date(m.bookedAt).toLocaleDateString() : <span className="text-gray-300">—</span>}
                    </td>
                    <td className="px-4 py-3 text-gray-400 text-xs whitespace-nowrap">
                      {m.startTime ? new Date(m.startTime).toLocaleDateString() : '—'}
                    </td>
                    <td className="px-4 py-3"><ApptStatusBadge status={m.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

      </>} {/* end analytics tab */}
    </div>
  )
}
