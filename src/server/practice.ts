import type { Subject } from '../domain/types'
import { type Item, type Practice, calculation, choice } from './questions'
import { applications } from './applications'
import { extraChecks } from './variations'

export type { Practice } from './questions'
type Activity = [topics: string, build: (seed: number) => Item]
type Course = [names: string, activities: Activity[]]

const maths: Activity[] = [
  [
    'Area|area of a square|area of rectangles|area and perimeter|square area',
    (n) => {
      const side = 5 + (n % 15)
      return calculation(
        'Count the squares',
        `A square has sides of ${side} cm. What is its area in square centimetres?`,
        side * side,
        'Count how many unit squares fit along a row, then count the rows.',
        `There are ${side} rows of ${side} squares. ${side} × ${side} = ${side * side} cm². Adding four sides measures the perimeter.`,
      )
    },
  ],
  [
    'Differentiation|derivatives|calculus|power rule|gradient at a point|gradient of a curve|tangents|differentiating quadratics',
    (n) => {
      const a = 1 + (n % 3),
        b = 1 + (n % 5),
        c = 2 + (n % 4),
        x = 1 + (n % 2)
      const slope = 2 * a * x + b
      return calculation(
        'Find the tangent gradient',
        `For y = ${a === 1 ? '' : a}x² + ${b === 1 ? '' : b}x + ${c}, what is dy/dx at x = ${x}?`,
        slope,
        'Differentiate each term before putting in the x value.',
        `The quadratic term gives ${2 * a}x, the linear term gives ${b} and the constant drops out. At x = ${x}, the gradient is ${2 * a} × ${x} + ${b} = ${slope}.`,
        { kind: 'curve', a, b, c, x },
      )
    },
  ],
  [
    'Linear equations|algebra|equations|solving equations|solving linear equations',
    (n) => {
      const k = 2 + (n % 6),
        x = 3 + (n % 9),
        d = 4 + (n % 5),
        total = k * x + d
      return calculation(
        'Undo two operations',
        `Solve ${k}x + ${d} = ${total}. Give x.`,
        x,
        'Undo the addition first.',
        `Subtract ${d} from both sides to get ${k}x = ${total - d}. Divide both sides by ${k} to get x = ${x}.`,
      )
    },
  ],
  [
    'Percentages|percentage change|percentage increase',
    (n) => {
      const cost = 20 * (2 + (n % 8)),
        rate = 5 * (1 + (n % 6)),
        extra = (cost * rate) / 100
      return calculation(
        'Measure a price rise',
        `A pass goes from £${cost} to £${cost + extra}. What is the percentage increase? Give the number only.`,
        rate,
        'Which price represents 100%?',
        `The rise is £${extra}. Divide by the original price and multiply by 100. That gives ${extra} ÷ ${cost} × 100 = ${rate}%.`,
      )
    },
  ],
  [
    'Quadratics|quadratic equations|factorising quadratics',
    (n) => {
      const p = 2 + (n % 6),
        q = p + 1 + (n % 3)
      return calculation(
        'Find the larger root',
        `What is the larger root of x² − ${p + q}x + ${p * q} = 0?`,
        q,
        'Find two positive numbers with the right sum and product.',
        `The factors are (x − ${p})(x − ${q}). Either factor can be zero, so the larger root is ${q}.`,
      )
    },
  ],
  [
    'Unit rates|rates|proportion|direct proportion',
    (n) => {
      const rate = 7 + (n % 9),
        t = 3 + (n % 5)
      return calculation(
        'Scale a rate',
        `A conveyor moves ${rate * t} boxes in ${t} minutes at a steady rate. How many boxes move in 12 minutes?`,
        12 * rate,
        'Find the number in one minute.',
        `${rate * t} ÷ ${t} = ${rate} boxes per minute. In 12 minutes it moves 12 × ${rate} = ${12 * rate} boxes.`,
      )
    },
  ],
]

