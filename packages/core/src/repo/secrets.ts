export const SECRETS: [string, RegExp][] = [
  ['an Anthropic key', /sk-ant-[\w-]{20,}/],
  ['an ElevenLabs key', /\bsk_[0-9a-f]{40,}\b/],
  ['a GitHub token', /\b(gh[pousr]_\w{30,}|github_pat_\w{30,})\b/],
  // Looks back from the dot. From the front, a long line full of eyJ takes minutes.
  ['a LeetCode session', /\.(?<=\beyJ[\w-]{20,}\.)eyJ[\w-]{20,}\.[\w-]{20,}/],
  ['a private key', /-----BEGIN [A-Z ]*PRIVATE KEY( BLOCK)?-----/],
]

// Wider than for our own commits, for the code that somebody attaches. A file that is left out for nothing
// costs one question at most, but a lexer or a login page isn't left out for having a "token" in it.
// Everything has a longest length in here, or one long line of a stranger's file could keep this busy for minutes.
const SHAPES: RegExp[] = [
  ...SECRETS.map(([, pattern]) => pattern),
  /\b(AKIA|ASIA)[0-9A-Z]{16}\b/,
  /\bAIza[\w-]{30,}/,
  /\bxox[abeoprs]-[\w-]{10,}/,
  /\b(sk|rk|pk)[-_](live|test|proj)[-_][\w-]{16,}/,
  /\bglpat-[\w-]{16,}/,
  /\b(sk-|hf_|npm_|SG\.|\d{8,10}:)[\w.-]{30,}/,
  /\b(GOCSPX-|xapp-\d-|whsec_|pypi-|do[opr]_v1_|shp(at|ca|pa|ss)_|sq0[a-z]{3}-|ntn_|gsk_|r8_|sb_secret_|PMAK-|lin_api_|dp\.[a-z]{2}\.|hv[bs]\.|pscale_\w{2,5}_|AGE-SECRET-KEY-)(?=[\w.-]{0,50}\d)[\w.-]{20,}/,
  /\b(secret_[a-zA-Z0-9]{40,}|(dapi|key-|AC)[0-9a-f]{32}|[MNO][\w-]{23,27}\.[\w-]{6}\.[\w-]{27,}|pat\w{14}\.[0-9a-f]{64})\b|[?&;](sig|AccountKey)=[\w%+/=]{30,}/,
  /PuTTY-User-Key-File-|---- BEGIN SSH2 [A-Z ]*PRIVATE KEY|^kind: *Secret\b/m,
  /hooks\.slack\.com\/services\/\w|discord(app)?\.com\/api\/webhooks\/\d/,
  /\bBearer +(?=[\w+/.=-]{0,50}(\d|[a-z][A-Z][A-Z]))[\w+/.=-]{16,}|\bBearer +[\w+/.=-]{20,}|\bBasic +(?=[\w+/.=-]{0,50}\d)[\w+/.=-]{12,}/,
  // An address with a password in it, the way Go writes one, and a line of .pgpass.
  /\b[a-z][\w+.-]{0,100}:\/\/[^\s/:@'"`<>{}$]*:(?![$%*])[^\s/@'"`<>{}]{3,}@/i,
  /\b\w{1,60}:[^\s:@/"'`$%{]{3,60}@(tcp|unix)\(/,
  /^[\w.*-]{1,100}:(\d{2,5}|\*):[^\s:]{1,60}:[^\s:]{1,60}:[^\s:]{4,}$/m,
  // Commands that take one.
  /\b(curl\b[^\n]{0,200}\s(-u|--user)\s+["']?[^\s:"'$]{1,80}:|(sshpass|docker login|redis-cli|zip|mysql(dump)?|7z)\b[^\n]{0,200}\s-[apP]\s*["']?|net use\b[^\n]{0,200}\/user:\S{1,60}\s+)(?=[^\s"'<{]{0,50}\d)[^\s"'$<{]{6,}/,
  /\s(--requirepass|--?pass(word)?|--secret|--token|-N)\s+["']?(?=[^\s"'$<{-]{0,50}\d)[^\s"'$<{-]{6,}|\becho\s+["']?[^\s"'$|]{6,60}["']?\s*\|\s*(sudo|docker login)\b/,
  // What a shell uses when nothing is set, and a line of .htpasswd.
  /(PASS|PWD|SECRET|TOKEN|KEY)\w{0,40}:[-=](?=[^\s}"'$]{0,50}\d)[^\s}"'$]{6,}\}|^[\w.-]{1,60}:\$(apr1|2[aby]|[56y])\$/im,
  // The password field of a FIX logon.
  /(^|[|\x01^])554=[^|\x01^\s"'<${]{4,}/m,
  // Wallets and license keys.
  /(mnemonic|seed_?phrase|recovery_?phrase)\W{1,8}[a-z]{3,8}( [a-z]{3,8}){11}|\b(?=[A-Z\d-]{0,20}\d)([A-Z\d]{5}-){3,}[A-Z\d]{5}\b/i,
]

// ---- Secrets without a shape, told by what stands around them. Line by line.

const PASSWORD = /passw(or)?d|passphrase|secret|credential|\bcreds\b|(?<![a-z])(pass|pwd|pw)(?![a-z])|(db|user|root|admin|smtp)(pass|pwd)/i
const KEY = /key|token|auth|\bapi|cookie|session|\bsig\b|client/i
// Where a password is handed over without being called one.
const HANDED = /log_?in\(|auth(entication)?["']?\s*[(=:]|auth\w{0,20}\(|connect\w{0,20}\(|mysqli|credential|hmac|jwt|cookieparser|[bs]crypt|cryptedpass|btoa|identified by|softap|wifi|\b(admin|root)\b/i
// Most long strings of hex are one of these.
const HASH = /sha-?\d|hash|md5|digest|checksum|commit|\brev|\btag\b|git_tag|integrity|baseline|etag|uuid|crc|@sha|uses:|want|expect|assert/i
// The name of a secret, a kind of number or cipher, a user, and what stands in for one until there is a real one.
const NOT_ONE =
  /^(?=\D*\d?\D*$)[\w.-]*(passw|secret|token|key|cred|auth|pwd|pass$)|^(sha|utf|latin|iso|base|pbkdf|argon|aes|md|[ehpr]s|u?int|float|[fiu])[-_]?\d|^-?0x[\da-f]{1,16}$|^[a-z_]\w*(\.[a-z_]\w*)+$|^#[\da-f]+$|^(user|admin|client|server|host|node|db|id|item|order)\d+$|^(change_?-?me|your|my[-_]|example|dummy|placeholder|todo|x{4,}|\*+|str(ing)?|text|bytes|null|none|true|false|any|unknown|undefined|required|optional|hidden|sensitive|string)/i
const UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i

// Letters, digits and capitals that take turns, as in no word. `most` is how long a piece of one kind is on average.
const isRandom = (value: string, least: number, most = 3) =>
  !/^(_Z|sha\d|-?0x[\da-f]{1,16}u?l*$)/i.test(value) &&
  (value.match(/^[a-z\d+/]{32,}={0,2}$|[a-z\d]{8,}/gi) ?? []).some((run) => {
    if (run.length < least) return false
    if (/^(?=\d*[a-f])(?=[a-f]*\d)[\da-f]{32,}$/i.test(run)) return true
    const longest = run.length < 12 && most <= 3 ? 2.5 : /\d/.test(run) ? most : run.length < 20 ? 2.5 : 3
    return run.length < longest * run.match(/[A-Z]?[a-z]+|[A-Z]+|\d+/g)!.length
  })
// "winter22", "Tiger!7"
const isWord = (value: string) => /^[a-z]+[!@#$%^&*?]{0,3}\d{2,}[a-z\d!@#$%^&*?]*$/i.test(value) && value.length >= 6 && !/^[A-Z\d]+$/.test(value) && !NOT_ONE.test(value)
const isStrong = (value: string) =>
  /^[a-z\d][\w!@#$%?.+-]{6,39}$/i.test(value) && [/[a-z]/, /[A-Z]/, /\d/, /[!#$%]|@(?!@|[\w-]+\.)|\?$/].every((one) => one.test(value)) && !/\$\d(?!\d)|%(20|[2-7][A-F])|UTF-8/.test(value)

const NAMED = /(?:(passw(?:or)?d|passphrase|secret|(?<![a-z])(?:pass|pwd|pw)|(?:db|user|root|admin|smtp)(?:pass(?!w)|pwd))|token|credential|authorization|appid|key)(\w{0,200})(?!\w)/gi
// In quotes, with a type, a call or what is asked first in front of it: `: &str = "`, `= os.getenv("X") or "`.
const QUOTED = /^(?:["'`]\]?(?:[^\w"'`;]{1,6}(?:or\s)?[a-z]?|\s+(?:value|content)=)|(?:(?!\)\.)[^"'`;]){0,40})["'`]([^"'`]{6,300})["'`]/i
// Without them, as in settings files, addresses and commands.
const BARE = /^["']?\s{0,40}(?:[:=>]|is\b)\s{0,40}([^\s"'`<>{}()[\],;&#$%*/][^\s"'`<>{}()[\],;&#]{4,200})(?:[\s"'<;&#]|$)/

function isGiven(password: string | undefined, rest: string, given: string, settings: boolean, direct: boolean): boolean {
  // Spring says how it is kept in front of it.
  const value = given.replace(/^\{\w+\}/, '')
  if (/\s/.test(value)) {
    // More than one word is a passphrase when there is nothing of a sentence in it.
    return password !== undefined && rest === '' && !/passw|\bat least\b/i.test(value) && (/^[a-z]+( [a-z]+){1,7}$/.test(value) ? direct : /[a-z]\d/i.test(value) && value.length < 40)
  }
  if (/[{}<>]|\$\(|\(\?|\\[dw]/.test(value) ? !/^\{[a-z\d]{8,}\}$/i.test(value) || !isRandom(value, 8, 3.2) : false) return false
  if (/^\d+(\.\d+){2,}/.test(value)) return false
  if (isRandom(value, password === undefined ? 12 : 8) || isRandom(value, 20, 3.6)) return true
  // "token" and "key" are also what a lexer and a map are about, and so is "secretName".
  if (!/^(_?(key|token|value|base|text|string|phrase))*_?\d*$/i.test(rest)) return false
  if (password === undefined) return /^\d{16,}$|^(?=\D*\d)(?=\d*[A-Z])[A-Z\d]{12,}$/.test(value)
  if (NOT_ONE.test(value) || /^\p{Lu}\p{Ll}+$/u.test(value)) return false
  if (/\d/.test(value)) return (settings || direct || /\D/.test(value)) && !/^[./~]|[a-z]\/[a-z]/i.test(value)
  return (settings || direct) && !/[/\\.]/.test(value)
}

function inLine(line: string, before: string, settings: boolean): boolean {
  // What it is called can be on the line above.
  const about = /^\s*(-\s*)?["'<]?(value|default|string)\b/.test(line) ? `${before} ${line}` : line
  const quoted = line.split(/\\?["'`]/).slice(1)
  const bare = line.split(/[\s"'`=&;:,()<>{}|?\\]+/)
  const hash = HASH.test(about)
  const named = PASSWORD.test(about)
  const keyed = named || KEY.test(about)

  const fits = (one: string, least: number) => one.length >= least && /^[\w+/=.-]+$/.test(one) && !UUID.test(one) && !(hash && /^[\da-f]+$/i.test(one))
  if (quoted.some((one) => fits(one, 32) && (keyed || !/^[\da-f]+$/i.test(one) || /\w\(/.test(line)) && isRandom(one, 16))) return true
  if ((keyed || /^\s*(export|set|-|ENV|ARG)?\s*[A-Z][A-Z\d_]{2,40}=/.test(line)) && bare.some((one) => fits(one, 20) && isRandom(one, 16, keyed ? 3.6 : 3))) return true
  if (quoted.some((one) => one.length >= 8 && !one.includes('%') && isStrong(one))) return true
  // The kind that Google gives a mail program.
  if (/login|gmail|passw|smtp/i.test(about) && quoted.some((one) => /^[a-z]{4}( [a-z]{4}){3}$/.test(one))) return true
  if (named || HANDED.test(about)) {
    // "admin:winter22"
    if (quoted.some((one) => isWord(one.replace(/^\w+:/, '')))) return true
    if (bare.some(isStrong)) return true
    if (isWord(/passw(?:or)?d (?:is )?["'`]?([^\s"'`]{6,60}?)[.,]?(?:\s|$)/i.exec(line)?.[1] ?? '')) return true
  }
  const below = about !== line && named && /^\s*(?:-\s*)?\w+["']?\s*[:=]\s*["']?([^\s"'()]{5,200})/.exec(line)?.[1]
  if (below && isGiven('password', '', below, settings, true)) return true
  const someone = /user|login|auth|host/i.test(line)
  for (const { 0: name, 1: password, 2: rest, index } of line.matchAll(NAMED)) {
    if (/(reset|forgot|change|confirm|repeat|show|hide|enter)[_-]?$/i.test(line.slice(Math.max(0, index - 10), index))) continue
    const after = line.slice(index + name.length, index + name.length + 400)
    // In "UID=sa;PWD=x" it is surely the value. With "pass" alone it may be a step of a compiler.
    const joined = /[;?&]\s*$/.test(line.slice(Math.max(0, index - 3), index))
    const sure = !/^(pass|pwd|pw)$/i.test(password ?? '') || joined || someone
    const inside = QUOTED.exec(after)
    if (inside && isGiven(password, rest!, inside[1]!, settings, sure && /^["'`]?\]?\s*(:=|=>|[:=]|:\s*\w+\s*=)\s*["'`]/.test(after))) return true
    const plain = BARE.exec(after)?.[1]
    if (plain && isGiven(password, rest!, plain, settings && sure, joined)) return true
  }
  return false
}

const SETTINGS = /\.(ya?ml|ini|cfg|conf|properties|toml|cnf|txt)$|(^|\/)(hosts|Dockerfile[^/]*)$/i

const PLACES =
  /(^|\/)(\.env|[._]netrc|\.npmrc|\.pypirc|\.htpasswd|\.pgpass|\.git-credentials|\.dockercfg|\.s3cfg|\.my\.cnf|\.vault_pass|\.\w{1,20}_history$|wp-config|cookies\.txt$|tokens?\.(json|txt|pickle)$|id_(rsa|dsa|ecdsa|ed25519)|kubeconfig|(client_|arduino_)?secrets?\.|credentials?(\.(?!(tsx?|go|rs|java|kt|cs|swift)$)|$)|[^/]*(service[-_]?account|firebase-adminsdk)[^/]*\.json$)|(^|\/)secrets?\/|(secrets?|credentials?)\.(json|ya?ml|toml|ini|txt|xml|properties|conf)$|(^|\/)\.(ssh|aws|gnupg|kube|azure|docker)\/|\.(env|pem|key|p8|p12|pfx|jks|keystore|crt|cer|der|asc|gpg|pgp|kdbx?|ovpn|ppk|tfvars|tfstate)(\.|$)/i

export const isSecretPlace = (path: string) => PLACES.test(path)

export function hasSecret(text: string, path = ''): boolean {
  if (SHAPES.some((pattern) => pattern.test(text))) return true
  // A value can start on the line after its name.
  const lines = text.replace(/([=(:]) *\n\s{0,40}(?=[a-z]?["'`])/g, '$1 ').split('\n')
  return lines.some((line, i) => inLine(line, lines[i - 1] ?? '', SETTINGS.test(path)))
}
