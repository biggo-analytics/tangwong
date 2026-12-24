//! Thai checkers. Traversal order is part of the game: it assigns the supplied
//! RNG draws to root moves and decides ties and the first move on a timeout.
use crate::with_buffer;
use std::cmp::Reverse;

type Board = [u8; 64];
const DIRECTIONS: [(i8, i8); 4] = [(-1, -1), (-1, 1), (1, -1), (1, 1)];
const WIN: i32 = 100_000;

// A side starts with eight men. Promotion replaces one man, so even a chain
// that takes the entire opposing side fits in these fixed-size arrays.
#[derive(Copy, Clone, Default, Debug)]
struct Move {
    path: [u8; 9],
    caps: [u8; 8],
    len: u8,
    taken: u8,
}

impl Move {
    fn start(from: u8) -> Self {
        let mut m = Move::default();
        m.path[0] = from;
        m.len = 1;
        m
    }

    fn to(self) -> u8 {
        self.path[self.len as usize - 1]
    }

    fn land(mut self, to: u8) -> Self {
        self.path[self.len as usize] = to;
        self.len += 1;
        self
    }

    fn jump(mut self, cap: u8, to: u8) -> Self {
        self.caps[self.taken as usize] = cap;
        self.taken += 1;
        self.land(to)
    }
}

fn valid(board: &Board) -> bool {
    let mut pieces = [0; 2];
    for &p in board {
        if p > 4 {
            return false;
        }
        if p != 0 {
            pieces[side(p) as usize] += 1;
        }
    }
    pieces[0] <= 8 && pieces[1] <= 8
}

fn side(piece: u8) -> u8 {
    (piece - 1) & 1
}

fn crowned(piece: u8, to: u8) -> bool {
    piece <= 2 && to / 8 == side(piece) * 7
}

fn directions(piece: u8) -> &'static [(i8, i8)] {
    match piece {
        1 => &DIRECTIONS[..2],
        2 => &DIRECTIONS[2..],
        _ => &DIRECTIONS,
    }
}

fn shift(pos: u8, (dr, dc): (i8, i8)) -> Option<u8> {
    let r = (pos / 8) as i8 + dr;
    let c = (pos % 8) as i8 + dc;
    ((0..8).contains(&r) && (0..8).contains(&c)).then(|| (r * 8 + c) as u8)
}

// The moving piece has left its starting square. Captured pieces still block
// the diagonal until the entire move is complete, even if the king turns back.
fn captures(board: &Board, piece: u8, m: Move, moves: &mut Vec<Move>) {
    let mut continued = false;
    for &dir in directions(piece) {
        let mut square = shift(m.to(), dir);
        while let Some(cap) = square {
            let target = board[cap as usize];
            if target == 0 && piece > 2 {
                square = shift(cap, dir);
                continue;
            }
            if target == 0
                || side(target) == side(piece)
                || m.caps[..m.taken as usize].contains(&cap)
            {
                break;
            }
            // A king can approach from afar but lands immediately behind the piece.
            let Some(to) = shift(cap, dir) else { break };
            if board[to as usize] != 0 {
                break;
            }
            continued = true;
            let next = m.jump(cap, to);
            if crowned(piece, to) {
                moves.push(next);
            } else {
                captures(board, piece, next, moves);
            }
            break;
        }
    }
    if !continued && m.taken > 0 {
        moves.push(m);
    }
}

fn legal(board: &Board, seat: u8, moves: &mut Vec<Move>) {
    moves.clear();
    let mut work = *board;
    for (from, &piece) in board.iter().enumerate() {
        if piece != 0 && side(piece) == seat {
            work[from] = 0;
            captures(&work, piece, Move::start(from as u8), moves);
            work[from] = piece;
        }
    }
    if !moves.is_empty() {
        return;
    }
    for (from, &piece) in board.iter().enumerate() {
        if piece == 0 || side(piece) != seat {
            continue;
        }
        for &dir in directions(piece) {
            let mut square = shift(from as u8, dir);
            while let Some(to) = square {
                if board[to as usize] != 0 {
                    break;
                }
                moves.push(Move::start(from as u8).land(to));
                if piece <= 2 {
                    break;
                }
                square = shift(to, dir);
            }
        }
    }
}

