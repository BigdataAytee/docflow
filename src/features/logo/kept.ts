/**
 * What was asked for and how far somebody got, so closing the app loses no
 * ideas (§O). The ideas themselves are worked out again, always the same.
 */
import { type LogoProject, createProject, moreIdeas } from './engine'

const KEY = 'docflow.logo'

export function keepProject({ name, description, ideas }: LogoProject): void {
  try {
    globalThis.localStorage?.setItem(KEY, JSON.stringify({ name, description, count: ideas.length }))
  } catch {
    // Private browsing: they are here until it is closed.
  }
}

export function keptProject(): LogoProject | null {
  try {
    const { name, description, count } = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null') as Record<string, unknown>
    if (typeof name !== 'string' || typeof description !== 'string' || typeof count !== 'number') return null
    let project = createProject(name, description)
    while (project.ideas.length < count && project.remaining > 0) project = moreIdeas(project).project
    return project
  } catch {
    return null
  }
}
