import { cellColor } from '@tangwong/games';
import { memo } from 'preact/compat';

/** Small, decorative 106 × 40 pixel scenes. A table can appear more than once on a page, so there are no SVG ids. */
const ink = '#262043';
const cream = '#fff9df';
const ivory = ['#fff', '#fff2c7', '#f9c77b', '#c4795d'];
const coral = ['#ffb58b', '#ff6062', '#d63459', '#892f5a'];
const gold = ['#fff9ae', '#ffce45', '#ff942c', '#bb4753'];
const indigo = ['#aba9ff', '#6462c6', '#45408b', '#342c63'];

/** Each sprite has a fixed outline (#), a shine (*) and local shades a–d, light to dark.
 * Combine each shade into one path once, instead of adding one DOM node per pixel. */
function sprite(pixels: string) {
  const paths: Record<string, string> = {};
  for (const [y, row] of pixels.trim().split(/\s+/).entries()) {
    for (const match of row.matchAll(/([^.])\1*/g)) {
      const run = match[0];
      const c = run[0]!;
      const x = match.index;
      paths[c] = `${paths[c] ?? ''}M${x} ${y}h${run.length}v1h-${run.length}z`;
    }
  }
  const layers = Object.entries(paths);
  return (x: number, y: number, palette: string[], scale = 1) => (
    <g transform={`translate(${x} ${y}) scale(${scale})`}>
      {layers.map(([c, path]) => (
        <path key={c} fill={c === '#' ? ink : c === '*' ? '#fff' : palette[c.charCodeAt(0) - 97]} d={path} />
      ))}
    </g>
  );
}

const cross = sprite(`
..####.........####
.#####.........#####
##aabb#.......#aabb##
#a**bbb#.....#aabbbc#
#a*bbbbb#...#abbbbbc#
#cbbbbbbb#.#abbbbbcc#
#dcbbbbbbb#abbbbbcd##
.#dcbbbbbbbbbbbbcd##
..#dcbbbbbbbbbbcd##
...#dcbbbbbbbbcd##
....#dcbbbbbbbc##
.....#abbbbbbbbc#
....#abbbbbbbbbbc#
...#abbbbbccbbbbbc#
..#abbbbbcd#cbbbbbc#
.#abbbbccd###cbbbbbc#
#abbbbccd##.##cbbbbc#
#bbbbccd##...##cbbcc#
#cccddd##.....##cddd#
.######.........####
`);
const ring = sprite(`
......##########
....##aaaaaaaaaa##
..##aabbbbbbbbbbaa##
.#aa**bbbbbbbbbbbbbc#
.#a**bccccccccbbbbbc#
#abbbc########ccbbbbc#
#abbb##ddddd###cbbbbc#
#abbb#.........#bbbbc#
#abbb#.........#bbbbc#
#abbb#.........#bbbbc#
#abbb#.........#bbbbc#
#abbb#.........#bbbbc#
#bbbbc#.......#abbbcc#
.#bbbbc#######abbbcc#
.#cbbbbbaaaaabbbbccd#
..#ccbbbbbbbbbbcccd#
...##cccccccccccdd#
....##dddddddddd##
......##########
`);

const disc = sprite(`
.......##############
....###aaaaaaaaaaaaaa###
..##aaabbbbbbbbbbbbbbaaa##
.#aabbccccccccccccccccbbaa#
#abbbcbbbaaaaaaaaaabbbcbbbc#
#abbbcaabbbbbbbbbbbbbbcbbbc#
#cbbbbccccccccccccccccbbbbc#
#dcbbbbbbbbbbbbbbbbbbbbbbcd#
#dcccccbbbbbbbbbbbbbbcccccd#
.#ddccccccccccccccccccccdd#
..##dddddddddddddddddddd##
....####################
`);

