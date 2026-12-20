import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

function workspace(initial = '#chat') {
  const slots = []
  const effects = []
  const listeners = new Map()
  const rows = new Map()
  const entries = [{ hash: initial, state: null }]
  let index = 0
  let cursor = 0
  let active
  let observer
  let prompts = 0
  let allow = false
  const document = { body: {}, get activeElement() { return active ?? this.body }, getElementById: id => rows.get(id) }
  const window = {
    setTimeout, clearTimeout,
    scrollY: 0,
    scrollTo({ top }) { this.scrollY = top },
    addEventListener(type, listener) { (listeners.get(type) ?? listeners.set(type, new Set()).get(type)).add(listener) },
    removeEventListener(type, listener) { listeners.get(type)?.delete(listener) },
    dispatchEvent(event) { emit(event.type) },
  }
  const emit = type => listeners.get(type)?.forEach(listener => listener())
  const history = {
    get state() { return entries[index].state },
    replaceState(state, _, url) {
      entries[index].state = state
      if (url) entries[index].hash = new URL(url, 'http://localhost/').hash
    },
    go(delta) {
      const next = index + delta
      if (!entries[next]) return
      index = next
      emit('popstate')
      emit('hashchange')
    },
  }
  const location = {
    get hash() { return entries[index].hash },
    get href() { return 'http://localhost/' + this.hash },
    set hash(hash) {
      entries.splice(++index, entries.length, { hash, state: null })
      emit('popstate')
      emit('hashchange')
    },
  }
  const effect = (run, deps) => {
    const slot = cursor++
    const current = slots[slot]
    if (!current || deps.some((dep, i) => dep !== current.deps[i])) {
      effects.push(() => {
        current?.clean?.()
        slots[slot] = { deps, clean: run() }
      })
    }
  }
  const hooks = {
    useEffect: effect, useLayoutEffect: effect,
    useRef(value) { const slot = cursor++; return slots[slot] ??= { current: value } },
    useState(value) {
      const slot = cursor++
      slots[slot] ??= { value: typeof value === 'function' ? value() : value }
      return [slots[slot].value, value => { slots[slot].value = value }]
    },
  }
  const exports = {}
  const source = readFileSync(new URL('../src/app/useHashRoute.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  vm.runInNewContext(outputText, {
    exports, require: () => hooks, window, history, location, document, URL, Event,
    MutationObserver: class {
      constructor(callback) { observer = callback }
      observe() {}
      disconnect() { observer = undefined }
    },
    confirm() { prompts++; return allow },
  })
  function render() {
    cursor = 0
    const result = exports.useHashRoute()
    result.heading.current = { focus() { active = this } }
    while (effects.length) effects.shift()()
    return result
  }
  function open(hash, id) {
    render().rememberLink({ button: 0, currentTarget: { hash, id } })
    location.hash = hash
    return render()
  }
  return {
    ...exports, render, open, history, location, window, emit,
    get prompts() { return prompts },
    accept() { allow = true },
    get active() { return active },
    addRow(id) {
      const row = { focus() { active = this }, getClientRects: () => [1] }
      rows.set(id, row)
      observer?.()
      return row
    },
  }
}

test('chat origin and tab survive Back and Forward; return waits for the async row', () => {
  const app = workspace()
  app.render()
  app.window.scrollY = 240
  app.emit('scrollend')
  const room = '#project/p/rooms/r'
  assert.equal(app.open(room, 'directory-room-p/r').returnTo, '#chat')
  app.history.go(-1)
  assert.equal(app.render().route, '#chat')
  const row = app.addRow('directory-room-p/r')
  assert.equal(app.active, row)
  assert.equal(app.window.scrollY, 240)
  app.history.go(1)
  const forward = app.render()
  assert.equal(forward.tab, 'rooms')
  assert.equal(forward.returnTo, '#chat')
  app.location.hash = '#project/p/rooms/other'
  assert.equal(app.render().returnTo, '#chat')
  app.location.hash = '#account'
  assert.equal(app.render().returnTo, '#project/p/rooms/other')
  app.location.hash = '#project/p/rooms/other'
  assert.equal(app.render().returnTo, '#chat')
})

test('switching profile and settings keeps the previous workspace as the return destination', () => {
  const app = workspace('#projects')
  app.render()
  for (const hash of ['#account', '#account/settings', '#account', '#account/settings']) {
    app.location.hash = hash
    assert.equal(app.render().returnTo, '#projects')
  }
  app.registerProfileNavigationGuard(() => true)
  app.history.go(-1)
  assert.equal(app.render().route, '#account/settings')
  assert.equal(app.prompts, 1)
  app.accept()
  app.history.go(-1)
  assert.equal(app.render().returnTo, '#projects')
})

test('dirty profile cancels Back and a programmatic hash change, then allows confirmed navigation', () => {
  const app = workspace()
  app.render()
  app.location.hash = '#account'
  assert.equal(app.render().route, '#account')
  const release = app.registerProfileNavigationGuard(() => true)
  app.history.go(-1)
  assert.equal(app.render().route, '#account')
  assert.equal(app.location.hash, '#account')
  app.location.hash = '#projects'
  assert.equal(app.render().route, '#account')
  assert.equal(app.location.hash, '#account')
  assert.equal(app.prompts, 2)
  app.accept()
  app.history.go(1)
  assert.equal(app.render().route, '#projects')
  assert.equal(app.prompts, 3)
  release()
})

