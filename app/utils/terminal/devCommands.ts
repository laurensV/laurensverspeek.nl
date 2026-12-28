import type { TerminalCommand, TerminalContext } from '~/utils/terminal/types'
import { profile } from '~/data/profile'
import { projects } from '~/data/projects'

// What a developer types first in an unknown shell. Two real answers (skills,
// hire) and the tools that can't run here but shouldn't be "not found" either.

export function createDevCommands(ctx: TerminalContext): Record<string, TerminalCommand> {
  const { push, out, muted, error, link } = ctx
  const running = projects.filter((project) => project.year?.endsWith('now'))

  return {
    skills: {
      category: 'content',
      description: 'What I work with',
      exec: () => {
        const width = Math.max(...profile.skills.map(({ group }) => group.length))
        for (const { group, items } of profile.skills) {
          push('output', `<span class="term-accent">${group.padEnd(width)}</span>  ${items.join(', ')}`, true)
        }
        muted(`\nthe same list as a file: cat about/skills.md`)
      }
    },
    hire: {
      category: 'content',
      description: 'Work with me: CV and contact',
      exec: () => {
        push('primary', `sudo hire ${profile.name.split(' ')[0]!.toLowerCase()} — permission granted`)
        link('read my CV → /cv', '/cv')
        link('write me → /contact', '/contact')
        link(`or mail ${profile.email}`, `mailto:${profile.email}`)
      }
    },
    npm: {
      hidden: true,
      usage: 'npm <install|start|test>',
      description: 'The package manager, minus the packages',
      argCandidates: () => ['install', 'start', 'test'],
      exec: (args) => {
        switch (args[0]) {
          case 'i':
          case 'install':
          case 'ci':
            out(`added ${projects.length} projects, and audited 1 developer in 0.4s`)
            out('found 0 vulnerabilities (a first)')
            return
          case 'start':
          case 'run':
            out(`> ${profile.domain}@2.0.0 start`)
            out('already running: you are looking at it.')
            muted(`(more to start: 'desktop', 'snake', 'projects')`)
            return
          case 't':
          case 'test':
            out('✓ works on my machine')
            return
          default:
            out('usage: npm <install|start|test>')
            muted('(node_modules did not fit in your browser)')
        }
      }
    },
    docker: {
      hidden: true,
      usage: 'docker <ps|run <project>>',
      description: 'What is running at the moment',
      argCandidates: () => ['ps', 'run'],
      exec: (args) => {
        if (args[0] === 'ps') {
          out(`${'CONTAINER'.padEnd(18)}${'IMAGE'.padEnd(22)}STATUS`)
          for (const { slug, tech, year } of running) {
            out(`${slug.padEnd(18)}${(tech[0] ?? 'scratch').toLowerCase().padEnd(22)}Up since ${year!.split(' ')[0]}`)
          }
          muted(`\nlook inside one: docker run <name>`)
          return
        }
        if (args[0] === 'run') {
          const project = projects.find(({ slug }) => slug === args[1])
          if (!project) return error(`docker: no such image: ${args[1] ?? '(none)'} — 'docker ps' lists what is running`)
          out(`Status: Downloaded newer image for ${project.slug}:latest`)
          link(`${project.title} → /projects/${project.slug}`, `/projects/${project.slug}`)
          return
        }
        out('usage: docker ps, or docker run <project>')
      }
    },
    python: {
      hidden: true,
      description: 'The language of my thesis',
      exec: () => {
        out('>>> import this')
        out('Simple is better than complex.')
        out('A terminal in a portfolio is neither.')
        link('my thesis: genetic algorithms that redesign websites, in Python → /projects/automated-web-design', '/projects/automated-web-design')
      }
    }
  }
}
