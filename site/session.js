// The static demo shares the plugin's local routing rules. It has no host,
// network client, agent or persistent storage. All responses are examples.
import { adjacentTasks, route, splitPlan, wantsSummary } from '../src/routing.mjs'

export const projects = [
  { id: 'video', title: 'FrameTwice', path: '/demo/frame-twice',
    aliases: ['录屏', '宣传片', '产品演示', 'video', 'screencast'], session: 'opening' },
  { id: 'locale', title: 'Locale Pinch', path: '/demo/locale-pinch',
    aliases: ['多语言', '翻译', '本地化', 'translation', 'i18n'], session: 'japanese' },
]

export const samples = {
  intro: ['FrameTwice 给产品演示想一句开场白', 'FrameTwice, write an opening line for our demo.'],
  translate: ['Locale Pinch 把“添加语言”翻译成日文', 'Locale Pinch, translate “Add language” into Japanese.'],
  follow: ['继续，再短一点', 'Continue, make it shorter.'],
  resume: ['继续下一步工作', 'Continue with the next step.'],
  previous: ['回到上一个项目，再给一个版本', 'Return to the previous project and give me another option.'],
  split: ['FrameTwice：给视频写结束语\nLocale Pinch：把“保存”翻译成日文',
    'FrameTwice: Write a closing line for the video.\nLocale Pinch: Translate “Save” into Japanese.'],
}

const fixtures = {
  intro: ['“给我一个网址，十五秒看懂你的产品。”', '“Give me a URL. See your product in 15 seconds.”'],
  translate: ['按钮文案可以用「言語を追加」。', 'Use “言語を追加” for the button.'],
  shorter: ['如果旁边已经写了“语言”，按钮只写「追加」就够了。', 'If the field already says “Language”, use just “追加”.'],
  tagline: ['“一个网址，一段演示。”', '“One URL. One product demo.”'],
  different: ['“从一条链接，到一段看得懂的产品演示。”', '“Turn a link into a demo that speaks for itself.”'],
  variant: ['设置菜单里也可以用名词形式「言語の追加」。', 'In a settings menu, the noun form “言語の追加” also works.'],
  closing: ['“把你的链接粘进来，看看第一版演示。”', '“Paste your link and see the first cut.”'],
  save: ['“保存”按钮的日文是「保存」。', 'Use “保存” for the Save button.'],
  storyboard: ['下一镜，粘贴产品链接，切到自动生成的演示。', 'Next shot, paste the product URL and cut to the generated demo.'],
  label: ['下一步可以检查「言語を追加」在窄屏按钮上的显示。', 'Next, check that “言語を追加” fits the button on a narrow screen.'],
  shorterClosing: ['“粘贴链接，开始制作。”', '“Paste a link. Start creating.”'],
  same: ['「保存」已经是简短的标准按钮文案。', '“保存” is already a concise button label.'],
  preview: ['已找到上方会话。安装后，DSH 会在这个会话中处理你的原文。', 'This is where DSH would receive your exact message after installation.'],
  created: ['已在演示中开启独立会话。后续追问会沿用这里的上下文。', 'A separate demo thread is open. Follow-ups will continue here.'],
}

export const messageText = (row, lang) => row.example ? samples[row.sample][lang] : row.text
export const replyText = (part, lang) => fixtures[part.reply][lang]

function replyFor(project, sample, previous, created) {
  if (created) return 'created'
  const video = project === 'video'
  if (sample === 'intro' && video) return 'intro'
  if (sample === 'translate' && !video) return 'translate'
  if (sample === 'split') return video ? 'closing' : 'save'
  if (sample === 'previous') return video ? 'different' : 'variant'
  if (sample === 'resume') {
    if (previous === 'intro') return 'storyboard'
    if (previous === 'translate') return 'label'
    if (previous === 'closing') return 'shorterClosing'
    if (previous === 'save') return 'same'
  }
  if (sample === 'follow') {
    if (previous === 'closing') return 'shorterClosing'
    if (previous === 'save') return 'same'
    if (['intro', 'different'].includes(previous)) return 'tagline'
    if (['translate', 'variant'].includes(previous)) return 'shorter'
  }
  return 'preview'
}

export function sessionName(id, lang) {
  if (id === 'opening') return ['演示开场白', 'Demo script'][lang]
  if (id === 'japanese') return ['日语文案', 'Japanese UI'][lang]
  return ['新会话 ', 'New thread '][lang] + id.split('-').at(-1)
}

