import React, { useEffect, useState } from 'react'

interface UpdateState {
  latest?: string
  releaseUrl?: string
  downloadUrl?: string
  zipUrl?: string
  newApp?: string
  auto?: boolean
  phase?: 'ready' | 'downloading' | 'done'
  percent?: number
  err?: string
}

export function UpdateBanner(): JSX.Element | null {
  const [update, setUpdate] = useState<UpdateState | null>(null)

  useEffect(() => {
    let mounted = true
    window.electronAPI
      .checkUpdates()
      .then((r) => {
        if (!mounted) return
        if (r && !r.upToDate && !r.error) setUpdate({ ...r, phase: 'ready' })
      })
      .catch(() => {})
    const off = window.electronAPI.onUpdateEvent((e) => {
      setUpdate((u) => {
        if (!u) return u
        if (e.type === 'progress') return { ...u, percent: e.percent }
        if (e.type === 'downloaded') return { ...u, phase: 'done' }
        if (e.type === 'error') return { ...u, err: e.error }
        return u
      })
    })
    return () => {
      mounted = false
      off?.()
    }
  }, [])

  if (!update) return null

  return (
    <div className="flex items-center justify-center gap-3 bg-amber-500/10 border-b border-amber-500/30 px-3 py-1.5 text-xs text-amber-300 select-none">
      <span>Comfy Node Designer v{update.latest ?? ''} is available</span>
      {update.phase === 'done' ? (
        <button
          className="font-semibold text-amber-400 hover:underline"
          onClick={() => window.electronAPI.installUpdate(update.newApp)}
        >
          Restart to update
        </button>
      ) : update.auto ? (
        update.phase === 'downloading' ? (
          <span>{update.percent ?? 0}%</span>
        ) : (
          <button
            className="font-semibold text-amber-400 hover:underline"
            onClick={async () => {
              setUpdate({ ...update, phase: 'downloading', percent: 0 })
              const r = await window.electronAPI.downloadUpdate(update.zipUrl)
              if (r.ok && r.newApp) setUpdate((u) => (u ? { ...u, phase: 'done', newApp: r.newApp } : u))
              else if (!r.ok) setUpdate((u) => (u ? { ...u, phase: 'ready', err: r.error } : u))
            }}
          >
            Download
          </button>
        )
      ) : update.downloadUrl ? (
        <button
          className="font-semibold text-amber-400 hover:underline"
          onClick={() => window.electronAPI.openExternal(update.downloadUrl!)}
        >
          Download
        </button>
      ) : null}
      {update.err && (
        <span className="text-red-400 truncate max-w-64" title={update.err}>
          {update.err}
        </span>
      )}
      {update.releaseUrl && (
        <button
          className="text-amber-500/70 hover:text-amber-300 hover:underline"
          onClick={() => window.electronAPI.openExternal(update.releaseUrl!)}
        >
          Details
        </button>
      )}
      <button
        className="text-amber-500/50 hover:text-amber-300 ml-1"
        onClick={() => setUpdate(null)}
        title="Dismiss"
      >
        ✕
      </button>
    </div>
  )
}
