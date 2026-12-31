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

// Each level is one step for one topic or piece: nothing, some of it, all of it. So with only two of them
// one judgment moves an area by one level, not two.
const OWN_CODE: Rubric['areas'][number] = {
  id: 'own_code',
  name: 'Knowing your own code',
  weight: 4,
  levels: {
    miss: 'For no piece that was on the screen did they say anything about what it does that fits the lines.',
    thin: 'Said something that fits, but got fewer than half of the pieces right. A piece is right if they said what goes in, what is done with it and what comes of it, small steps left out or not. It is not right if something they said about it goes against its lines and they were still holding on to it after the first question about that.',
    solid:
      'Got at least half of the pieces right. Another one was not, or they never said both why a piece is done the way it is and what would break it.',
    strong: 'Got every piece right, and for at least one said both why it is done the way it is and what would break it.',
  },
}

// A topic is one stage: a project, a job, or one part of a project.
const AREAS: (Omit<Rubric['areas'][number], 'id' | 'weight'> & { id: keyof Weights })[] = [
  {
    id: 'explaining',
    name: 'Explaining',
    levels: {
      miss: 'For no topic said anything about how it works, even after being asked.',
      thin: 'Said something about it, but for fewer than half of the topics they reached all three of what goes in, what happens to it and what comes out.',
      solid:
        'Said all three for at least half of the topics they reached. For another one they did not, or something they said about how a part works was left clashing with something else they said, with the lines on the screen, or with how that technology works.',
      strong: 'Said all three for every topic they reached, and nothing they said about how a part works was left clashing like that.',
    },
  },
  {
    id: 'design',
    name: 'Design and cost',
    levels: {
      miss: 'Gave no reason for any choice they made, even after being asked why.',
      thin: 'Gave a reason for at least one choice, but for none that is really in what they built did they name another way to do it and say what speaks for one over the other.',
      solid:
        'For at least one choice that is really in what they built, named another way to do it and said what speaks for one over the other. In half of the topics they reached or more that was missing, or they never named anything that their own choice costs.',
      strong:
        'Did that for one choice in more than half of the topics they reached, and for at least one of those choices named something that it costs.',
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
      miss: 'Never named a part or a decision that was theirs.',
      thin: 'Named one, but only after being asked, or without being asked in fewer than half of the topics they reached.',
      solid:
        'Without being asked, named one in at least half of the topics they reached. In another it was missing or came only when asked, or they never said what somebody else did, what was there before them, or that they did all of it alone.',
      strong:
        'Without being asked, named one in every topic they reached, and for at least one said what somebody else did, what was there before them, or that they did all of it alone.',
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
      solid: 'At least half of the follow-ups got an answer that counts, but two or more did not, or one did not and there were fewer than four in all.',
      strong: 'Every follow-up got an answer that counts, or there were at least four and every one but one did.',
    },
  },
  {
    id: 'length',
    name: 'Length and order',
    levels: {
      miss: 'No first telling lasted between fifteen seconds and three and a half minutes.',
      thin: 'At least one did, but fewer than half lasted between half a minute and two and a half minutes.',
      solid: 'At least half lasted between half a minute and two and a half minutes, but not every one, or one of them went back to add something from before that was needed to follow it.',
      strong: 'Every one lasted between half a minute and two and a half minutes, and none went back to add something from before that was needed to follow it.',
    },
  },
]
