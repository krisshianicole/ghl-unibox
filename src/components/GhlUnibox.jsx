import { useState, useEffect, useRef, useCallback } from 'react'

// ── Helpers ───────────────────────────────────────────────────────────────────
function timeAgo(raw) {
  if (!raw) return ''
  const ts   = typeof raw === 'number' ? raw : new Date(raw).getTime()
  const diff = Date.now() - ts
  const mins = Math.floor(diff / 60000)
  if (mins < 1)  return 'just now'
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24)  return `${hrs}h ago`
  return new Date(ts).toLocaleDateString([], { month: 'short', day: 'numeric' })
}
function fmtTime(raw) {
  if (!raw) return ''
  const ts = typeof raw === 'number' ? raw : new Date(raw).getTime()
  return new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
}
function fmtDate(raw) {
  if (!raw) return '—'
  return new Date(raw).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' })
}

const AVATAR_COLORS = [
  'bg-blue-500','bg-purple-500','bg-green-500','bg-pink-500',
  'bg-orange-500','bg-teal-500','bg-indigo-500','bg-red-500',
]
function avatarColor(name = '') {
  let h = 0; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffff
  return AVATAR_COLORS[h % AVATAR_COLORS.length]
}
function initials(name = '') {
  const p = name.trim().split(/\s+/)
  return p.length >= 2 ? (p[0][0] + p[p.length-1][0]).toUpperCase() : (name[0] || '?').toUpperCase()
}

function StatusIcon({ status }) {
  if (status === 'delivered' || status === 'read')
    return <svg className="w-3 h-3 text-blue-200 ml-0.5 inline shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4.5 12.75l6 6 9-13.5"/></svg>
  if (status === 'failed' || status === 'undelivered' || status === 'error')
    return <svg className="w-3 h-3 text-red-300 ml-0.5 inline shrink-0" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd"/></svg>
  if (status === 'sent')
    return <svg className="w-3 h-3 text-blue-200 ml-0.5 inline shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M4.5 12.75l6 6 9-13.5"/></svg>
  return null
}

// ── Preset tags + tag pill ─────────────────────────────────────────────────────
const PRESET_TAGS = ['sms workflow', 'sms replied', 'sms booked']

const TAG_STYLE = {
  'sms booked':   'bg-green-100 text-green-700 border-green-200',
  'sms replied':  'bg-purple-100 text-purple-700 border-purple-200',
  'sms workflow': 'bg-blue-100 text-blue-700 border-blue-200',
}
function tagStyle(tag) {
  return TAG_STYLE[(tag||'').toLowerCase()] || 'bg-gray-100 text-gray-600 border-gray-200'
}

