export const SECRETS: [string, RegExp][] = [
  ['an Anthropic key', /sk-ant-[\w-]{20,}/],
  ['an ElevenLabs key', /\bsk_[0-9a-f]{40,}\b/],
  ['a GitHub token', /\b(gh[pousr]_\w{30,}|github_pat_\w{30,})\b/],
  // Looks back from the dot. From the front, a long line full of eyJ takes minutes.
  ['a LeetCode session', /\.(?<=\beyJ[\w-]{20,}\.)eyJ[\w-]{20,}\.[\w-]{20,}/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY( BLOCK)?-----/],
]

// Wider than for our own commits. A file that is left out for nothing costs one question at most, but a
// lexer or a login page isn't left out for having a "token" in it.
// Everything has a longest length in here, or one long line of a stranger's file could keep this busy for minutes.
const LIKELY: RegExp[] = [
  ...SECRETS.map(([, pattern]) => pattern),
  /\b(AKIA|ASIA)[0-9A-Z]{16}\b/,
  /\bAIza[\w-]{30,}/,
  /\bxox[abeoprs]-[\w-]{10,}/,
  /\b(sk|rk|pk)[-_](live|test|proj)[-_][\w-]{16,}/,
  /\bglpat-[\w-]{16,}/,
  /\b(sk-|hf_|npm_|SG\.|\d{8,10}:)[\w.-]{30,}/,
  /\b(GOCSPX-|xapp-\d-|whsec_|pypi-|do[opr]_v1_|shp(at|ca|pa|ss)_|sq0[a-z]{3}-|ntn_|gsk_|r8_|sb_secret_|PMAK-|lin_api_|dp\.[a-z]{2}\.|hv[bs]\.|pscale_\w{2,5}_|AGE-SECRET-KEY-)(?=[\w.-]{0,50}\d)[\w.-]{20,}/,
  /\b(secret_[a-zA-Z0-9]{40,}|(dapi|key-|AC)[0-9a-f]{32}|[MNO][\w-]{23,27}\.[\w-]{6}\.[\w-]{27,}|pat\w{14}\.[0-9a-f]{64})\b|[?&;](sig|AccountKey)=[\w%+/=]{30,}/,
  /PuTTY-User-Key-File-|^kind: *Secret\b/m,
  /hooks\.slack\.com\/services\/\w|discord(app)?\.com\/api\/webhooks\/\d/,
  /\bBearer +[\w+/.=-]{20,}|\bBasic +(?=[\w+/.=-]{0,50}\d)[\w+/.=-]{20,}/,
  // An address with a password in it.
  /\b[a-z][\w+.-]{0,100}:\/\/[^\s/:@'"`<>{}$]*:(?![$%*])[^\s/@'"`<>{}]{3,}@/i,
  // Commands and calls that take one.
  /\b(curl\b[^\n]{0,200}\s(-u|--user)\s+["']?[^\s:"'$]{1,80}:|sshpass\s+-p\s*["']?|mysql(dump)?\s[^\n]{0,200}-p)(?=[^\s"'<{]{0,50}\d)[^\s"'$<{]{6,}/,
  /WiFi\.begin\([^"\n]{0,80}"[^"\n]{0,80}",\s*"[^"\n]{8,}"|jwt\.(sign|verify|encode|decode)\([^"'\n]{0,80}["'][^"'\s]{6,}["']/,
  // Only a password looks like this, whatever it is handed to.
  /["'](?=[^"'\s]{0,30}[a-z])(?=[^"'\s]{0,30}[A-Z])(?=[^"'\s]{0,30}\d)(?=[^"'\s]{0,30}[!@#^&*?])[\w!@#^&*?.-]{8,30}["']/,
  /(secret|passw(or)?d|passphrase|_pwd)\w{0,200}["'`]?\s*(:=|=>|[:=]|:\s*\w+\s*=|value=)\s*["'`][^"'`\s${}<>]{8,}["'`]/i,
  /^[^\S\n]*(export\s+)?[\w.-]{0,200}(secret|SECRET|passw(or)?d|PASSW(OR)?D)\s*[:=]\s*[a-z-]{12,}[^\S\n]*$/m,
]

// After one of the first names anything with a digit in it counts. After the others it has to look random, since
// "token" and "key" are also what a lexer and a map are about.
const PASSWORD = '(?:secret|passw(?:or)?d|passphrase|(?:(?<![a-z])|db|user|root|admin|smtp)(?:pass|pwd))'
const NAME = `(?:(${PASSWORD})|token|credential|authorization|appid|(?:api|access|account|private|auth|signing|encryption)[_-]?key)(\\w{0,200})(?!\\w)`
// In quotes, with a type, a call or what is asked first in front of it: `: &str = "`, `= os.getenv("X") or "`.
const QUOTED = new RegExp(`${NAME}(?=(?:["'\`]\\]?(?:[^\\w"'\`\\n;]{1,6}(?:or\\s)?[a-z]?|\\s+value=)|[^"'\`;{}\\n]{0,40}(?:(?<=[=(] ?)\\n\\s{0,40})?)["'\`]([^"'\`\\s<>{}]{6,10000})["'\`])`, 'gi')
// Without them, as in settings files, addresses and commands.
const BARE = new RegExp(`${NAME}(?=["']?[^\\S\\n]{0,40}[:=>][^\\S\\n]{0,40}([^\\s"'\`<>{}()[\\],;&#$%*/][^\\s"'\`<>{}()[\\],;&#]{5,200})(?:[\\s"'<;&#]|$))`, 'gi')
const DOCKER = new RegExp(`^ENV[^\\S\\n]+\\w{0,40}?${NAME}[^\\S\\n]+(\\S{6,200})$`, 'gim')

// What the secret is called, or how it is made, and not what it is.
const NOT_IT = /^(?=\D*\d?\D*$)[\w.-]*(passw|secret|token|key|cred|auth)|^(sha|utf|latin|iso|base|pbkdf|argon|aes|md|[ehpr]s)[-_]?\d|^[a-z_]\w*(\.[a-z_]\w*)+$|^#[\da-f]+$/i
// Letters, digits and capitals that take turns, as in no word.
const isRandom = (value: string) =>
  (value.match(/[a-z\d]{8,}/gi) ?? []).some((run) => /\d/.test(run) && run.length < 3 * run.match(/[A-Z]?[a-z]+|[A-Z]+|\d+/g)!.length)

const isGiven = ([, password, rest, value]: RegExpExecArray) =>
  isRandom(value!) || (password !== undefined && /^(_?key)?_?\d*$/i.test(rest!) && !NOT_IT.test(value!) && /\d\D|\D\d/.test(value!))

const PLACES =
  /(^|\/)(\.env|[._]netrc|\.npmrc|\.pypirc|\.htpasswd|\.pgpass|\.git-credentials|\.dockercfg|\.s3cfg|\.my\.cnf|\.vault_pass|\.\w{1,20}_history$|wp-config|cookies\.txt$|tokens?\.(json|txt|pickle)$|id_(rsa|dsa|ecdsa|ed25519)|kubeconfig|(client_|arduino_)?secrets?\.|credentials?(\.|$)|[^/]*(service[-_]?account|firebase-adminsdk)[^/]*\.json$)|(^|\/)secrets?\/|(secrets?|credentials?)\.(json|ya?ml|toml|ini|txt|xml|properties|conf)$|(^|\/)\.(ssh|aws|gnupg|kube|azure|docker)\/|\.(env|pem|key|p8|p12|pfx|jks|keystore|crt|cer|der|asc|gpg|pgp|kdbx?|ovpn|ppk|tfvars|tfstate)(\.|$)/i

export const isSecretPlace = (path: string) => PLACES.test(path)
export const hasSecret = (text: string) =>
  LIKELY.some((pattern) => pattern.test(text)) || [QUOTED, BARE, DOCKER].some((pattern) => [...text.matchAll(pattern)].some(isGiven))
