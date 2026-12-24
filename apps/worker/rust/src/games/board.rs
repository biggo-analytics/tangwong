//! Two-ply bot search for chess and Makruk. The public move order of each game
//! is significant: each legal move consumes one draw from the table's RNG.
use crate::with_buffer;

type Step = (i32, i32);
const KNIGHT: [Step; 8] = [
    (-2, -1),
    (-2, 1),
    (-1, -2),
    (-1, 2),
    (1, -2),
    (1, 2),
    (2, -1),
    (2, 1),
];
const KING: [Step; 8] = [
    (-1, -1),
    (-1, 0),
    (-1, 1),
    (0, -1),
    (0, 1),
    (1, -1),
    (1, 0),
    (1, 1),
];
const DIAG: [Step; 4] = [(-1, -1), (-1, 1), (1, -1), (1, 1)];
const ORTHO: [Step; 4] = [(-1, 0), (1, 0), (0, -1), (0, 1)];
const MATE: i32 = 100_000;

#[derive(Clone, Copy)]
struct Position {
    squares: [u8; 64],
    thai: bool,
    black: bool,
    castle: u32, // KQkq
    ep: i32,
}

#[derive(Clone, Copy)]
struct Move {
    from: usize,
    to: usize,
    promotion: u8,
}

fn offset(sq: usize, (dr, dc): Step) -> Option<usize> {
    let row = (sq / 8) as i32 + dr;
    let col = (sq % 8) as i32 + dc;
    ((0..8).contains(&row) && (0..8).contains(&col)).then_some((row * 8 + col) as usize)
}

fn piece(kind: u8, black: bool) -> u8 {
    if black {
        kind.to_ascii_lowercase()
    } else {
        kind
    }
}

impl Position {
    fn attacked(&self, sq: usize, by: bool) -> bool {
        let own = |kind| piece(kind, by);
        let behind = if by { -1 } else { 1 };
        let at = |step| offset(sq, step).map_or(0, |i| self.squares[i]);
        if [-1, 1].iter().any(|&dc| at((behind, dc)) == own(b'P'))
            || KNIGHT.iter().any(|&d| at(d) == own(b'N'))
            || KING.iter().any(|&d| at(d) == own(b'K'))
        {
            return true;
        }
        if self.thai
            && (at((behind, 0)) == own(b'S')
                || DIAG
                    .iter()
                    .any(|&d| [own(b'M'), own(b'F'), own(b'S')].contains(&at(d))))
        {
            return true;
        }
        for d in ORTHO.into_iter().chain(DIAG) {
            let diag = d.0 != 0 && d.1 != 0;
            if diag && self.thai {
                continue;
            }
            let mut to = sq;
            while let Some(next) = offset(to, d) {
                let p = self.squares[next];
                if p != 0 {
                    if p == own(if diag { b'B' } else { b'R' }) || (!self.thai && p == own(b'Q')) {
                        return true;
                    }
                    break;
                }
                to = next;
            }
        }
        false
    }

    fn checked_square(&self, black: bool) -> Option<usize> {
        self.squares
            .iter()
            .position(|&p| p == piece(b'K', black))
            .filter(|&sq| self.attacked(sq, !black))
    }

    fn checked(&self, black: bool) -> bool {
        self.checked_square(black).is_some()
    }

    fn after(&self, m: Move) -> Self {
        let mut next = *self;
        let Move {
            from,
            to,
            promotion,
        } = m;
        let p = self.squares[from];
        next.squares[from] = 0;
        next.squares[to] = if promotion == 0 {
            p
        } else {
            piece(promotion, self.black)
        };
        next.ep = -1;
        next.black = !self.black;
        if !self.thai {
            match p.to_ascii_uppercase() {
                b'P' if to as i32 == self.ep && self.squares[to] == 0 => {
                    next.squares[from / 8 * 8 + to % 8] = 0
                }
                b'P' if to.abs_diff(from) == 16 => next.ep = (to + from) as i32 / 2,
                b'K' => {
                    next.castle &= if self.black { 3 } else { 12 };
                    if to.abs_diff(from) == 2 {
                        next.squares[if to > from { to + 1 } else { to - 2 }] = 0;
                        next.squares[(to + from) / 2] = piece(b'R', self.black);
                    }
                }
                _ => (),
            }
            for sq in [from, to] {
                next.castle &= !match sq {
                    63 => 1,
                    56 => 2,
                    7 => 4,
                    0 => 8,
                    _ => 0,
                };
            }
        }
        next
    }