function TagPill({ tag, onRemove }) {
  return (
    <span className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-medium border ${tagStyle(tag)}`}>
      {tag}
      {onRemove && <button onClick={onRemove} className="ml-0.5 hover:opacity-60 leading-none font-bold">×</button>}
    </span>
  )
}

// ── Tag selector dropdown (shared by filter bar + contact panel) ───────────────
function TagDropdown({ appliedTags = [], onSelect, onCreateAndApply, onClose, excludeApplied = false }) {
  const [creating,   setCreating]   = useState(false)
  const [newTagText, setNewTagText] = useState('')
  const ref = useRef(null)

  // Close on outside click
  useEffect(() => {
    function handler(e) { if (ref.current && !ref.current.contains(e.target)) onClose() }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [onClose])

  const available = excludeApplied
    ? PRESET_TAGS.filter(t => !appliedTags.map(a => a.toLowerCase()).includes(t))
    : PRESET_TAGS

  async function handleCreate() {
    const t = newTagText.trim()
    if (!t) return
    await onCreateAndApply(t)
    setNewTagText(''); setCreating(false); onClose()
  }

  return (
    <div ref={ref} className="absolute z-50 mt-1 w-52 bg-white border border-gray-200 rounded-xl shadow-lg py-1 text-xs">
      {available.map(tag => (
        <button key={tag} onClick={() => { onSelect(tag); onClose() }}
          className="w-full flex items-center gap-2 px-3 py-2 hover:bg-gray-50 text-left transition-colors">
          <span className={`inline-flex px-1.5 py-0.5 rounded border text-[10px] font-medium ${tagStyle(tag)}`}>{tag}</span>
        </button>
      ))}
      <div className="border-t border-gray-100 mt-1 pt-1">
        {!creating ? (
          <button onClick={() => setCreating(true)}
            className="w-full flex items-center gap-2 px-3 py-2 hover:bg-gray-50 text-left text-gray-500 transition-colors">
            <span className="w-4 h-4 rounded-full bg-gray-100 flex items-center justify-center text-gray-400 font-bold text-xs shrink-0">+</span>
            Create new tag
          </button>
        ) : (
          <div className="px-3 py-2 flex gap-1.5">
            <input autoFocus value={newTagText} onChange={e => setNewTagText(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleCreate(); if (e.key === 'Escape') setCreating(false) }}
              placeholder="Tag name…"
              className="flex-1 border border-gray-200 rounded px-2 py-1 text-xs focus:outline-none focus:border-blue-300 min-w-0"
            />
            <button onClick={handleCreate} disabled={!newTagText.trim()}
              className="px-2 py-1 bg-blue-600 text-white rounded text-[10px] font-semibold disabled:opacity-40 hover:bg-blue-700">
              Add
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

// ── Filter tab definitions ────────────────────────────────────────────────────
// filterMode = which ghl-conversations filter to apply
// tagFilter  = also filter by this tag server-side
const FILTERS = [
  { id: 'all',        label: 'All SMS',        filterMode: 'all',      tagFilter: '' },
  { id: 'positive',   label: '✅ Positive',    filterMode: 'positive', tagFilter: '' },
  { id: 'replied',    label: '↩ Replied',      filterMode: 'replied',  tagFilter: '' },
  { id: 'noreply',    label: '→ No Reply',     filterMode: 'noreply',  tagFilter: '' },
  { id: 'smsreplied', label: '📲 SMS Replied', filterMode: 'all',      tagFilter: 'sms replied'  },
  { id: 'smsbooking', label: '📅 SMS Booked',   filterMode: 'all',      tagFilter: 'sms booked'   },
]

const AUTO_REFRESH_SECS = 60

// ── Contact panel (right sidebar) ──────────────────────────────────────────────
function ContactPanel({ contact, onUpdate }) {
  const [editing,     setEditing]     = useState(false)
  const [saving,      setSaving]      = useState(false)
  const [saveMsg,     setSaveMsg]     = useState('')
  const [form,        setForm]        = useState({})
  const [tagSaving,   setTagSaving]   = useState(false)
  const [localTags,   setLocalTags]   = useState([])
  const [showTagDrop, setShowTagDrop] = useState(false)

  useEffect(() => {
    setEditing(false); setForm({}); setSaveMsg(''); setShowTagDrop(false)
    setLocalTags(contact?.tags || [])
  }, [contact?.id])

  if (!contact) return (
    <div className="w-56 shrink-0 border-l border-gray-100 flex items-center justify-center text-xs text-gray-300 bg-gray-50/50">
      Loading…
    </div>
  )

  async function saveTags(tags) {
    setTagSaving(true)
    try {
      const res  = await fetch('/.netlify/functions/ghl-contact-update', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contactId: contact.id, updates: { tags } }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed')
      const updated = json.contact?.tags || tags
      setLocalTags(updated)
      if (onUpdate) onUpdate({ ...contact, tags: updated })
    } catch (err) { setSaveMsg('✗ ' + err.message); setTimeout(() => setSaveMsg(''), 3000) }
    finally { setTagSaving(false) }
  }

  function addTag(tag) {
    const t = tag.trim().toLowerCase()
    if (!t || localTags.map(x => x.toLowerCase()).includes(t)) return
    const next = [...localTags, tag.trim()]
    setLocalTags(next); saveTags(next)
  }
  function removeTag(tag) {
    const next = localTags.filter(t => t !== tag)
    setLocalTags(next); saveTags(next)
  }

  function startEdit() {
    setForm({ firstName: contact.firstName||'', lastName: contact.lastName||'', email: contact.email||'', phone: contact.phone||'', companyName: contact.companyName||'', timezone: contact.timezone||'' })
    setEditing(true)
  }
  async function saveEdit() {
    setSaving(true); setSaveMsg('')
    try {
      const res  = await fetch('/.netlify/functions/ghl-contact-update', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contactId: contact.id, updates: form }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Save failed')
      setSaveMsg('✓ Saved'); setEditing(false)
      if (onUpdate) onUpdate(json.contact)
      setTimeout(() => setSaveMsg(''), 2000)
    } catch (err) { setSaveMsg('✗ ' + err.message) }
    finally { setSaving(false) }
  }

  const field = (label, val, key) => (
    <div key={key}>
      <p className="text-[9px] uppercase tracking-wider text-gray-400 font-semibold mb-0.5">{label}</p>
      {editing
        ? <input value={form[key]||''} onChange={e => setForm(f => ({...f,[key]:e.target.value}))}
            className="w-full text-xs border border-gray-200 rounded px-1.5 py-1 focus:outline-none focus:border-blue-300"/>
        : <p className="text-xs text-gray-700 break-all">{val || <span className="text-gray-300">—</span>}</p>}
    </div>
  )

  return (
    <div className="w-56 shrink-0 border-l border-gray-100 overflow-y-auto bg-gray-50/40 flex flex-col text-xs">
      {/* Header */}
      <div className="px-3 py-2 border-b border-gray-100 flex items-center justify-between shrink-0">
        <span className="text-[9px] font-semibold text-gray-400 uppercase tracking-wider">Contact</span>
        {!editing
          ? <button onClick={startEdit} className="text-[10px] text-blue-600 hover:text-blue-800">Edit</button>
          : <div className="flex gap-2">
              <button onClick={() => setEditing(false)} className="text-[10px] text-gray-400">Cancel</button>
              <button onClick={saveEdit} disabled={saving} className="text-[10px] text-blue-600 font-semibold disabled:opacity-40">{saving?'…':'Save'}</button>
            </div>}
      </div>
      {saveMsg && <div className={`px-3 py-1 text-[10px] ${saveMsg.startsWith('✓')?'text-green-600 bg-green-50':'text-red-600 bg-red-50'}`}>{saveMsg}</div>}

      {/* Avatar */}
      <div className="px-3 pt-3 pb-2 flex flex-col items-center gap-1.5 border-b border-gray-100">
        <div className={`w-12 h-12 rounded-full ${avatarColor(contact.name)} flex items-center justify-center text-white text-sm font-bold`}>{initials(contact.name)}</div>
        <p className="font-semibold text-gray-800 text-center text-xs leading-tight">{contact.name}</p>
        {contact.companyName && <p className="text-[10px] text-gray-400 text-center">{contact.companyName}</p>}
        {contact.dnd && <span className="inline-flex px-1.5 py-0.5 rounded-full text-[10px] bg-orange-100 text-orange-700 border border-orange-200">⊘ DND</span>}
      </div>

      {/* Tags — dropdown to add */}
      <div className="px-3 py-2 border-b border-gray-100 relative">
        <div className="flex items-center justify-between mb-1.5">
          <p className="text-[9px] uppercase tracking-wider text-gray-400 font-semibold">Tags</p>
          <button onClick={() => setShowTagDrop(v => !v)} disabled={tagSaving}
            className="text-[9px] text-blue-600 hover:text-blue-800 flex items-center gap-0.5 disabled:opacity-40">
            + Add tag
          </button>
        </div>
        <div className="flex flex-wrap gap-1">
          {localTags.length === 0 && <span className="text-[10px] text-gray-300">No tags</span>}
          {localTags.map((t, i) => <TagPill key={i} tag={t} onRemove={tagSaving ? undefined : () => removeTag(t)} />)}
        </div>
        {showTagDrop && (
          <TagDropdown
            appliedTags={localTags}
            excludeApplied
            onSelect={tag => { addTag(tag) }}
            onCreateAndApply={tag => addTag(tag)}
            onClose={() => setShowTagDrop(false)}
          />
        )}
      </div>

      {/* Fields */}
      <div className="px-3 py-2 space-y-2 border-b border-gray-100">
        {field('Phone',      contact.phone,       'phone')}
        {field('Email',      contact.email,       'email')}
        {field('Company',    contact.companyName, 'companyName')}
        {field('First Name', contact.firstName,   'firstName')}
        {field('Last Name',  contact.lastName,    'lastName')}
      </div>

      {(contact.city || contact.state || contact.country || contact.timezone) && (
        <div className="px-3 py-2 space-y-2 border-b border-gray-100">
          {contact.city     && <div><p className="text-[9px] uppercase tracking-wider text-gray-400 font-semibold">City</p><p className="text-xs text-gray-700">{contact.city}</p></div>}
          {contact.state    && <div><p className="text-[9px] uppercase tracking-wider text-gray-400 font-semibold">State</p><p className="text-xs text-gray-700">{contact.state}</p></div>}
          {contact.country  && <div><p className="text-[9px] uppercase tracking-wider text-gray-400 font-semibold">Country</p><p className="text-xs text-gray-700">{contact.country}</p></div>}
          {contact.timezone && <div><p className="text-[9px] uppercase tracking-wider text-gray-400 font-semibold">Timezone</p><p className="text-xs text-gray-700">{contact.timezone}</p></div>}
        </div>
      )}

      <div className="px-3 py-2 space-y-2 border-b border-gray-100">
        {contact.source && <div><p className="text-[9px] uppercase tracking-wider text-gray-400 font-semibold">Source</p><p className="text-xs text-gray-700">{contact.source}</p></div>}
        <div><p className="text-[9px] uppercase tracking-wider text-gray-400 font-semibold">Date Added</p><p className="text-xs text-gray-700">{fmtDate(contact.dateAdded)}</p></div>
      </div>

      {contact.customFields?.length > 0 && (
        <div className="px-3 py-2 space-y-2 border-b border-gray-100">
          <p className="text-[9px] uppercase tracking-wider text-gray-400 font-semibold">Custom Fields</p>
          {contact.customFields.map((f, i) => (
            <div key={i}><p className="text-[9px] text-gray-400 capitalize">{f.key.replace(/_/g,' ')}</p><p className="text-xs text-gray-700 break-all">{f.value}</p></div>
          ))}
        </div>
      )}

      {contact.id && (
        <div className="px-3 py-2 mt-auto border-t border-gray-100">
          <a href={`https://app.gohighlevel.com/contacts/${contact.id}`} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-1 text-[10px] text-blue-600 hover:text-blue-800">
            <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"/></svg>
            Open in GHL
          </a>
        </div>
      )}
    </div>
  )
}

