// Shared by the plugin and the demo. Only strings from these closed lists
// can reach a GitHub URL. Never concatenate prompt text, labels, identifiers,
// browser state, diagnostic fields or the current page URL.
export const feedbackVersion = '0.2.0'
const destination = 'https://github.com/lishibin/dsh-session-router/issues/new'
const expectations = {
  same: ['保持这次的处理方式', 'Keep this behavior'],
  latest: ['继续当前会话', 'Continue the current thread'],
  previous: ['回到上一个项目', 'Return to the previous project'],
  choose: ['先让我选一个会话', 'Ask me to choose one thread'],
  resume: ['先预览多个任务，等我确认', 'Preview multiple tasks and wait for confirmation'],
  new: ['新建一个会话', 'Start a new thread'],
  other: ['其他，我会在 GitHub 补充', 'Other, I’ll add details on GitHub'],
}
const outcomes = {
  name: ['按项目名或别名选择', 'Matched a project or alias'],
  title: ['按会话标题选择', 'Matched a thread title'],
  pinned: ['沿用固定会话', 'Used a pinned thread'],
  model: ['由模型选择会话', 'Used the classifier'],
  follow: ['延续最近的会话', 'Continued the latest thread'],
  previous: ['回到上一个项目', 'Returned to the previous project'],
  new: ['新建会话', 'Started a new thread'],
  only: ['选择唯一可用的项目', 'Used the only available project'],
  manual: ['使用手动指定的会话', 'Used a manual selection'],
  summary: ['显示项目概览', 'Displayed the project overview'],
  resume: ['预览多个任务并等待确认', 'Waited for confirmation to continue multiple tasks'],
  resumed: ['确认后继续多个任务', 'Continued multiple tasks after confirmation'],
  preview: ['预览分发并等待确认', 'Waited for confirmation to split a message'],
  split: ['按项目分别发送', 'Sent separate excerpts'],
  review: ['建议一个会话并等待确认', 'Suggested a thread and asked for confirmation'],
  choose: ['要求选择会话', 'Asked for a destination'],
  other: ['其他路由结果', 'Other routing result'],
}
const presets = new Set(['intro', 'translate', 'follow', 'previous', 'split', 'resume'])
export function draft({ demo, outcome, expected, preset, lang }) {
  if (typeof expected !== 'string' || !Object.hasOwn(expectations, expected)) return
  const i = lang === 1 ? 1 : 0
  const label = typeof outcome === 'string' && Object.hasOwn(outcomes, outcome) ? outcomes[outcome] : outcomes.other
  const place = demo ? ['演示页', 'Web demo'][i] : 'DSH Web'
  const scenario = demo && presets.has(preset) ? ' · ' + preset : ''
  const title = ['路由反馈 · ', 'Routing feedback · '][i] + label[i]
  const observation = 'One Chat v' + feedbackVersion + ' · ' + place + scenario + '\n' + label[i]
  const result = expectations[expected][i]
  const params = new URLSearchParams({ template: 'routing.yml', title, observation, expected: result })
  return { title, observation, expected: result, url: destination + '?' + params }
}

export function feedbackPanel(el, { demo = false, outcome, preset, lang }) {
  const pick = el('select', 'report-choice')
  const label = ['你希望这次怎么处理？', 'What should have happened?'][lang]
  pick.setAttribute('aria-label', label)
  const option = (key, text) => {
    const item = el('option', '', text)
    item.value = key
    pick.append(item)
  }
  option('', ['请选择', 'Choose a response'][lang])
  for (const [key, text] of Object.entries(expectations)) option(key, text[lang])
  const preview = el('div', 'report-preview')
  preview.setAttribute('aria-live', 'polite')
  pick.onchange = () => {
    preview.replaceChildren()
    const data = draft({ demo, outcome, expected: pick.value, preset, lang })
    if (!data) return
    const link = el('a', 'report-link', ['在 GitHub 核对草稿 ↗', 'Review draft on GitHub ↗'][lang])
    link.href = data.url
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    link.referrerPolicy = 'no-referrer'
    preview.append(el('strong', '', data.title), el('p', '', data.observation),
      el('p', '', ['希望的处理方式', 'Expected'][lang] + ' · ' + data.expected), link)
  }
  return el('div', 'report', el('label', '', label, pick), el('p', 'report-note', [
    '点击下方链接才会将预览内容带到 GitHub，不含聊天原文、项目名或路径。请用虚构例子补充，提交后公开。',
    'Only the preview below goes to GitHub when you open the draft. No messages, names or paths are included. Use fictional examples. Submitting makes the issue public.',
  ][lang]), preview)
}