    fn can_castle(&self, from: usize, king_side: bool) -> bool {
        let home = if self.black { 4 } else { 60 };
        let right = if king_side { 1 } else { 2 };
        let rook = if king_side { home + 3 } else { home - 4 };
        if home != from
            || self.castle & (right << (2 * u32::from(self.black))) == 0
            || self.squares[rook] != piece(b'R', self.black)
        {
            return false;
        }
        let path = if king_side {
            &self.squares[home + 1..rook]
        } else {
            &self.squares[rook + 1..home]
        };
        path.iter().all(|&p| p == 0)
            && (0..=2)
                .all(|i| !self.attacked(if king_side { home + i } else { home - i }, !self.black))
    }

    fn moves(&self) -> Vec<Move> {
        let mut result = Vec::new();
        for (from, &p) in self.squares.iter().enumerate() {
            if p == 0 || p.is_ascii_lowercase() != self.black {
                continue;
            }
            let kind = p.to_ascii_uppercase();
            let dir = if self.black { 1 } else { -1 };
            let mut push = |to: usize, promotion: u8| {
                let m = Move {
                    from,
                    to,
                    promotion,
                };
                if !self.after(m).checked(self.black) {
                    result.push(m);
                }
            };
            if kind == b'P' {
                for dc in [0, -1, 1] {
                    let Some(to) = offset(from, (dir, dc)) else {
                        continue;
                    };
                    let cap = self.squares[to];
                    if dc == 0 {
                        if cap != 0 {
                            continue;
                        }
                    } else if cap == 0 {
                        if self.thai || to as i32 != self.ep {
                            continue;
                        }
                    } else if cap.is_ascii_lowercase() == self.black {
                        continue;
                    }
                    let rank = if self.black { to / 8 } else { 7 - to / 8 };
                    if self.thai && rank >= 5 {
                        push(to, b'F');
                    } else if rank == 7 {
                        for &pr in b"QRBN" {
                            push(to, pr);
                        }
                    } else {
                        push(to, 0);
                        if dc == 0 && !self.thai && rank == 2 {
                            if let Some(two) = offset(to, (dir, 0)) {
                                if self.squares[two] == 0 {
                                    push(two, 0);
                                }
                            }
                        }
                    }
                }
                continue;
            }
            let slide = matches!(kind, b'R' | b'B' | b'Q');
            let mut add = |step| {
                let mut sq = from;
                while let Some(to) = offset(sq, step) {
                    let cap = self.squares[to];
                    if cap == 0 || cap.is_ascii_lowercase() != self.black {
                        push(to, 0);
                    }
                    if !slide || cap != 0 {
                        break;
                    }
                    sq = to;
                }
            };
            match kind {
                b'N' => KNIGHT.into_iter().for_each(add),
                b'K' if !self.thai => {
                    KING.into_iter().for_each(add);
                    if self.can_castle(from, true) {
                        push(from + 2, 0);
                    }
                    if self.can_castle(from, false) {
                        push(from - 2, 0);
                    }
                }
                _ => {
                    if kind != b'R' {
                        DIAG.into_iter().for_each(&mut add);
                    }
                    if matches!(kind, b'K' | b'R' | b'Q') {
                        ORTHO.into_iter().for_each(&mut add);
                    }
                    if kind == b'S' {
                        add((dir, 0));
                    }
                }
            }
        }
        result
    }

