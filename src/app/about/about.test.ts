// @vitest-environment node
// The "Behind DocuSense" page makes claims. These tests tie them to the code and the saved results.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import ArchitectureDiagram from '@/components/about/ArchitectureDiagram'
import * as about from '@/config/about'
import { CHALLENGES, GITHUB_PROFILE, GITHUB_REPO, INDEXING, LIVE_APP, profileLinks, QUERY, STACK, VALIDATION } from '@/config/about'
import { EMBEDDING_DIMENSIONS } from '@/lib/gemini'
import { KEYWORD_EXTRA } from '@/lib/hybrid'
import { INDEX_WHILE_WAITING, SEARCH_FROM } from '@/lib/indexing'
import { CHUNK_OVERLAP, CHUNK_SIZE } from '@/lib/structure'

const root = path.resolve(__dirname, '../../..')
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')
const pkg = JSON.parse(read('package.json')) as { dependencies: Record<string, string>; devDependencies: Record<string, string> }
const everything = JSON.stringify(about)
const withCommas = (n: number) => n.toLocaleString('en-US')

describe('the technologies named', () => {
  it('are dependencies of the project', () => {
    const named = STACK.flatMap((group) => group.items).flatMap((item) => (item.package ? [item.package] : []))

    expect(named.length).toBeGreaterThan(15)
    for (const name of named) expect(pkg.dependencies[name] ?? pkg.devDependencies[name], name).toBeTruthy()
  })

  it('leave out what is not used', () => {
    for (const word of ['OpenAI', 'GPT', 'cross-encoder', 'rerank', 'Stripe', 'Razorpay', 'semantic chunking', 'Redis', 'Kubernetes']) {
      expect(everything.toLowerCase(), word).not.toContain(word.toLowerCase())
    }
  })

  it('say that LangChain is used for its Document type only', () => {
    expect(JSON.stringify(STACK)).toMatch(/LangChain, for its Document type only/)
  })
})

describe('the numbers in the text', () => {
  it('match the limits in the code', () => {
    expect(JSON.stringify([INDEXING, QUERY, CHALLENGES])).toContain(`${withCommas(SEARCH_FROM)} characters`)
    expect(JSON.stringify(CHALLENGES)).toContain(`${withCommas(INDEX_WHILE_WAITING)} characters`)
    expect(JSON.stringify(INDEXING)).toContain(`${EMBEDDING_DIMENSIONS}-number vector`)
    expect(JSON.stringify(INDEXING)).toContain(`about ${withCommas(CHUNK_SIZE)} characters (${CHUNK_OVERLAP} overlap)`)
    expect(JSON.stringify([QUERY, CHALLENGES])).toContain(`up to ${KEYWORD_EXTRA} `)
  })

  it('match the saved retrieval results, for now and for the baseline', () => {
    const row = (file: string, label: string) => read(file).split('\n').find((line) => line.includes(label))!.split('|').map((cell) => cell.trim())
    // | label | count | read whole | fact found | answer found | top 3 | first | rank |
    const now = row('eval/search-score.md', '**All**')
    const before = row('eval/search-baseline.md', '**All**')
    const hard = row('eval/search-score.md', 'New, harder')

    expect(now[2]).toBe('82')
    expect(VALIDATION.results[0]!.note).toBe(`scored on the ${82 - Number(now[3])} that were searched (${now[3]} read whole): answer among the passages ${now[5]}; top 3 ${now[6]}; ranked first ${now[7]}`)
    expect(CHALLENGES.find((c) => c.title === 'Semantic plus keyword search')!.result).toContain(`(${82 - Number(before[3])} before, ${82 - Number(now[3])} now;`)
    const hybrid = CHALLENGES.find((c) => c.title === 'Semantic plus keyword search')!.result
    expect(hybrid).toContain(`${before[5]} before and ${now[5]} now`)
    expect(hybrid).toContain(`${before[6]} before and ${now[6]} now`)
    expect(hard[2]).toBe('52')
  })

  it('match the saved result for questions the document cannot answer', () => {
    expect(read('eval/missing-score.md')).toContain('Passed **8 of 8**')
    expect(VALIDATION.results.find((r) => r.label.includes('honest'))!.value).toBe('8 / 8')
  })

  it('show weaknesses as well as strengths', () => {
    expect(VALIDATION.limits.join(' ')).toMatch(/synthetic/)
    expect(VALIDATION.limits.join(' ')).toMatch(/71%/)
    const sections = read('eval/search-score.md').split('\n').find((l) => l.includes('| several sections |'))!.split('|').map((c) => c.trim())
    expect(VALIDATION.limits.join(' ')).toContain(`top 3: ${sections[6]}, ${Number(sections[2]) - Number(sections[3])} searched questions`)
    expect(VALIDATION.limits.join(' ')).toMatch(/Word/)
  })
})

describe('the links', () => {
  it('are the ones given', () => {
    expect(GITHUB_PROFILE).toBe('https://github.com/agreemsxv0v')
    expect(GITHUB_REPO).toBe('https://github.com/agreemsxv0v/DocuSense')
    expect(LIVE_APP).toBe('https://docusense-alpha.vercel.app/chat')
  })

  it('leave out LinkedIn and the resume when they are not set', () => {
    expect(profileLinks(undefined, undefined)).toEqual({ linkedin: null, resume: null })
    expect(profileLinks('', '   ')).toEqual({ linkedin: null, resume: null })
  })

  it('take https links, trimmed', () => {
    expect(profileLinks(' https://www.linkedin.com/in/someone ', 'https://example.org/resume.pdf')).toEqual({
      linkedin: 'https://www.linkedin.com/in/someone',
      resume: 'https://example.org/resume.pdf',
    })
  })

  it.each(['http://example.org', 'javascript:alert(1)', 'data:text/html,x', 'example.org', 'https://a b', 'ftp://x.org'])('refuses %s', (url) => {
    expect(profileLinks(url, url)).toEqual({ linkedin: null, resume: null })
  })
})

describe('the architecture diagram', () => {
  const html = renderToStaticMarkup(createElement(ArchitectureDiagram))

  it('has the 8 stages, in two paths, numbered 1 to 8', () => {
    expect(INDEXING.length + QUERY.length).toBe(8)
    for (const stage of [...INDEXING, ...QUERY]) expect(html).toContain(stage.title)
    expect(html).toContain('When a file is added')
    expect(html).toContain('When a question is asked')
    for (let n = 1; n <= 8; n++) expect(html).toContain(`>${n}</p>`)
  })

  it('is named for screen readers, and says that small files skip the search', () => {
    expect(html).toContain('aria-label="How a file and a question move through DocuSense"')
    expect(html).toContain('read whole')
  })
})

describe('the page and its links', () => {
  it('is reachable from the menus, and needs no sign-in', () => {
    for (const file of ['src/components/Navbar.tsx', 'src/components/MobileNav.tsx', 'src/components/UserAccountNav.tsx', 'src/app/page.tsx']) {
      expect(read(file), file).toContain("href='/about'")
    }
    const page = read('src/app/about/page.tsx')
    expect(page).not.toMatch(/getKindeServerSession|redirect\(/)
  })

  it('changes no app logic: only the page, its content and the links', () => {
    expect(read('src/app/about/page.tsx')).not.toMatch(/from '@\/(db|lib\/(indexing|ask|gemini|pinecone))/)
  })
})