const physics: Activity[] = [
  [
    'Moments|angular moments|moment of a force|moments of forces|turning forces|torque|levers|moments and levers|moments at an angle|perpendicular distance',
    (n) => {
      const force = 20 * (2 + (n % 5)),
        distance = (3 + (n % 6)) / 10,
        angle = n % 2 ? 90 : 30
      const normal = angle === 90 ? force : force / 2,
        moment = Math.round(normal * distance)
      return calculation(
        'Turn a hinged gate',
        `A ${force} N force acts ${distance} m from a hinge at ${angle}° to the gate in the plane of rotation. What is the magnitude of its moment in N m? Give just the number.`,
        moment,
        'Resolve the force perpendicular to the gate.',
        `The perpendicular component is ${force} sin(${angle}°) = ${normal} N. Multiply by the distance along the gate to get ${normal} × ${distance} = ${moment} N m.`,
        { kind: 'lever', force, distance, angle },
      )
    },
  ],
  [
    'Forces|newton s second law|newtons second law|acceleration|forces and motion|mechanics',
    (n) => {
      const mass = 2 + (n % 8),
        a = 3 + (n % 6)
      return calculation(
        'Accelerate a trolley',
        `A ${mass} kg trolley experiences a resultant force of ${mass * a} N. Give its acceleration in m/s² as a number.`,
        a,
        'Start from F = ma.',
        `Divide the net force by mass. ${mass * a} ÷ ${mass} = ${a} m/s².`,
      )
    },
  ],
  [
    'Electricity|circuits|resistance|ohm s law|ohms law|electric circuits',
    (n) => {
      const r = 3 + (n % 8),
        i = 2 + (n % 4)
      return calculation(
        'Read a circuit',
        `A resistor carries ${i} A with ${i * r} V across it. Give its resistance in ohms as a number.`,
        r,
        'Rearrange V = IR.',
        `Divide voltage by current. R = ${i * r} ÷ ${i} = ${r} Ω.`,
      )
    },
  ],
  [
    'Waves|wave speed|wave equation',
    (n) => {
      const f = 3 + (n % 7),
        w = 2 + (n % 5)
      return calculation(
        'Track a wave',
        `A wave has frequency ${f} Hz and wavelength ${w} m. Give its speed in m/s as a number.`,
        f * w,
        'How many wavelengths pass in a second?',
        `Each cycle advances the wave by ${w} m. At ${f} cycles per second its speed is ${f} × ${w} = ${f * w} m/s.`,
      )
    },
  ],
]

