//! Deterministic table bot strategies. Styles 0,1,2 = easy, bold, hard.
//! Random draws are supplied by the host; no hidden RNG state is kept here.
mod board;
mod dummy;
mod pok;
mod stumps;
use crate::with_buffer;

const LINES: [[usize; 3]; 8] = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
];

fn finish(board: &[u8], mark: u8) -> Option<usize> {
    for line in LINES {
        if line.iter().filter(|&&i| board[i] == mark).count() == 2 {
            if let Some(index) = line.into_iter().find(|&i| board[i] == 0) {
                return Some(index);
            }
        }
    }
    None
}
fn minimax(board: &mut [u8], mark: u8) -> (i32, usize) {
    if LINES
        .iter()
        .any(|l| l.iter().all(|&i| board[i] == 3 - mark))
    {
        return (-1, 0);
    }
    let mut best = (-2, 0);
    for index in 0..9 {
        if board[index] != 0 {
            continue;
        }
        board[index] = mark;
        let score = -minimax(board, 3 - mark).0;
        board[index] = 0;
        if score > best.0 {
            best = (score, index);
        }
        if score == 1 {
            break;
        }
    }
    if best.0 == -2 {
        (0, 0)
    } else {
        best
    }
}

#[no_mangle]
pub extern "C" fn game_xo(style: u32, mark: u32, roll: u32) -> i32 {
    if !(1..=2).contains(&mark) {
        return -1;
    }
    with_buffer(|buf| {
        let board = &mut buf[..9];
        let Some(any) = (0..9).filter(|&i| board[i] == 0).nth(roll as usize) else {
            return -1;
        };
        if style == 0 {
            return any as i32;
        }
        let mark = mark as u8;
        if let Some(cell) = finish(board, mark).or_else(|| finish(board, 3 - mark)) {
            return cell as i32;
        }
        if style == 1 {
            return any as i32;
        }
        if board.iter().all(|&v| v == 0) {
            return 4;
        }
        minimax(board, mark).1 as i32
    })
}

// The spy's public accusation ballot never depends on whether the target is the spy.
#[no_mangle]
pub extern "C" fn game_spy(style: u32, decision: u32, roll: u32) -> u32 {
    let chances = [
        [450, 700, 900],
        [500, 650, 400],
        [80, 200, 350],
        [200, 350, 500],
    ];
    u32::from(roll < chances[decision.min(3) as usize][style.min(2) as usize])
}

// Each row stores the counts of four fruit types. The first rows are baskets in
// play order, followed by stumps. Store = -1, steal = opponent index, otherwise
// return the negated total weight minus one for a single bounded host draw.
#[no_mangle]
pub extern "C" fn game_stumps(players: u32, me: u32, roll: u32, draw: i32) -> i32 {
    if !(3..=6).contains(&players) || me >= players {
        return -1;
    }
    with_buffer(|buf| {
        let total = |i: u32| {
            buf[4 * i as usize..4 * i as usize + 4]
                .iter()
                .map(|&v| i32::from(v))
                .sum::<i32>()
        };
        if total(me) >= 5 && roll < 35 {
            return -1;
        }
        let mut best = if me == 0 { 1 } else { 0 };
        for i in 0..players {
            if i != me && total(i) > total(best) {
                best = i;
            }
        }
        if roll < 55 && total(best) >= 4 {
            return best as i32;
        }
        let mut weight = 0;
        for i in 0..players - 1 {
            weight += total(players + i) + 1;
            if draw >= 0 && draw < weight {
                return i as i32;
            }
        }
        -weight - 1
    })
}

#[no_mangle]
pub extern "C" fn game_pok_amount(style: u32, chips: f64, min: u32, max: u32, roll: u32) -> u32 {
    let options = [[10, 20, 30, 0], [100, 150, 200, 0], [20, 50, 50, 100]];
    let amount = options[style.min(2) as usize][roll.min(3) as usize]
        .min(max)
        .min(chips as u32);
    if amount >= min {
        amount
    } else {
        0
    }
}

#[no_mangle]
pub extern "C" fn game_pok_cut(style: u32, roll: u32) -> u32 {
    u32::from(roll >= if style == 2 { 20 } else { 35 })
}

// Decision after two cards: -1 = catch, 0 = stand, 100 = draw.
// Other values are probabilities out of 100 (dealer: 1 in 2).
#[no_mangle]
pub extern "C" fn game_pok_draw(style: u32, a: u32, b: u32, mult: u32, group: u32) -> i32 {
    let rank = |c: u32| c / 4;
    let value = |c: u32| if rank(c) >= 10 { 0 } else { rank(c) };
    let pts = (value(a) + value(b)) % 10;
    let deng = mult > 1 && (a % 4 == b % 4 || rank(a) == rank(b));
    match style {
        0 if pts <= 3 => 100,
        0 if pts <= 6 => 35,
        1 if pts <= 5 => 100,
        1 if pts == 6 => 30,
        2 if pts <= 3 || (pts == 4 && !deng) => 100,
        2 if pts == 5 && !deng => 45,
        3 if group != 0 && (pts >= 5 || (pts == 4 && deng)) => -1,
        3 if pts <= 4 => 100,
        3 if pts == 5 => 50,
        _ => 0,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn perfect_xo_draws_and_takes_first_win() {
        assert_eq!(minimax(&mut [0; 9], 1).0, 0);
        with_buffer(|b| b[..9].copy_from_slice(&[1, 1, 0, 2, 2, 0, 0, 0, 0]));
        assert_eq!(game_xo(0, 1, 1), 5);
        assert_eq!(game_xo(2, 1, 1), 2);
        assert_eq!(game_xo(2, 2, 0), 5);
        assert_eq!(game_xo(2, 1, 6), -1);
    }
    #[test]
    fn stumps_ties_and_weight_bounds() {
        with_buffer(|b| {
            b[..20].copy_from_slice(&[5, 0, 0, 0, 4, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0])
        });
        assert_eq!(game_stumps(3, 0, 34, -1), -1);
        assert_eq!(game_stumps(3, 0, 35, -1), 1);
        assert_eq!(game_stumps(3, 0, 55, -1), -5);
        assert_eq!(game_stumps(3, 0, 55, 0), 0);
        assert_eq!(game_stumps(3, 0, 55, 1), 1);
    }
    #[test]
    fn decision_thresholds() {
        for style in 0..3 {
            let agree = [500, 650, 400][style as usize];
            assert_eq!(game_spy(style, 1, agree - 1), 1);
            assert_eq!(game_spy(style, 1, agree), 0);
        }
        assert_eq!(game_pok_amount(2, 49., 10, 100, 1), 49);
        assert_eq!(game_pok_amount(1, 5., 10, 100, 1), 0);
        assert_eq!(game_pok_cut(2, 19), 0);
        assert_eq!(game_pok_cut(2, 20), 1);
        assert_eq!(game_pok_draw(3, 8, 9, 2, 1), -1);
        assert_eq!(game_pok_draw(3, 8, 9, 1, 1), 100);
        assert_eq!(game_pok_draw(2, 8, 13, 2, 0), 45);
    }
}
