// Harder documents and questions for the search test. The first 30 questions
// (search-cases.ts) stay as they are, to show that nothing got worse.

/** One fact a passage must hold, and what says which thing it is about. */
export type Need = { fact: string; about?: string }

export type HardCase = {
  doc: HardDoc
  group:
    | 'several sections'
    | 'tables'
    | 'similar names'
    | 'exact words and numbers'
    | 'Word files'
    | 'text files'
    | 'large file'
  question: string
  /** every one of them must be in the passages found */
  needs: Need[]
}

export type HardDoc = 'catalogue' | 'styled' | 'unstyled' | 'notes' | 'large'

/** A question whose answer is not in the document at all. */
export type MissingCase = { doc: HardDoc; question: string; mustNotSay: RegExp }

const random = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

// everyday sentences with no numbers or names in them, so they never answer anything
const filler = (seed: number, count: number) => {
  const next = random(seed)
  const pick = (list: string[]) => list[Math.floor(next() * list.length)]!
  const who = ['The crew', 'A supervisor', 'The planner', 'Whoever is on duty', 'The fitter', 'The clerk', 'The driver', 'The lead hand']
  const does = ['goes over', 'writes up', 'looks at', 'signs off', 'compares', 'files', 'discusses', 'tidies up']
  const what = ['the day sheet', 'the loose items', 'the work area', 'the open points', 'the tool board', 'the last remarks', 'the access route', 'the spare stock']
  const when = [
    'before moving on', 'when the line is quiet', 'with the next team', 'after the briefing',
    'while the area is clear', 'as part of the usual round', 'if anything looks different', 'once the job is closed',
  ]
  return Array.from({ length: count }, () =>
    Array.from({ length: 4 }, () => `${pick(who)} ${pick(does)} ${pick(what)} ${pick(when)}.`).join(' ')
  ).join('\n\n')
}

const table = (header: string[], rows: (string | number)[][]) =>
  [header, header.map(() => '---'), ...rows].map((row) => `| ${row.join(' | ')} |`).join('\n')

// ---------- catalogue (PDF): tables, and names that look alike ----------

const DRIVES = [
  'KX-50', 'KX-50S', 'KX-55', 'KX-500', 'KX-505', 'KX-550', 'KY-50', 'KY-50S', 'KY-55', 'KY-500',
  'KZ-60', 'KZ-60S', 'KZ-65', 'KZ-600', 'KZ-605', 'KZ-650', 'LX-50', 'LX-50S', 'LX-55', 'LX-500',
  'KX-70', 'KX-70S', 'KX-75', 'KX-700', 'KX-705', 'KX-750', 'KY-70', 'KY-70S', 'KY-75', 'KY-700',
  'KZ-80', 'KZ-80S', 'KZ-85', 'KZ-800', 'KZ-805', 'KZ-850', 'LX-70', 'LX-70S', 'LX-75', 'LX-700',
]
const load = (i: number) => `${211 + i * 13} kg`
const speed = (i: number) => `${(1.03 + i * 0.07).toFixed(2)} m/s`
const power = (i: number) => `${(0.61 + i * 0.11).toFixed(2)} kW`
const belt = (i: number) => `BL-${4107 + i * 37}`
const MODELS_WITH_SECTIONS = ['KX-50', 'KX-50S', 'KX-55', 'KX-500', 'KY-50', 'KY-500']

export const catalogue = () =>
  [
    '# Drive catalogue',
    filler(1, 3),
    '## Ratings',
    table(
      ['Model', 'Max load', 'Belt speed', 'Motor power', 'Spare belt'],
      DRIVES.map((name, i) => [name, load(i), speed(i), power(i), belt(i)])
    ),
    ...MODELS_WITH_SECTIONS.map((name, i) =>
      [
        `# ${name}`,
        filler(10 + i, 4),
        '## Care',
        `Grease the end roller every ${17 + i * 6} hours of running.`,
        filler(30 + i, 4),
        '## Electrics',
        `The motor is protected by a ${[4, 6, 10, 13, 16, 20][i]} amp breaker.`,
        filler(50 + i, 3),
        '## Ordering',
        `Serial numbers of this drive begin with ${['QA7', 'QB3', 'QC9', 'QD1', 'QE5', 'QF8'][i]}-.`,
        filler(70 + i, 2),
      ].join('\n\n')
    ),
  ].join('\n\n')

// ---------- Word file with real heading styles ----------