const horse = sprite(`
......##...##
......#b###cb##
.....#babbbbbac##
....#aabbbbccbbbc#
....#abbabbccccbbc#
...#abb##abbcbbcbbc#
..#abbbccbbbcbbccbc#
.#abbbbbbbbccbbbcbc#
#abbbbbbbbccbbbbccc#
#ab#bbbccccbbbbbccd#
#bbbbcc##cbbbbbbccd#
.###cc#.#abbbabbccd#
...###..#abbabbcccd#
.......#aabbabbcccd#
......#aabbbbbccccd#
.....#aabbbbbccccdd#
....#aabbbbbccccdd#
....#abbbbbccccddd#
....###############
...#aabbbbbbbbbbccd#
..#aabbbbbbbbbbbcccd#
..#ccccccccccccccddd#
..###################
`);
const rook = sprite(`
#####..####..#####
#abbb##abbb##abbc#
#abbbbbbbbbbbbbbcc#
#abbbbbbbbbbbbbbcc#
.#ccccccccccccccd#
..###############
...#aabbbbbbbcc#
...#aabbbbbbbcc#
...#aabbbbbbbcc#
...#aabbbbbbbcc#
...#aabbbbbbbcc#
..#aabbbbbbbbbcc#
.################
.#aabbbbbbbbbbbcc#
#abbbbbbbbbbbbbccc#
#ccccccccccccccddd#
###################
`);
const king = sprite(`
.........###
........#aba#
.......##aba##
......#abbbbbc#
.......##aba##
.........#b#
...#################
..#aaaaaaabbbaaaaaab#
..#abbbbbbbbbbbbbbbc#
..#cbbbbbbbbbbbbbbcc#
...#cbbbbbbbbbbbbcc#
....#cbbbbbbbbbbcc#
.....#############
....#aabbbbbbbbbbcc#
.....#############
......#aabbbbbbc#
......#aabbbbbbc#
......#aabbbbbbc#
.....#aabbbbbbbcc#
.....#aabbbbbbbcc#
....#aabbbbbbbbbcc#
...#aabbbbbbbbbbbcc#
...#################
..#aabbbbbbbbbbbbccd#
.#aabbbbbbbbbbbbbcccd#
.#ccccccccccccccccddd#
.#####################
`);

const khun = sprite(`
..........##
.........#**#
.........#ee#
........#effe#
.........#ff#
........#aaaa#
.......#abbbbc#
........#cccd#
.......#abbabc#
......#aabbbbcc#
.....#abbbbbbbcc#
......#ccccccdd#
.....#aabbbbbbbc#
....#aabbbbbbbbcc#
...#aabbbbbbbbbccc#
..#aabbbbbbbbbbbccd#
..#eeeeeeeeeeefffff#
.#aabbbbbbbbbbbbbccd#
.#abbbbbbbbbbbbbcccd#
..#cbbbbbbbbbbbcccd#
...#ccbbbbbbbcccdd#
....##ccccccccdd##
.....#aabbbbbbcd#
....#aabbbbbbbccd#
...#aabbbbbbbbbccd#
..##################
.#aabbbbbbbbbbbbbccd#
#abbbbbbbbbbbbbbbcccd#
#cccccccccccccccccddd#
.##dddddddddddddddd##
...################
`);
const seed = sprite(`
......####
....##aaaa##
...#aabbbbbc#
..#aabbbbbbbc#
..#abbbbbbbcc#
..#bbbbbbbccd#
...#ccccccdd#
....########
....#aabbbc#
....#abbccc#
...#aabbbbcc#
..#abbbbbbbcc#
.##############
#aaabbbbbbbbccd#
#cccccccccccddd#
.##############
`);