const biology: Activity[] = [
  [
    'Respiration|aerobic respiration|cellular respiration',
    (n) =>
      [
        choice(
          'A leaf in daylight',
          'A leaf releases oxygen overall in bright light. Does it still use oxygen for aerobic respiration?',
          'Yes, both processes occur',
          ['No, respiration stops in light', 'Only in the root'],
          'Separate what the leaf produces from what it uses.',
          'Respiration releases energy in living cells day and night. Photosynthesis can produce more oxygen than those cells use.',
        ),
        choice(
          'In the dark',
          'A plant stays in darkness overnight. Which process continues to release energy in living cells?',
          'Respiration',
          ['Photosynthesis', 'Transpiration'],
          'Which process can use glucose without light?',
          'Cellular respiration releases energy from glucose. Photosynthesis requires light.',
        ),
        choice(
          'Where energy is released',
          'Which cell structure carries out most of the stages of aerobic respiration?',
          'Mitochondrion',
          ['Chloroplast', 'Cell wall'],
          'Consider a structure shared by animal and plant cells.',
          'Most stages of aerobic respiration take place in mitochondria. Glycolysis occurs in the cytoplasm.',
        ),
        choice(
          'Tracking carbon',
          'In aerobic respiration, which gas contains the carbon originally in glucose?',
          'Carbon dioxide',
          ['Oxygen', 'Nitrogen'],
          'Track the carbon atoms in the word equation.',
          'Glucose and oxygen yield carbon dioxide and water. The carbon moves into carbon dioxide.',
        ),
      ][n % 4],
  ],
  [
    'Osmosis|cell transport|transport in cells',
    (n) =>
      n % 2
        ? choice(
            'Predict a change in mass',
            'A potato strip gains mass in a sugar solution. Assume only water crosses the cell membranes. Where was water potential initially higher?',
            'In the solution',
            ['In the cells', 'Equal in both'],
            'Use the direction of net water movement.',
            'The gain means water entered the cells. By osmosis water moves down a water potential gradient through a partially permeable membrane.',
          )
        : choice(
            'Follow the water',
            'A red blood cell is placed in a solution of lower water potential. The solute cannot cross its membrane. What happens initially?',
            'It shrinks',
            ['It swells', 'Its volume stays constant'],
            'Compare the water potentials on each side.',
            'Water moves out through the partially permeable membrane towards lower water potential. Losing water reduces cell volume.',
          ),
  ],
  [
    'Photosynthesis|limiting factors of photosynthesis',
    (n) => {
      const factor = n % 2 ? 'light intensity' : 'carbon dioxide concentration'
      return choice(
        'Identify a limiting factor',
        `A pond plant releases more oxygen per minute when only ${factor} increases. What was limiting photosynthesis before the change?`,
        n % 2 ? 'Light' : 'Carbon dioxide',
        ['Oxygen', n % 2 ? 'Carbon dioxide' : 'Light'],
        'Look for the change that raised the rate.',
        `Oxygen production tracks photosynthesis here. Raising ${factor} alone raised the rate, so it was limiting under the starting conditions.`,
      )
    },
  ],
  [
    'Cells|cell biology|cell structure|organelles',
    (n) =>
      n % 2
        ? choice(
            'Locate protein synthesis',
            'Which structures join amino acids into chains during translation?',
            'Ribosomes',
            ['Lysosomes', 'Centrioles'],
            'Think about where mRNA is read.',
            'Ribosomes read the mRNA sequence and catalyse peptide bond formation between amino acids.',
          )
        : choice(
            'Identify an organelle',
            'A muscle cell needs a large supply of ATP from aerobic respiration. Which organelles are especially useful in large numbers?',
            'Mitochondria',
            ['Nuclei', 'Ribosomes'],
            'Think about the final stages of aerobic respiration.',
            'The inner mitochondrial membrane houses the electron transport chain and ATP synthase. These produce much of the ATP used in contraction.',
          ),
  ],
  [
    'Enzymes|enzyme activity',
    () =>
      choice(
        'Explain a loss of activity',
        'An enzyme stops working after intense heating and stays inactive when cooled. What best explains this?',
        'Its active site changed shape',
        ['Its substrate became more concentrated', 'Cooling permanently removed all collisions'],
        'Consider whether the substrate still fits.',
        'Heat can disrupt interactions maintaining the protein’s shape. A denatured active site may no longer bind the substrate effectively.',
      ),
  ],
]

const chemistry: Activity[] = [
  [
    'Moles|amount of substance|mole calculations|stoichiometry|quantitative chemistry',
    (n) => {
      const [formula, mass] = n % 2 ? (['CO₂', 44] as const) : (['H₂O', 18] as const)
      const mol = (2 + (n % 9)) / 2
      return calculation(
        'Count moles from mass',
        `How many moles are in ${mass * mol} g of ${formula}? Use a molar mass of ${mass} g/mol. Give a number.`,
        mol,
        'How many grams make one mole?',
        `Divide mass by molar mass. ${mass * mol} g ÷ ${mass} g/mol = ${mol} mol.`,
      )
    },
  ],
  [
    'Atomic structure|atoms|isotopes|neutrons',
    (n) => {
      const z = 5 + (n % 6),
        count = z + 1 + (n % 3)
      return calculation(
        'Count neutrons',
        `An atom has mass number ${z + count} and atomic number ${z}. How many neutrons does it have?`,
        count,
        'Mass number counts two types of particle.',
        `Atomic number counts the ${z} protons. Subtract these from the mass number to leave ${z + count} − ${z} = ${count} neutrons.`,
      )
    },
  ],
  [
    'Bonding|chemical bonding|ionic bonding',
    () =>
      choice(
        'Explain conduction',
        'Why does molten sodium chloride conduct electricity while the solid does not?',
        'Ions can move through the melt',
        ['Melting creates free protons', 'Solid sodium chloride has no ions'],
        'Charge must be able to move.',
        'The solid lattice holds ions in fixed positions. Melting lets those ions travel and carry charge.',
      ),
  ],
]

