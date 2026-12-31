import { whyUnreachable } from '../network.ts'
import { API, httpFailure } from './elevenlabs.ts'

// ElevenLabs' built-in voices expire on December 31, 2026 and newer accounts never had them. This is one of the
// permanent library voices it names as their replacements.
export const DEFAULT_VOICE_ID = 'l7kNoIfnJKPg7779LI2t'
const DEFAULT_VOICE = { id: DEFAULT_VOICE_ID, name: 'Eddie - Natural and Helpful' }

type Page = { voices: { voice_id: string; name: string }[]; has_more: boolean; next_page_token: string | null }

// The voices in the account's My Voices, plus the default one.
export async function listVoices(apiKey: string, host = API): Promise<{ id: string; name: string }[]> {
  const voices: { id: string; name: string }[] = []
  let token: string | null = null
  do {
    const query = new URLSearchParams({ page_size: '100', voice_type: 'non-default' })
    if (token) query.set('next_page_token', token)
    const response = await fetch(`${host}/v2/voices?${query}`, {
      headers: { 'xi-api-key': apiKey },
      signal: AbortSignal.timeout(15_000),
    }).catch((error) => {
      throw new Error(whyUnreachable('ElevenLabs', error))
    })
    if (!response.ok) throw new Error(httpFailure(response.status, await response.text().catch(() => '')).message)
    const page = (await response.json().catch(() => null)) as Page | null
    if (!page?.voices) throw new Error("The list of voices from ElevenLabs couldn't be read. Try again in a minute.")
    voices.push(...page.voices.map((voice) => ({ id: voice.voice_id, name: voice.name })))
    token = page.has_more ? page.next_page_token : null
  } while (token)
  return voices.some((voice) => voice.id === DEFAULT_VOICE_ID) ? voices : [DEFAULT_VOICE, ...voices]
}