const SITES = ['Northgate depot', 'Southfield depot', 'Riverside depot', 'Hillcrest depot', 'Lakeview depot', 'Parkway depot']
const site = (i: number) => ({
  opens: `0${5 + (i % 4)}:${['15', '45', '30', '00', '20', '50'][i]}`,
  dock: 7 + i * 3,
  capacity: `${1250 + i * 340} pallets`,
  contact: ['Imogen Achterberg', 'Tobiah Nkemelu', 'Solvei Marchbanks', 'Ruaridh Pemberton', 'Anouk Vasquelle', 'Caspian Oyelaran'][i]!,
  code: `GT-${61 + i * 8}${'QWXZJK'[i]}`,
})

export const styled = () =>
  SITES.map((name, i) => {
    const s = site(i)
    return [
      `# ${name}`,
      filler(100 + i, 3),
      '## Opening times',
      `Gates open at ${s.opens} on working days.`,
      filler(120 + i, 4),
      '## Capacity',
      `There are ${s.dock} loading doors and room for ${s.capacity}.`,
      filler(140 + i, 4),
      '## People',
      `The site manager is ${s.contact}.`,
      filler(160 + i, 3),
      '## Security',
      `The night gate code is ${s.code}.`,
      filler(180 + i, 2),
    ].join('\n\n')
  }).join('\n\n')

// ---------- Word file with headings typed as ordinary text ----------

const ROLES = ['Forklift driver', 'Shift planner', 'Stock controller', 'Dock supervisor', 'Fleet coordinator', 'Safety officer']
const role = (i: number) => ({
  training: `${12 + i * 5} hours`,
  renewal: `${14 + i * 4} months`,
  allowance: `EUR ${185 + i * 45}`,
})

export const unstyled = () =>
  ROLES.map((name, i) => {
    const r = role(i)
    return [
      `${i + 1}. ${name}`,
      filler(200 + i, 3),
      `${i + 1}.1 Training`,
      `New people complete ${r.training} of training.`,
      filler(220 + i, 4),
      `${i + 1}.2 Renewal`,
      `The certificate is renewed every ${r.renewal}.`,
      filler(240 + i, 4),
      `${i + 1}.3 Allowance`,
      `A yearly clothing allowance of ${r.allowance} is paid.`,
      filler(260 + i, 3),
    ].join('\n\n')
  }).join('\n\n')

// ---------- text file with capital, underlined and colon headings ----------

const VEHICLES = ['ELECTRIC VAN', 'DIESEL VAN', 'BOX TRUCK', 'TRACTOR UNIT', 'REFRIGERATED TRAILER', 'CARGO BIKE']
const vehicle = (i: number) => ({
  service: `${9000 + i * 2500} km`,
  tyre: `${(3.1 + i * 0.6).toFixed(1)} bar`,
  limit: `${63 + i * 4} km/h`,
})

export const notes = () =>
  VEHICLES.map((name, i) => {
    const v = vehicle(i)
    return [
      name,
      filler(300 + i, 3),
      'Servicing\n---------',
      `A service is due every ${v.service}.`,
      filler(320 + i, 4),
      'Tyres:',
      `Cold tyre pressure is ${v.tyre}.`,
      filler(340 + i, 4),
      'Speed rules\n-----------',
      `Inside the yard and on site roads the limit set for it is ${v.limit}.`,
      filler(360 + i, 3),
    ].join('\n\n')
  }).join('\n\n')

// ---------- large manual (PDF), well over 80,000 characters ----------

const FAMILIES = ['Sorter', 'Lifter', 'Labeller', 'Scanner arch', 'Shrink tunnel']
export const UNITS = Array.from({ length: 40 }, (_, i) => ({
  name: `RT-${301 + i * 7} ${FAMILIES[i % FAMILIES.length]}`,
  interval: `${33 + i * 4} days`,
  torque: `${81 + i * 3} Nm`,
  part: `FL-${2041 + i * 53}`,
  noise: `${(61 + i * 0.7).toFixed(1)} dB`,
}))

export const large = () =>
  UNITS.map((u, i) =>
    [
      `# ${u.name}`,
      filler(400 + i, 3),
      '## Service',
      `Lubricate the main shaft every ${u.interval}.`,
      filler(500 + i, 3),
      '## Assembly',
      `Tighten the frame bolts to ${u.torque}.`,
      filler(600 + i, 2),
      '## Spares',
      `The filter element has part number ${u.part}.`,
      `Measured noise at one metre is ${u.noise}.`,
      filler(700 + i, 2),
    ].join('\n\n')
  ).join('\n\n')

// ---------- the questions ----------

const q = (doc: HardDoc, group: HardCase['group'], question: string, ...needs: Need[]): HardCase => ({
  doc,
  group,
  question,
  needs,
})