test('dirty portfolio guards project boundaries without replacing the profile guard', () => {
  const app = workspace('#account')
  app.render()
  let dirty = false
  app.registerProfileNavigationGuard(() => dirty)
  const project = '#account/portfolio/p'
  app.location.hash = project
  app.render()
  const release = app.registerPortfolioNavigationGuard()
  app.location.hash = project + '/review'
  assert.equal(app.render().detail, 'review')
  app.history.go(-1)
  assert.equal(app.prompts, 0)
  app.location.hash = project + '2'
  assert.equal(app.render().route, project)
  assert.equal(app.location.hash, project)
  assert.equal(app.prompts, 1)
  release()
  app.history.go(-1)
  assert.equal(app.render().route, '#account')
  dirty = true
  app.history.go(1)
  assert.equal(app.render().route, '#account')
  assert.equal(app.prompts, 2)
  app.accept()
  app.history.go(1)
  assert.equal(app.render().route, project)
  app.history.go(1)
  assert.equal(app.render().route, project + '2')
  assert.equal(app.prompts, 3)
})

test('replacing the creation URL keeps history distance correct when dirty Back is cancelled', () => {
  const app = workspace('#projects')
  app.render()
  app.open('#projects/new', 'new-project')
  app.replaceWorkspaceRoute('#project/p/overview')
  assert.equal(app.render().route, '#project/p/overview')
  app.location.hash = '#account'
  app.render()
  app.registerProfileNavigationGuard(() => true)
  app.history.go(-2)
  assert.equal(app.location.hash, '#account')
  assert.equal(app.render().route, '#account')
  app.accept()
  app.history.go(-1)
  assert.equal(app.render().route, '#project/p/overview')
})

test('clean profile leaves without a confirmation', () => {
  const app = workspace()
  app.render()
  app.location.hash = '#account'
  app.render()
  app.registerProfileNavigationGuard(() => false)
  app.history.go(-1)
  assert.equal(app.render().route, '#chat')
  assert.equal(app.prompts, 0)
})

test('profile guard follows the field value when an edit is reverted', () => {
  const app = workspace()
  app.render()
  app.location.hash = '#account'
  app.render()
  const exports = {}
  const source = readFileSync(new URL('../src/profile/ProfilePage.tsx', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const jsx = (type, props) => ({ type, props })
  vm.runInNewContext(outputText, {
    exports,
    FormData: Map,
    require(path) {
      if (path === 'react/jsx-runtime') return { jsx, jsxs: jsx }
      if (path === 'react') return {
        useRef: current => ({ current }),
        useState: value => [value, () => {}],
        useLayoutEffect: effect => effect(),
      }
      if (path === '../app/useHashRoute') return app
      if (path.endsWith('/AuthProvider')) return { useAuth: () => ({ member: { username: 'Min', email: 'min@example.test', detail: 'A\r\nB' } }) }
      if (path.endsWith('/useApiAction')) return { useApiAction: () => ({ pending: false }) }
      return {}
    },
  })
  const profile = exports.ProfilePage({})
  const editor = profile.props.children.find(child => child.props.className === 'profile-editor')
  const form = editor.props.children.find(child => child.type === 'form')
  const input = new Map([['username', 'Min'], ['organization', ''], ['detail', 'A\nB']])
  form.props.onChange({ currentTarget: input })
  input.set('username', 'Minji')
  form.props.onChange({ currentTarget: input })
  app.history.go(-1)
  assert.equal(app.prompts, 1)
  assert.equal(app.render().route, '#account')

  input.set('username', 'Min')
  form.props.onChange({ currentTarget: input })
  app.history.go(-1)
  assert.equal(app.prompts, 1)
  assert.equal(app.render().route, '#chat')
})

test('explicit return to all personal tasks keeps its initialized collection state', () => {
  const app = workspace('#tasks/all')
  app.render()
  app.history.replaceState({ ...app.history.state, taskListMember: 'me' })
  assert.equal(app.open('#project/p/work/t', 'task-link-p/t').returnTo, '#tasks/all')
  app.location.hash = '#tasks/all'
  assert.equal(app.render().route, '#tasks/all')
  assert.equal(app.history.state.taskListMember, 'me')
})

test('shell, invitation and shared components keep the agreed terms and actions', async () => {
  const { existsSync, readFileSync } = await import('node:fs')
  const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
  const app = read('../src/app/App.tsx')
  assert.match(app, /document\.title/)
  assert.match(app, /home: '홈'.*tasks: '내 할 일'.*account: '내 정보'/s)
  const invite = read('../src/projects/InvitationPage.tsx')
  assert.match(invite, /다른 계정으로 로그인/)
  assert.match(invite, /이 링크로는 다시 수락할 수 없어서/)
  assert.match(read('../src/shared/ui/Icon.tsx'), /팀플링/)
  assert.doesNotMatch(read('../src/shared/ui/Icon.tsx'), /Teampling/)
  assert.match(read('../src/shared/ui/Content.tsx'), /action/)
  assert.match(read('../src/shared/ui/ListControls.tsx'), /disabled=\{shown >= total\}/)
  assert.match(read('../src/shared/ui/SmartText.tsx'), /새 창에서 열림/)
  assert.doesNotMatch(read('../src/shared/ui/SmartText.tsx'), /window\.prompt/)
  assert.equal(existsSync(new URL('../src/longContentDemo.ts', import.meta.url)), false)
  assert.doesNotMatch(read('../src/data.ts'), /demo|Demo|예시 공지/)
})