    fn score(&self, black: bool, placement: bool) -> i32 {
        let mut total = 0;
        for (sq, &p) in self.squares.iter().enumerate() {
            if p == 0 {
                continue;
            }
            let r = (sq / 8) as i32;
            let c = (sq % 8) as i32;
            let dark = p.is_ascii_lowercase();
            let rank = if dark { r } else { 7 - r };
            let centre = r.min(c).min(7 - r).min(7 - c);
            let (value, bonus) = match p.to_ascii_uppercase() {
                b'P' if self.thai => (
                    100,
                    (rank - 2) * 6 + if (2..=5).contains(&c) { 4 } else { 0 },
                ),
                b'P' => (100, rank * if c == 3 || c == 4 { 6 } else { 4 }),
                b'N' => (320, centre * 6),
                b'B' => (330, centre * 4),
                b'R' if self.thai => (500, if rank >= 5 { 8 } else { 0 }),
                b'R' => (500, if rank == 6 { 10 } else { 0 }),
                b'Q' => (900, centre * 2),
                b'S' | b'M' | b'F' => (
                    if p.eq_ignore_ascii_case(&b'S') {
                        260
                    } else {
                        160
                    },
                    centre * 3 + rank.min(4) * 2,
                ),
                _ if self.thai => (0, -rank * 5),
                _ => (0, -rank * 6 + if c <= 2 || c >= 6 { 6 } else { 0 }),
            };
            let points = value + if placement { bonus } else { 0 };
            total += if black == dark { points } else { -points };
        }
        total
    }

    fn insufficient(&self) -> bool {
        let mut minors = 0;
        let mut bishops = 0;
        let mut shade = None;
        for (sq, &p) in self.squares.iter().enumerate() {
            match p.to_ascii_uppercase() {
                0 | b'K' => continue,
                b'N' => (),
                b'B' => {
                    let colour = (sq / 8 + sq % 8) % 2;
                    if shade.is_some_and(|s| s != colour) {
                        return false;
                    }
                    shade = Some(colour);
                    bishops |= if p == b'B' { 1 } else { 2 };
                }
                _ => return false,
            }
            minors += 1;
        }
        // The shared rule requires same-shade bishops belonging to BOTH sides.
        minors <= 1 || (bishops == 3 && !self.squares.iter().any(|p| p.eq_ignore_ascii_case(&b'N')))
    }

    // Bare kings, board count eligibility mask (white=1, black=2), lone side
    // plus one, pieces and limit for starting a new pieces' honour count.
    fn honour(&self) -> [u8; 5] {
        let mut seats = [0u8; 2];
        let (mut rooks, mut khons, mut knights) = (0, 0, 0);
        let mut bare = true;
        for &p in &self.squares {
            match p.to_ascii_uppercase() {
                0 => continue,
                b'P' => return [0; 5],
                b'R' => rooks += 1,
                b'S' => khons += 1,
                b'N' => knights += 1,
                _ => (),
            }
            bare &= p.eq_ignore_ascii_case(&b'K');
            seats[usize::from(p.is_ascii_lowercase())] += 1;
        }
        let [white, black] = seats;
        let pieces = white + black;
        if white >= 2 && black >= 2 {
            let mask = match self.score(false, false).cmp(&0) {
                std::cmp::Ordering::Less => 1,
                std::cmp::Ordering::Greater => 2,
                std::cmp::Ordering::Equal => 3,
            };
            return [u8::from(bare), mask, 0, 0, 0];
        }
        let lone = match (white, black) {
            (1, 2..) => 1,
            (2.., 1) => 2,
            _ => return [u8::from(bare), 0, 0, 0, 0],
        };
        // A single khon outranks even two knights in this ruleset.
        let limit = match (rooks, khons, knights) {
            (2.., _, _) => 8,
            (1, _, _) => 16,
            (_, 2.., _) => 22,
            (_, 1, _) => 44,
            (_, _, 2..) => 32,
            _ => 64,
        };
        [0, 0, lone, pieces, limit]
    }

    fn countable(&self) -> bool {
        self.honour()[1] & (1 << u8::from(self.black)) != 0
    }