// ── Conversation row ───────────────────────────────────────────────────────────
function ConvRow({ conv, selected, onClick }) {
  const isInbound = conv.lastDirection === 'inbound'
  return (
    <button onClick={onClick}
      className={`w-full text-left px-3 py-2.5 border-b border-gray-100 hover:bg-blue-50/50 transition-colors ${
        selected ? 'bg-blue-50 border-l-[3px] border-l-blue-500' : 'border-l-[3px] border-l-transparent'
      }`}>
      <div className="flex items-start gap-2.5">
        <div className={`w-8 h-8 rounded-full shrink-0 ${avatarColor(conv.contactName)} flex items-center justify-center text-white text-[11px] font-bold mt-0.5`}>
          {initials(conv.contactName)}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1">
            <div className="flex items-center gap-1 min-w-0">
              <span className={`text-xs font-semibold truncate ${conv.unreadCount>0?'text-gray-900':'text-gray-700'}`}>{conv.contactName}</span>
              {conv.isPositive && <span className="text-green-500 shrink-0 text-[10px]">✅</span>}
              {conv.dnd        && <span className="text-orange-400 shrink-0 text-[10px]">⊘</span>}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {conv.unreadCount>0 && <span className="bg-blue-500 text-white text-[9px] font-bold rounded-full min-w-[14px] h-3.5 flex items-center justify-center px-0.5">{conv.unreadCount>9?'9+':conv.unreadCount}</span>}
              <span className="text-[9px] text-gray-400 whitespace-nowrap">{timeAgo(conv.lastDate)}</span>
            </div>
          </div>
          <p className="text-[10px] text-gray-400">{conv.contactPhone || conv.contactEmail}</p>
          <p className={`text-[10px] mt-0.5 line-clamp-1 ${isInbound?'text-gray-700 font-medium':'text-gray-400'}`}>
            {isInbound?'← ':'→ '}{conv.lastMessage||<em className="opacity-40">No preview</em>}
          </p>
          {conv.tags?.length>0 && (
            <div className="flex flex-wrap gap-0.5 mt-1">
              {conv.tags.slice(0,2).map((t,i) => <TagPill key={i} tag={t} />)}
              {conv.tags.length>2 && <span className="text-[9px] text-gray-400">+{conv.tags.length-2}</span>}
            </div>
          )}
        </div>
      </div>
    </button>
  )
}

