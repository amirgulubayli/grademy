import { type Item, calculation, choice } from './questions'

// A different situation must ask for the same underlying skill. A new seed
// alone is insufficient. Uncovered applications fall back to the host tutor.
export const applications: Record<string, (n: number) => Item> = {
  'Linear equations': (n) => {
    const fee = 3 + (n % 6),
      rate = 2 + (n % 4),
      distance = 5 + (n % 8)
    return calculation(
      'Read a fare',
      `A taxi charges £${fee} plus £${rate} per mile. A ride costs £${fee + rate * distance}. How many miles was it?`,
      distance,
      'Separate the fixed fare from the part that changes with distance.',
      `Removing £${fee} leaves £${rate * distance}. Divide by £${rate} per mile to get ${distance} miles.`,
    )
  },
  Area: (n) => {
    const length = 8 + (n % 7),
      width = 3 + (n % 4)
    return calculation(
      'Order the tiles',
      `A rectangular wall is ${length} tiles wide and ${width} tiles high. How many tiles cover it without gaps?`,
      length * width,
      'Sketch a row and the number of rows.',
      `Each of the ${width} rows takes ${length} tiles, so order ${width * length} tiles.`,
    )
  },
  Moments: (n) => {
    const force = 20 + 5 * (n % 7),
      distance = 2 + (n % 4)
    return calculation(
      'Balance a beam',
      `A ${force} N weight hangs ${distance} m to the left of a pivot. A weight acts 1 m to the right. What downward force in newtons would balance the beam? Ignore the beam’s weight.`,
      force * distance,
      'Compare the two turning effects about the pivot.',
      `The left moment is ${force * distance} N m. At 1 m on the right we need ${force * distance} N.`,
    )
  },
  Differentiation: (n) => {
    const t = 2 + (n % 7),
      k = 2 + (n % 3)
    return calculation(
      'Instantaneous speed',
      `A cart travels s = ${k}t² + 3t metres after t seconds, moving forward. What is its speed at ${t} s in metres per second?`,
      2 * k * t + 3,
      'Which rate of change gives the speed?',
      `The derivative is ${2 * k}t + 3. At ${t} s that gives ${2 * k * t + 3} m/s.`,
    )
  },
  Percentages: (n) => {
    const initial = 200 + 100 * (n % 6),
      rate = 5 + 5 * (n % 5)
    return calculation(
      'Compare samples',
      `A sample initially contains ${initial} cells. An hour later there are ${initial + (initial * rate) / 100}. What is the percentage increase? Give the number only.`,
      rate,
      'Use the first count as your baseline.',
      `The extra ${(initial * rate) / 100} cells divided by ${initial} gives a rise of ${rate}%.`,
    )
  },
  Respiration: (n) =>
    n % 2
      ? choice(
          'Trace oxygen in a pond',
          'Oxygen in a pond falls overnight even without fish. Which process in living aquatic plants can account for that fall?',
          'Aerobic respiration',
          ['Photosynthesis in darkness', 'Mineral uptake alone'],
          'Think about how the plant releases energy at night.',
          'Living cells consume oxygen in aerobic respiration. At night photosynthesis does not replenish it.',
        )
      : choice(
          'A seed experiment',
          'Germinating seeds warm an insulated flask in the dark. Which process could supply this heat?',
          'Respiration',
          ['Photosynthesis', 'Pollination'],
          'Look for a process that releases energy without light.',
          'The seeds release some of the energy from respiration as heat.',
        ),
  Sources: (n) =>
    n % 2
      ? choice(
          'Test a modern report',
          'Two websites repeat a press release on train punctuality. What additional source would best check it?',
          'Independent time-stamped arrival logs',
          ['A copy of the press release', 'Another quotation from the same release'],
          'Which record can be compared with a timetable?',
          'Arrival records can be independently compared to scheduled times.',
        )
      : choice(
          'Check a museum label',
          'A display calls a medal unique. Which finding is the strongest challenge?',
          'A second authenticated example from another collection',
          ['The label translated twice', 'A visitor repeating the label'],
          'What would disprove uniqueness?',
          'A genuine second example directly challenges the claim.',
        ),
  'Unit rates': (n) => {
    const taps = 2 + (n % 5),
      time = 4 + (n % 6),
      perMinute = 2 + (n % 7),
      needed = 7 + (n % 4)
    return calculation(
      'Fill a tank',
      `${taps} identical pumps together deliver ${taps * time * perMinute} litres in ${time} minutes. How many litres does one pump deliver in ${needed} minutes at that rate?`,
      perMinute * needed,
      'First find what one pump delivers in one minute.',
      `Divide by ${taps} pumps and ${time} minutes to get ${perMinute} litres per pump per minute. In ${needed} minutes one pump delivers ${perMinute * needed} litres.`,
    )
  },
  Quadratics: (n) => {
    const width = 3 + (n % 7),
      difference = 2 + (n % 4),
      area = width * (width + difference)
    return calculation(
      'Plan a garden',
      `A rectangular garden covers ${area} m². Its length is ${difference} m greater than its width. What is its width in metres?`,
      width,
      'Let the width be w. How would you write the length and the area?',
      `The area gives w(w + ${difference}) = ${area}. Rearranging gives (w − ${width})(w + ${width + difference}) = 0. A length is positive so the width is ${width} m.`,
    )
  },
  Forces: (n) => {
    const mass = 5 + (n % 8),
      acceleration = 2 + (n % 4),
      drag = 3 + (n % 5)
    return calculation(
      'Pull a sled',
      `A ${mass} kg sled accelerates at ${acceleration} m/s². A resistance of ${drag} N acts against the pull. What horizontal pull in newtons is needed?`,
      mass * acceleration + drag,
      'Which force gives the acceleration, the pull or the resultant?',
      `The resultant is ${mass} × ${acceleration} = ${mass * acceleration} N. The pull also has to balance ${drag} N, so it is ${mass * acceleration + drag} N.`,
    )
  },
  Electricity: (n) => {
    const a = 2 + (n % 5),
      b = 3 + (n % 4),
      i = 2 + (n % 3)
    return calculation(
      'Read a circuit',
      `Two resistors of ${a} Ω and ${b} Ω are in series across a ${(a + b) * i} V supply with negligible internal resistance. What current in amperes passes through the second resistor?`,
      i,
      'Find the resistance of the complete path.',
      `The series resistance is ${a + b} Ω. Current is the same throughout this path, so the second resistor carries ${(a + b) * i} ÷ ${a + b} = ${i} A.`,
    )
  },
  Waves: (n) => {
    const cycles = 8 + 2 * (n % 6),
      length = 2 + (n % 5)
    return calculation(
      'Read the buoy',
      `A buoy completes ${cycles} cycles in 4 seconds. Waves travel at ${(cycles * length) / 4} m/s. How many metres separate successive crests?`,
      length,
      'Find cycles per second before using the wave speed.',
      `The frequency is ${cycles / 4} Hz. Wavelength is speed divided by frequency, giving ${length} m.`,
    )
  },
  Osmosis: () =>
    choice(
      'Interpret an unchanged mass',
      'A piece of potato in a large sugar solution keeps the same mass. Assume only water can cross. Which explanation is consistent with equilibrium?',
      'Water crosses in both directions at equal rates',
      ['No water molecules move', 'Water moves only into the cells'],
      'Consider the difference between net movement and individual molecules.',
      'At equal water potentials, molecules continue crossing in both directions. The net transfer is zero.',
    ),
  Photosynthesis: () =>
    choice(
      'Interpret a greenhouse trial',
      'More light no longer increases the rate of photosynthesis. Adding carbon dioxide at that same light level raises the rate. Which change does this evidence support?',
      'Increase carbon dioxide at the current light level',
      ['Add more light alone', 'Remove carbon dioxide'],
      'Use the intervention that changed the measured rate.',
      'The measured rise after adding carbon dioxide shows that its availability limited the rate in these conditions.',
    ),
  Cells: () =>
    choice(
      'Track an exported protein',
      'A cell still joins amino acids into proteins but can no longer package them into vesicles for secretion. Which structure should be investigated first?',
      'Golgi apparatus',
      ['Ribosome', 'Cell wall'],
      'Follow the protein after translation.',
      'The Golgi apparatus modifies and packages material into vesicles. Protein synthesis itself still works.',
    ),
  Enzymes: () =>
    choice(
      'Read a rate graph',
      'With enzyme concentration fixed, the reaction rate levels off as substrate concentration rises. Which change should raise the maximum rate if substrate remains abundant?',
      'Add more active enzyme',
      ['Keep adding substrate alone', 'Remove half the enzyme'],
      'What happens to the active sites at the plateau?',
      'When nearly all active sites are occupied, extra substrate has little effect. More active enzyme provides more sites.',
    ),
  Moles: (n) => {
    const amount = 2 + (n % 8),
      unit = 18
    return calculation(
      'Check a reaction yield',
      `A reaction forms 2 moles of water for every mole of methane consumed. ${amount} moles of methane react completely. What mass of water forms in grams? Use 18 g/mol for water.`,
      2 * unit * amount,
      'Use the mole ratio before converting to mass.',
      `The amount of water is ${amount} × 2 = ${2 * amount} mol. Its mass is ${2 * amount} × 18 = ${2 * unit * amount} g.`,
    )
  },
  'Atomic structure': (n) => {
    const protons = 8 + (n % 7),
      neutrons = protons + 1
    return calculation(
      'Compare isotope labels',
      `An atom has ${protons} protons and ${neutrons} neutrons. A second isotope of the same element has two extra neutrons. What is its mass number?`,
      protons + neutrons + 2,
      'Which count is fixed for isotopes of the same element?',
      `The proton count stays ${protons}. The second isotope has ${neutrons + 2} neutrons, giving mass number ${protons + neutrons + 2}.`,
    )
  },
  Bonding: () =>
    choice(
      'Predict a crystal fracture',
      'Two layers of an ionic crystal slide so that positive ions now sit next to positive ions. Why can the crystal split?',
      'Like charges repel across the shifted layers',
      ['The shift makes all ions neutral', 'Free electrons evaporate from the layers'],
      'Think about the forces after the layers move.',
      'Shifting the layers puts like charges together. Their electrostatic repulsion can fracture the crystal.',
    ),
  Supply: () =>
    choice(
      'Explain a harvest shock',
      'A frost destroys part of the pear crop. Demand slopes downwards and stays fixed. What change in equilibrium would a reduction in supply predict?',
      'A higher price and fewer pears sold',
      ['A lower price and more pears sold', 'A lower price and fewer pears sold'],
      'Start with the number offered at the old price.',
      'Buyers want more than is available at the original price. The price rises and the quantity demanded falls along the demand curve.',
    ),
  'Demand and supply': () =>
    choice(
      'Forecast a festival weekend',
      'Visitors arrive for a festival and demand more hotel rooms at every price. Supply is fixed in position and slopes upwards. Which outcome follows in the new equilibrium?',
      'Higher prices and more rooms booked',
      ['Higher prices and fewer rooms booked', 'Lower prices and more rooms booked'],
      'Trace the change along the supply curve.',
      'Demand shifts right. Providers offer more rooms as the price rises, so both the price and the quantity rise.',
    ),
  Elasticity: (n) => {
    const ratio = 2 + (n % 4),
      rise = 2 + (n % 7)
    return calculation(
      'Predict demand',
      `A cinema estimates an absolute price elasticity of demand of ${ratio}. Using this estimate, a ${rise}% rise in price predicts what percentage fall in ticket sales? Give the size of the fall as a number.`,
      ratio * rise,
      'Rearrange the elasticity ratio to find the quantity change.',
      `The size of the predicted fall is ${ratio} × ${rise}% = ${ratio * rise}%.`,
    )
  },
  Inflation: (n) => {
    const cost = 100 * (2 + (n % 8)),
      rate = 2 + (n % 7)
    return calculation(
      'Price a basket',
      `A fixed basket cost £${cost} last year. Its price index increased by ${rate}%. What is the new cost in pounds?`,
      cost + (cost * rate) / 100,
      'Find the change as a share of the original cost.',
      `The increase is £${(cost * rate) / 100}. Add it to £${cost} to get £${cost + (cost * rate) / 100}.`,
    )
  },
  Binary: (n) => {
    const value = 24 + (n % 8)
    return calculation(
      'Read a control panel',
      `Five switches have values 16, 8, 4, 2 and 1 from left to right. The panel shows ${value.toString(2)}, where 1 means on. The leftmost switch turns off. What total remains?`,
      value - 16,
      'Which contribution disappears when the first switch turns off?',
      `The original switches total ${value}. Removing the 16 leaves ${value - 16}.`,
    )
  },
  Algorithms: (n) => {
    const centre = 15 + (n % 9),
      size = 7
    return calculation(
      'Find a book',
      `The ${size} books on a shelf are numbered consecutively from ${centre - 3} through ${centre + 3}. Binary search checks the centre first. Which book number does it check second when searching for ${centre - 3}?`,
      centre - 2,
      'After the first comparison, keep only the half containing the target.',
      `It checks ${centre}, then searches the three smaller numbers. Their middle is ${centre - 2}.`,
    )
  },
  Programming: (n) => {
    const end = 8 + (n % 7)
    return calculation(
      'Count printed labels',
      `A Python label printer prints one label for each value of i in range(2, ${end}, 2). How many labels are printed?`,
      Math.floor((end - 1) / 2),
      'List the positive even numbers strictly below the stop value.',
      `The loop prints for ${Array.from({ length: Math.floor((end - 1) / 2) }, (_, i) => 2 * (i + 1)).join(', ')}. The stop value ${end} is excluded.`,
    )
  },
  'Figurative language': () =>
    choice(
      'Interpret a metaphor',
      '“On stage, her voice was a lighthouse in the storm.” Which idea does the lighthouse image most directly suggest?',
      'Her voice guided people through confusion',
      ['She sang at the seaside', 'The stage lights stopped working'],
      'What does a lighthouse do in bad weather?',
      'A lighthouse guides people in uncertain conditions. The comparison transfers that role to her voice.',
    ),
  Grammar: () =>
    choice(
      'Edit a caption',
      'A caption reads “The photographs of the bridge shows the cracks.” Which edit fixes subject–verb agreement?',
      'Change shows to show',
      ['Change bridge to bridges', 'Change cracks to crack'],
      'Which noun names what does the showing?',
      'Photographs is the plural subject. The words “of the bridge” describe it. The plural subject takes “show”.',
    ),
  Evidence: () =>
    choice(
      'Challenge an interpretation',
      '“Ava said the news meant nothing. She read the letter again, slowly, then tucked it inside her coat.” Which detail most challenges the claim that Ava is indifferent?',
      'She read the letter again and kept it close',
      ['The news came in a letter', 'She was wearing a coat'],
      'Compare Ava’s words with what she does.',
      'Rereading and keeping the letter suggest she cares about it. The contrast gives grounds to question her statement.',
    ),
  Rivers: () =>
    choice(
      'Explain a field sketch',
      'A river slows as it enters a lake. A fan of coarse sediment builds at its mouth. Which process most directly builds the fan?',
      'Deposition',
      ['Attrition', 'Hydraulic action'],
      'What happens when the water can no longer carry the particles?',
      'The flow loses transport capacity as it slows. Sediment settles, accumulating at the river mouth.',
    ),
  Profit: (n) => {
    const fixed = 30 + 10 * (n % 7),
      price = 8 + (n % 5),
      variable = 2 + (n % 4),
      count = 20 + (n % 6)
    return calculation(
      'Decide whether a fair pays',
      `A stall costs £${fixed} to rent. Each item costs £${variable} to make and sells for £${price}. The owner makes and sells ${count} items. With no other costs, what is the profit in pounds?`,
      count * (price - variable) - fixed,
      'What does one item contribute before paying rent?',
      `${count} sales contribute £${count * (price - variable)} after production costs. Subtract £${fixed} rent to get £${count * (price - variable) - fixed} profit.`,
    )
  },
  'Research methods': () =>
    choice(
      'Find a confound',
      'A class compares silent reading in the morning with reading to music in the afternoon. The afternoon group recalls fewer words. Which design change helps isolate the effect of music?',
      'Randomly assign the two sound conditions at the same time of day',
      ['Double both group sizes but keep the schedule', 'Use a longer word list only in the afternoon'],
      'What changes together with the music?',
      'Time of day changes alongside sound. Holding time constant and assigning conditions randomly helps separate the effects.',
    ),
}