const agent = sprite(`
........############
.......#aabbbbbbbbbb###
.......#abbbbbbbbbbbaab#
......#abbbbbbbbaabbbbb#
......#abbbbbbbbbbbbbbb#
.....#bbbbbbbbbbbbbbbbcc#
.....#bbbbbbbbbbbbbbcccc#
.....#cccccccccccccccccc#
....#eeeeeeeeeeeeeeeeeeff#
....#ffffffffffffffffffff#
..##########################
.#aaaaabbbbbbbbbbbbbbbbbbbcc#
#bbbbbbbbbbbbbbbbbbbbbbbbbbcc#
.############################
.....#dc#################
.....#gc#**#######**#####
.....#gc#*####ggg#*#####g#
.....#ggg####ggggg#####gg#
......#ghhgggghhhggggghh#
...####hhgggggggggggghhh####
...#aabbcc###########ccbaab#
....#abbcc#hhhggghhh#cbabb#
.....#abbbc#hhhhhhh#cbbbc#
....##aabbbc#fffff#cbbbcc##
..##ba#aabbbc#eee#cbbbc#cbb##
.#aabbb#aabbbc#f#cbbbcc#bbbbc#
#abbbbbb#aabbbc#cbbbcc#bbbcccc#
#bbbbbbbb#aabbbcbbbcc#bbbccccc#
#bbbbbbbbb#aaabbbccc#bbbcccccc#
###############################
`);
const glass = sprite(`
.....########
...##aaaaaaab##
..#abbbbbbbbbbc#
.#abb########cbc#
.#ab#*eeeeeee#bc#
#abc#ee**eeee#bbc#
#abc#e**eeeee#bbc#
#abc#e*eeeeef#bbc#
#abc#eeeeeefg#bbc#
.#abc#eeeffg#bbc#
.#abcc######bbcc#
..#abbbbbbbbbcc##
...##cccccccc##ba#
.....########.#abb#
...............#ccc#
................#bbc#
.................#bbc#
..................#bbc#
...................###
`);

const fruit = sprite(`
......##..####
......#d##eeef#
...####d#effg#
..#aaab#fgg##
.#aabbbbbbbbc#
#aa**bbbbbbbbc#
#ab*bbbbbbbbcc#
#abbbbbbbbbbbc#
#bbbbbbbbbbbcc#
.#bbbbbbbbbcc#
.#cbbbbbbbccc#
..#cccbcbccd#
...###d#d###
`);
const nut = sprite(`
.......###
......#ab#
...####bc###
..#eaeaeaeaf#
.#aeaeaeaeaff#
.#fffffffffff#
..#aabbbbbcc#
..#aabbbbbcc#
..#abbbbbccc#
...#bbbbccc#
....#ccccc#
.....##d##
.......#
`);

function stump(x: number, y: number) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path fill={ink} d="M2 1h4V0h9v1h4v1h2v9h1v3h-5v-1H4v1h-5v-3h1V2h2z" />
      <path fill="#9e4d43" d="M1 4h19v7h1v2h-3v-1H3v1H0v-2h1z" />
      <path fill="#e18148" d="M1 4h3v6H1zM4 6h3v5H4zM8 6h3v4H8zM13 6h2v6h-2z" />
      <path fill="#ffe397" d="M2 2h4V1h9v1h4v1h1v1h-3v1H4V4H1V3h1z" />
      <path fill="#df9357" d="M5 2h10v1H5zM7 3h6v1H7z" />
    </g>
  );
}

function cards(meld: boolean) {
  // Two cards, or three matching suits in sequence. The corners are tiny pixel ranks.
  return (meld ? [3, 5, 4] : [4, 5]).map((rank, i) => {
    const side = meld ? rank - 4 : i - 0.5;
    const suit = meld ? '#8540b0' : i ? '#e32d57' : ink;
    return (
      <g
        key={rank}
        transform={`translate(${42 + side * (meld ? 17 : 22)} ${meld && side ? 6 : 5}) rotate(${side * (meld ? 12 : 28)} 11 15)`}
      >
        <path fill={ink} d="M2 0h18v1h1v1h1v26h-1v2h-2v1H2v-1H1v-1H0V2h1V1h1z" />
        <path fill="#b8a3d8" d="M2 1h18v1h1v26h-1v1H2v-1H1V2h1z" />
        <path fill={cream} d="M2 1h17v1h1v24h-1v1H2v-1H1V2h1z" />
        <path fill="#fff" d="M2 2h16v1H3v21H2z" />
        <path
          fill={suit}
          d={
            rank === 3
              ? 'M3 3h4v5H3V7h3V6H4V5h2V4H3z'
              : rank === 4
                ? 'M3 3h1v2h2V3h1v5H6V6H3z'
                : 'M3 3h4v1H4v1h3v3H3V7h3V6H3z'
          }
        />
        {meld ? (
          <path fill={suit} d="M10 7h2v2h2v2h2v2h2v3h-2v2h-2v2h-2v2h-2v-2H8v-2H6v-2H4v-3h2v-2h2V9h2z" />
        ) : (
          <path
            fill={suit}
            d={
              i
                ? 'M5 9h5v2h2V9h5v2h2v5h-2v2h-2v2h-2v2H9v-2H7v-2H5v-2H3v-5h2z'
                : 'M10 7h2v2h2v2h2v2h2v5h-2v1h-3v-2h-1v3h2v2H8v-2h2v-3H9v2H6v-1H4v-5h2v-2h2V9h2z'
            }
          />
        )}
        <path fill="#fff" opacity=".66" d={meld ? 'M8 12h2v2H8z' : 'M6 12h2v2H6z'} />
        <path fill={suit} d="M16 23h2v2h-2z" />
      </g>
    );
  });
}