// ── Reply box ──────────────────────────────────────────────────────────────────
function ReplyBox({ conv, fromNumber, onSent }) {
  const [text,    setText]    = useState('')
  const [sending, setSending] = useState(false)
  const [error,   setError]   = useState('')
  const maxLen = 1600

  async function send() {
    if (!text.trim() || sending) return
    setSending(true); setError('')
    try {
      const res  = await fetch('/.netlify/functions/ghl-reply', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId: conv.id, contactId: conv.contactId, message: text.trim() }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to send')
      setText('')
      if (onSent) onSent()
    } catch (err) { setError(err.message) }
    finally { setSending(false) }
  }

  return (
    <div className="border-t border-gray-200 bg-white px-3 py-2 shrink-0">
      {/* FROM number */}
      {fromNumber && (
        <div className="flex items-center gap-1 mb-1.5">
          <span className="text-[9px] text-gray-400 uppercase tracking-wide font-semibold">From:</span>
          <span className="text-[10px] text-gray-600 font-medium">{fromNumber}</span>
        </div>
      )}
      {error && <p className="text-[10px] text-red-500 mb-1">{error}</p>}
      <div className="flex gap-2 items-end">
        <div className="flex-1 relative">
          <textarea value={text} onChange={e => setText(e.target.value.slice(0, maxLen))}
            onKeyDown={e => { if (e.key==='Enter' && (e.metaKey||e.ctrlKey)) send() }}
            placeholder="Type your SMS reply… (Cmd+Enter to send)"
            rows={2}
            className="w-full text-xs border border-gray-200 rounded-lg px-2.5 py-2 focus:outline-none focus:border-blue-300 resize-none leading-relaxed"
          />
          <span className={`absolute bottom-1.5 right-2 text-[9px] ${text.length>maxLen*.9?'text-orange-400':'text-gray-300'}`}>{text.length}/{maxLen}</span>
        </div>
        <button onClick={send} disabled={!text.trim()||sending}
          className="flex items-center gap-1 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg disabled:opacity-40 transition-colors shrink-0">
          {sending
            ? <svg className="animate-spin w-3.5 h-3.5" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>
            : <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"/></svg>}
          Send
        </button>
      </div>
    </div>
  )
}

// ── Main component ─────────────────────────────────────────────────────────────
export default function GhlUnibox() {
  const [activeFilter,  setActiveFilter]  = useState(FILTERS[0])
  const [customTag,     setCustomTag]     = useState('')      // extra tag filter (from "By Tag" button)
  const [showTagDrop,   setShowTagDrop]   = useState(false)
  const [search,        setSearch]        = useState('')
  const [searchInput,   setSearchInput]   = useState('')
  const [convs,         setConvs]         = useState([])
  const [loadingConvs,  setLoadingConvs]  = useState(false)
  const [hasMore,       setHasMore]       = useState(false)
  const [nextLastId,    setNextLastId]    = useState(null)
  const [convsError,    setConvsError]    = useState('')
  const [lastRefreshed, setLastRefreshed] = useState(null)
  const [showPanel,     setShowPanel]     = useState(true)
  const [fromNumbers,   setFromNumbers]   = useState([])

  const [selectedConv,  setSelectedConv]  = useState(null)
  const [thread,        setThread]        = useState(null)
  const [loadingThread, setLoadingThread] = useState(false)
  const [threadError,   setThreadError]   = useState('')
  const [isRead,        setIsRead]        = useState(true)
  const [markingRead,   setMarkingRead]   = useState(false)

  const threadBottomRef = useRef(null)
  const autoRefreshRef  = useRef(null)

  // Derive actual filter params from active tab + optional custom tag
  const filterMode = activeFilter.filterMode
  const tagFilter  = activeFilter.tagFilter || customTag

  // Fetch FROM phone numbers once on mount
  useEffect(() => {
    fetch('/.netlify/functions/ghl-phone')
      .then(r => r.json())
      .then(j => setFromNumbers(j.numbers || []))
      .catch(() => {})
  }, [])

  // ── Load conversations ────────────────────────────────────────────────────
  const loadConvs = useCallback(async (opts = {}) => {
    const { append = false, lastId = null, silent = false, _autoRetry = 0 } = opts
    if (!silent) setLoadingConvs(true)
    if (!append) setConvsError('')
    try {
      const res  = await fetch('/.netlify/functions/ghl-conversations', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filter: filterMode, search, lastId, tagFilter }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed')

      let newUniqueCount = 0
      setConvs(prev => {
        const merged = append
          ? [...prev, ...json.conversations]
          : json.conversations
        // Dedup by contactId — keep only the most recent conversation per contact
        const byContact = new Map()
        for (const c of merged) {
          const key = c.contactId || c.id
          if (!byContact.has(key)) {
            byContact.set(key, c)
          } else {
            // Keep whichever has the newer lastDate
            const existing = byContact.get(key)
            const existTs = existing.lastDate ? new Date(existing.lastDate).getTime() : 0
            const newTs   = c.lastDate        ? new Date(c.lastDate).getTime()        : 0
            if (newTs > existTs) byContact.set(key, c)
          }
        }
        const result = Array.from(byContact.values())
        newUniqueCount = result.length - prev.length
        return result
      })
      setHasMore(json.hasMore)
      setNextLastId(json.nextLastId)
      setLastRefreshed(Date.now())

      // Auto-retry: if we appended but got 0 new unique contacts, keep scanning
      if (append && newUniqueCount === 0 && json.hasMore && json.nextLastId && _autoRetry < 4) {
        setTimeout(() => {
          loadConvs({ append: true, lastId: json.nextLastId, silent, _autoRetry: _autoRetry + 1 })
        }, 100)
        return // keep spinner running via the next call
      }
    } catch (err) {
      if (!silent) setConvsError(err.message)
    } finally {
      if (!silent) setLoadingConvs(false)
    }
  }, [filterMode, search, tagFilter])

  useEffect(() => {
    setConvs([]); setSelectedConv(null); setThread(null)
    loadConvs()
  }, [filterMode, search, tagFilter]) // eslint-disable-line

  useEffect(() => {
    clearInterval(autoRefreshRef.current)
    autoRefreshRef.current = setInterval(() => loadConvs({ silent: true }), AUTO_REFRESH_SECS * 1000)
    return () => clearInterval(autoRefreshRef.current)
  }, [loadConvs])

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 400)
    return () => clearTimeout(t)
  }, [searchInput])

  // ── Open conversation / thread ────────────────────────────────────────────
  async function openConversation(conv) {
    setSelectedConv(conv); setThread(null); setThreadError('')
    setLoadingThread(true); setIsRead(conv.unreadCount === 0)
    try {
      const res  = await fetch('/.netlify/functions/ghl-thread', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId: conv.id, contactId: conv.contactId }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed')
      setThread(json)
    } catch (err) { setThreadError(err.message) }
    finally { setLoadingThread(false) }
  }

  useEffect(() => {
    if (thread) setTimeout(() => threadBottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50)
  }, [thread])

  async function toggleRead() {
    if (!selectedConv || markingRead) return
    setMarkingRead(true)
    const next = !isRead
    try {
      await fetch('/.netlify/functions/ghl-mark-read', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ conversationId: selectedConv.id, read: next }),
      })
      setIsRead(next)
      setConvs(prev => prev.map(c => c.id === selectedConv.id ? { ...c, unreadCount: next ? 0 : 1 } : c))
    } catch (_) {}
    finally { setMarkingRead(false) }
  }

  // ── Last refreshed label ──────────────────────────────────────────────────
  const [, setTick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setTick(n => n+1), 10000)
    return () => clearInterval(t)
  }, [])
  const lastRefreshedLabel = (() => {
    if (!lastRefreshed) return ''
    const s = Math.floor((Date.now() - lastRefreshed) / 1000)
    if (s < 30) return 'just now'
    if (s < 120) return `${s}s ago`
    return `${Math.floor(s/60)}m ago`
  })()

  const fromNumber = fromNumbers[0]?.number || ''

  return (
    <div className="rounded-xl border border-gray-200 bg-white overflow-hidden flex flex-col" style={{ height: '72vh', minHeight: 480 }}>

      {/* ── Top bar ── */}
      <div className="border-b border-gray-100 px-3 py-2 flex flex-wrap items-center gap-2 shrink-0 bg-gray-50/80">
        {/* Filter tabs */}
        <div className="flex gap-1 flex-wrap">
          {FILTERS.map(f => (
            <button key={f.id} onClick={() => { setActiveFilter(f); setCustomTag('') }}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap ${
                activeFilter.id === f.id && !customTag
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
              }`}>{f.label}</button>
          ))}

          {/* By Tag button with dropdown */}
          <div className="relative">
            <button onClick={() => setShowTagDrop(v => !v)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap flex items-center gap-1 ${
                customTag ? 'bg-indigo-600 text-white shadow-sm' : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
              }`}>
              🏷 {customTag || 'By Tag'}
              {customTag && (
                <span onClick={e => { e.stopPropagation(); setCustomTag(''); setShowTagDrop(false) }}
                  className="ml-0.5 hover:opacity-70 font-bold">×</span>
              )}
            </button>
            {showTagDrop && (
              <TagDropdown
                appliedTags={customTag ? [customTag] : []}
                onSelect={tag => { setCustomTag(tag); setActiveFilter(FILTERS[0]); setShowTagDrop(false) }}
                onCreateAndApply={tag => { setCustomTag(tag); setActiveFilter(FILTERS[0]); setShowTagDrop(false) }}
                onClose={() => setShowTagDrop(false)}
              />
            )}
          </div>
        </div>

        {/* Search */}
        <div className="relative ml-auto">
          <svg className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
          <input type="text" placeholder="Search name or phone…" value={searchInput} onChange={e => setSearchInput(e.target.value)}
            className="pl-7 pr-2 py-1 text-[11px] bg-white border border-gray-200 rounded-lg focus:outline-none focus:border-blue-300 w-40" />
        </div>

        <div className="flex items-center gap-1.5 text-[10px] text-gray-400">
          {lastRefreshedLabel && <span title={`Auto-refreshes every ${AUTO_REFRESH_SECS}s`}>↻ {lastRefreshedLabel}</span>}
          <button onClick={() => loadConvs()} disabled={loadingConvs}
            className="p-1 text-gray-400 hover:text-gray-600 disabled:opacity-40" title="Refresh now">
            <svg className={`w-3.5 h-3.5 ${loadingConvs?'animate-spin':''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"/>
            </svg>
          </button>
        </div>
      </div>

      {/* ── Body ── */}
      <div className="flex flex-1 min-h-0">

        {/* Left: conversation list */}
        <div className="w-64 shrink-0 border-r border-gray-100 overflow-y-auto flex flex-col">
          {convsError && <p className="px-3 py-2 text-[10px] text-red-500">{convsError}</p>}
          {!loadingConvs && convs.length === 0 && !convsError && (
            <div className="flex-1 flex flex-col items-center justify-center text-[11px] text-gray-400 text-center px-4 py-8 gap-2">
              {activeFilter.id === 'positive' ? <><span className="text-xl">🔍</span><p>No positive responses found.</p><p className="text-gray-300">Scanning up to 3,000 convs…</p></>
                : (tagFilter) ? <><span className="text-xl">🏷</span><p>No conversations with tag</p><p className="font-medium text-gray-600">"{tagFilter}"</p></>
                : <p>No conversations match this filter.</p>}
            </div>
          )}

          {convs.map(conv => (
            <ConvRow key={conv.id} conv={conv} selected={selectedConv?.id === conv.id} onClick={() => openConversation(conv)} />
          ))}

          {loadingConvs && (
            <div className="px-3 py-3 flex items-center gap-2 text-[10px] text-gray-400">
              <svg className="animate-spin w-3 h-3" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>
              {activeFilter.id === 'positive' ? 'Scanning…' : 'Loading…'}
            </div>
          )}

          {hasMore && !loadingConvs && (
            <button onClick={() => loadConvs({ append: true, lastId: nextLastId })}
              className="mx-3 my-2 py-1.5 text-[10px] text-blue-600 border border-blue-200 rounded-lg hover:bg-blue-50 transition-colors">
              Load more
            </button>
          )}
        </div>

        {/* Center: thread */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {!selectedConv ? (
            <div className="flex-1 flex flex-col items-center justify-center text-gray-300 gap-2">
              <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"/></svg>
              <p className="text-xs">Select a conversation</p>
            </div>
          ) : (
            <>
              {/* Thread header */}
              <div className="px-3 py-2 border-b border-gray-100 flex items-center gap-2 shrink-0 bg-white">
                <div className={`w-7 h-7 rounded-full shrink-0 ${avatarColor(selectedConv.contactName)} flex items-center justify-center text-white text-[10px] font-bold`}>
                  {initials(selectedConv.contactName)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="font-semibold text-gray-800 text-xs">{selectedConv.contactName}</p>
                    {selectedConv.isPositive && <span className="inline-flex px-1 py-0.5 rounded text-[9px] font-medium bg-green-100 text-green-700 border border-green-200">✅ Positive</span>}
                    {selectedConv.dnd        && <span className="inline-flex px-1 py-0.5 rounded text-[9px] font-medium bg-orange-100 text-orange-700 border border-orange-200">⊘ DND</span>}
                  </div>
                  <p className="text-[10px] text-gray-400">{selectedConv.contactPhone || selectedConv.contactEmail}</p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {thread?.messages?.length > 0 && <span className="text-[10px] text-gray-400">{thread.messages.length} msgs</span>}
                  <button onClick={toggleRead} disabled={markingRead} title={isRead ? 'Mark as unread' : 'Mark as read'}
                    className={`p-1 rounded-md text-[10px] flex items-center gap-0.5 border transition-colors disabled:opacity-40 ${
                      isRead ? 'text-gray-400 border-gray-200 hover:bg-gray-100' : 'text-blue-600 border-blue-200 bg-blue-50 hover:bg-blue-100'
                    }`}>
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"/></svg>
                    {isRead ? 'Unread' : 'Read'}
                  </button>
                  <button onClick={() => setShowPanel(v => !v)}
                    className="p-1 rounded-md text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors" title={showPanel ? 'Hide info' : 'Show info'}>
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
                  </button>
                </div>
              </div>

              {/* Messages */}
              <div className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-3 space-y-2 bg-gray-50/30">
                {loadingThread && (
                  <div className="flex items-center justify-center gap-2 py-8 text-[11px] text-gray-400">
                    <svg className="animate-spin w-3.5 h-3.5" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>
                    Loading messages…
                  </div>
                )}
                {threadError && <div className="text-center text-[11px] text-red-400 py-6">{threadError}</div>}

                {thread?.messages?.map((m, i) => {
                  const isOut = m.direction === 'outbound' || m.direction === '1'
                  return (
                    <div key={m.id || i} className={`flex ${isOut ? 'justify-end' : 'justify-start'}`}>
                      <div className={`max-w-[75%] min-w-0 flex flex-col gap-0.5 ${isOut ? 'items-end' : 'items-start'}`}>
                        <div className={`rounded-2xl px-3 py-2 text-xs leading-relaxed break-words overflow-hidden ${
                          isOut ? 'bg-blue-600 text-white rounded-br-sm' : 'bg-white text-gray-800 rounded-bl-sm border border-gray-200 shadow-sm'
                        }`} style={{ wordBreak: 'break-word', overflowWrap: 'anywhere' }}>
                          <p className="whitespace-pre-wrap">{m.body || <em className="opacity-40">Media message</em>}</p>
                        </div>
                        <div className={`flex items-center gap-0.5 px-1 text-[9px] text-gray-400 ${isOut ? 'flex-row-reverse' : ''}`}>
                          <span>{fmtTime(m.dateAdded)}</span>
                          {isOut && <StatusIcon status={m.status} />}
                        </div>
                      </div>
                    </div>
                  )
                })}

                {thread?.messages?.length === 0 && !loadingThread && (
                  <div className="text-center text-[11px] text-gray-400 py-6">No messages in this conversation.</div>
                )}
                <div ref={threadBottomRef} />
              </div>

              {/* Reply box */}
              <ReplyBox conv={selectedConv} fromNumber={fromNumber} onSent={() => openConversation(selectedConv)} />
            </>
          )}
        </div>

        {/* Right: contact panel */}
        {selectedConv && showPanel && (
          <ContactPanel
            contact={thread?.contact || null}
            onUpdate={updated => {
              setConvs(prev => prev.map(c => c.id === selectedConv.id
                ? { ...c, contactName: updated.name||c.contactName, contactPhone: updated.phone||c.contactPhone, tags: updated.tags||c.tags }
                : c))
              setSelectedConv(prev => prev ? { ...prev, contactName: updated.name||prev.contactName } : prev)
              setThread(prev => prev ? { ...prev, contact: { ...prev.contact, ...updated } } : prev)
            }}
          />
        )}
      </div>
    </div>
  )
}
