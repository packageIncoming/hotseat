// For an answer that the service itself would never give, such as a whole web page.
export const turnedAway = (service: string, status?: number) =>
  `Something between this computer and ${service} turned the request away (error ${status}). A VPN, a proxy or wifi that wants you to sign in can do that.`

// Why nothing got through. The code that says it can be several causes deep.
export function whyUnreachable(service: string, error: unknown): string {
  let code = ''
  let said = ''
  for (let at = error; at instanceof Error; at = at.cause) {
    code = (at as NodeJS.ErrnoException).code || code
    said = at.message
  }
  if (code === 'CERT_NOT_YET_VALID' || code === 'CERT_HAS_EXPIRED') {
    return `Could not reach ${service} safely. The date or time on this computer may be wrong. Check that, then try again.`
  }
  if (/CERT|VERIFY/.test(code)) {
    return `Something on this network answers in place of ${service}, such as wifi that wants you to sign in, a company network or a virus scanner. Try another network.`
  }
  if (/tunnel/i.test(code + said)) return `The proxy that this computer is set to use doesn't let Hotseat through to ${service}. Try another network.`
  return `Could not reach ${service}. Check your internet connection.`
}
