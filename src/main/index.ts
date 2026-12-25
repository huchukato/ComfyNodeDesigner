import { app, BrowserWindow, dialog, ipcMain, nativeImage, net, Notification, safeStorage, shell } from 'electron'
import { join } from 'path'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { spawn, spawnSync } from 'child_process'
import { autoUpdater } from 'electron-updater'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import {
  handleSaveProject,
  handleLoadProject,
  handleLoadProjectFromPath,
  handleExportCode,
  handleExportToPath,
  handleSaveApiKey,
  handleGetApiKeys,
  handleSaveSettings,
  handleLoadSettings,
  handleImportNodeFolder,
  handleImportNodeFile
} from './ipc/fileHandlers'
import { handleGenerateLLM, handleGenerateLLMChat, handleTestConnection, handleFetchOllamaModels, handleFetchOllamaPs, handleFetchGroqModels, abortRequest } from './ipc/llmHandlers'
import type { LLMProvider } from '../renderer/src/types/llm.types'

function createWindow(): BrowserWindow {
  const iconPath = is.dev
    ? join(__dirname, '../../img/icon.png')
    : join(process.resourcesPath, 'icon.png')

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    icon: iconPath,
    titleBarStyle: 'hiddenInset',
    titleBarOverlay: {
      color: '#0f172a',
      symbolColor: '#94a3b8',
      height: 36
    },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      nodeIntegration: false,
      contextIsolation: true
    }
  })

  win.on('ready-to-show', () => win.show())

  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

const manualUpdateCheck = async (): Promise<Record<string, unknown>> => {
  try {
    const res = await net.fetch('https://api.github.com/repos/huchukato/ComfyNodeDesigner/releases/latest', {
      headers: { 'User-Agent': 'ComfyNodeDesigner' }
    })
    if (!res.ok) return { error: `HTTP ${res.status}` }
    const rel = (await res.json()) as {
      tag_name?: string
      html_url?: string
      body?: string
      assets?: { name: string; browser_download_url: string }[]
    }
    const latest = String(rel.tag_name ?? '').replace(/^v/, '')
    const current = app.getVersion()
    const newer = (() => {
      const a = latest.split('.').map(Number)
      const b = current.split('.').map(Number)
      for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0)
      return false
    })()
    if (!latest || !newer) return { upToDate: true, current, latest }
    const pick = (re: RegExp) =>
      (rel.assets ?? []).find((a) => re.test(a.name))?.browser_download_url
    const downloadUrl =
      process.platform === 'darwin'
        ? pick(/\.dmg$/)
        : process.platform === 'win32'
          ? pick(/\.exe$/)
          : pick(/\.AppImage$/) ?? pick(/\.deb$/)
    const zipUrl = process.platform === 'darwin' ? pick(/\.zip$/) : undefined
    return {
      upToDate: false,
      current,
      latest,
      releaseUrl: rel.html_url,
      downloadUrl,
      zipUrl,
      notes: String(rel.body ?? '').slice(0, 600)
    }
  } catch (e) {
    return { error: String(e) }
  }
}

