import React, { useState } from 'react'
import type { ComfyNodeDef, FaceSpec, NodeInput } from '../../types/node.types'
import { useProjectStore } from '../../store/projectStore'
import { Button } from '../ui/button'
import { Switch } from '../ui/switch'
import { Label } from '../ui/label'
import { Input } from '../ui/input'
import { ChevronDown, ChevronUp, Pin, Plus, Minus, Dices, Smile, X, icons as lucideIcons } from 'lucide-react'
import { FACE_ICONS } from '../../../../main/generators/faceIcons'
import { cn } from '../../lib/utils'

const ICON_NAMES = Object.keys(FACE_ICONS)
const toPascal = (n: string): string => n.split('-').map((s) => s[0].toUpperCase() + s.slice(1)).join('')
const iconComp = (n: string): React.ComponentType<{ size?: number | string; className?: string }> | undefined =>
  lucideIcons[toPascal(n) as keyof typeof lucideIcons]

const WIDGET_TYPES = new Set(['INT', 'FLOAT', 'STRING', 'BOOLEAN', 'COMBO', 'SEED'])

type Slot = 'head' | 'settings' | 'native'

interface FaceTabProps {
  node: ComfyNodeDef
}

export function FaceTab({ node }: FaceTabProps): JSX.Element {
  const { updateNode } = useProjectStore()
  const face: FaceSpec = node.face ?? { enabled: false, head: [], settings: [], seed: false }
  const accent = face.accent ?? '#7c5cff'
  const [iconPickerFor, setIconPickerFor] = useState<string | null>(null)

  const widgets = node.inputs.filter((i) => !i.forceInput && WIDGET_TYPES.has(i.type))

  function setFace(patch: Partial<FaceSpec>): void {
    updateNode(node.id, { face: { ...face, ...patch } })
  }

  function slotOf(name: string): Slot {
    if (face.head.some((h) => h.name === name)) return 'head'
    if (face.settings.includes(name)) return 'settings'
    return 'native'
  }

  function assign(name: string, slot: Slot): void {
    const head = face.head.filter((h) => h.name !== name)
    const settings = face.settings.filter((s) => s !== name)
    if (slot === 'head') head.push({ name })
    else if (slot === 'settings') settings.push(name)
    setFace({ head, settings })
  }

  function move(name: string, slot: Slot, dir: -1 | 1): void {
    if (slot === 'head') {
      const idx = face.head.findIndex((h) => h.name === name)
      const j = idx + dir
      if (idx < 0 || j < 0 || j >= face.head.length) return
      const head = [...face.head]
      ;[head[idx], head[j]] = [head[j], head[idx]]
      setFace({ head })
    } else {
      const idx = face.settings.indexOf(name)
      const j = idx + dir
      if (idx < 0 || j < 0 || j >= face.settings.length) return
      const settings = [...face.settings]
      ;[settings[idx], settings[j]] = [settings[j], settings[idx]]
      setFace({ settings })
    }
  }

  function setKind(name: string, seg: boolean): void {
    setFace({
      head: face.head.map((h) => (h.name === name ? { ...h, kind: seg ? 'seg' : 'mirror' } : h))
    })
  }

  function setIcon(name: string, icon: string | undefined): void {
    setFace({
      head: face.head.map((h) => (h.name === name ? { ...h, icon } : h))
    })
  }

  const widgetByName = (n: string): NodeInput | undefined => widgets.find((w) => w.name === n)
  const isCombo = (w?: NodeInput): boolean => w?.type === 'COMBO' || w?.type === 'BOOLEAN'

  return (
    <div className="p-4 space-y-4 overflow-y-auto">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-slate-200">Custom Face</h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            DOM panel rendered inside the node — widgets are hidden and mirrored into the face.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Label className="text-xs text-slate-400">Enabled</Label>
          <Switch
            checked={face.enabled}
            onCheckedChange={(v) => setFace({ enabled: v })}
          />
        </div>
      </div>

      {!face.enabled && (
        <p className="text-xs text-muted-foreground">
          Enable to design the node face. Exports <code className="font-mono">web/js/faces.js</code> with the pack.
        </p>
      )}

      {face.enabled && (
        <div className="grid grid-cols-2 gap-4 items-start">
          {/* ── editor ── */}
          <div className="space-y-2">
            {widgets.length === 0 && (
              <p className="text-xs text-muted-foreground">No widget inputs — add INT/FLOAT/STRING/BOOLEAN/COMBO inputs first.</p>
            )}

            {widgets.map((w) => {
              const slot = slotOf(w.name)
              const headIdx = face.head.findIndex((h) => h.name === w.name)
              const setIdx = face.settings.indexOf(w.name)
              const headItem = face.head[headIdx]
              return (
                <div
                  key={w.id}
                  className="flex items-center gap-2 rounded-md border border-slate-700 bg-slate-800/40 px-2.5 py-1.5"
                >
                  <span className="font-mono text-xs text-slate-200 flex-1 truncate">{w.name}</span>

                  {slot === 'head' && (
                    <>
                      <button
                        className={cn(
                          'h-6 w-6 rounded border flex items-center justify-center',
                          headItem?.icon ? 'border-violet-500/60 text-violet-300' : 'border-slate-700 text-slate-500'
                        )}
                        title={headItem?.icon ?? 'Pick icon'}
                        onClick={() => setIconPickerFor(iconPickerFor === w.name ? null : w.name)}
                      >
                        {headItem?.icon && iconComp(headItem.icon)
                          ? React.createElement(iconComp(headItem.icon)!, { size: 12 })
                          : <Smile size={12} />}
                      </button>
                      {isCombo(w) && (
                        <button
                          className={cn(
                            'px-1.5 py-0.5 rounded text-[10px] border',
                            headItem?.kind === 'seg'
                              ? 'border-violet-500 text-violet-300 bg-violet-600/20'
                              : 'border-slate-700 text-slate-500'
                          )}
                          title="Segmented bar instead of dropdown"
                          onClick={() => setKind(w.name, headItem?.kind !== 'seg')}
                        >
                          seg
                        </button>
                      )}
                      <OrderButtons
                        onUp={() => move(w.name, 'head', -1)}
                        onDown={() => move(w.name, 'head', 1)}
                        first={headIdx === 0}
                        last={headIdx === face.head.length - 1}
                      />
                    </>
                  )}
                  {slot === 'settings' && (
                    <OrderButtons
                      onUp={() => move(w.name, 'settings', -1)}
                      onDown={() => move(w.name, 'settings', 1)}
                      first={setIdx === 0}
                      last={setIdx === face.settings.length - 1}
                    />
                  )}

                  <div className="flex rounded-md border border-slate-700 overflow-hidden">
                    {(['head', 'settings', 'native'] as Slot[]).map((s) => (
                      <button
                        key={s}
                        className={cn(
                          'px-2 py-1 text-[10px] uppercase tracking-wide transition-colors',
                          slot === s
                            ? s === 'head'
                              ? 'bg-violet-600/40 text-violet-200'
                              : s === 'settings'
                                ? 'bg-slate-600/60 text-slate-200'
                                : 'bg-slate-700/60 text-slate-300'
                            : 'text-slate-500 hover:text-slate-300'
                        )}
                        onClick={() => assign(w.name, s)}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}

            {iconPickerFor && (
              <div className="rounded-md border border-slate-700 bg-slate-800/60 p-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-wide text-slate-500">
                    Icon for <span className="font-mono text-slate-300">{iconPickerFor}</span>
                  </span>
                  <button
                    className="text-slate-500 hover:text-slate-300"
                    onClick={() => { setIcon(iconPickerFor, undefined); setIconPickerFor(null) }}
                    title="No icon"
                  >
                    <X size={12} />
                  </button>
                </div>
                <div className="grid grid-cols-8 gap-1">
                  {ICON_NAMES.map((n) => {
                    const C = iconComp(n)
                    if (!C) return null
                    const cur = face.head.find((h) => h.name === iconPickerFor)?.icon === n
                    return (
                      <button
                        key={n}
                        title={n}
                        className={cn(
                          'h-7 w-7 rounded border flex items-center justify-center',
                          cur ? 'border-violet-500 bg-violet-600/20 text-violet-300' : 'border-slate-700 text-slate-400 hover:text-slate-200 hover:border-slate-600'
                        )}
                        onClick={() => { setIcon(iconPickerFor, n); setIconPickerFor(null) }}
                      >
                        <C size={13} />
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="flex items-center gap-3 pt-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Switch checked={face.seed} onCheckedChange={(v) => setFace({ seed: v })} />
                <Label className="text-xs text-slate-400">Seed row</Label>
              </div>
              <div className="flex items-center gap-2">
                <Label className="text-xs text-slate-400">Font</Label>
                <Input
                  value={face.font ?? ''}
                  onChange={(e) => setFace({ font: e.target.value || undefined })}
                  placeholder="Inter"
                  className="h-6 w-40 font-mono text-xs"
                  list="face-fonts"
                />
                <datalist id="face-fonts">
                  <option value="Inter" />
                  <option value="'JetBrains Mono'" />
                  <option value="'JetBrainsMono Nerd Font'" />
                  <option value="system-ui" />
                  <option value="ui-monospace" />
                </datalist>
              </div>
              <div className="flex items-center gap-2 ml-auto">
                <Label className="text-xs text-slate-400">Accent</Label>
                <input
                  type="color"
                  value={accent}
                  onChange={(e) => setFace({ accent: e.target.value })}
                  className="h-6 w-8 rounded border border-slate-700 bg-transparent cursor-pointer"
                  style={{ colorScheme: 'dark' }}
                />
              </div>
            </div>
          </div>

          {/* ── live preview ── */}
          <div className="rounded-lg border border-slate-700 bg-[#161616] p-3">
            <p className="text-[10px] uppercase tracking-wide text-slate-500 mb-2">Face preview</p>
            <FacePreview face={face} accent={accent} widgetByName={widgetByName} />
          </div>
        </div>
      )}
    </div>
  )
}

function OrderButtons({
  onUp,
  onDown,
  first,
  last
}: {
  onUp: () => void
  onDown: () => void
  first: boolean
  last: boolean
}): JSX.Element {
  return (
    <div className="flex gap-0.5">
      <Button variant="ghost" size="icon" className="h-5 w-5" disabled={first} onClick={onUp}>
        <ChevronUp className="h-3 w-3" />
      </Button>
      <Button variant="ghost" size="icon" className="h-5 w-5" disabled={last} onClick={onDown}>
        <ChevronDown className="h-3 w-3" />
      </Button>
    </div>
  )
}

function FacePreview({
  face,
  accent,
  widgetByName
}: {
  face: FaceSpec
  accent: string
  widgetByName: (n: string) => NodeInput | undefined
}): JSX.Element {
  const fieldStyle: React.CSSProperties = {
    background: '#141414',
    border: '1px solid #2a2a2a',
    borderRadius: 6,
    padding: '4px 8px',
    fontSize: 11,
    fontFamily: 'ui-monospace, monospace',
    color: '#d9d9d9',
    flex: 1,
    minWidth: 0
  }
  const lblStyle: React.CSSProperties = {
    color: '#8a8a8a',
    fontSize: 10,
    minWidth: 64,
    flexShrink: 0
  }

  const renderControl = (name: string, kind?: 'mirror' | 'seg'): React.ReactNode => {
    const w = widgetByName(name)
    const options = w?.widget?.comboOptions
    if (kind === 'seg' && (options?.length || w?.type === 'BOOLEAN')) {
      const vals = w?.type === 'BOOLEAN' ? ['off', 'on'] : (options ?? []).slice(0, 6)
      const cur = String(w?.widget?.default ?? vals[0])
      return (
        <div style={{ ...fieldStyle, display: 'flex', gap: 2, padding: 2 }}>
          {vals.map((v) => (
            <span
              key={v}
              style={{
                flex: 1,
                textAlign: 'center',
                padding: '3px 4px',
                borderRadius: 4,
                fontSize: 10,
                background: String(v) === cur ? accent : 'transparent',
                color: String(v) === cur ? '#fff' : '#8a8a8a',
                overflow: 'hidden',
                whiteSpace: 'nowrap',
                textOverflow: 'ellipsis'
              }}
            >
              {v}
            </span>
          ))}
        </div>
      )
    }
    if (options?.length) {
      return <div style={fieldStyle}>{String(w?.widget?.default ?? options[0])} ▾</div>
    }
    if (w?.type === 'BOOLEAN') {
      return <span style={{ width: 12, height: 12, borderRadius: 3, border: `1px solid ${accent}`, background: '#141414', display: 'inline-block' }} />
    }
    return <div style={fieldStyle}>{String(w?.widget?.default ?? '')}</div>
  }

  return (
    <div
      style={{
        background: '#1a1a1a',
        border: '1px solid #2a2a2a',
        borderRadius: 8,
        padding: 8,
        display: 'flex',
        flexDirection: 'column',
        gap: 6,
        fontFamily: face.font || undefined
      }}
    >
      {face.head.map((h) => {
        const Ic = h.icon ? iconComp(h.icon) : undefined
        return (
          <div key={h.name} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ ...lblStyle, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              {Ic && <span style={{ color: accent, display: 'inline-flex' }}><Ic size={11} /></span>}
              {h.name.replace(/_/g, ' ')}
            </span>
            {renderControl(h.name, h.kind)}
          </div>
        )
      })}

      {face.seed && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={lblStyle}>seed</span>
          <div style={fieldStyle}>0</div>
          <div style={{ ...fieldStyle, flex: '0 0 auto', display: 'flex', gap: 2, padding: 2 }}>
            {[Pin, Plus, Minus, Dices].map((Icon, i) => (
              <span
                key={i}
                style={{
                  padding: '3px 5px',
                  borderRadius: 4,
                  background: i === 3 ? accent : 'transparent',
                  color: i === 3 ? '#fff' : '#8a8a8a',
                  display: 'flex'
                }}
              >
                <Icon size={11} />
              </span>
            ))}
          </div>
        </div>
      )}

      {face.settings.length > 0 && (
        <div style={{ borderTop: '1px solid #2a2a2a', paddingTop: 4 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#8a8a8a', fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.4 }}>
            <span>▶</span>
            <span>Settings</span>
            <span style={{ marginLeft: 'auto' }}>{face.settings.length}</span>
          </div>
        </div>
      )}
    </div>
  )
}