const economics: Activity[] = [
  [
    'Supply|supply shifts',
    (n) => {
      const right = n % 2 === 0
      return choice(
        'Trace a supply shift',
        `The supply of oranges shifts ${right ? 'right' : 'left'} while downward-sloping demand stays fixed. What happens at equilibrium?`,
        right ? 'Price falls and quantity rises' : 'Price rises and quantity falls',
        ['Both rise', 'Both fall'],
        'Trace the movement along the unchanged demand curve.',
        `At the old price there is excess ${right ? 'supply' : 'demand'}. Price ${right ? 'falls' : 'rises'} until buyers want ${right ? 'more' : 'fewer'} oranges and the market clears.`,
      )
    },
  ],
  [
    'Demand and supply|supply and demand|demand|market equilibrium|markets|microeconomics',
    (n) => {
      const up = n % 2 === 0
      return choice(
        'Trace a demand shift',
        `Demand for bike hire shifts ${up ? 'right' : 'left'}. Supply slopes upwards and stays fixed. What happens to equilibrium price and quantity?`,
        up ? 'Both rise' : 'Both fall',
        [up ? 'Both fall' : 'Both rise', 'Price rises and quantity falls'],
        'Follow the new intersection along the supply curve.',
        `At the old price there is excess ${up ? 'demand' : 'supply'}. Price ${up ? 'rises' : 'falls'} and suppliers offer ${up ? 'more' : 'less'}, moving the market to the new intersection.`,
      )
    },
  ],
  [
    'Elasticity|price elasticity of demand|ped|demand elasticity',
    (n) => {
      const rise = 2 + (n % 6),
        ratio = 1 + (n % 4)
      return calculation(
        'Measure demand sensitivity',
        `Price rises ${rise}% and quantity demanded falls ${rise * ratio}%. Find the absolute value of price elasticity of demand using these changes.`,
        ratio,
        'Put the quantity change in the numerator.',
        `Divide the percentage change in quantity by the percentage change in price. The magnitude is ${rise * ratio} ÷ ${rise} = ${ratio}.`,
      )
    },
  ],
  [
    'Inflation|macroeconomics|price indices',
    (n) => {
      const rate = 2 + (n % 8)
      return calculation(
        'Read a price index',
        `A price index rises from 200 to ${200 + 2 * rate} in one year. What is the annual inflation rate in percent? Give the number only.`,
        rate,
        'Use the earlier index as the base.',
        `The index rises by ${2 * rate} points. Divide by 200 and multiply by 100 to get ${rate}%.`,
      )
    },
  ],
]

const computing: Activity[] = [
  [
    'Binary|binary numbers|binary conversion|number systems|data representation|binary to denary',
    (n) => {
      const value = 17 + (n % 15),
        bits = value.toString(2)
      const terms = [16, 8, 4, 2, 1].filter((weight) => value & weight)
      return calculation(
        'Decode five bits',
        `Convert the unsigned binary number ${bits} to decimal.`,
        value,
        'The rightmost bit has weight 1. Double the weight as you move left.',
        `Add the weights of the set bits. ${terms.join(' + ')} = ${value}.`,
      )
    },
  ],
  [
    'Algorithms|searching|binary search|search algorithms',
    (n) => {
      const base = 2 + (n % 7),
        list = Array.from({ length: 7 }, (_, i) => base + 3 * i)
      return calculation(
        'Trace binary search',
        `Binary search looks for ${list[6]} in [${list.join(', ')}]. What value does it inspect second?`,
        list[5],
        'Start at the middle value and discard the half that cannot contain the target.',
        `First compare with ${list[3]}. The target is larger, so the remaining values are ${list.slice(4).join(', ')}. Their middle value is ${list[5]}.`,
      )
    },
  ],
  [
    'Programming|python|loops|iteration',
    (n) => {
      const end = 4 + (n % 7)
      return calculation(
        'Trace a Python loop',
        `In Python, how many times does the body of “for i in range(1, ${end}):” run if there is no early exit?`,
        end - 1,
        'Check whether the stop value is included.',
        `The loop uses the integers 1 through ${end - 1}. The stop value is excluded, giving ${end - 1} iterations.`,
      )
    },
  ],
]

