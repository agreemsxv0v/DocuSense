// @vitest-environment node
// The "Behind DocuSense" page names technologies and links. These tests tie them to the project.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import * as about from '@/config/about'
import { GITHUB_PROFILE, GITHUB_REPO, LEETCODE_PROFILE, LINKEDIN_PROFILE, OTHER_PROJECTS, profileLinks, STACK } from '@/config/about'

const root = path.resolve(__dirname, '../../..')
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')
const pkg = JSON.parse(read('package.json')) as { dependencies: Record<string, string>; devDependencies: Record<string, string> }

describe('the technologies named', () => {
  it('are dependencies of the project', () => {
    const named = STACK.flatMap((item) => (item.package ? [item.package] : []))
    expect(named.length).toBeGreaterThan(8)
    for (const name of named) expect(pkg.dependencies[name] ?? pkg.devDependencies[name], name).toBeTruthy()
  })

  it('leave out what is not used', () => {
    const everything = JSON.stringify(about).toLowerCase()
    for (const word of ['openai', 'gpt', 'rerank', 'stripe', 'razorpay', 'redis', 'kubernetes']) {
      expect(everything, word).not.toContain(word)
    }
  })
})

describe('the links', () => {
  it('are the ones given', () => {
    expect(GITHUB_PROFILE).toBe('https://github.com/agreemsxv0v')
    expect(GITHUB_REPO).toBe('https://github.com/agreemsxv0v/DocuSense')
  })

  it('include LinkedIn and LeetCode', () => {
    expect(LINKEDIN_PROFILE).toBe('https://www.linkedin.com/in/agreem-saini-94a733235/')
    expect(LEETCODE_PROFILE).toBe('https://leetcode.com/u/agreemsxv0v/')
  })

  it('include Archidraw under other projects, as https', () => {
    expect(OTHER_PROJECTS.map((project) => project.name)).toContain('Archidraw')
    expect(OTHER_PROJECTS.find((project) => project.name === 'Archidraw')?.url).toBe('https://archidraw-red.vercel.app/')
    for (const project of OTHER_PROJECTS) expect(project.url, project.name).toMatch(/^https:\/\//)
  })

  it('leave out the resume when it is not set', () => {
    expect(profileLinks(undefined)).toEqual({ resume: null })
    expect(profileLinks('   ')).toEqual({ resume: null })
  })

  it('take an https resume link, trimmed', () => {
    expect(profileLinks(' https://example.org/resume.pdf ')).toEqual({ resume: 'https://example.org/resume.pdf' })
  })

  it.each(['http://example.org', 'javascript:alert(1)', 'data:text/html,x', 'example.org', 'https://a b', 'ftp://x.org'])('refuses %s', (url) => {
    expect(profileLinks(url)).toEqual({ resume: null })
  })
})

describe('the page and its links', () => {
  it('is reachable from the menus, and needs no sign-in', () => {
    for (const file of ['src/components/Navbar.tsx', 'src/components/MobileNav.tsx', 'src/components/UserAccountNav.tsx', 'src/app/page.tsx']) {
      expect(read(file), file).toContain("href='/about'")
    }
    expect(read('src/app/about/page.tsx')).not.toMatch(/getKindeServerSession|redirect\(/)
  })

  it('changes no app logic: only the page, its content and the links', () => {
    expect(read('src/app/about/page.tsx')).not.toMatch(/from '@\/(db|lib\/(indexing|ask|gemini|pinecone))/)
  })
})
