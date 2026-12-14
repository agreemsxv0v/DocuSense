// The two large documents of the search test, and questions whose answer is in one
// known place. They are written to be hard to search:
// - the manual says nearly the same thing about eight machines, and only the
//   heading says which machine a sentence or a table belongs to
// - the handbook is asked about in other words than it uses

export type SearchCase = {
  doc: 'manual' | 'handbook'
  kind: 'heading' | 'table' | 'other words' | 'code'
  question: string
  /** what a passage must hold to answer: the fact itself */
  fact: string
  /** and what says which thing the fact is about, when the fact does not */
  about?: string
}

// the same documents every time
const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const paragraphs = (seed: number, count: number, subjects: string[], objects: string[]) => {
  const next = random(seed)
  const pick = (list: string[]) => list[Math.floor(next() * list.length)]!
  const verbs = ['checks', 'records', 'reviews', 'confirms', 'notes', 'inspects', 'reports', 'follows up on']
  const endings = [
    'before work starts',
    'at the end of the shift',
    'using the shared log',
    'with a second person present',
    'and tells the supervisor about anything unusual',
    'so that the next team knows what was done',
    'unless the site lead asks otherwise',
    'during the weekly walk-round',
  ]
  return Array.from({ length: count }, () =>
    Array.from({ length: 4 }, () => `${pick(subjects)} ${pick(verbs)} ${pick(objects)} ${pick(endings)}.`).join(' ')
  ).join('\n\n')
}

// ---------- the service manual ----------

const MACHINES = [
  { name: 'HX-100 Conveyor', filter: 30, torque: 41, warranty: 14, pressure: '2.1', faults: ['belt drifting to one side', 'drive roller jammed', 'emergency cord pulled'] },
  { name: 'HX-200 Conveyor', filter: 45, torque: 52, warranty: 18, pressure: '2.6', faults: ['photo sensor blocked', 'gearbox running hot', 'guard door left open'] },
  { name: 'PL-10 Palletiser', filter: 60, torque: 63, warranty: 20, pressure: '3.3', faults: ['layer sheet magazine empty', 'gripper vacuum lost', 'pallet not squared'] },
  { name: 'PL-20 Palletiser', filter: 75, torque: 74, warranty: 24, pressure: '3.8', faults: ['lift chain slack', 'row pusher overtravel', 'outfeed full'] },
  { name: 'SW-5 Stretch Wrapper', filter: 90, torque: 36, warranty: 12, pressure: '4.2', faults: ['film broke during wrap', 'turntable overload', 'film carriage at end stop'] },
  { name: 'SW-7 Stretch Wrapper', filter: 120, torque: 47, warranty: 16, pressure: '4.7', faults: ['load too tall', 'pre-stretch motor stalled', 'mast limit switch failed'] },
  { name: 'CP-3 Compressor', filter: 150, torque: 58, warranty: 30, pressure: '6.5', faults: ['oil level low', 'intake air too warm', 'condensate drain stuck'] },
  { name: 'CP-4 Compressor', filter: 180, torque: 69, warranty: 36, pressure: '7.4', faults: ['phase sequence wrong', 'separator element saturated', 'safety valve lifted'] },
]
const CODES = ['E-11', 'E-24', 'E-37']

const PARTS = ['the bearings', 'the cable runs', 'the fixing bolts', 'the guards', 'the control panel', 'the drive unit', 'the lubrication points', 'the wear strips']
const WORKERS = ['The technician', 'The operator', 'The shift lead', 'A trained fitter', 'The maintenance planner']

export const manual = () =>
  MACHINES.map((m, i) => {
    const filler = (part: number, count: number) => paragraphs(i * 10 + part, count, WORKERS, PARTS)
    return [
      `# ${m.name}`,
      filler(1, 3),
      '## Installation',
      filler(2, 4),
      `Tighten the anchor bolts to ${m.torque} Nm, working diagonally.`,
      filler(3, 3),
      '## Routine maintenance',
      filler(4, 4),
      `Replace the intake filter every ${m.filter} days, or sooner in dusty halls.`,
      filler(5, 3),
      `Set the supply air pressure to ${m.pressure} bar and lock the regulator.`,
      filler(6, 3),
      '## Fault codes',
      '| Code | Meaning | What to do |',
      '|---|---|---|',
      ...m.faults.map((fault, f) => `| ${CODES[f]} | ${fault} | stop the machine, clear the cause and press reset |`),
      '## Warranty',
      `The warranty runs for ${m.warranty} months from the day of commissioning.`,
      filler(7, 2),
    ].join('\n\n')
      // a table must have no empty lines between its rows
      .replace(/\|\n\n\|/g, '|\n|')
  }).join('\n\n')

// ---------- the staff handbook ----------

