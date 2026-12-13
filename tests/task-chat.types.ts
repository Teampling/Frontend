import type { ComponentProps } from 'react'
import type { Task } from '../src/data'
import type { TaskEditor } from '../src/tasks/TaskEditor'
import type { savePlan } from '../src/api/work'

declare const reference: Task['source_message_id']
const initial: ComponentProps<typeof TaskEditor>['initial'] = { title: '', detail: '', source_message_id: reference }
const source: Parameters<typeof savePlan>[3] = reference