function drawing() {
  return (
    <>
      <path fill={ink} d="M42 7h15v1h5v2h4v2h3v3h2v7h-2v3h-9v2h-2v7h-3v2H39v-2h-5v-2h-3v-3h-2V17h2v-4h3v-2h4V9h4z" />
      <path
        fill="#c97354"
        d="M43 8h13v1h5v2h4v2h3v3h2v5h-2v2H57v3h-2v4h2v3h-3v2H40v-2h-5v-2h-3v-3h-2V17h2v-3h3v-2h4v-2h4z"
      />
      <path
        fill="#ffdd92"
        d="M43 8h13v1h5v2h4v2h3v3h1v3h-2v2H56v3h-2v5h2v2h-3v2H41v-2h-5v-2h-3v-3h-2v-9h2v-3h3v-2h3v-2h4z"
      />
      <path fill={ink} d="M46 23h4v1h1v4h-1v1h-4v-1h-1v-4h1z" />
      {['#e34962', '#fa881c', '#26b589', '#6268e3'].map((color, i) => (
        <g key={color} transform={`translate(${[54, 44, 35, 35][i]} ${[11, 11, 16, 24][i]})`}>
          <path fill={color} d="M1 0h5v1h1v4H6v1H1V5H0V1h1z" />
          <path fill={cream} d="M1 1h3v1H1z" />
        </g>
      ))}
      <g transform="translate(72 3) rotate(36)">
        <path fill={ink} d="M2 0h3v1h1v22h1v3h1v6H6v2H3v1h-6v-2h2v-9h2V1h1z" />
        <path fill="#fa6f43" d="M2 2h3v16H2z" />
        <path fill="#ffd16d" d="M2 3h1v13H2z" />
        <path fill={cream} d="M2 19h3v4H2z" />
        <path fill="#7678f5" d="M1 25h5v2h1v4H5v2H0v-7h1z" />
        <path fill="#b9dcff" d="M1 26h2v4H1z" />
      </g>
    </>
  );
}

