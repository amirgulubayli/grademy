import { choice, type Item } from './questions'

// Leave seeds 0 and 1 unchanged where a topic already has two examples.
// These extra questions allow a hinted try, a fresh attempt and later recall.
type ExtraChecks = Partial<Record<number, () => Item>>
export const extraChecks: Record<string, ExtraChecks> = {
  Enzymes: {
    1: () =>
      choice(
        'Match a substrate',
        'Why can a particular enzyme bind some substrates much more readily than others?',
        'Its active site has a complementary shape and chemical properties',
        ['It makes all substrates identical', 'It changes the temperature of each substrate'],
        'Consider where the substrate meets the enzyme.',
        'Interactions and shape at the active site determine which substrate can bind effectively.',
      ),
    2: () =>
      choice(
        'Follow the catalyst',
        'After a typical enzyme releases its products, what can the enzyme do next under suitable conditions?',
        'Bind another substrate molecule',
        ['Turn permanently into product', 'Stop all further reactions'],
        'Think about the role of a catalyst.',
        'An enzyme is regenerated during its catalytic cycle. It can catalyse further reactions.',
      ),
  },
  Osmosis: {
    2: () =>
      choice(
        'Follow the water',
        'A partially permeable membrane separates pure water from a sugar solution. Pressure is initially equal. Sugar cannot cross. Which way does water move overall at first?',
        'From pure water into the sugar solution',
        ['From the solution into pure water', 'There is no net movement'],
        'Compare the water potentials on the two sides.',
        'The pure water has higher water potential at the same pressure. Net water movement is towards lower water potential.',
      ),
  },
  Photosynthesis: {
    2: () =>
      choice(
        'Trace carbon in a leaf',
        'Which input supplies the carbon atoms in glucose made by a leaf during photosynthesis?',
        'Carbon dioxide',
        ['Water', 'Oxygen gas'],
        'Which of the input molecules contains carbon?',
        'The plant fixes carbon from carbon dioxide into organic molecules that can form glucose.',
      ),
  },
  Cells: {
    2: () =>
      choice(
        'Locate a structure',
        'In a typical animal cell, where is most of the genetic material stored?',
        'Nucleus',
        ['Cell membrane', 'Ribosome'],
        'Think of the organelle containing chromosomes.',
        'In typical animal cells, most DNA is in chromosomes inside the nucleus. Mitochondria also contain a small amount.',
      ),
  },
  Bonding: {
    1: () =>
      choice(
        'Find the charge',
        'An initially neutral atom loses one electron. What is the charge on the resulting ion in elementary charge units?',
        '+1',
        ['−1', '0'],
        'Which type of charge has been removed?',
        'Losing one negative charge leaves one more proton than electrons, giving a net charge of +1.',
      ),
    2: () =>
      choice(
        'Explain a lattice',
        'What holds neighbouring positive and negative ions together in a solid ionic lattice?',
        'Electrostatic attraction',
        ['Attraction between two positive charges', 'Shared pairs between each neighbouring pair of ions'],
        'Use the signs of the charges.',
        'Opposite charges attract. These attractions act in all directions throughout the ionic lattice.',
      ),
  },
  Supply: {
    2: () =>
      choice(
        'Check production costs',
        'At each possible selling price, a producer offers fewer units after a rise in costs. How is this shown on a supply diagram?',
        'The supply curve shifts left',
        ['A movement up the same supply curve', 'Demand shifts right'],
        'Compare the quantities offered at one unchanged price.',
        'Less is offered at each price. That shifts supply to the left. A movement along supply would be triggered by the selling price changing.',
      ),
  },
  'Demand and supply': {
    2: () =>
      choice(
        'Read a shortage',
        'At the current price, buyers want 70 tickets while sellers offer 45. What describes this market at that price?',
        'Excess demand of 25 tickets',
        ['Excess supply of 25 tickets', 'Equilibrium at 45 tickets'],
        'Which quantity is larger?',
        'The quantity demanded exceeds the quantity supplied by 70 − 45 = 25 tickets.',
      ),
  },
  'Figurative language': {
    2: () =>
      choice(
        'Identify the comparison',
        'Which description uses an explicit simile?',
        'The windows glittered like stars.',
        ['The windows were stars.', 'The windows glittered.'],
        'Look for two things linked by a comparison word.',
        '“Like” makes the comparison explicit. Calling the windows stars directly would be a metaphor.',
      ),
  },
  Grammar: {
    1: () =>
      choice(
        'Match the verb',
        'Which verb completes “The keys to the gate ___ missing” in the present tense?',
        'are',
        ['is', 'was'],
        'Cover the phrase “to the gate”.',
        'The plural subject “keys” requires “are”.',
      ),
    2: () =>
      choice(
        'Ignore a distraction',
        'Which verb agrees with the subject in “Each of the players ___ a locker”?',
        'has',
        ['have', 'having'],
        'Which word tells you to consider the players one at a time?',
        'The subject “each” is singular even though the group contains several players.',
      ),
  },
  Evidence: {
    1: () =>
      choice(
        'Choose a precise detail',
        '“Tariq returned the borrowed book with every torn page carefully repaired.” Which words most directly suggest that he took care over the task?',
        '“carefully repaired”',
        ['“returned”', '“borrowed book”'],
        'Which words describe how the action was done?',
        'The adverb “carefully” describes the attention he gave to the repairs.',
      ),
    2: () =>
      choice(
        'Test a claim',
        '“The hall fell silent. Jo glanced at the door and edged towards it.” Which detail best supports the idea that Jo may want to leave?',
        '“edged towards it”',
        ['“The hall”', '“fell silent”'],
        'Look for an action by Jo rather than a description of the room.',
        'Moving towards the door supports that inference. It does not prove why Jo moved.',
      ),
  },
  Rivers: {
    1: () =>
      choice(
        'Name an erosion process',
        'Sand carried by a river scrapes away the river bed. What is this process called?',
        'Abrasion',
        ['Deposition', 'Attrition'],
        'Distinguish scraping the bed from stones colliding with each other.',
        'Abrasion happens when a river uses sediment to wear down its bed or banks.',
      ),
    2: () =>
      choice(
        'Explain bank erosion',
        'The force of flowing water dislodges material from a river bank without sediment scraping it. Which process is described?',
        'Hydraulic action',
        ['Deposition', 'Attrition'],
        'Focus on the force of water itself.',
        'Hydraulic action is erosion by the force of water. Attrition describes particles wearing each other down.',
      ),
  },
  'Research methods': {
    1: () =>
      choice(
        'Choose an outcome measure',
        'A study changes the font size of a passage and records reading time. Which is the dependent variable?',
        'Reading time',
        ['Font size', 'The passage title'],
        'What was measured as an outcome?',
        'Font size is varied. Reading time is the measured outcome, making it the dependent variable.',
      ),
    2: () =>
      choice(
        'Keep a comparison fair',
        'Groups solve the same puzzle under different lighting. The study compares their completion times. Which is a controlled variable as described?',
        'The puzzle used',
        ['Lighting level', 'Completion time'],
        'Find what stays the same across groups.',
        'The puzzle is the same for all groups. Lighting is varied and completion time is measured.',
      ),
  },
}