function registerUpdater(win: BrowserWindow): void {
  autoUpdater.autoDownload = false
  const updLog = (m: string): void => {
    try {
      fs.appendFileSync(
        path.join(app.getPath('userData'), 'updater.log'),
        `${new Date().toISOString()} ${m}\n`
      )
    } catch {}
  }
  autoUpdater.on('download-progress', (p) =>
    win.webContents.send('update:event', { type: 'progress', percent: Math.round(p.percent) })
  )
  autoUpdater.on('update-downloaded', (i) => {
    updLog(`downloaded ${i?.version}`)
    win.webContents.send('update:event', { type: 'downloaded' })
  })
  autoUpdater.on('error', (e) => {
    updLog(`error: ${e?.stack ?? e}`)
    win.webContents.send('update:event', { type: 'error', error: String(e?.message ?? e) })
  })

  ipcMain.handle('update:check', async () => {
    const manual = await manualUpdateCheck()
    if (process.platform === 'darwin') return manual.zipUrl ? { ...manual, auto: true } : manual
    const canAuto = app.isPackaged && (process.platform !== 'linux' || !!process.env.APPIMAGE)
    if (!canAuto || manual.upToDate || manual.error) return manual
    try {
      const r = await autoUpdater.checkForUpdates()
      return r ? { ...manual, auto: true } : manual
    } catch {
      return manual
    }
  })

  ipcMain.handle('update:download', async (_e, args?: { zipUrl?: string }) => {
    if (process.platform === 'darwin') {
      try {
        if (!args?.zipUrl) return { ok: false, error: 'no update archive' }
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cnd-update-'))
        const zipPath = path.join(dir, 'update.zip')
        const res = await net.fetch(args.zipUrl, { redirect: 'follow' })
        if (!res.ok || !res.body) return { ok: false, error: `HTTP ${res.status}` }
        const total = Number(res.headers.get('content-length')) || 0
        const fd = fs.openSync(zipPath, 'w')
        let got = 0
        const reader = (res.body as unknown as ReadableStream<Uint8Array>).getReader()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          fs.writeSync(fd, value)
          got += value.length
          if (total)
            win.webContents.send('update:event', {
              type: 'progress',
              percent: Math.round((got / total) * 100)
            })
        }
        fs.closeSync(fd)
        const ex = spawnSync('ditto', ['-x', '-k', zipPath, dir], { encoding: 'utf8' })
        fs.unlinkSync(zipPath)
        const entries = fs.readdirSync(dir).filter((n) => n.endsWith('.app'))
        if (ex.status !== 0 || entries.length !== 1)
          return { ok: false, error: ex.stderr || 'extract failed' }
        const newApp = path.join(dir, entries[0])
        if (spawnSync('codesign', ['-v', newApp], { encoding: 'utf8' }).status !== 0)
          return { ok: false, error: 'update signature invalid' }
        return { ok: true, newApp }
      } catch (e) {
        return { ok: false, error: String(e) }
      }
    }
    try {
      await autoUpdater.downloadUpdate()
      return { ok: true }
    } catch (e) {
      return { ok: false, error: String(e) }
    }
  })

  ipcMain.handle('update:install', (_e, args?: { newApp?: string }) => {
    if (process.platform === 'darwin' && args?.newApp) {
      const target = path.resolve(path.dirname(process.execPath), '..', '..')
      const tmp = path.dirname(args.newApp)
      const sh = path.join(os.tmpdir(), `cnd-update-${process.pid}.sh`)
      fs.writeFileSync(
        sh,
        [
          '#!/bin/bash',
          `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.2; done`,
          `rm -rf "${target}"`,
          `ditto "${args.newApp}" "${target}" && open "${target}"`,
          `rm -rf "${tmp}" "${sh}"`
        ].join('\n'),
        { mode: 0o755 }
      )
      spawn('/bin/bash', [sh], { detached: true, stdio: 'ignore' }).unref()
      app.exit(0)
      return
    }
    autoUpdater.quitAndInstall()
  })
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('com.huchukato.comfynodedesigner')

  if (process.platform === 'darwin') {
    const dockIcon = nativeImage.createFromPath(
      is.dev ? join(__dirname, '../../img/icon.png') : join(process.resourcesPath, 'icon.png')
    )
    if (!dockIcon.isEmpty()) app.dock.setIcon(dockIcon)
  }

  app.on('browser-window-created', (_, window) => {
    optimizer.watchWindowShortcuts(window)
  })

  const mainWin = createWindow()
  registerUpdater(mainWin)

  ipcMain.on('app:notify', (_e, args?: { title?: string; body?: string }) => {
    if (!Notification.isSupported()) return
    const n = new Notification({ title: args?.title || 'Comfy Node Designer', body: args?.body || '' })
    n.on('click', () => {
      if (mainWin && !mainWin.isDestroyed()) {
        if (mainWin.isMinimized()) mainWin.restore()
        mainWin.show()
        mainWin.focus()
      }
    })
    n.show()
  })

  ipcMain.handle('shell:open-external', (_e, url: string) => {
    if (typeof url === 'string' && /^https?:\/\//.test(url)) void shell.openExternal(url)
  })

  // Window close — handle via IPC so we can show a confirm dialog reliably
  mainWin.on('close', (e) => {
    e.preventDefault()
    mainWin.webContents.send('check-before-close')
  })
  ipcMain.on('force-close', () => {
    mainWin.destroy()
  })

  // File handlers
  ipcMain.handle('file:save-project', (_, project, currentPath) =>
    handleSaveProject(project, currentPath)
  )
  ipcMain.handle('file:load-project', () => handleLoadProject())
  ipcMain.handle('file:export-code', (_, nodes, mode, projectName) =>
    handleExportCode(nodes, mode, projectName)
  )

  // LLM handlers
  ipcMain.handle('llm:generate', async (_, req) => {
    const keys = await handleGetApiKeys(safeStorage)
    return handleGenerateLLM(req, (provider: LLMProvider) => keys[provider])
  })

  ipcMain.handle('llm:generate-chat', async (_, req) => {
    const keys = await handleGetApiKeys(safeStorage)
    return handleGenerateLLMChat(req, (provider: LLMProvider) => keys[provider])
  })

  ipcMain.handle('llm:abort', (_, requestId) => {
    abortRequest(requestId)
  })

  ipcMain.handle('llm:test-connection', async (_, provider, model, baseUrl) => {
    const keys = await handleGetApiKeys(safeStorage)
    return handleTestConnection(provider, model, baseUrl, (p: LLMProvider) => keys[p])
  })

  ipcMain.handle('llm:fetch-ollama-models', (_, baseUrl) =>
    handleFetchOllamaModels(baseUrl)
  )

  ipcMain.handle('llm:fetch-ollama-ps', (_, baseUrl) =>
    handleFetchOllamaPs(baseUrl)
  )

  ipcMain.handle('llm:fetch-groq-models', async (_, apiKey) => {
    const key = apiKey ?? (await handleGetApiKeys(safeStorage))['groq'] ?? ''
    if (!key) throw new Error('No Groq API key configured')
    return handleFetchGroqModels(key)
  })

  // Settings handlers
  ipcMain.handle('settings:save-api-key', (_, provider, key) =>
    handleSaveApiKey(provider, key, safeStorage)
  )
  ipcMain.handle('settings:get-api-key-status', async () => {
    const keys = await handleGetApiKeys(safeStorage)
    const status: Record<string, boolean> = {}
    for (const [k, v] of Object.entries(keys)) {
      status[k] = !!v
    }
    return status
  })
  ipcMain.handle('settings:save', (_, settings) => handleSaveSettings(settings))
  ipcMain.handle('settings:load', () => handleLoadSettings())
  ipcMain.handle('window:set-title', (_, title) => mainWin.setTitle(title))
  ipcMain.handle('file:load-project-path', (_, filePath) => handleLoadProjectFromPath(filePath))
  ipcMain.handle('file:import-node-folder', () => handleImportNodeFolder())
  ipcMain.handle('file:import-node-file', () => handleImportNodeFile())

  ipcMain.handle('file:select-export-folder', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Select Export Folder (point to custom_nodes/)',
      properties: ['openDirectory', 'createDirectory']
    })
    if (result.canceled || !result.filePaths[0]) return null
    return result.filePaths[0]
  })

  ipcMain.handle('file:export-to-path', (_, nodes, packName, exportPath) =>
    handleExportToPath(nodes, packName, exportPath)
  )

  ipcMain.handle('window:confirm', async (_, message: string, detail?: string) => {
    const result = await dialog.showMessageBox(mainWin, {
      type: 'question',
      buttons: ['OK', 'Cancel'],
      defaultId: 0,
      cancelId: 1,
      title: 'Comfy Node Designer',
      message,
      detail
    })
    return result.response === 0
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
