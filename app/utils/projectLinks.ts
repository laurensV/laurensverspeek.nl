import type { Project } from '~/data/projects'

/** What the link to the project itself is called: not every one is a website. */
export function siteLabel({ url = '' }: Pick<Project, 'url'>): string {
  if (url.endsWith('.pdf')) return 'read paper'
  if (url.startsWith('https://github.com/')) return 'read more'
  return 'visit site'
}
