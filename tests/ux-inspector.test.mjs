import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

const exports = {}
const source = readFileSync(new URL('../src/projects/ProjectPage.tsx', import.meta.url), 'utf8')
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const jsx = (type, props) => ({ type, props })
vm.runInNewContext(outputText, {
  exports,
  require(path) {
    if (path === 'react/jsx-runtime') return { jsx, jsxs: jsx }
    if (path === 'react') return { useEffect() {} }
    if (path.endsWith('/AuthProvider')) return { useAuth: () => ({ member: { id: 'me' } }) }
    return new Proxy({}, {
      get: (_, name) => name === 'projectUrl' ? (project, tab) => `#project/${project.id}/${tab}` : name,
    })
  },
})
const props = {
  project: { id: 'p', tasks: [{ id: 'one' }, { id: 'two' }] },
  tab: 'work', detail: 'one', tasks: { data: [] }, members: { data: [] },
}
function find(tree, type) {
  if (!tree) return undefined
  if (Array.isArray(tree)) return tree.map(child => find(child, type)).find(Boolean)
  return tree.type === type ? tree : find(tree.props?.children, type)
}

test('inspector reuses the member-filtered task collection and displays the selected task', () => {
  const tree = exports.ProjectPage({ ...props, returnTo: '#project/p/work/member-me' })
  assert.equal(find(tree, 'TaskView')?.props.memberFilter, 'me')
  assert.equal(find(tree, 'TaskDetail')?.props.taskId, 'one')
})

test('direct links and links from personal tasks display the selected task', () => {
  for (const returnTo of [undefined, '#tasks/all']) {
    const tree = exports.ProjectPage({ ...props, returnTo })
    assert.equal(find(tree, 'TaskDetail')?.props.taskId, 'one')
    assert.equal(find(tree, 'nav')?.props['aria-label'], '프로젝트 메뉴')
    assert.equal(find(tree, 'TaskView'), undefined)
  }
})
