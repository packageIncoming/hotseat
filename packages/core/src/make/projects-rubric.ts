import type { Rubric } from '../pack/schema.ts'
import type { ProjectsRequest } from './types.ts'

type Weights = Record<'explaining' | 'design' | 'numbers' | 'own_part' | 'limits' | 'follow_ups' | 'length', number>

const WEIGHTS: Record<ProjectsRequest['depth'], Weights> = {
  engineering: { explaining: 3, design: 3, numbers: 2, own_part: 1, limits: 2, follow_ups: 3, length: 1 },
  story: { explaining: 1, design: 2, numbers: 2, own_part: 3, limits: 3, follow_ups: 2, length: 1 },
  both: { explaining: 3, design: 3, numbers: 2, own_part: 2, limits: 2, follow_ups: 2, length: 1 },
}

// The same for everybody, so that one of these interviews can be held against the next.
export const projectsRubric = (depth: ProjectsRequest['depth'], withCode: boolean): Rubric => ({
  areas: [...(withCode ? [OWN_CODE] : []), ...AREAS.map((area) => ({ ...area, weight: WEIGHTS[depth][area.id] }))],
})

const OWN_CODE: Rubric['areas'][number] = {
  id: 'own_code',
  name: 'Knowing your own code',
  weight: 4,
  levels: {
    miss: 'No code was on the screen, or for no piece of it did they say what it does in a way that fits the lines.',
    thin: 'Said what it does, fitting the lines, for at least one piece that was on the screen, but for fewer than half of them.',
    solid:
      'Did that for at least half of the pieces that were on the screen. For another one they did not, or they never said both why a piece is done the way it is and what would break it.',
    strong: 'Did that for every piece that was on the screen, and for at least one said both why it is done the way it is and what would break it.',
  },
}

// A topic is one stage: a project, a job, or one part of a project.
const AREAS: (Omit<Rubric['areas'][number], 'id' | 'weight'> & { id: keyof Weights })[] = [
  {
    id: 'explaining',
    name: 'Explaining',
    levels: {
      miss: 'For no topic said what goes in, what happens to it and what comes out, even after being asked how it works.',
      thin: 'Said that for at least one topic, but for fewer than half of those they reached.',
      solid:
        'Said it for at least half of the topics they reached. For another one they did not, or something they said about how a part works was left clashing with something else they said, or with how that technology works.',
      strong: 'Said it for every topic they reached, and nothing they said about how a part works was left clashing like that.',
    },
  },
  {
    id: 'design',
    name: 'Design and cost',
    levels: {
      miss: 'Gave no reason for any choice they made, even after being asked why.',
      thin: 'Gave a reason for at least one choice, but never said what else could have been done and why it was not.',
      solid:
        'For at least one choice, said what else could have been done and why it was not. That was in fewer than half of the topics they reached, or they never named anything that their own choice costs.',
      strong:
        'In at least half of the topics they reached, said for one choice what else could have been done and why it was not, and for at least one of those choices named something that it costs.',
    },
  },
  {
    id: 'numbers',
    name: 'Where the numbers come from',
    levels: {
      miss: 'Gave no number for anything they built, or never said where any of them came from, even after being asked.',
      thin: 'Said for at least one number where it came from, or that it was a guess or never measured. For none did they say both how it was measured and what it was compared with.',
      solid:
        'For at least one number, said both how it was measured and what it was compared with. Another number they were asked about got less than that, or they never said on what data, on which machine or under what load any of it was measured.',
      strong:
        'Every number they were asked about got both, and for at least one they said on what data, on which machine or under what load it was measured.',
    },
  },
  {
    id: 'own_part',
    name: 'Your own part',
    levels: {
      miss: 'Never named a part or a decision that was theirs, even after being asked who did what.',
      thin: 'Named one, but in fewer than half of the topics they reached.',
      solid:
        'Named one in at least half of the topics they reached. In another it was missing, or they never said what somebody else did, what was there before them, or that they did all of it alone.',
      strong:
        'Named one in every topic they reached, and for at least one said what somebody else did, what was there before them, or that they did all of it alone.',
    },
  },
  {
    id: 'limits',
    name: "What didn't work",
    levels: {
      miss: 'Never named anything that broke, turned out wrong or is still missing, or only something that fits every project, such as too little time.',
      thin: 'Named at least one such thing, but for none said why it happened or why it is still that way.',
      solid: 'For exactly one such thing, said why. Or for more than one, without saying for any of them how they found the cause or what they did about it.',
      strong: 'For two or more such things said why, and for at least one of them how they found the cause or what they did about it.',
    },
  },
  {
    id: 'follow_ups',
    name: 'Follow-up questions',
    levels: {
      miss: 'No follow-up got an answer that counts. An answer counts if it has a fact in it that answers the question and that they had not said yet. A plain "I don\'t know", or saying who does know, counts too, but only twice in the whole interview.',
      thin: 'At least one follow-up got an answer that counts, but fewer than half did.',
      solid: 'At least half of the follow-ups got an answer that counts, but two or more did not.',
      strong: 'Every follow-up got an answer that counts, or every one but one.',
    },
  },
  {
    id: 'length',
    name: 'Length and order',
    levels: {
      miss: 'No first telling lasted between half a minute and two and a half minutes.',
      thin: 'At least one did, but fewer than half.',
      solid: 'At least half did, but not every one, or one of them went back to add something from before that was needed to follow it.',
      strong: 'Every one did, and none went back to add something from before that was needed to follow it.',
    },
  },
]
