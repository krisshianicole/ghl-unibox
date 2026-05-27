import GhlSmsReport from './components/GhlSmsReport.jsx'

export default function App() {
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-[#060609] border-b border-white/10 shadow-sm px-6 py-4 flex items-center gap-3">
        <img src="/ccm-logo.png" alt="Logo" className="h-7 w-auto" onError={e => e.target.style.display='none'} />
        <span className="text-white font-bold text-lg">GHL SMS Dashboard</span>
      </header>
      <main className="max-w-[1400px] mx-auto px-6 py-8">
        <GhlSmsReport />
      </main>
    </div>
  )
}
