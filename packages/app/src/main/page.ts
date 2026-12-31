import { app, net, protocol, session, systemPreferences, type WebContents } from 'electron'
import { join, normalize, sep } from 'node:path'
import { pathToFileURL } from 'node:url'

// Set by electron-vite, for this app or for another one that somebody works on. An installed Hotseat only shows its own page.
const DEV_URL = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL
const ORIGIN = DEV_URL ? new URL(DEV_URL).origin : 'app://hotseat'
export const PAGE = `${ORIGIN}/${DEV_URL ? '' : 'index.html'}`

// Vite's dev server needs an inline script and a socket for reloading. The built page doesn't.
const CSP = [
  "default-src 'none'",
  `script-src 'self'${DEV_URL ? " 'unsafe-inline'" : ''}`,
  "worker-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  // Recordings, which the page gets as bytes.
  'media-src blob:',
  `connect-src 'self'${DEV_URL ? ` ws://${new URL(DEV_URL).host}` : ''}`,
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ')

export const isOurs = (url: string) => url === ORIGIN || url.startsWith(`${ORIGIN}/`)

export function registerScheme() {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ])
}

export function servePage() {
  const ses = session.defaultSession
  // It would download a dictionary from Google.
  ses.setSpellCheckerEnabled(false)
  ses.setSpellCheckerLanguages([])
  if (DEV_URL) {
    ses.webRequest.onHeadersReceived((details, done) => {
      done({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [CSP] } })
    })
  } else {
    const root = join(app.getAppPath(), 'out', 'renderer')
    ses.protocol.handle('app', async (request) => {
      const { host, pathname } = new URL(request.url)
      const file = normalize(join(root, decodeURIComponent(pathname)))
      if (host !== 'hotseat' || !file.startsWith(root + sep)) return new Response(null, { status: 404 })
      const found = await net.fetch(pathToFileURL(file).href)
      const headers = new Headers(found.headers)
      headers.set('Content-Security-Policy', CSP)
      return new Response(found.body, { status: found.status, headers })
    })
  }

  // The microphone and copying, for our own page, are the only things ever granted.
  ses.setPermissionCheckHandler(
    (_contents, permission, origin, details) =>
      isOurs(origin) && (permission === 'clipboard-sanitized-write' || (permission === 'media' && details.mediaType === 'audio')),
  )
  ses.setPermissionRequestHandler(async (_contents, permission, done, details) => {
    const audioOnly = 'mediaTypes' in details && details.mediaTypes?.every((type) => type === 'audio')
    if (!isOurs(details.requestingUrl)) return done(false)
    if (permission === 'clipboard-sanitized-write') return done(true)
    if (permission !== 'media' || !audioOnly) return done(false)
    // A Mac asks the person too. Without waiting for the answer, the microphone opens and stays silent.
    done(process.platform !== 'darwin' || (await systemPreferences.askForMediaAccess('microphone')))
  })
}

export function lockNavigation(contents: WebContents) {
  contents.on('will-navigate', (event) => {
    if (event.url !== PAGE) event.preventDefault()
  })
  contents.on('will-frame-navigate', (event) => {
    if (!event.isMainFrame) event.preventDefault()
  })
  contents.on('will-attach-webview', (event) => event.preventDefault())
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
}
