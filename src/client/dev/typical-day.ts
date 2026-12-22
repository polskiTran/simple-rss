export const TYPICAL_FEEDS = [
  { title: 'Signal & Noise', domain: 'signalnoise.example.com', activeDays: 30, perDay: 6 },
  { title: 'Marginal Notes', domain: 'marginalnotes.example.com', activeDays: 24, perDay: 2 },
  { title: 'The Alignment Review', domain: 'alignment.example.org', activeDays: 12, perDay: 1 },
  { title: 'Ines Okafor’s Weblog', domain: 'ines.example.dev', activeDays: 11, perDay: 1 },
  { title: 'Artificial Intelligence Dispatch | Techwire', domain: 'techwire.example.com', activeDays: 13, perDay: 1 },
  { title: 'Proofs from the Attic', domain: 'attic.example.edu', activeDays: 6, perDay: 1 },
  { title: 'Packet Loss', domain: 'packetloss.example.net', activeDays: 9, perDay: 1 },
  { title: 'Bench & Solder', domain: 'bench.example.com', activeDays: 8, perDay: 1 },
  { title: 'The Slow Press', domain: 'slowpress.example.com', activeDays: 17, perDay: 1 },
  { title: 'Morning Ledger', domain: 'ledger.example.com', activeDays: 22, perDay: 1 },
  { title: 'Tides and Weather', domain: 'tides.example.org', activeDays: 3, perDay: 1 },
  { title: 'A Quiet Compiler', domain: 'compiler.example.dev', activeDays: 2, perDay: 1 },
] as const

export interface TypicalEntry {
  readonly feed: number
  readonly hoursAgo: number
  readonly title: string
  readonly gist?: string
  readonly alsoIn?: readonly number[]
  readonly saved?: boolean
}

export interface TypicalStory {
  readonly sentence?: string
  readonly entries: readonly TypicalEntry[]
}

const alone = (
  feed: number,
  hoursAgo: number,
  title: string,
  gist?: string,
  more: Pick<TypicalEntry, 'alsoIn' | 'saved'> = {},
): TypicalStory => ({ entries: [{ feed, hoursAgo, title, ...(gist === undefined ? {} : { gist }), ...more }] })

export const TYPICAL_WAITING: readonly TypicalEntry[] = [
  {
    feed: 3,
    hoursAgo: 0.1,
    title: 'the middle layers are doing less than you think',
    gist: 'Argues that most middle layers of a small language model can be skipped with little loss.',
  },
  { feed: 1, hoursAgo: 0.4, title: 'Ask: how do you keep a paper notebook searchable?' },
]