    fn reply_score(&self, m: Move) -> i32 {
        let next = self.after(m);
        let score = next
            .moves()
            .into_iter()
            .map(|reply| {
                let after = next.after(reply);
                if self.thai && after.checked(after.black) && after.moves().is_empty() {
                    -MATE
                } else {
                    after.score(self.black, true)
                }
            })
            .min()
            .unwrap_or_else(|| if next.checked(next.black) { MATE } else { 0 });
        let cap = self.squares[m.to] != 0
            || (m.to as i32 == self.ep && self.squares[m.from].eq_ignore_ascii_case(&b'P'));
        let pawn = self.thai && self.squares[m.from].eq_ignore_ascii_case(&b'P');
        score + 8 * i32::from(cap) + 4 * i32::from(pawn)
    }
}

// Ordered legal moves followed by the facts for this board. Both looking at
// a board and making a move use the same representation and move order.
fn write_analysis(buf: &mut [u8], pos: &Position, legal: bool) -> u32 {
    // Spectators of a restored board only need facts, never a move list.
    let moves = if legal { pos.moves() } else { Vec::new() };
    for (row, m) in buf.as_chunks_mut::<4>().0.iter_mut().zip(&moves) {
        let kind = match pos.squares[m.from].to_ascii_uppercase() {
            _ if m.promotion != 0 => 5,
            b'P' if m.from.abs_diff(m.to) == 16 => 1,
            b'P' if m.to as i32 == pos.ep && pos.squares[m.to] == 0 => 2,
            b'K' if m.to == m.from + 2 => 3,
            b'K' if m.from == m.to + 2 => 4,
            _ => 0,
        };
        row.copy_from_slice(&[m.from as u8, m.to as u8, m.promotion, kind]);
    }
    // Append six bytes to the rows. Zero means the king is not checked.
    let end = moves.len() * 4;
    buf[end] = pos.checked_square(pos.black).map_or(0, |sq| sq as u8 + 1);
    let material = if pos.thai {
        pos.honour()
    } else {
        [u8::from(pos.insufficient()), 0, 0, 0, 0]
    };
    buf[end + 1..end + 6].copy_from_slice(&material);
    moves.len() as u32
}

fn position(buf: &[u8], thai: u32, black: u32, castle: u32, ep: i32) -> Position {
    Position {
        squares: buf[..64].try_into().unwrap(),
        thai: thai != 0,
        black: black != 0,
        castle,
        ep,
    }
}

#[no_mangle]
pub extern "C" fn game_board_moves(thai: u32, black: u32, castle: u32, ep: i32, legal: u32) -> u32 {
    with_buffer(|buf| {
        let pos = position(buf, thai, black, castle, ep);
        write_analysis(buf, &pos, legal != 0)
    })
}

// The reducer already matched the move against the ordered legal list.
// Return the replies and a sparse update (two to four changed squares) in
// one call, with the move clocks as f64 to preserve the host's number range.
#[no_mangle]
pub extern "C" fn game_board_after(
    thai: u32,
    black: u32,
    castle: u32,
    ep: i32,
    action: u32,
    half: f64,
    full: f64,
) -> i32 {
    with_buffer(|buf| {
        let p = position(buf, thai, black, castle, ep);
        let [from, to, promotion, _] = action.to_le_bytes();
        let (from, to) = (from as usize, to as usize);
        if from >= 64 || to >= 64 || from == to || p.squares[from] == 0 {
            return -1;
        }
        let kind = p.squares[from].to_ascii_uppercase();
        if !p.thai && kind == b'K' && from.abs_diff(to) == 2 && !p.can_castle(from, to > from) {
            return -1;
        }
        let next = p.after(Move {
            from,
            to,
            promotion,
        });
        let count = write_analysis(buf, &next, true);
        let tail = &mut buf[count as usize * 4 + 6..];
        let restart = kind == b'P' || p.squares[to] != 0;
        tail[..8].copy_from_slice(&(if restart { 0. } else { half + 1. }).to_le_bytes());
        tail[8..16].copy_from_slice(&(full + f64::from(u8::from(p.black))).to_le_bytes());
        tail[16] = u8::from(next.black);
        tail[17] = next.castle as u8;
        tail[18] = (next.ep + 1) as u8;
        let mut n = 0;
        for (i, &value) in next.squares.iter().enumerate() {
            if value != p.squares[i] {
                tail[20 + n * 2] = i as u8;
                tail[21 + n * 2] = value;
                n += 1;
            }
        }
        tail[19] = n as u8;
        count as i32
    })
}

