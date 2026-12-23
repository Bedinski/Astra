// What things really look like, by eye and in a small telescope (70 to 100 mm across). Written for Astra.
// eye / scope: [how faint a star must be visible there for this to be worth trying, what you will see]
export const SIGHTS = {
  pleiades: { eye: [3.5, 'A tiny misty dipper. Most people count six stars.'], scope: [2.6, 'Dozens of icy blue stars. Use your lowest power.'] },
  hyades: { eye: [3.9, 'A sideways V of stars around orange Aldebaran.'] },
  orion: { eye: [4.2, 'The fuzzy “star” in the sword below Orion’s belt.'], scope: [2.9, 'A glowing grey-green cloud around four tight stars. The best nebula there is.'] },
  beehive: { eye: [4.9, 'A soft patch of light between Gemini and Leo.'], scope: [3, 'A loose swarm of stars that fills the view at low power.'] },
  andromeda: { eye: [5, 'A long faint smudge. Its light is 2.5 million years old.'], scope: [3.9, 'A bright oval core in a wide glow. Darker skies show more of it.'] },
  double: { eye: [5, 'A misty knot between Perseus and Cassiopeia.'], scope: [3.1, 'Two glittering clusters side by side in one low-power view.'] },
  hercules: { eye: [6, 'A faint fuzzy star, only under dark skies.'], scope: [3.9, 'A round glowing ball that turns grainy at 100x.'] },
  omegacen: { eye: [4.7, 'A slightly blurred star. It is ten million suns.'], scope: [3.4, 'A huge ball of faint sparkle, the finest globular cluster.'] },
  tuc47: { eye: [4.9, 'A fuzzy star beside the Small Magellanic Cloud.'], scope: [3.4, 'A blazing core in a round haze of stars.'] },
  m22: { eye: [5.7, 'A faint blur above the Teapot’s lid.'], scope: [4, 'A big, loose ball of stars. Grainy at 80x.'] },
  m4: { scope: [4.3, 'A pale round glow right beside Antares.'] },
  m3: { scope: [4.2, 'A small bright snowball, sparkling at the edges at 100x.'] },
  m5: { scope: [4.2, 'A tight, bright ball with a glowing heart.'] },
  m15: { scope: [4.2, 'A tiny ball with a very bright middle.'] },
  lagoon: { eye: [5.5, 'A small bright patch in the Milky Way.'], scope: [4.1, 'A misty glow crossed by a dark lane, with a cluster inside.'] },
  carina: { eye: [4.3, 'A bright cloud in the southern Milky Way.'], scope: [3, 'Glowing clouds split by dark lanes. Even better than Orion.'] },
  ptolemy: { eye: [4.3, 'A bright cluster near the Scorpion’s stinger.'], scope: [2.9, 'Bright scattered stars. Use your lowest power.'] },
  butterflycl: { eye: [5, 'A small misty patch above the stinger.'], scope: [3.1, 'Stars arranged like open wings.'] },
  jewelbox: { scope: [3, 'A tiny sparkling triangle with one orange star.'] },
  lmc: { eye: [4.7, 'Looks like a torn-off piece of the Milky Way.'] },
  smc: { eye: [5.2, 'A small pale cloud that never drifts away.'] },
  tarantula: { scope: [4.3, 'A glowing knot with spidery loops, in another galaxy.'] },
  ring: { scope: [3.9, 'A tiny grey smoke ring. Try 60x or more.'] },
  dumbbell: { scope: [4.4, 'A soft grey apple core among the stars.'] },
  eskimo: { scope: [4.4, 'A star that will not focus, with a small round halo.'] },
  omeganeb: { scope: [4.6, 'A pale bar of light with a hook, like a swan.'] },
  wildduck: { scope: [3.9, 'A dense fan of tiny stars.'] },
  bodes: { scope: [5, 'Two galaxies in one view, an oval and a thin streak.'] },
  whirlpool: { scope: [5.4, 'Two faint blurs touching. The spiral needs a bigger telescope.'] },
  sombrero: { scope: [5.3, 'A thin sliver with a bright middle.'] },
  sculptor: { scope: [5.1, 'A long faint streak of light.'] },
  cena: { scope: [5.1, 'A round glow cut by a dark band.'] },
  'NGC 2168': { scope: [3.6, 'A wide sprinkle of stars at the feet of Gemini.'] },
  'NGC 2287': { scope: [3.4, 'Bright scattered stars just below Sirius.'] },
  'NGC 2099': { scope: [4, 'Like a pinch of fine sugar, with one orange star.'] },
  albireo: { scope: [2.4, 'One star splits into two, gold and blue. Try 30x.'] },
  mizar: { eye: [3.4, 'Can you split it from Alcor, its faint neighbour? An old test of eyesight.'], scope: [2.4, 'Mizar itself splits into two white stars.'] },
  alphacen: { eye: [1, 'The closest bright star to the Sun.'], scope: [1.4, 'Two yellow suns, very close together. Use high power.'] },
  polaris: { eye: [3, 'Not very bright, but it marks north and never moves.'], scope: [3.4, 'Look for the faint companion right beside it.'] },
  castor: { scope: [2.2, 'Two white stars almost touching. Use high power.'], star: 'Castor' },
  almach: { scope: [2.6, 'A gold star with a small blue partner.'], star: 'Almach' }
}
export const STARS = {
  Sirius: 'The brightest star of all. It flashes colours when low.', Canopus: 'The second brightest star, white and steady.', Arcturus: 'Bright and orange. Follow the curve of the Big Dipper’s handle.', Vega: 'Brilliant blue-white, top of the Summer Triangle.',
  Capella: 'Bright yellow-white, high in northern winters.', Rigel: 'Blue-white, at Orion’s foot.', Procyon: 'White, to the east of Orion.', Betelgeuse: 'Clearly orange, at Orion’s shoulder.', Achernar: 'Blue-white, at the end of the river Eridanus.',
  Altair: 'White, with a fainter star on each side.', Aldebaran: 'Orange, the eye of the Bull.', Antares: 'Deep orange, the heart of the Scorpion.', Spica: 'Blue-white and alone in its part of the sky.', Pollux: 'Golden, next to its twin Castor.',
  Fomalhaut: 'The only bright star in a dim part of the sky.', Deneb: 'The tail of the Swan, 1,400 light-years off and still bright.', Regulus: 'The heart of the Lion.', Castor: 'White, next to its golden twin Pollux.', Acrux: 'The foot of the Southern Cross.', Hadar: 'Blue-white, one of the two Pointers.'
}
export const SHAPES = {
  Orion: 'Three stars in a row make the belt.', 'Ursa Major': 'Seven bright stars make the Big Dipper, or Plough.', Cassiopeia: 'A bright W, or an M, close to north.', Leo: 'A backwards question mark, then a triangle.', Scorpius: 'A long hook of stars with an orange heart.',
  Cygnus: 'A wide cross flying along the Milky Way.', Crux: 'Small, bright and unmistakable.', Gemini: 'Two bright stars with two lines of fainter ones.', Taurus: 'A V-shaped face with an orange eye.', Sagittarius: 'Its bright stars look like a teapot.', Pegasus: 'A big empty square.', Lyra: 'Bright Vega and a small slanted box.'
}
const PLANET_EYE = { mercury: 'A bright point low in the twilight. Easy to miss.', venus: 'Brighter than any star, pure white.', mars: 'A steady orange point.', jupiter: 'Very bright, creamy and steady.', saturn: 'A steady, pale gold point.', uranus: 'Right at the edge of what eyes can see.' }
/** notes for things that change from month to month */
export function bodyNote(id, b, scope) {
  if (id === 'moon') return scope ? (b.phase > .93 ? 'Dazzling and flat when full. Craters stand out better a few days either side.' : b.phase < .03 ? 'Almost new, so there is little to see.' : 'Craters and mountains stand out along the line between light and dark.') : b.phase > .6 ? 'Look for the dark plains. Its glare hides fainter things.' : 'Look for the faint glow on its dark side.'
  if (!scope) return PLANET_EYE[id]
  const size = 2 * Math.asin(b.r / (b.dist * 149597870.7)) * 206265
  if (id === 'venus') return b.phase < .35 ? 'A thin bright crescent, like a tiny Moon.' : b.phase < .62 ? 'A little half-moon.' : 'Small, bright and nearly round.'
  if (id === 'jupiter') return 'Up to four moons in a line, and two brown cloud bands.'
  if (id === 'saturn') { const t = Math.abs(b.tilt) * 180 / Math.PI; return t < 4 ? 'The rings are almost edge-on now, like a thin line.' : t < 13 ? 'The rings show at 40x, fairly narrow for now.' : 'The rings show clearly from 40x up.' }
  if (id === 'mars') return size > 13 ? 'A small orange disc. Look for dark markings and a white cap.' : 'A tiny orange disc. Too far away now to show detail.'
  return { mercury: 'A tiny half-lit dot, often shimmering.', uranus: 'A tiny, pale blue-green dot.', neptune: 'A faint blue star. Finding it is the fun.' }[id]
}
/** 0 to 90 degrees, in words */
export const height = a => a < 15 ? 'Very low' : a < 32 ? 'Low' : a < 55 ? 'Halfway up' : a < 75 ? 'High' : 'Nearly overhead'