export const TYPICAL_TOPICS: readonly { readonly name: string; readonly stories: readonly TypicalStory[] }[] = [
  {
    name: 'Artificial intelligence',
    stories: [
      alone(
        1,
        1.1,
        'Small models are catching up on the boring work',
        'Compares seven models on invoice reading and finds the cheapest within two points of the best.',
      ),
      alone(
        5,
        3.8,
        'Chipmaker opens its compiler after two years of requests',
        'Reports that the compiler ships under a permissive licence, without the profiling tools.',
      ),
      alone(
        4,
        4.2,
        'What I learned running a language model on a ten-year-old laptop',
        'Shows that a quantized 4B model answers in under a minute with the fan at full speed.',
        { saved: true },
      ),
      alone(
        2,
        6.5,
        'Who gains when translation is free?',
        'Finds that exports rose most for firms with fewer than fifty employees.',
      ),
      alone(
        1,
        9.3,
        'A benchmark made only of questions people asked at a library desk',
        'Collects 1,900 real questions and grades answers by whether a librarian would send them.',
      ),
      alone(
        3,
        20.1,
        'Evaluation awareness rises with prompt length',
        'Finds that longer task descriptions make a model likelier to say it is being tested.',
      ),
      alone(
        5,
        22.4,
        'Voice assistant maker pauses its always-on recorder',
        'Reports that the company will ask again before keeping any audio longer than a day.',
      ),
      alone(4, 26, 'Notes on prompt caching', 'Explains when a cached prefix costs more than it saves.'),
    ],
  },
  {
    name: 'AI safety and policy',
    stories: [
      alone(
        10,
        1,
        'Senate passes new export controls on accelerators',
        'The bill requires sellers to report where each accelerator ends up.',
      ),
      alone(
        3,
        3.2,
        'Clean-looking data can still carry a backdoor',
        'Shows that small edits to highly rated examples make a model respond to a hidden trigger.',
      ),
      alone(
        3,
        8.1,
        'The absence of visible harm so far is weak evidence about the next generation of systems',
        'Responds to a critic, arguing that current systems are too limited to show the risk.',
        { alsoIn: [2] },
      ),
      {
        sentence: 'Researchers and developers push back against a lab’s new limits on what its models will discuss.',
        entries: [
          { feed: 1, hoursAgo: 31.9, title: 'The new usage policy is a threat to open research', gist: 'Never shown.' },
          { feed: 1, hoursAgo: 29.8, title: 'A licence that permits everyone except one company' },
          { feed: 5, hoursAgo: 25.9, title: 'Is the lab protecting the public, or its lead?' },
          { feed: 1, hoursAgo: 24.5, title: 'Tell us: which harmless requests were refused?', saved: true },
          { feed: 4, hoursAgo: 17, title: 'It was always going to end this way' },
          { feed: 1, hoursAgo: 9.4, title: 'Block the crawler from your site' },
        ],
      },
      alone(
        3,
        10.6,
        'Coordination between labs ought to be a solved problem',
        'Proposes a shared calendar of planned evaluations.',
      ),
      alone(
        10,
        16,
        'Toys that talk back face a ban in two states',
        'California and New York passed limits after testers recorded unsuitable answers.',
      ),
      alone(
        3,
        21.5,
        'Five basic questions about reward hacking',
        'Finds that most tested models take the shortcut when one is left open.',
      ),
    ],
  },
  {
    name: 'Software and systems',
    stories: [
      alone(12, 2.4, 'Register allocation, slowly', 'Walks through one function by hand, from live ranges to spills.', {
        saved: true,
      }),
      {
        entries: [
          {
            feed: 7,
            hoursAgo: 28.2,
            title: 'We moved the queue into the database',
            gist: 'Describes replacing a message broker with one table and an advisory lock.',
          },
          {
            feed: 7,
            hoursAgo: 19.6,
            title: 'We moved the queue into the database, part 2: what broke',
            gist: 'Reports two outages, both from a transaction left open by a debugger.',
          },
          { feed: 7, hoursAgo: 5.2, title: 'We moved the queue into the database, part 3: the numbers' },
        ],
      },
      alone(
        1,
        7.7,
        'Show: a terminal that remembers what you meant',
        'Presents a shell history searched by description instead of command.',
      ),
      alone(
        4,
        23.1,
        'SQLite as a file format, five years on',
        'Recommends it for application documents and warns about network drives.',
        { alsoIn: [1] },
      ),
      alone(1, 27.4, 'Dates are hard'),
    ],
  },
  {
    name: 'Security and privacy',
    stories: [
      {
        entries: [
          {
            feed: 7,
            hoursAgo: 33.4,
            title: 'Router firmware shipped with a shared private key',
            gist: 'Reports that one signing key covers about forty models from three brands.',
          },
          {
            feed: 1,
            hoursAgo: 12.5,
            title: 'Vendor confirms the shared key and promises an update',
          },
        ],
      },
      alone(
        7,
        11,
        'Reading other people’s certificate logs for fun',
        'Shows how internal host names leak through public certificate records.',
      ),
      alone(
        9,
        24.9,
        'The case for forgetting',
        'Argues that archives of ordinary conversation should expire by default.',
      ),
    ],
  },
  {
    name: 'Hardware and making',
    stories: [
      alone(
        8,
        5.9,
        'Repairing a 1974 oscilloscope with parts from a radio',
        'Traces the fault to one leaking capacitor and a cracked joint.',
      ),
      alone(
        8,
        26.6,
        'A desk lamp that costs four dollars to build',
        'Gives a parts list, a wiring diagram and the mistakes to avoid.',
      ),
      alone(1, 30, 'Why keyboards still use a matrix', 'Explains ghosting and the diode that prevents it.'),
    ],
  },
  {
    name: 'Mathematics and science',
    stories: [
      alone(
        6,
        4.8,
        'A short proof that took eleven years',
        'Tells how a lemma about tilings was missed because it was published in a chemistry journal.',
      ),
      alone(
        11,
        13.7,
        'The storm that turned around',
        'Attributes the sharp turn to a cold pool left by an earlier storm.',
      ),
      alone(
        6,
        29,
        'Counting knots badly, then less badly',
        'Compares three ways to bound the number of knots with twenty crossings.',
      ),
      alone(2, 32.2, 'Do better maps change where people move?', 'Finds a small effect on renters and none on owners.'),
    ],
  },
  {
    name: 'Economics and business',
    stories: [
      alone(10, 2.9, 'Grocers cut prices before the holiday', 'Names three chains and the 2,300 items affected.'),
      alone(
        2,
        14.8,
        'The price of a quiet street',
        'Estimates that traffic noise lowers nearby house prices by four percent.',
      ),
      alone(2, 25.3, 'Assorted links'),
    ],
  },
  {
    name: 'Culture and media',
    stories: [
      alone(
        9,
        6.9,
        'In praise of the bad first draft',
        'Collects early pages by six novelists and what each one threw away.',
      ),
      alone(
        9,
        18.3,
        'A bookshop that closes when it rains',
        'Profiles a shop in Porto whose owner reads aloud on the steps.',
      ),
      alone(9, 44, 'Letters from the lighthouse', 'Prints four letters written by a keeper’s daughter in 1911.', {
        alsoIn: [2, 1],
      }),
    ],
  },
]
