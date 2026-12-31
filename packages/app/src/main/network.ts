import { session } from 'electron'
import http from 'node:http'
import tls from 'node:tls'

let proxy: string | null = null

// Node asks the system neither which certificates it trusts nor which proxy to go through, and in a
// company, at a university or behind some virus scanners nothing works without. Asked again before every
// use, because a laptop moves from one network to the next.
export async function followSystem() {
  if (proxy === null) tls.setDefaultCACertificates([...tls.getCACertificates('default'), ...tls.getCACertificates('system')])
  // Such as "PROXY 10.0.0.1:8080; DIRECT".
  const found = await session.defaultSession.resolveProxy('https://api.anthropic.com')
  const [, kind, host] = /^(PROXY|HTTPS) ([^\s;]+)/.exec(found) ?? []
  const now = host ? `${kind === 'HTTPS' ? 'https' : 'http'}://${host}` : ''
  if (now === proxy) return
  proxy = now
  http.setGlobalProxyFromEnv(now ? { HTTPS_PROXY: now } : {})
}
