window.__ModuleLoader__.load({
  id: 'dsh-session-router',
  factory(require) {
    const { createElement: h, useRef, useState, useEffect } = require('react')
    const panel = 'dsh-session-router'
    const child = 'sessionrouter.review'
    const zh = () => (document.documentElement.lang || navigator.language).toLowerCase().startsWith('zh')
    const label = () => zh() ? '总会话' : 'One Chat'

    function Icon({ size = 20 }) {
      return h('svg', {
        viewBox: '0 0 24 24', width: size, height: size, stroke: 'currentColor', fill: 'none',
        strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true,
      }, h('path', { d: 'M20.5 13a5 5 0 0 1-5 5H10l-5.5 3v-5a6 6 0 0 1-1.5-4V9a5.5 5.5 0 0 1 5.5-5.5h6.8A5.2 5.2 0 0 1 20.5 9zM8 9h8m-8 4h5' }))
    }

    // Reuse the host's session-scoped composer chain. Native approval,
    // question and plan cards own their original one-shot callbacks.
    function EmptyView() { return null }

    function Review({ sessionId, useSessionStatus, renderFactorySlot }) {
      const request = useSessionStatus(snapshot => snapshot.get(sessionId)?.pendingInteraction)
      if (!request) {
        const waiting = zh() ? '正在等待 DSH 的交互请求…' : 'Waiting for a DSH request…'
        return h('p', { role: 'status', style: { padding: 18 } }, waiting)
      }
      return renderFactorySlot('conversation.content', {
        variant: 'embedded', phase: 'active', hero: false,
      }, { slots: { views: EmptyView } })
    }

    function Panel({ sessions, SessionProvider, renderSlot, useSessionStatus }) {
      const frame = useRef()
      const dialog = useRef()
      const [selected, select] = useState(null)
      const [binding, bind] = useState(null)
      const [failed, fail] = useState(false)
      const status = useSessionStatus(s => s)
      const pending = status.get(selected?.id)?.pendingInteraction
      const seen = useRef(false)
      const url = new URL('./dsh-session-router/', document.baseURI)
      url.searchParams.set('lang', zh() ? 'zh' : 'en')

      function publish() {
        const doc = frame.current?.contentDocument
        if (!doc) return
        const ids = Array.from(status, ([id, value]) => value.pendingInteraction ? id : null).filter(Boolean)
        doc.dispatchEvent(new CustomEvent('router-pending', { detail: ids }))
      }

      useEffect(publish, [status])
      useEffect(() => {
        if (!selected) return
        const controller = new AbortController()
        seen.current = false
        fail(false)
        let ref
        try {
          ref = sessions.retain(selected.id, { source: 'controllerOperation', signal: controller.signal })
          ref.ready.then(() => {
            if (!controller.signal.aborted) bind(ref)
          }, () => { if (!controller.signal.aborted) fail(true) })
        } catch { fail(true) }
        return () => {
          controller.abort()
          ref?.release()
        }
      }, [selected])
      useEffect(() => {
        if (!selected) return
        if (!dialog.current.open) dialog.current.showModal()
        if (pending) seen.current = true
        else if (seen.current) dialog.current.close()
      }, [selected, pending])

      function loaded({ currentTarget }) {
        currentTarget.contentDocument.addEventListener('router-review', event => {
          const { id, title } = event.detail ?? {}
          if (typeof id !== 'string' || !id || typeof title !== 'string') return
          event.preventDefault()
          select({ id, title })
        })
        publish()
      }
      function closed() {
        select(null)
        bind(null)
        seen.current = false
        frame.current?.contentDocument?.dispatchEvent(new CustomEvent('router-refresh'))
      }
      return h('div', { style: { height: '100%', width: '100%', minHeight: 0, position: 'relative' } },
        h('iframe', {
          ref: frame, title: label(), src: url.href, onLoad: loaded,
          style: { display: 'block', width: '100%', height: '100%', minHeight: 0, border: 0 },
        }),
        selected && h('dialog', {
          ref: dialog, onClose: closed, 'aria-label': selected.title, 'data-router-review': '',
          style: {
            width: 'min(640px, 94vw)', maxHeight: '88dvh', overflow: 'auto', margin: 'auto',
            border: '1px solid color-mix(in srgb, currentColor 12%, transparent)',
            borderRadius: 20, padding: 16, background: 'Canvas', color: 'CanvasText',
            boxShadow: '0 12px 56px #0003',
          },
        }, h('div', { style: { display: 'flex', alignItems: 'center', gap: 12, padding: '2px 6px 14px' } },
          h('strong', { style: { flex: 1, overflowWrap: 'anywhere' } }, selected.title),
          h('button', { onClick: () => dialog.current.close(), style: {
            cursor: 'pointer', padding: '6px 10px', color: 'inherit', background: 'transparent',
            fontFamily: 'inherit', border: '1px solid color-mix(in srgb, currentColor 15%, transparent)', borderRadius: 9,
          } },
            zh() ? '关闭' : 'Close')),
        failed ? h('p', { role: 'alert' }, zh() ? '无法载入交互请求，请重新打开。' : 'Unable to open this request. Please try again.')
          : binding && binding.sessionId === selected.id
            ? h(SessionProvider, { session: binding }, renderSlot(child, {}))
            : h('p', null, zh() ? '正在加载…' : 'Loading…')))
    }

    return {
      inject: ['slots', 'sessions', 'uiSession', 'layout'],
      apply(ctx) {
        const mount = (name, props, component) => ctx.effect(() => ctx.slots.inject(name,
          () => ctx.slots.register({ name, ...props }, component)), 'One Chat ' + name)
        mount('main', {
          key: panel, children: { [child]: { kind: 'single', scope: 'session' } },
        }, props => h(Panel, { ...props, sessions: ctx.sessions }))
        mount(child, {}, Review)
        mount('sidebar.panellist', { id: panel, label, order: 22 }, Icon)
        // Respect links to a particular destination and later manual navigation.
        // This runs once on a fresh Web page, never on session list changes.
        ctx.effect(() => {
          const controller = new AbortController()
          const frame = requestAnimationFrame(async () => {
            if (location.hash || location.search || ctx.layout.panelInfo.getSnapshot().activePanelId) return
            try {
              if (localStorage.getItem('dsh-session-router.start') === 'off') return
              const response = await fetch(new URL('./dsh-session-router/', document.baseURI), {
                method: 'HEAD', signal: controller.signal, credentials: 'same-origin',
              })
              if (!response.ok || controller.signal.aborted || ctx.layout.panelInfo.getSnapshot().activePanelId) return
              if (ctx.slots.entries('main').some(item => item.options.key === panel)) ctx.layout.selectPanel(panel)
            } catch { /* Offline or unsupported profiles keep their original landing page. */ }
          })
          return () => { controller.abort(); cancelAnimationFrame(frame) }
        }, 'One Chat landing page')
      },
    }
  },
})