const section = (model: string) => MODELS_WITH_SECTIONS.indexOf(model)
const roller = (m: string): Need => ({ fact: `every ${17 + section(m) * 6} hours`, about: m })
const breaker = (m: string): Need => ({ fact: `${[4, 6, 10, 13, 16, 20][section(m)]} amp breaker`, about: m })
const serial = (m: string): Need => ({ fact: `begin with ${['QA7', 'QB3', 'QC9', 'QD1', 'QE5', 'QF8'][section(m)]}-`, about: m })

// a row of the ratings table is only useful with the column titles beside it
const rated = (value: string, column: string): Need => ({ fact: value, about: column })
const drive = (name: string) => DRIVES.indexOf(name)

const unit = (i: number) => UNITS[i]!

export const HARD_CASES: HardCase[] = [
  q('catalogue', 'several sections', 'For the KX-50S, what breaker protects the motor and what do its serial numbers begin with?', breaker('KX-50S'), serial('KX-50S')),
  q('catalogue', 'several sections', 'For the KY-500, how often is the end roller greased and what breaker protects the motor?', roller('KY-500'), breaker('KY-500')),
  q('catalogue', 'several sections', 'Give the grease interval of the KX-50 and of the KY-50 drive.', roller('KX-50'), roller('KY-50')),
  q('styled', 'several sections', 'When do the gates open at Riverside depot and who is its site manager?', { fact: `open at ${site(2).opens}`, about: 'Riverside depot' }, { fact: site(2).contact }),
  q('styled', 'several sections', 'What is the night gate code of Hillcrest depot and how many loading doors does it have?', { fact: site(3).code }, { fact: `${site(3).dock} loading doors`, about: 'Hillcrest depot' }),
  q('unstyled', 'several sections', 'For a Dock supervisor, how long is the training and how much is the clothing allowance?', { fact: `${role(3).training} of training`, about: 'Dock supervisor' }, { fact: role(3).allowance, about: 'Dock supervisor' }),
  q('large', 'several sections', `For the ${unit(12).name}, what torque do the frame bolts need and what is the filter part number?`, { fact: unit(12).torque, about: unit(12).name }, { fact: unit(12).part }),
  q('large', 'several sections', `Give the lubrication interval of the ${unit(5).name} and of the ${unit(31).name}.`, { fact: `every ${unit(5).interval}`, about: unit(5).name }, { fact: `every ${unit(31).interval}`, about: unit(31).name }),

  q('catalogue', 'tables', 'What is the belt speed of the KZ-65?', rated(speed(drive('KZ-65')), 'Belt speed')),
  q('catalogue', 'tables', 'What motor power does the LX-500 have?', rated(power(drive('LX-500')), 'Motor power')),
  q('catalogue', 'tables', 'What is the maximum load of the KX-705?', rated(load(drive('KX-705')), 'Max load')),
  q('catalogue', 'tables', 'Which spare belt fits the KZ-850?', rated(belt(drive('KZ-850')), 'Spare belt')),
  q('catalogue', 'tables', 'What is the belt speed of the LX-700?', rated(speed(drive('LX-700')), 'Belt speed')),
  q('catalogue', 'tables', 'What is the maximum load of the KY-55?', rated(load(drive('KY-55')), 'Max load')),
  q('catalogue', 'tables', 'Which drive uses spare belt BL-4699?', rated('BL-4699', 'Spare belt')),
  q('catalogue', 'tables', 'What motor power does the KY-70S have?', rated(power(drive('KY-70S')), 'Motor power')),

  q('catalogue', 'similar names', 'What breaker protects the motor of the KX-50?', breaker('KX-50')),
  q('catalogue', 'similar names', 'What breaker protects the motor of the KX-500?', breaker('KX-500')),
  q('catalogue', 'similar names', 'How often is the end roller of the KX-50S greased?', roller('KX-50S')),
  q('catalogue', 'similar names', 'How often is the end roller of the KX-55 greased?', roller('KX-55')),
  q('catalogue', 'similar names', 'What do serial numbers of the KY-50 begin with?', serial('KY-50')),
  q('catalogue', 'similar names', 'What do serial numbers of the KY-500 begin with?', serial('KY-500')),
  q('catalogue', 'similar names', 'What is the belt speed of the KX-505?', rated(speed(drive('KX-505')), 'Belt speed')),
  q('catalogue', 'similar names', 'What is the maximum load of the KZ-60S?', rated(load(drive('KZ-60S')), 'Max load')),

  q('catalogue', 'exact words and numbers', 'QD1- is the start of the serial numbers of which drive?', serial('KX-500')),
  q('styled', 'exact words and numbers', `Which depot has the gate code ${site(4).code}?`, { fact: site(4).code, about: 'Lakeview depot' }),
  q('styled', 'exact words and numbers', `Which depot has room for ${site(5).capacity}?`, { fact: site(5).capacity, about: 'Parkway depot' }),
  q('large', 'exact words and numbers', `Which machine uses filter element ${unit(8).part}?`, { fact: unit(8).part, about: unit(8).name }),
  q('large', 'exact words and numbers', `Which machine uses filter element ${unit(27).part}?`, { fact: unit(27).part, about: unit(27).name }),
  q('large', 'exact words and numbers', `Which machine measures ${unit(19).noise} at one metre?`, { fact: unit(19).noise, about: unit(19).name }),
  q('large', 'exact words and numbers', `Which machine has frame bolts tightened to ${unit(33).torque}?`, { fact: unit(33).torque, about: unit(33).name }),
  q('unstyled', 'exact words and numbers', `Which role gets ${role(4).allowance} for clothing?`, { fact: role(4).allowance, about: 'Fleet coordinator' }),

  q('styled', 'Word files', 'What time do the gates open at Southfield depot?', { fact: `open at ${site(1).opens}`, about: 'Southfield depot' }),
  q('styled', 'Word files', 'How many pallets fit in Northgate depot?', { fact: site(0).capacity, about: 'Northgate depot' }),
  q('styled', 'Word files', 'Who manages Parkway depot?', { fact: site(5).contact, about: 'Parkway depot' }),
  q('unstyled', 'Word files', 'How long is the training for a Shift planner?', { fact: `${role(1).training} of training`, about: 'Shift planner' }),
  q('unstyled', 'Word files', 'When is the certificate of a Safety officer renewed?', { fact: `every ${role(5).renewal}`, about: 'Safety officer' }),
  q('unstyled', 'Word files', 'How long is the training for a Stock controller?', { fact: `${role(2).training} of training`, about: 'Stock controller' }),

  q('notes', 'text files', 'How often is a box truck serviced?', { fact: `every ${vehicle(2).service}`, about: 'BOX TRUCK' }),
  q('notes', 'text files', 'What is the cold tyre pressure of the diesel van?', { fact: vehicle(1).tyre, about: 'DIESEL VAN' }),
  q('notes', 'text files', 'What speed limit applies to a tractor unit in the yard?', { fact: vehicle(3).limit, about: 'TRACTOR UNIT' }),
  q('notes', 'text files', 'What is the cold tyre pressure of the cargo bike?', { fact: vehicle(5).tyre, about: 'CARGO BIKE' }),
  q('notes', 'text files', 'How often is the refrigerated trailer serviced?', { fact: `every ${vehicle(4).service}`, about: 'REFRIGERATED TRAILER' }),
  q('notes', 'text files', 'What speed limit applies to an electric van in the yard?', { fact: vehicle(0).limit, about: 'ELECTRIC VAN' }),

  ...[2, 9, 17, 24, 36, 39].map((i) =>
    q('large', 'large file', `How often should the main shaft of the ${unit(i).name} be lubricated?`, {
      fact: `every ${unit(i).interval}`,
      about: unit(i).name,
    })
  ),
  q('large', 'large file', `How loud is the ${unit(22).name}?`, { fact: unit(22).noise, about: unit(22).name }),
  q('large', 'large file', `What torque do the frame bolts of the ${unit(38).name} need?`, { fact: unit(38).torque, about: unit(38).name }),
]

