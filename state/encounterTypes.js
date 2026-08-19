// Encounter type table for EncounterModule's random roll -- see
// Specification/encounters.md. Plain data, same pattern as regions.js: add
// or edit an entry, no code changes needed.
//
// Every entry has `id`, `label`, and `activation`:
// - 'combat' activates straight into the battle tracker, same as every
//   encounter did before this table existed. The one 'combat' entry here
//   (monster-ambush) doesn't carry its own content -- EncounterModule still
//   rolls the actual creature off the current region's wildlife table, the
//   same lookup it always has.
// - 'card' activates into a GM-only keyword card: one word/phrase is picked
//   at random from each list in `pools` and joined together, e.g. "a lone
//   traveler, carrying odd cargo" for wandering-npc. This is deliberately
//   not scripted prose -- just enough for the GM to improvise from. A
//   treasure-flavored card (hidden-treasure-cache) works exactly the same
//   way; it's still just a keyword prompt, the GM opens the existing
//   Treasure panel by hand if they want to actually run it.
const ENCOUNTER_TYPES = [
  {
    id: 'monster-ambush',
    label: 'Monster ambush',
    activation: 'combat'
  },
  {
    id: 'wandering-npc',
    label: 'Wandering NPC',
    activation: 'card',
    pools: {
      subject: [
        'a lone traveler',
        'a traveling merchant',
        'a wandering minstrel',
        'a retired soldier',
        'a local farmer',
        'a fortune teller',
        'a messenger',
        'a hunter'
      ],
      detail: [
        'friendly and talkative',
        'nervous and evasive',
        'injured, needs aid',
        'lost, asking for directions',
        'carrying odd cargo',
        'clearly hiding something'
      ]
    }
  },
  {
    id: 'hidden-treasure-cache',
    label: 'Hidden treasure cache',
    activation: 'card',
    pools: {
      container: [
        'a battered wagon',
        'a half-buried chest',
        'a hidden strongbox',
        'a torn saddlebag',
        'a sunken crate',
        'a false-bottomed cart'
      ],
      condition: [
        'locked tight',
        'already broken open',
        'booby-trapped',
        'soaked and rotting',
        'oddly well-preserved',
        'marked with a strange sigil'
      ]
    }
  },
  {
    id: 'cave-entrance',
    label: 'Cave or tunnel entrance',
    activation: 'card',
    pools: {
      feature: [
        'a narrow crack in the rock',
        'a wide dark maw',
        'a collapsed mine entrance',
        'a moss-covered tunnel',
        'a hole freshly dug',
        'stone stairs leading down'
      ],
      sign: [
        'cold air drifting out',
        'fresh tracks nearby',
        'faint scratching sounds',
        'an old warning sign',
        'strange carvings at the edge',
        'a smell of decay'
      ]
    }
  },
  {
    id: 'abandoned-building',
    label: 'Abandoned building or ruin',
    activation: 'card',
    pools: {
      structure: [
        'a collapsed watchtower',
        'an overgrown farmhouse',
        'a burned-out chapel',
        'a half-sunken cottage',
        'a crumbling keep wall',
        'an old roadside inn'
      ],
      detail: [
        'looted long ago',
        'oddly untouched',
        'recently disturbed',
        'home to something now',
        'marked with graffiti runes',
        'still smoldering'
      ]
    }
  },
  {
    id: 'environmental-hazard',
    label: 'Environmental hazard',
    activation: 'card',
    pools: {
      hazard: [
        'a sudden rockslide',
        'a flash flood',
        'a collapsing bridge',
        'a patch of quicksand',
        'a wildfire spreading fast',
        'thin ice cracking underfoot'
      ],
      urgency: [
        'blocking the only path',
        'right underfoot',
        'approaching fast',
        'already trapping someone',
        "triggered by the party's own noise",
        'worse than it first looks'
      ]
    }
  },
  {
    id: 'rival-adventuring-party',
    label: 'Rival adventuring party',
    activation: 'card',
    pools: {
      composition: [
        'a well-armed trio',
        'a rag-tag band',
        'a single famous name',
        "a rival guild's crew",
        'mercenaries for hire',
        'a suspiciously familiar face'
      ],
      stance: [
        'friendly, willing to share info',
        'competing for the same goal',
        'openly hostile',
        'trying to recruit the party',
        'fleeing from something',
        'asking for help'
      ]
    }
  },
  {
    id: 'traveling-merchant',
    label: 'Traveling merchant',
    activation: 'card',
    pools: {
      goods: [
        'rare maps and charts',
        'exotic spices',
        'questionable potions',
        'secondhand weapons',
        'stolen-looking jewelry',
        'strange trinkets'
      ],
      manner: [
        'eager to haggle',
        'oddly overpriced',
        'offering a suspicious deal',
        'out of most stock',
        'being watched by someone else',
        'desperate for a quick sale'
      ]
    }
  },
  {
    id: 'strange-shrine',
    label: 'Strange shrine or anomaly',
    activation: 'card',
    pools: {
      feature: [
        'a glowing standing stone',
        'a shrine to an unknown god',
        'a patch of warped, colorful grass',
        'a floating light in the air',
        'a still, silent pool',
        'a tree growing in a perfect spiral'
      ],
      effect: [
        'hums faintly',
        'reacts to being touched',
        'grants a fleeting vision',
        'feels watched',
        'draws small animals to it',
        'seems to be spreading'
      ]
    }
  },
  {
    id: 'injured-creature',
    label: 'Injured or trapped creature',
    activation: 'card',
    pools: {
      subject: [
        'a wounded wolf',
        'a trapped traveler',
        'an injured horse',
        'a stranded child',
        'a captured spy',
        'an exhausted courier'
      ],
      need: [
        'needs bandaging now',
        'stuck under debris',
        'pleading for rescue',
        'too weak to move',
        'being hunted by something',
        'carrying urgent news'
      ]
    }
  },
  {
    id: 'beast-lair',
    label: 'Beast lair or nest',
    activation: 'card',
    pools: {
      sign: [
        'a large den entrance',
        'bones scattered nearby',
        'claw marks on nearby trees',
        'feathers and fur caught in branches',
        'a fresh trail leading in',
        'the smell of a predator'
      ],
      scale: [
        'clearly abandoned',
        'recently active',
        'guarding something',
        'far bigger than expected',
        'close to the road',
        'hidden just off the path'
      ]
    }
  },
  {
    id: 'bandit-toll-ambush',
    label: 'Bandit toll or ambush',
    activation: 'card',
    pools: {
      setup: [
        'a rope stretched across the road',
        'a fallen tree blocking the path',
        'a group waiting behind rocks',
        'a "toll" sign nailed to a post',
        'an overturned cart as bait',
        'a lone figure waving them down'
      ],
      numbers: [
        'just one visible, more hidden',
        'a small desperate group',
        'a well-organized crew',
        'clearly outmatched by the party',
        'armed but nervous',
        'backed by someone unseen'
      ]
    }
  },
  {
    id: 'local-festival',
    label: 'Local festival or gathering',
    activation: 'card',
    pools: {
      event: [
        'a harvest festival',
        'a wedding celebration',
        'a traveling fair',
        'a religious rite',
        'a market day',
        'an impromptu street performance'
      ],
      detail: [
        'music and food everywhere',
        'strangers eager to talk',
        'a contest the party could join',
        'rumors flying freely',
        'tension simmering under the fun',
        'a pickpocket working the crowd'
      ]
    }
  },
  {
    id: 'weather-crisis',
    label: 'Sudden weather crisis',
    activation: 'card',
    pools: {
      event: [
        'a sudden hailstorm',
        'a violent gale',
        'a flash freeze',
        'a blinding fog rolling in',
        'a lightning strike nearby',
        'a sudden downpour'
      ],
      consequence: [
        'forces a detour',
        'damages gear',
        'spooks any mounts',
        'cuts visibility to nothing',
        'strands the party somewhere',
        'reveals something hidden'
      ]
    }
  },
  {
    id: 'strange-tracks',
    label: 'Strange tracks or signs',
    activation: 'card',
    pools: {
      sign: [
        'massive footprints',
        'claw marks dragging something heavy',
        'a trail of blood',
        'scorched earth in a line',
        'abandoned gear scattered about',
        'a message scratched into a rock'
      ],
      age: [
        'fresh, still warm',
        'a few hours old',
        'days old and fading',
        'old but well-preserved',
        'circling back on itself',
        'leading somewhere unexpected'
      ]
    }
  },
  {
    id: 'haunted-site',
    label: 'Haunted or cursed site',
    activation: 'card',
    pools: {
      feature: [
        'a graveyard with no names',
        'a house no one will enter',
        'a battlefield long forgotten',
        'a well that whispers',
        'a tree hung with old charms',
        'a road that always feels colder'
      ],
      phenomenon: [
        'cold spots that move',
        'faint voices at night',
        'animals that avoid the area',
        "shadows that don't match their source",
        'objects that go missing',
        'a feeling of being watched'
      ]
    }
  },
  {
    id: 'escaped-fugitive',
    label: 'Escaped prisoner or fugitive',
    activation: 'card',
    pools: {
      subject: [
        'a shackled escapee',
        'a masked fugitive',
        'a deserting soldier',
        'a runaway noble',
        'a fleeing witness',
        'a wrongly-accused traveler'
      ],
      pursuit: [
        'bounty hunters not far behind',
        'a search party asking questions',
        'a reward posted nearby',
        "no one seems to be looking yet",
        'desperate and armed',
        'willing to pay for help'
      ]
    }
  },
  {
    id: 'rival-faction-patrol',
    label: 'Rival faction patrol',
    activation: 'card',
    pools: {
      faction: [
        'a border patrol',
        "a rival guild's enforcers",
        "a religious order's escort",
        "a noble house's guards",
        'a mercenary company',
        'an unfamiliar military unit'
      ],
      posture: [
        'checking papers and asking questions',
        'clearly on edge',
        'escorting something valuable',
        'looking for someone specific',
        'open to bribery',
        'spoiling for a confrontation'
      ]
    }
  },
  {
    id: 'broken-caravan',
    label: 'Broken-down caravan',
    activation: 'card',
    pools: {
      problem: [
        'a snapped wagon wheel',
        'a lamed draft animal',
        'a stuck axle in the mud',
        'a damaged wagon frame',
        'spilled cargo everywhere',
        "a driver who's given up"
      ],
      opportunity: [
        'grateful for any help',
        'offering coin for repairs',
        'hiding something in the cargo',
        'being watched by unfriendly eyes',
        'short on time before dark',
        'willing to trade for passage'
      ]
    }
  },
  {
    id: 'riddle-guarded-passage',
    label: 'Riddle-guarded passage',
    activation: 'card',
    pools: {
      guardian: [
        'an ancient stone face',
        'a talking door',
        'a spectral gatekeeper',
        'an inscribed archway',
        'a living statue',
        'a locked mechanism with a rhyme'
      ],
      stakes: [
        'the only way forward',
        'a shortcut worth the risk',
        'guards something valuable behind it',
        'resets if answered wrong',
        'grows hostile after failed guesses',
        'offers a hint for the curious'
      ]
    }
  },
  {
    id: 'migrating-herd',
    label: 'Migrating animal herd',
    activation: 'card',
    pools: {
      animal: [
        'a herd of deer',
        'a flock of huge birds',
        'a stampede of wild horses',
        'a swarm of insects',
        'a line of migrating elk',
        'a pod of river creatures'
      ],
      effect: [
        'blocking the road entirely',
        'startled and dangerous',
        'indifferent to the party',
        'being hunted by predators',
        "trampling everything in their path",
        'oddly calm and curious'
      ]
    }
  },
  {
    id: 'abandoned-campsite',
    label: 'Abandoned campsite with clues',
    activation: 'card',
    pools: {
      scene: [
        'a cold, dead fire',
        'a packed-up but hasty camp',
        'tents still standing, no one home',
        'signs of a struggle',
        'a hidden cache nearby',
        'belongings scattered as if fled'
      ],
      clue: [
        'a torn letter',
        'a symbol burned into wood',
        'footprints leading away',
        'a half-eaten meal',
        'a dropped weapon',
        'a name carved into a tree'
      ]
    }
  },
  {
    id: 'local-hermit',
    label: 'Local hermit or sage',
    activation: 'card',
    pools: {
      subject: [
        'a reclusive hermit',
        'an eccentric scholar',
        'a retired wizard',
        'a wandering oracle',
        'an old hunter who knows the land',
        'a keeper of local legends'
      ],
      offer: [
        'trades knowledge for supplies',
        'tells a story with a hidden clue',
        'warns of danger ahead',
        'asks a favor in return',
        'is wary of strangers at first',
        "knows more than they let on"
      ]
    }
  },
  {
    id: 'resource-node',
    label: 'Harvestable resource node',
    activation: 'card',
    pools: {
      resource: [
        'a vein of rare ore',
        'a patch of medicinal herbs',
        'a stand of unusually fine timber',
        'a nest of valuable feathers',
        'a cluster of glowing fungus',
        'a spring of clean water'
      ],
      cost: [
        'takes real time to gather',
        'is guarded by something',
        'is on contested land',
        'requires the right tool',
        'is running out fast',
        'draws unwanted attention'
      ]
    }
  },
  {
    id: 'ghost-town',
    label: 'Ghost town',
    activation: 'card',
    pools: {
      detail: [
        'doors left wide open',
        'shops still stocked, no owners',
        'a well gone dry',
        'a bell that still rings itself',
        'a single lit window',
        'a town square gone quiet'
      ],
      undertone: [
        'recently emptied',
        'abandoned for years',
        'not as empty as it looks',
        'remembered fondly by locals',
        'avoided by nearby settlements',
        'the subject of local rumor'
      ]
    }
  },
  {
    id: 'toll-keeper',
    label: 'Bridge or toll keeper',
    activation: 'card',
    pools: {
      keeper: [
        'a stern official',
        'a bored young guard',
        'an ancient tollkeeper',
        'a talking creature',
        'a rival group demanding payment',
        'an automaton that only takes riddles'
      ],
      terms: [
        'a fair price, if annoying',
        'an absurd demand',
        'a task instead of coin',
        'a bribe that might work',
        'no negotiation at all',
        'a discount for the right answer'
      ]
    }
  },
  {
    id: 'lost-traveler',
    label: 'Lost child or separated traveler',
    activation: 'card',
    pools: {
      subject: [
        'a crying lost child',
        'a separated pilgrim',
        'a disoriented elder',
        'a panicked young apprentice',
        'a traveler thrown from their mount',
        "a merchant's missing assistant"
      ],
      situation: [
        'wandered far from camp',
        'hiding from something',
        'injured and scared',
        'being searched for by others',
        'unsure how they got here',
        'close to real danger'
      ]
    }
  },
  {
    id: 'cursed-object',
    label: 'Cursed object discovery',
    activation: 'card',
    pools: {
      object: [
        'an ornate ring',
        'a tarnished mirror',
        'a locked music box',
        'an old family blade',
        'a strange amulet',
        'a bound journal'
      ],
      hint: [
        'feels colder than it should',
        'whispers when held',
        'draws small animals away',
        'seems to watch the holder',
        'was clearly hidden on purpose',
        'carries a warning etched nearby'
      ]
    }
  },
  {
    id: 'rift-anomaly',
    label: 'Rift or portal anomaly',
    activation: 'card',
    pools: {
      feature: [
        'a shimmering tear in the air',
        'a ring of stones that hums',
        'a doorway standing alone',
        'a patch of wrong-colored sky',
        'a whirlpool of light',
        'a silence that swallows sound'
      ],
      behavior: [
        'flickers unpredictably',
        'pulls at loose objects',
        'shows glimpses of somewhere else',
        'is slowly growing',
        'reacts to magic nearby',
        'seems stable, for now'
      ]
    }
  },
  {
    id: 'duel-challenge',
    label: 'Duel challenge',
    activation: 'card',
    pools: {
      challenger: [
        'a proud local champion',
        'a masked stranger',
        'a rival adventurer',
        'an honor-bound noble',
        'a creature that can speak',
        'a drunk looking for trouble'
      ],
      terms: [
        'first blood only',
        'to the death, they insist',
        'for a prize of note',
        'over a real grievance',
        'with an audience gathering',
        'with unclear rules'
      ]
    }
  }
];

module.exports = { ENCOUNTER_TYPES };