function pieces(game: string) {
  switch (game) {
    case 'pokdeng':
    case 'dummy':
      return cards(game === 'dummy');
    case 'xo':
      return (
        <>
          {cross(26, 8, coral, 1.2)}
          {ring(54, 8, gold, 1.25)}
        </>
      );
    case 'hos':
      return (
        <>
          {disc(22, 21, ivory)}
          {disc(39, 17, coral)}
          {disc(39, 11, coral)}
          {disc(58, 20, coral)}
          {disc(45, 25, ivory, 0.9)}
          <path fill={ink} d="M45 4h2v1h2v2h1V5h2V3h2v2h2v2h1V5h2V4h2v5h-1v2H46V9h-1z" />
          <path fill="#ffdb40" d="M46 6h1v1h1v1h3V6h1V5h2v1h1v2h3V7h1V6h1v2h-1v2H47V8h-1z" />
          <path fill="#fffdd5" d="M48 8h3v1h-3z" />
        </>
      );
    case 'chess':
      return (
        <>
          {rook(25, 14, indigo)}
          {king(41, 5, gold)}
          {horse(60, 10, ivory)}
        </>
      );
    case 'makruk':
      return (
        <>
          {khun(28, 5, [...indigo, '#ffc537', '#ea8742'], 0.88)}
          {khun(46, 3, [...ivory, '#ffb125', '#ca553e'])}
          {seed(66, 19, indigo)}
          {seed(21, 22, ivory, 0.75)}
        </>
      );
    case 'spy':
      return (
        <>
          {agent(34, 5, [...indigo, '#ffcc5a', '#f0674d', '#ffddaa', '#d4816d'])}
          {glass(60, 15, [...gold, '#b7feff', '#57d4f8', '#579ee3'], 1.1)}
        </>
      );
    case 'stumps':
      return (
        <>
          {stump(23, 18)}
          {stump(62, 18)}
          {fruit(26, 7, [...coral, '#cfe962', '#66cd46', '#219562'])}
          {fruit(65, 7, [...indigo, '#cfe962', '#66cd46', '#219562'])}
          {stump(43, 23)}
          {nut(46, 11, [...gold, '#b85d39', '#823c3c'])}
        </>
      );
    case 'colorcue':
      return swatches();
    default:
      return drawing();
  }
}

/** A small piece of the colour board with two pins on it. */
function swatches() {
  return (
    <>
      <path fill={ink} d="M22 7h62v27H22z" />
      {[3, 6, 9, 12, 15].map((r, y) =>
        Array.from({ length: 12 }, (_, x) => (
          <path
            key={`${x}:${r}`}
            fill={cellColor({ c: Math.round((x * 30) / 11), r })}
            d={`M${23 + x * 5} ${8 + y * 5}h5v5h-5z`}
          />
        )),
      )}
      <path fill={ink} d="M47 16h6v6h-6zM66 25h7v7h-7z" />
      <path fill={cream} d="M48 17h4v4h-4zM67 26h5v5h-5z" />
    </>
  );
}

// sky, horizon, near scenery and foreground
type Sky = [string, string, string, string];
const skies: Record<string, Sky> = {
  pokdeng: ['#ff8a86', '#ffba85', '#ed686d', '#c4526d'],
  dummy: ['#a599fc', '#d7bdff', '#8278df', '#6552bc'],
  xo: ['#61d9d2', '#94eee4', '#34b8b4', '#159797'],
  hos: ['#ffc966', '#ffe7a6', '#dc8557', '#b3614c'],
  chess: ['#6688eb', '#a0dafe', '#4a61bf', '#39458c'],
  makruk: ['#f790ad', '#ffdb95', '#dc707c', '#b8586d'],
  spy: ['#4b448d', '#9175eb', '#403778', '#282b55'],
  stumps: ['#77dbf2', '#cdffcf', '#59c793', '#268e77'],
  colorcue: ['#8fa2ff', '#d5dcff', '#7c7fe0', '#55509e'],
  drawguess: ['#82c6ff', '#bdefff', '#699fe4', '#396ec5'],
};