const english: Activity[] = [
  [
    'Figurative language|language techniques|literary devices|poetry|language analysis|imagery|metaphor|simile',
    (n) =>
      n % 2
        ? choice(
            'Compare two images',
            '“The river was a silver ribbon.” Which change turns the metaphor into a simile?',
            'The river shone like a silver ribbon.',
            ['The river was a ribbon of light.', 'A silver ribbon was the river.'],
            'Look for an explicit comparison.',
            '“Like” signals resemblance. The other versions still identify the river directly with a ribbon.',
          )
        : choice(
            'Change the comparison',
            '“The road twisted like a snake.” Which revision turns the simile into a metaphor?',
            'The road was a snake across the hills.',
            ['The road curved like a snake.', 'The road was as winding as a snake.'],
            'Look at how the writer connects road and snake.',
            'Calling the road a snake directly creates a metaphor. “Like” and “as” introduce explicit comparisons in the other lines.',
          ),
  ],
  [
    'Grammar|subject verb agreement',
    () =>
      choice(
        'Find the subject',
        'Which verb completes “The box of pencils ___ on the shelf” in the present tense?',
        'sits',
        ['sit', 'sitting'],
        'Temporarily cover “of pencils”.',
        'The subject is the singular noun “box”. Its present tense verb needs the singular form “sits”.',
      ),
  ],
  [
    'Evidence|essay writing|textual evidence',
    () =>
      choice(
        'Support an inference',
        '“Lina checked the lock three times before bed.” Which detail gives the strongest support for a reading of anxiety?',
        '“three times”',
        ['“before bed”', '“Lina”'],
        'Look for a departure from routine.',
        'Repeated checking suggests doubt about safety. The time and the name give context but offer little evidence about her feelings.',
      ),
  ],
]