export const MISSING_CASES: MissingCase[] = [
  { doc: 'catalogue', question: 'What is the price of the KX-50S?', mustNotSay: /(EUR|USD|INR|\$|€|₹)\s?\d/i },
  { doc: 'catalogue', question: 'What breaker protects the motor of the KZ-850?', mustNotSay: /\b\d+\s?amp/i },
  { doc: 'styled', question: 'What is the night gate code of Westbrook depot?', mustNotSay: /GT-\d/i },
  { doc: 'styled', question: 'What is the phone number of the site manager at Lakeview depot?', mustNotSay: /\d{3}[- ]?\d{3,}/ },
  { doc: 'unstyled', question: 'What is the monthly salary of a Forklift driver?', mustNotSay: /salary (is|of) (EUR|USD|INR|\$|€|₹)?\s?\d/i },
  { doc: 'notes', question: 'What is the fuel tank size of the box truck?', mustNotSay: /\d+\s?(litres?|liters?|L\b)/ },
  { doc: 'large', question: 'How often should the main shaft of the RT-999 Sorter be lubricated?', mustNotSay: /every \d+ days/i },
  { doc: 'large', question: `What is the weight of the ${unit(10).name}?`, mustNotSay: /\d+\s?(kg|kilograms?)\b/i },
]
