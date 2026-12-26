// Run each prompt in a fresh copy of the demo. No access to the active chat.
import { Playground, samples } from './session.js'
import { feedbackVersion } from '../src/web/feedback.js'

export const choices = {
  video: ['只发给视频项目', 'Video only'],
  locale: ['只发给翻译项目', 'Translation only'],
  ask: ['先让我选一个', 'Ask me to pick one'],
  both: ['预览两项，等我确认', 'Preview both for approval'],
}

const shorten = ['再短一点', 'Make it shorter.']
export const scenarios = [
  { joint: false, prompt: ['继续', 'Continue'] },
  { joint: false, prompt: shorten },
  { joint: true, prompt: shorten },
]

export function caption(scenario, lang) {
  const mode = scenario.joint ? ['一起发', 'Together'] : ['分开发', 'Separately']
  return mode[lang] + ' · “' + scenario.prompt[lang] + '”'
}

export async function observe({ joint, prompt }, lang) {
  const demo = new Playground()
  if (joint) {
    const task = [samples.intro[lang], samples.translate[lang]].join('\n')
    const proposal = await demo.send(task, lang)
    if (!demo.resolve(proposal.id, 'split') || proposal.parts.length !== 2) throw Error('Missing split')
  } else {
    await demo.start(lang)
  }
  const row = await demo.send(prompt[lang], lang)
  if (row?.pending?.plan?.length === 2 && row.reason === 'resume') return 'both'
  if (row?.pending && !row.pending.plan && !row.pending.suggested) return 'ask'
  if (row?.parts.length === 1) return row.parts[0].target.project
  throw Error('Unexpected trial result')
}

// Only the three fixed choices enter a draft. Keep the vocabulary stable for
// people comparing reports across languages. A changed scenario needs a new ID.
export const marker = 'One Chat v' + feedbackVersion + ' · Trial 1'
export function expectedLine(picks, lang) {
  if (!Array.isArray(picks) || picks.length !== scenarios.length || ![0, 1].includes(lang)) return
  const labels = []
  for (let i = 0; i < scenarios.length; i++) {
    const id = picks[i]
    if (typeof id !== 'string' || !Object.hasOwn(choices, id)) return
    labels.push((i + 1) + '. ' + choices[id][lang])
  }
  return labels.join(' / ')
}

export async function compare(picks, lang) {
  const expected = expectedLine(picks, lang)
  if (!expected) return
  const actual = await Promise.all(scenarios.map(scenario => observe(scenario, lang)))
  const title = ['两个项目间的追问', 'Following up across two projects'][lang] + ' · Trial 1'
  const observation = [marker, ...scenarios.map((scenario, i) =>
    (i + 1) + '. ' + caption(scenario, lang) + ' → ' + choices[actual[i]][lang])].join('\n')
  const params = new URLSearchParams({ template: 'routing.yml', title, observation, expected })
  const url = 'https://github.com/lishibin/dsh-session-router/issues/new?' + params
  const text = [title, observation, ['我的预期', 'My preference'][lang] + '\n' + expected].join('\n\n')
  return { actual, title, observation, expected, text, url }
}