function horizon(game: string) {
  switch (game) {
    case 'spy':
      return (
        <>
          <path d="M0 28V16h7v3h4v-8h9v3h5v7h7v7zM70 28V14h8V9h7v10h6v-6h9v5h6v10z" />
          <path
            fill="#ffcb7d"
            d="M2 18h2v2H2zM13 14h2v2h-2zM16 14h2v2h-2zM13 19h2v2h-2zM19 21h2v2h-2zM80 12h2v2h-2zM80 17h2v2h-2zM93 15h2v2h-2zM96 19h2v2h-2zM102 20h2v2h-2z"
          />
        </>
      );
    case 'chess':
      return (
        <path d="M0 28V16h4v2h3v-2h3v5h4V11h3v3h3v-3h3v3h3v-3h3v17zM76 28v-8h6V11h3v3h3v-3h3v3h3v-3h3v11h4v-5h5v11z" />
      );
    case 'makruk':
      return <path d="M0 28V18l4 1 7-4 1-8 1 8 7 4 4-1-3 4v6zM75 28v-8l4 1 8-7 1-9 1 9 8 7 4-1-2 4h7v4z" />;
    case 'stumps':
      return (
        <>
          <path d="M0 25V15h4v-4h7v3h6v7h6v-5h6v-3h9v6h41v-4h8v2h8v-5h8v4h3v9z" />
          <path fill="#339977" d="M3 25v-3h2v-3h2v-4h1v-3h2v3h1v4h2v3h2v3zM84 25v-4h3v-3h2v-5h2v5h2v3h3v4z" />
          <path fill="#c2f269" d="M2 22h3v1H2zM17 23h4v1h-4zM77 21h3v1h-3zM96 22h5v1h-5z" />
        </>
      );
    case 'xo':
      return (
        <path
          fill="none"
          stroke={ink}
          opacity=".13"
          d="M0 20h106M0 10h106M7 10v16M17 10v16M27 10v16M79 10v16M89 10v16M99 10v16"
        />
      );
    case 'drawguess':
      return <path d="M0 27V15h4v-5h7v2h4v6h4v-3h4v-4h9v2h8v13h36V13h7v-3h7v3h5V8h7v4h4v15z" />;
    default:
      return <path d="M0 26v-4h7v-4h9v2h5v-6h8v3h7v9h35v-8h5v-5h9v3h4v4h6v-3h11v9z" />;
  }
}

// Voice levels and presence change frequently in the house. The scene only changes with the game.
export const GameCover = memo(({ game }: { game: string }) => {
  const [sky, light, mid, dark] = Object.hasOwn(skies, game) ? skies[game]! : skies.drawguess!;
  return (
    <svg
      width="100%"
      height="100%"
      viewBox="0 0 106 40"
      preserveAspectRatio="xMidYMid slice"
      shape-rendering="crispEdges"
      aria-hidden="true"
    >
      <path fill={sky} d="M0 0h106v40H0z" />
      <path fill={light} d="M0 15h106v25H0zM0 11h12v2H0zM36 10h38v3H36zM79 12h27v2H79z" />
      {game === 'spy' ? (
        <path fill="#fff4ad" d="M83 3h5v1h2v2h1v5h-1v2h-2v1h-5v-1h-2v-2h-1V6h1V4h2z" />
      ) : (
        <path fill={cream} opacity=".58" d="M4 16h5v-2h5v-2h7v2h3v2h7v2H4zM75 9h6V7h6V5h8v2h4v2h7v2H75z" />
      )}
      {(game === 'pokdeng' || game === 'dummy') && (
        <path fill={cream} opacity=".4" d="M53 30L16 0h8zM53 30L43 0h5zM53 30L66 0h7zM53 30L99 0h7zM53 30L0 11v4z" />
      )}
      <g fill={mid}>{horizon(game)}</g>
      <path fill={dark} d="M0 25h106v15H0z" />
      {game === 'hos' || game === 'chess' ? (
        <path
          fill={light}
          opacity=".7"
          d="M0 25h10v6H0zM22 25h12v6H22zM46 25h12v6H46zM70 25h12v6H70zM94 25h12v6H94zM10 31h12v9H10zM34 31h12v9H34zM58 31h12v9H58zM82 31h12v9H82z"
        />
      ) : (
        <path
          fill={light}
          opacity=".32"
          d="M3 29h8v1H3zM8 35h14v1H8zM20 27h9v1h-9zM78 28h7v1h-7zM90 33h12v1H90zM70 36h15v1H70z"
        />
      )}
      <path fill={ink} opacity=".32" d="M26 30h55v2h6v2h-6v1H69v2H36v-2H24v-1h-6v-2h8z" />
      {pieces(game)}
      <path
        fill={cream}
        d="M18 18h2v3h2v1h-2v3h-2v-3h-2v-1h2zM85 13h2v3h2v1h-2v3h-2v-3h-2v-1h2zM91 23h1v2h2v1h-2v2h-1v-2h-2v-1h2zM10 27h2v2h-2zM75 4h2v2h-2zM97 18h2v2h-2zM28 10h1v1h-1z"
      />
    </svg>
  );
});