// Input: 64 ASCII squares, empty = 0. Output: rows of [from,to,promo,noise,score:i32].
// Negative result: answer draw (-1/-2), start/stop count (-3/-4), offer (-5), forced mate (-6).
#[no_mangle]
pub extern "C" fn game_board_search(
    thai: u32,
    black: u32,
    castle: u32,
    ep: i32,
    quiet: i32,
    flags: u32,
) -> i32 {
    with_buffer(|buf| {
        let pos = position(buf, thai, black, castle, ep);
        if flags & 1 != 0 {
            let score = pos.score(pos.black, true);
            let accept =
                score <= -200 || (pos.thai && ((quiet >= 80 && score < 150) || quiet >= 160));
            return if accept { -1 } else { -2 };
        }
        let moves = pos.moves();
        if pos.thai {
            let counting = flags & 2 != 0;
            if let Some(m) = moves.iter().find(|&&m| {
                let p = pos.after(m);
                p.checked(p.black) && p.moves().is_empty()
            }) {
                if counting {
                    return -4;
                }
                buf[..3].copy_from_slice(&[m.from as u8, m.to as u8, 0]);
                return -6;
            }
            if counting && pos.score(pos.black, false) >= 150 {
                return -4;
            }
            if !counting && flags & 4 == 0 && pos.countable() {
                return -3;
            }
            if flags & 8 != 0
                && quiet % 40 < 2
                && (quiet >= 160 || (quiet >= 80 && pos.score(pos.black, true).abs() < 150))
            {
                return -5;
            }
        }
        for (row, &m) in buf.as_chunks_mut::<8>().0.iter_mut().zip(moves.iter()) {
            let promo = if pos.thai { 0 } else { m.promotion };
            row[..4].copy_from_slice(&[m.from as u8, m.to as u8, promo, 0]);
            row[4..].copy_from_slice(&pos.reply_score(m).to_le_bytes());
        }
        moves.len() as i32
    })
}