fn play(board: &Board, m: Move) -> Board {
    let mut after = *board;
    let from = m.path[0] as usize;
    let piece = board[from];
    after[from] = 0;
    for &cap in &m.caps[..m.taken as usize] {
        after[cap as usize] = 0;
    }
    after[m.to() as usize] = if crowned(piece, m.to()) {
        piece + 2
    } else {
        piece
    };
    after
}

fn evaluate(board: &Board, me: u8) -> i32 {
    let mut score = 0;
    for (i, &piece) in board.iter().enumerate() {
        if piece == 0 {
            continue;
        }
        let row = (i / 8) as i32;
        let climbed = if side(piece) == 0 { 7 - row } else { row };
        let mut value = if piece > 2 { 300 } else { 100 + climbed * 4 };
        if (2..=5).contains(&(i % 8)) && (2..=5).contains(&row) {
            value += 6;
        }
        score += if side(piece) == me { value } else { -value };
    }
    score
}

// Reuse one move list per depth across the entire turn. Only the current
// path is on the call stack and each root move gets the same search budget.
#[derive(Default)]
struct Search {
    me: u8,
    left: usize,
    levels: [Vec<Move>; 6],
}

impl Search {
    fn search(
        &mut self,
        board: &Board,
        seat: u8,
        depth: usize,
        mut alpha: i32,
        mut beta: i32,
    ) -> i32 {
        if self.left == 0 {
            return evaluate(board, self.me);
        }
        self.left -= 1;
        let maximizing = seat == self.me;
        let moves = &mut self.levels[depth];
        legal(board, seat, moves);
        if moves.is_empty() {
            let win = WIN + depth as i32;
            return if maximizing { -win } else { win };
        }
        if depth == 0 {
            return evaluate(board, self.me);
        }
        // Stable order matters when the budget runs out part way through a branch.
        moves.sort_by_key(|m| Reverse(m.taken));
        let mut best = if maximizing { i32::MIN } else { i32::MAX };
        for i in 0..moves.len() {
            let next = play(board, self.levels[depth][i]);
            let score = self.search(&next, 1 - seat, depth - 1, alpha, beta);
            if maximizing {
                best = best.max(score);
                alpha = alpha.max(best);
            } else {
                best = best.min(score);
                beta = beta.min(best);
            }
            if alpha >= beta {
                break;
            }
        }
        best
    }

    // Scores are exact sixteenths so hos_pick can add the original draw
    // (tenths for easy, whole points for the other two styles).
    fn score(&mut self, board: &Board, m: Move, count: usize, level: u32) -> i32 {
        if level == 0 || (level > 1 && count == 1) {
            return 0;
        }
        let after = play(board, m);
        if level == 1 {
            let replies = &mut self.levels[0];
            legal(&after, 1 - self.me, replies);
            let worst = replies.iter().map(|m| m.taken).max().unwrap_or(0);
            let from = m.path[0];
            let piece = board[from as usize];
            let promotion = if crowned(piece, m.to()) { 4 } else { 0 };
            let advance = if piece > 2 { 0 } else { from.abs_diff(m.to()) };
            return (m.taken as i32 * 10 + promotion - worst as i32 * 7) * 16 + advance as i32;
        }
        let (depth, budget) = if level == 2 { (3, 4_000) } else { (6, 60_000) };
        self.left = (budget / count).max(1);
        self.search(&after, 1 - self.me, depth - 1, i32::MIN, i32::MAX) * 16
    }
}

// Wire layout: 4-byte header (RNG bound, divisor, reserved), then 24 bytes
// per move (two lengths, 9 path bytes, 8 capture bytes, RNG draw, signed score).
const ROW: usize = 24;