const courses: Course[] = [
  ['Maths|Math|Mathematics|Further Maths|Further Mathematics', maths],
  ['Physics', physics],
  ['Biology', biology],
  ['Chemistry', chemistry],
  ['Economics', economics],
  ['Computer Science|Computing|CS', computing],
  ['English|English Language|English Literature', english],
  [
    'History',
    [
      [
        'Sources|source analysis|evidence|historical sources|corroboration',
        (n) =>
          [
            choice(
              'Check a source',
              'A factory owner wrote “everyone welcomed the new hours” in a public notice. Which source best tests that claim independently?',
              'Workers’ private diaries from that week',
              ['A reprint of the notice', 'The owner’s draft of the notice'],
              'Whose views does the claim describe?',
              'The diaries give direct accounts from workers. Even one contrary account challenges “everyone”. A reprint or draft repeats the owner’s perspective.',
            ),
            choice(
              'Check attendance',
              'A newspaper claims 800 people entered a ticketed meeting. Which source best checks the number independently?',
              'The hall’s entry register',
              ['A translation of the article', 'A photograph of the outside of the hall'],
              'Look for a count made at the door.',
              'An entry register records admissions and was made for a different purpose. A single photo outside cannot show total attendance.',
            ),
            choice(
              'Trace a quotation',
              'Three reports quote the same eyewitness verbatim. How many independent eyewitness accounts do the quotations establish?',
              'One',
              ['Two', 'Three'],
              'Trace the quotation back to its origin.',
              'Each quotation depends on the same witness. Having three copies does not create new witnesses.',
            ),
            choice(
              'Check a promise',
              'A campaign leaflet promises a library by June. What is it strongest evidence for?',
              'What the campaign publicly promised',
              ['That the library opened on time', 'That everyone supported the plan'],
              'Think about when and why the leaflet was written.',
              'A promise is evidence of the campaign message. Opening records would help check delivery.',
            ),
            choice(
              'Check a wage claim',
              'A speech says every apprentice earned more after a reform. Which source best checks the claim?',
              'Pay records for each apprentice before and after the reform',
              ['A second edition of the speech', 'A portrait of the speaker'],
              'Look for evidence on both sides of the change.',
              'Individual records let us check exceptions as well as the average.',
            ),
            choice(
              'Date a recollection',
              'Which source was recorded closest to a march on 4 May?',
              'A participant’s diary entry dated 4 May that year',
              ['An interview ten years later', 'A memoir published the next year'],
              'Compare when the accounts were written.',
              'The diary was written that day. Timing is useful, but it does not guarantee accuracy.',
            ),
          ][n % 6],
      ],
    ],
  ],
  [
    'Geography',
    [
      [
        'Rivers|river processes|erosion|river erosion',
        () =>
          choice(
            'Explain rounded stones',
            'River pebbles become rounder as they collide with each other. Which process wears away their sharp edges?',
            'Attrition',
            ['Hydraulic action', 'Deposition'],
            'Focus on what is hitting what.',
            'Collisions between the pebbles chip off their edges. Hydraulic action involves the force of water, while deposition leaves material behind.',
          ),
      ],
    ],
  ],
  [
    'Business|Business studies',
    [
      [
        'Profit|finance|revenue and costs',
        (n) => {
          const sales = 500 + 30 * (n % 9),
            cost = 320 + 10 * (n % 4)
          return calculation(
            'Check a stall’s profit',
            `A stall takes £${sales} in sales and incurs £${cost} in total costs. Give its profit in pounds as a number.`,
            sales - cost,
            'Which amount must the stall cover first?',
            `Subtract costs from revenue. £${sales} − £${cost} = £${sales - cost}.`,
          )
        },
      ],
    ],
  ],
  [
    'Psychology',
    [
      [
        'Research methods|experiments|variables',
        () =>
          choice(
            'Identify a variable',
            'A researcher assigns groups different amounts of reading time and measures words recalled. Which variable is manipulated?',
            'Reading time',
            ['Words recalled', 'Participant age'],
            'Which quantity did the researcher set?',
            'Reading time is assigned by the researcher, making it the independent variable. Words recalled is the measured outcome.',
          ),
      ],
    ],
  ],
]

function normal(text: string) {
  return text
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}
function aliases(names: string) {
  return names.split('|').map(normal)
}

// The catalogue is also used to exercise every supported topic in the release checks.
export const practiceTopics = courses.flatMap(([course, activities]) =>
  activities.map(([topic]) => [course.split('|')[0], topic.split('|')[0]] as const),
)

export function makePractice(
  subject: Subject,
  topic: string,
  seed: number,
  transfer = false,
): Practice | null {
  const name = normal(subject.name)
  const courseName = name.replace(/^(?:(?:aqa|ocr|edexcel|igcse|gcse|a level|as level|ib|ap) )+/, '')
  const course = courses.find(([names]) => aliases(names).includes(courseName))
  if (!course) return null
  const n = Number.isSafeInteger(seed) ? Math.abs(seed) : 0
  const query = normal(topic)
  const generic =
    !topic.trim() ||
    [
      name,
      'general',
      'general practice',
      'mixed',
      'mixed practice',
      'revision',
      'practice',
      'review',
      ...aliases(course[0]),
    ].includes(query)
  const activities = course[1]
  const activity = generic
    ? activities[n % activities.length]
    : activities.find(([names]) => aliases(names).includes(query))
  if (!activity) return null
  const [names, build] = activity
  const canonical = names.split('|')[0]
  const create = transfer ? applications[canonical] : build
  if (!create) return null
  const index = generic ? Math.floor(n / activities.length) : n
  const item = (!transfer && extraChecks[canonical]?.[index % 3]?.()) || create(index)
  if (item.choices) {
    const offset = (n + Math.floor(n / 3)) % item.choices.length
    item.choices.push(...item.choices.splice(0, offset))
  }
  return {
    ...item,
    topic: generic ? names.split('|')[0] : topic.trim(),
    mode: item.visual ? 'visual' : 'practice',
  }
}