#[no_mangle]
pub extern "C" fn game_board_pick(count: u32) -> i32 {
    with_buffer(|buf| {
        let mut best = i32::MIN;
        let mut pick = 0;
        for (index, row) in buf
            .as_chunks::<8>()
            .0
            .iter()
            .take(count as usize)
            .enumerate()
        {
            let score =
                i32::from_le_bytes([row[4], row[5], row[6], row[7]]).saturating_add(row[3] as i32);
            if score > best {
                best = score;
                pick = index as i32;
            }
        }
        pick
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    fn perft(pos: Position, depth: u8) -> usize {
        if depth == 0 {
            return 1;
        }
        pos.moves()
            .iter()
            .map(|&m| perft(pos.after(m), depth - 1))
            .sum()
    }

    #[test]
    fn board_after_returns_patch_clocks_and_reply_facts() {
        let play = |action: [u8; 4]| {
            with_buffer(|b| {
                b[..64].fill(0);
                b[4] = b'k';
                b[7] = b'r';
                b[60] = b'K';
                b[12] = b'p';
            });
            game_board_after(0, 1, 4, -1, u32::from_le_bytes(action), 9., 101.)
        };
        assert_eq!(play([64, 3, 0, 0]), -1);
        let n = play([4, 6, 0, 0]);
        assert!(n > 0);
        with_buffer(|b| {
            let t = &b[n as usize * 4 + 6..];
            assert_eq!(&t[..8], &10f64.to_le_bytes());
            assert_eq!(&t[8..16], &102f64.to_le_bytes());
            assert_eq!(&t[16..28], &[0, 0, 0, 4, 4, 0, 5, b'r', 6, b'k', 7, 0]);
        });
        let n = play([12, 28, 0, 0]);
        assert!(n > 0);
        with_buffer(|b| {
            let t = &b[n as usize * 4 + 6..];
            assert_eq!(&t[..8], &0f64.to_le_bytes());
            assert_eq!(&t[16..24], &[0, 4, 21, 2, 12, 0, 28, b'p']);
        });
    }

    #[test]
    fn legal_chess_positions() {
        let mut p = Position {
            squares: [0; 64],
            black: false,
            thai: false,
            castle: 15,
            ep: -1,
        };
        p.squares[..16].copy_from_slice(b"rnbqkbnrpppppppp");
        p.squares[48..].copy_from_slice(b"PPPPPPPPRNBQKBNR");
        assert_eq!(p.score(false, true), 0);
        assert_eq!(perft(p, 3), 8902);
        p.squares = [0; 64];
        p.squares[60] = b'K';
        p.squares[63] = b'R';
        p.squares[56] = b'R';
        p.squares[4] = b'k';
        assert!(p.can_castle(60, true));
        assert!(p.can_castle(60, false));
        p.squares[5] = b'r';
        assert!(!p.can_castle(60, true));
        p.squares[8] = b'P';
        assert_eq!(p.moves().iter().filter(|m| m.promotion != 0).count(), 4);
    }

    #[test]
    fn facts_follow_moves_and_are_available_without_moves() {
        for legal in [0, 1] {
            with_buffer(|buf| {
                buf[..64].fill(0);
                buf[0] = b'k';
                buf[8] = b'R';
                buf[63] = b'K';
            });
            let count = game_board_moves(1, 1, 0, -1, legal);
            assert_eq!(count > 0, legal != 0);
            let end = count as usize * 4;
            with_buffer(|buf| assert_eq!(&buf[end..end + 6], &[1, 0, 0, 2, 3, 16]));
        }
    }

    #[test]
    fn chess_bishop_colours_and_sides() {
        let mut p = Position {
            squares: [0; 64],
            black: false,
            thai: false,
            castle: 0,
            ep: -1,
        };
        p.squares[60] = b'K';
        p.squares[4] = b'k';
        assert!(p.insufficient());
        p.squares[2] = b'B';
        assert!(p.insufficient());
        p.squares[11] = b'B';
        assert!(!p.insufficient());
        p.squares[11] = b'b';
        assert!(p.insufficient());
        p.squares[12] = b'N';
        assert!(!p.insufficient());
        p.squares[12] = b'b';
        assert!(!p.insufficient());
    }

    #[test]
    fn makruk_honour_limits_and_eligibility() {
        let mut p = Position {
            squares: [0; 64],
            black: false,
            thai: true,
            castle: 0,
            ep: -1,
        };
        p.squares[60] = b'K';
        p.squares[4] = b'k';
        assert_eq!(p.honour(), [1, 0, 0, 0, 0]);
        for (i, (piece, limit)) in [
            (b'M', 64),
            (b'N', 64),
            (b'N', 32),
            (b'S', 44),
            (b'S', 22),
            (b'R', 16),
            (b'R', 8),
        ]
        .into_iter()
        .enumerate()
        {
            p.squares[i + 8] = piece;
            assert_eq!(p.honour(), [0, 0, 2, i as u8 + 3, limit]);
        }
        p.squares[32] = b'r';
        assert_eq!(p.honour()[1], 2);
        p.squares[31] = b'p';
        assert_eq!(p.honour(), [0; 5]);
    }

    #[test]
    fn makruk_promotes_and_counts() {
        let mut p = Position {
            squares: [0; 64],
            black: false,
            thai: true,
            castle: 0,
            ep: -1,
        };
        p.squares[60] = b'K';
        p.squares[4] = b'k';
        p.squares[8] = b's';
        p.squares[24] = b'P';
        assert!(!p.countable());
        let m = p.moves().into_iter().find(|m| m.from == 24).unwrap();
        p = p.after(m);
        assert_eq!(p.squares[16], b'F');
        // After White promotes, Black is on move and ahead by 100. Only White
        // may start the honour count when it gets the turn back.
        assert!(p.black);
        assert!(!p.countable());
        assert!(Position { black: false, ..p }.countable());
        assert_eq!(p.score(false, false), -100);
    }
}