#[no_mangle]
pub extern "C" fn hos_generate(seat: u32, level: u32) -> u32 {
    with_buffer(|buf| {
        let mut board = [0; 64];
        board.copy_from_slice(&buf[..64]);
        if seat > 1 || level > 3 || !valid(&board) {
            return 0;
        }
        let mut moves = Vec::new();
        legal(&board, seat as u8, &mut moves);
        if moves.len() > (buf.len() - 4) / ROW {
            return 0;
        }
        let bound = match level {
            1 => 30,
            2 if moves.len() > 1 => 41,
            3 if moves.len() > 1 => 5,
            _ => 0,
        };
        buf[..4].copy_from_slice(&[bound, if level == 1 { 10 } else { 1 }, 0, 0]);
        let mut search = Search {
            me: seat as u8,
            ..Search::default()
        };
        for (&m, row) in moves
            .iter()
            .zip(buf[4..].as_chunks_mut::<ROW>().0.iter_mut())
        {
            row[0] = m.len;
            row[1] = m.taken;
            row[2..11].copy_from_slice(&m.path);
            row[11..19].copy_from_slice(&m.caps);
            row[19] = 0;
            row[20..24].copy_from_slice(&search.score(&board, m, moves.len(), level).to_le_bytes());
        }
        moves.len() as u32
    })
}

// The host has filled byte 19 of each row from the game SDK's RNG. Retain
// the first tied move, including when a negative score is the best available.
#[no_mangle]
pub extern "C" fn hos_pick(count: u32) -> u32 {
    with_buffer(|buf| {
        let mut high = f64::NEG_INFINITY;
        let mut best = 0;
        let divisor = f64::from(buf[1].max(1));
        for (i, row) in buf[4..]
            .as_chunks::<ROW>()
            .0
            .iter()
            .take(count as usize)
            .enumerate()
        {
            let base = i32::from_le_bytes([row[20], row[21], row[22], row[23]]);
            let score = f64::from(base) / 16.0 + f64::from(row[19]) / divisor;
            if score > high {
                high = score;
                best = i as u32;
            }
        }
        best
    })
}