export class Playground {
  constructor() {
    this.rows = []
    this.serial = 0
    this.extra = []
    this.confirm = false
  }

  catalog(lang) {
    return projects.map(p => ({ ...p,
      sessions: [p.session, ...this.extra.filter(e => e.project === p.id).map(e => e.session)]
        .map(id => ({ id, title: sessionName(id, lang) })),
    }))
  }

  history() {
    return this.rows.flatMap(row => row.parts)
  }

  tasks() {
    const [latest, earlier] = this.rows.filter(row => row.reason !== 'cancelled').slice(-2).reverse()
    if (latest?.parts.length > 1) return latest.parts
    const single = row => row?.parts.length === 1 && { ...row.parts[0], reason: row.reason }
    return adjacentTasks(single(latest), single(earlier))
  }

  get pending() {
    return this.rows.at(-1)?.pending
  }

  async start(lang) {
    await this.send(samples.intro[lang], lang, true)
    await this.send(samples.translate[lang], lang, true)
    return this
  }

  async send(value, lang, example = false) {
    const text = value.trim()
    if (this.pending || !text || text.length > 2000) return
    const sample = Object.keys(samples).find(key => samples[key].includes(text))
    const previous = this.rows.findLast(row => row.reason !== 'cancelled')
    const recent = this.history().map(part => part.target).reverse()
    const row = { id: ++this.serial, text, sample, example: example && !!sample, parts: [] }
    if (wantsSummary(text)) {
      row.reason = 'summary'
      row.summary = projects.map(p => ({ project: p.id,
        last: this.history().filter(part => part.target.project === p.id).at(-1) }))
    } else {
      const catalog = this.catalog(lang)
      const choice = await route({ text, projects: catalog, recent, mode: this.confirm ? 'confirm' : 'local',
        tasks: this.tasks(), unclearContext: !!previous?.summary || previous?.parts.length > 1 })
      row.reason = choice.reason
      if (choice.kind === 'route') {
        this.deliver(row, choice.target, text)
      } else {
        const plan = choice.parts ?? (choice.reason === 'multiple' ? await splitPlan(text, catalog, recent) : null)
        row.pending = {
          suggested: choice.suggested,
          plan: plan?.map(({ selected, text, source }) => ({ text, source,
            target: { project: selected.project.id, session: selected.session?.id ?? null } })),
        }
      }
    }
    this.rows.push(row)
    if (this.rows.length > 60) {
      this.rows.shift()
      const keep = new Set(this.history().map(p => p.target.session))
      if (row.pending?.suggested) keep.add(row.pending.suggested.session)
      for (const part of row.pending?.plan ?? []) keep.add(part.target.session)
      this.extra = this.extra.filter(t => keep.has(t.session))
    }
    return row
  }

  deliver(row, destination, text, source) {
    const target = { ...destination }
    const created = target.session === null
    if (created) {
      target.session = target.project + '-new-' + row.id
      this.extra.push(target)
    }
    const last = this.history().filter(p => p.target.session === target.session).at(-1)
    const fullSplit = row.sample === 'split' && text === row.text
    const reply = replyFor(target.project, fullSplit ? undefined : row.sample, last?.reply, created)
    if (!source) {
      const index = row.parts.length
      source = [0, 1].map(lang => {
        if (!row.example) return text
        const value = messageText(row, lang)
        return row.sample === 'split' && !fullSplit ? value.split('\n')[index] : value
      })
    }
    row.parts.push({ target, text, reply, source })
  }

  resolve(id, action, target) {
    const row = this.rows.at(-1)
    if (!row?.pending || row.id !== id) return false
    if (action === 'split' && row.pending.plan) {
      for (const part of row.pending.plan) this.deliver(row, part.target, part.text, part.source)
      row.reason = row.reason === 'resume' ? 'resumed' : 'split'
    } else if (action === 'pick' && target) {
      const p = this.catalog(0).find(p => p.id === target.project)
      if (!p || target.session !== null && !p.sessions.some(s => s.id === target.session)) return false
      this.deliver(row, target, row.text)
      row.reason = 'manual'
    } else if (action === 'cancel') {
      row.reason = 'cancelled'
    } else return false
    delete row.pending
    return true
  }
}