const SECTIONS: [string, string][] = [
  ['Joining the company', 'New starters are on probation for 5 months, during which either side may end the contract with 2 weeks notice.'],
  ['Working hours', 'The core hours, when everyone is expected to be reachable, are 10:00 to 15:30.'],
  ['Working from home', 'Employees may work away from the office up to 3 days a week with the agreement of their team lead.'],
  ['Annual leave', 'Every full-time employee receives 26 days of paid holiday each year, and may carry 6 unused days into the next one.'],
  ['Sickness', 'A doctor’s certificate is needed when an absence through illness lasts longer than 4 calendar days.'],
  ['New parents', 'The company pays full salary for 18 weeks to any employee who becomes a parent, whether by birth or adoption.'],
  ['Learning', 'Each person has a yearly training allowance of EUR 1,150, which can pay for courses, exams and books.'],
  ['Business travel', 'Meals while travelling are reimbursed up to EUR 48 a day against receipts.'],
  ['Company equipment', 'A lost or stolen laptop must be reported to the service desk within 3 hours.'],
  ['Passwords', 'Passphrases must be at least 15 characters long, and are never shared, not even with the service desk.'],
  ['Safety', 'If the alarm sounds, leave by the nearest exit and gather at the north car park.'],
  ['Pay', 'Salaries are transferred on the 27th of each month, or on the last working day before it.'],
  ['Pension', 'The company adds 6.5 percent of base salary to the pension fund from the first day.'],
  ['Referrals', 'Anyone whose recommended candidate is hired receives EUR 900 once that person has passed probation.'],
  ['Volunteering', 'Two paid days a year may be spent helping a registered charity.'],
  ['Leaving', 'After probation, an employee who wishes to resign gives 10 weeks notice in writing.'],
]

export const handbook = () =>
  SECTIONS.map(([title, fact], i) => {
    const filler = (part: number, count: number) =>
      paragraphs(500 + i * 10 + part, count, ['The people team', 'Each manager', 'The office coordinator', 'A colleague', 'The finance desk'], [
        'the request form', 'the shared calendar', 'the team plan', 'the written record', 'the latest guidance', 'the approval steps',
      ])
    return [`## ${title}`, filler(1, 3), fact, filler(2, 3)].join('\n\n')
  }).join('\n\n')

// ---------- the questions ----------

const inManual = (
  kind: SearchCase['kind'],
  machine: number,
  question: (name: string) => string,
  fact: (m: (typeof MACHINES)[number]) => string
): SearchCase => {
  const m = MACHINES[machine]!
  return { doc: 'manual', kind, question: question(m.name), fact: fact(m), about: m.name }
}

const inHandbook = (question: string, fact: string, kind: SearchCase['kind'] = 'other words'): SearchCase => ({
  doc: 'handbook',
  kind,
  question,
  fact,
})

export const SEARCH_CASES: SearchCase[] = [
  inManual('heading', 0, (n) => `How often should the intake filter of the ${n} be replaced?`, (m) => `every ${m.filter} days`),
  inManual('heading', 2, (n) => `How often should the intake filter of the ${n} be replaced?`, (m) => `every ${m.filter} days`),
  inManual('heading', 5, (n) => `How often should the intake filter of the ${n} be replaced?`, (m) => `every ${m.filter} days`),
  inManual('heading', 1, (n) => `What torque do the anchor bolts of the ${n} need?`, (m) => `${m.torque} Nm`),
  inManual('heading', 4, (n) => `What torque do the anchor bolts of the ${n} need?`, (m) => `${m.torque} Nm`),
  inManual('heading', 6, (n) => `What torque do the anchor bolts of the ${n} need?`, (m) => `${m.torque} Nm`),
  inManual('heading', 3, (n) => `How long is the warranty on the ${n}?`, (m) => `${m.warranty} months`),
  inManual('heading', 7, (n) => `How long is the warranty on the ${n}?`, (m) => `${m.warranty} months`),
  inManual('heading', 1, (n) => `What air pressure should the ${n} be set to?`, (m) => `${m.pressure} bar`),
  inManual('heading', 6, (n) => `What air pressure should the ${n} be set to?`, (m) => `${m.pressure} bar`),

  inManual('table', 0, (n) => `What does fault E-24 mean on the ${n}?`, (m) => m.faults[1]!),
  inManual('table', 1, (n) => `What does fault E-37 mean on the ${n}?`, (m) => m.faults[2]!),
  inManual('table', 3, (n) => `What does fault E-11 mean on the ${n}?`, (m) => m.faults[0]!),
  inManual('table', 4, (n) => `What does fault E-24 mean on the ${n}?`, (m) => m.faults[1]!),
  inManual('table', 5, (n) => `What does fault E-37 mean on the ${n}?`, (m) => m.faults[2]!),
  inManual('table', 7, (n) => `What does fault E-11 mean on the ${n}?`, (m) => m.faults[0]!),

  inManual('code', 2, (n) => `Gripper vacuum lost: which code does the ${n} show?`, () => 'gripper vacuum lost'),
  inManual('code', 6, (n) => `Condensate drain stuck: which code does the ${n} show?`, () => 'condensate drain stuck'),

  inHandbook('How long is the trial period for new staff?', 'probation for 5 months'),
  inHandbook('How often can I work remotely in a week?', 'up to 3 days a week'),
  inHandbook('When do I need a medical note for being ill?', 'longer than 4 calendar days'),
  inHandbook('How long is maternity or paternity pay?', 'for 18 weeks'),
  inHandbook('What is the budget for courses?', 'EUR 1,150'),
  inHandbook('What is the daily food limit on a work trip?', 'up to EUR 48 a day'),
  inHandbook('My computer was stolen. How quickly must I tell someone?', 'within 3 hours'),
  inHandbook('What is the minimum length of a password?', 'at least 15 characters'),
  inHandbook('Where should people assemble during a fire?', 'north car park'),
  inHandbook('On which date are wages paid?', 'on the 27th'),
  inHandbook('What is the bonus for bringing in a friend who gets the job?', 'EUR 900'),
  inHandbook('How much warning must I give before quitting?', '10 weeks notice'),
]
