export const SECRETS: [string, RegExp][] = [
  ['an Anthropic key', /sk-ant-[\w-]{20,}/],
  ['an ElevenLabs key', /\bsk_[0-9a-f]{40,}\b/],
  ['a GitHub token', /\b(gh[pousr]_\w{30,}|github_pat_\w{30,})\b/],
  ['a LeetCode session', /\beyJ[\w-]{20,}\.eyJ[\w-]{20,}\.[\w-]{20,}/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
]

// Wider than for our own commits. A file that is left out for nothing costs one question at most.
const LIKELY: RegExp[] = [
  ...SECRETS.map(([, pattern]) => pattern),
  /\b(AKIA|ASIA)[0-9A-Z]{16}\b/,
  /\bAIza[\w-]{30,}/,
  /\bxox[abeoprs]-[\w-]{10,}/,
  /\b(sk|rk|pk)[-_](live|test|proj)[-_][\w-]{16,}/,
  /\bglpat-[\w-]{16,}/,
  // An address with a password in it.
  /\b[a-z][\w+.-]*:\/\/[^\s/:@'"`<>{}$]+:[^\s/@'"`<>{}$]{3,}@/i,
  /(secret|passw(or)?d|passphrase|token|credential|(api|access|private|auth|signing|encryption)[_-]?key)\w*["'`]?\s*(:=|=>|[:=])\s*["'`][^"'`\s${}<>]{8,}["'`]/i,
  // The same with no quotes, as in settings files.
  /^\s*(export\s+)?[\w.-]*(secret|passw(or)?d|token|api[_-]?key|private[_-]?key)[\w.-]*\s*[:=]\s*[^\s"'`${}<>()[\],;]{12,}\s*$/im,
]

const PLACES =
  /(^|\/)(\.env|\.netrc|\.npmrc|\.pypirc|\.htpasswd|\.pgpass|\.git-credentials|\.dockercfg|id_(rsa|dsa|ecdsa|ed25519)|kubeconfig|(client_)?secrets?\.|credentials?(\.|$)|service[-_]?account[^/]*\.json$)|(^|\/)\.(ssh|aws|gnupg|kube|azure|docker)\/|\.(env|pem|key|p8|p12|pfx|jks|keystore|crt|cer|der|asc|gpg|pgp|kdbx?|ovpn|ppk|tfvars|tfstate)(\.|$)/i

export const isSecretPlace = (path: string) => PLACES.test(path)
export const hasSecret = (text: string) => LIKELY.some((pattern) => pattern.test(text))