// Called only with a move selected by matching a complete legal path. The
// captured squares come from hos_generate, never from a client message.
#[no_mangle]
pub extern "C" fn hos_play(from: u32, to: u32, count: u32) -> u32 {
    with_buffer(|buf| {
        if from >= 64 || to >= 64 || count > 8 || !(1..=4).contains(&buf[from as usize]) {
            return 0;
        }
        let mut board = [0; 64];
        board.copy_from_slice(&buf[..64]);
        let mut m = Move::start(from as u8).land(to as u8);
        let caps = &buf[64..64 + count as usize];
        if caps.iter().any(|&i| i >= 64) {
            return 0;
        }
        m.taken = count as u8;
        m.caps[..caps.len()].copy_from_slice(caps);
        buf[..64].copy_from_slice(&play(&board, m));
        1
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn board(pieces: &[(usize, u8)]) -> Board {
        let mut b = [0; 64];
        for &(i, p) in pieces {
            b[i] = p;
        }
        b
    }

    fn generate(b: &Board, seat: u32, level: u32) -> u32 {
        with_buffer(|buf| buf[..64].copy_from_slice(b));
        hos_generate(seat, level)
    }

    #[test]
    fn forward_capture_chain_crowns_and_stops() {
        let b = board(&[(49, 1), (42, 2), (28, 2), (14, 2), (8, 2)]);
        let mut moves = Vec::new();
        legal(&b, 0, &mut moves);
        assert_eq!(moves.len(), 1);
        let m = moves[0];
        assert_eq!(&m.path[..m.len as usize], &[49, 35, 21, 7]);
        assert_eq!(&m.caps[..m.taken as usize], &[42, 28, 14]);
        assert_eq!(play(&b, m), board(&[(7, 3), (8, 2)]));
        let b = board(&[(19, 1), (10, 2), (12, 2), (30, 2)]);
        legal(&b, 0, &mut moves);
        assert_eq!(moves.len(), 2);
        assert_eq!(moves[0].to(), 1);
        assert_eq!(moves[1].to(), 5);
    }

    #[test]
    fn kings_must_land_immediately_behind_a_capture_and_cannot_pass_it_again() {
        let b = board(&[(56, 3), (35, 2), (46, 2)]);
        let mut moves = Vec::new();
        legal(&b, 0, &mut moves);
        assert_eq!(moves.len(), 1);
        assert_eq!(&moves[0].path[..3], &[56, 28, 55]);
        assert_eq!(play(&b, moves[0]), board(&[(55, 3)]));
        legal(&board(&[(35, 3), (26, 2), (44, 2)]), 0, &mut moves);
        assert_eq!(moves.len(), 2);
        assert!(moves.iter().all(|m| m.taken == 1));
        legal(&board(&[(35, 3)]), 0, &mut moves);
        assert_eq!(moves.len(), 13);
    }

    #[test]
    fn deterministic_noise_and_play_buffer() {
        let forced = board(&[(56, 3), (35, 2), (46, 2)]);
        for (level, bound) in [(0, 0), (1, 30), (2, 0), (3, 0)] {
            assert_eq!(generate(&forced, 0, level), 1);
            with_buffer(|buf| {
                assert_eq!(buf[0], bound);
                assert_eq!(&buf[4..9], &[3, 2, 56, 28, 55]);
                assert_eq!(&buf[15..17], &[35, 46]);
            });
        }
        let two = board(&[(35, 1), (8, 2)]);
        for (level, bound) in [(1, 30), (2, 41), (3, 5)] {
            assert_eq!(generate(&two, 0, level), 2);
            with_buffer(|buf| assert_eq!(buf[0], bound));
        }
        with_buffer(|buf| {
            buf[..64].copy_from_slice(&forced);
            buf[64..66].copy_from_slice(&[35, 46]);
        });
        assert_eq!(hos_play(56, 55, 2), 1);
        with_buffer(|buf| assert_eq!(&buf[..64], &board(&[(55, 3)])));
    }

    #[test]
    fn picks_first_tie_and_adds_noise_in_the_correct_units() {
        with_buffer(|buf| {
            buf[..4 + 2 * ROW].fill(0);
            buf[1] = 10;
            buf[24..28].copy_from_slice(&(-16_i32).to_le_bytes());
            buf[48..52].copy_from_slice(&(-32_i32).to_le_bytes());
            buf[47] = 10;
        });
        assert_eq!(hos_pick(2), 0);
        with_buffer(|buf| buf[47] = 11);
        assert_eq!(hos_pick(2), 1);
    }

    #[test]
    fn search_respects_budget_and_orders_wins_before_static_evaluations() {
        let b = board(&[(35, 3), (8, 2)]);
        assert_eq!(evaluate(&b, 0), 306 - 104);
        assert_eq!(evaluate(&b, 0), -evaluate(&b, 1));
        let mut search = Search {
            left: 4,
            ..Search::default()
        };
        search.search(&b, 0, 5, i32::MIN, i32::MAX);
        assert_eq!(search.left, 0);
        assert_eq!(search.search(&b, 0, 5, i32::MIN, i32::MAX), evaluate(&b, 0));
        search.left = 2;
        assert_eq!(search.search(&[0; 64], 0, 3, i32::MIN, i32::MAX), -WIN - 3);
        assert_eq!(search.search(&[0; 64], 1, 5, i32::MIN, i32::MAX), WIN + 5);
    }

    #[test]
    fn malformed_inputs_cannot_overflow_a_chain_or_index_outside_the_board() {
        assert_eq!(generate(&[1; 64], 0, 1), 0);
        assert_eq!(generate(&board(&[(63, 5)]), 0, 1), 0);
        assert_eq!(generate(&board(&[(35, 1)]), 2, 0), 0);
        assert_eq!(generate(&board(&[(35, 1)]), 0, 4), 0);
        assert_eq!(hos_play(64, 1, 0), 0);
        assert_eq!(hos_play(35, 1, 9), 0);
        with_buffer(|buf| buf[64] = 64);
        assert_eq!(hos_play(35, 1, 1), 0);
    }
}
