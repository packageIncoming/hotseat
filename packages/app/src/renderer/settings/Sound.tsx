import { SoundCheck, useSound } from '../audio/index.ts'
import { Slab } from '../look/index.ts'
import type { SectionProps } from './section.ts'

export const SoundNow = ({ settings: { mic, speaker } }: SectionProps) =>
  mic || speaker ? `${mic?.label ?? 'System default'}, ${speaker?.label ?? 'system default'}` : 'System default'

export function Sound({ settings, change }: SectionProps) {
  const sound = useSound(settings)
  return (
    <SoundCheck choice={settings} onChange={change} sound={sound}>
      <Slab
        title={sound.hears ? 'Hotseat hears you' : 'Say something'}
        note="Your chair fills up as you talk. Theirs lights up during a test."
        is="wait"
      />
    </SoundCheck>
  )
}
