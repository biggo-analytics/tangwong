//! Dummy bot. Cards use (ordinal * 4 + suit), so A follows K. Only the bot's
//! hand, the public pile and melds cross the boundary. No stock/opponent cards.
use crate::with_buffer;

type Cards = Vec<u8>;
type Table = Vec<Cards>;

fn points(c: u8) -> i32 {
    match c {
        11 | 48 => 50,
        56..=59 => 15,
        40..=55 => 10,
        _ => 5,
    }
}

fn sum(cards: &[u8]) -> i32 {
    cards.iter().copied().map(points).sum()
}

fn melds(c: u8, pool: &[u8]) -> Table {
    let mut out = Vec::new();
    let peers: Cards = pool
        .iter()
        .copied()
        .filter(|&k| k != c && k / 4 == c / 4)
        .collect();
    for (i, &a) in peers.iter().enumerate() {
        for (j, &b) in peers.iter().enumerate().skip(i + 1) {
            out.push(vec![c, a, b]);
            for &d in &peers[j + 1..] {
                out.push(vec![c, a, b, d]);
            }
        }
    }
    let mut lo = c;
    let mut hi = c;
    while pool.contains(&(lo - 4)) {
        lo -= 4;
    }
    while pool.contains(&(hi + 4)) {
        hi += 4;
    }
    for start in (lo..=c).step_by(4) {
        for end in (c.max(start + 8)..=hi).step_by(4) {
            out.push((start..=end).step_by(4).collect());
        }
    }
    out
}

fn extend(c: u8, meld: &[u8], pool: &[u8]) -> Option<Cards> {
    if meld.len() < 3 {
        return None;
    }
    if meld[0] / 4 == meld[1] / 4 {
        return (meld.len() == 3 && c / 4 == meld[0] / 4).then(|| vec![c]);
    }
    if meld[0] % 4 != c % 4 {
        return None;
    }
    let lo = *meld.iter().min()?;
    let hi = *meld.iter().max()?;
    let missing = if c < lo {
        c + 4..lo
    } else if c > hi {
        hi + 4..c
    } else {
        return None;
    };
    let mut cards = vec![c];
    for need in missing.step_by(4) {
        if !pool.contains(&need) {
            return None;
        }
        cards.push(need);
    }
    Some(cards)
}

#[derive(Default)]
struct Plan {
    melds: Table,
    layoffs: Vec<(usize, Cards)>,
    last: u8,
}

fn without(cards: &[u8], take: &[u8]) -> Cards {
    cards
        .iter()
        .copied()
        .filter(|c| !take.contains(c))
        .collect()
}

// Try layoffs before new melds. Each branch removes at least one card and
// shares a single bounded search budget with all pickup alternatives.
fn cover(hand: &[u8], table: &mut Table, budget: &mut i32) -> Option<Plan> {
    let Some(&first) = hand.first() else {
        return Some(Plan::default());
    };
    *budget -= 1;
    if *budget < 0 {
        return None;
    }
    for i in 0..table.len() {
        if let Some(group) = extend(first, &table[i], &hand[1..]) {
            let size = table[i].len();
            table[i].extend_from_slice(&group);
            let sub = cover(&without(hand, &group), table, budget);
            table[i].truncate(size);
            if let Some(mut p) = sub {
                p.layoffs.insert(0, (i, group));
                return Some(p);
            }
        }
    }
    for meld in melds(first, hand) {
        let left = without(hand, &meld);
        table.push(meld);
        let sub = cover(&left, table, budget);
        let group = table.pop()?;
        if let Some(mut p) = sub {
            p.melds.insert(0, group);
            return Some(p);
        }
    }
    None
}

fn knock(hand: &[u8], table: &mut Table, budget: &mut i32) -> Option<Plan> {
    let mut order = hand.to_vec();
    order.sort_by_key(|&c| points(c));
    let mut best = None;
    let mut maximum = -1;
    for last in order {
        let mut left = without(hand, &[last]);
        left.sort_unstable();
        if let Some(mut plan) = cover(&left, table, budget) {
            let value = sum(&left) + if points(last) == 50 { 50 } else { 0 };
            if value > maximum {
                maximum = value;
                plan.last = last;
                best = Some(plan);
            }
        }
        if *budget < 0 {
            break;
        }
    }
    best
}

// A discard either completes a set or belongs to a three-card window of
// a run. Longer runs contain one of those windows too. Aces are high only.
fn completes_meld(c: u8, pile: &[u8]) -> bool {
    pile.iter().filter(|&&k| k / 4 == c / 4).nth(1).is_some()
        || (pile.contains(&(c - 4)) && (pile.contains(&(c - 8)) || pile.contains(&(c + 4))))
        || (pile.contains(&(c + 4)) && pile.contains(&(c + 8)))
}

// A single discard cannot bridge a gap. Only the missing suit of a set
// or a neighbour at the end of a run qualifies.
fn immediate_layoff(c: u8, meld: &[u8]) -> bool {
    if meld.len() < 3 {
        return false;
    }
    if meld[0] / 4 == meld[1] / 4 {
        return meld.len() == 3 && c / 4 == meld[0] / 4;
    }
    meld[0] % 4 == c % 4
        && (meld.iter().min() == Some(&(c + 4)) || meld.iter().max() == Some(&(c - 4)))
}

fn discard(hand: &[u8], pile: &[u8], table: &Table) -> u8 {
    let mut best = hand[0];
    let mut maximum = i32::MIN;
    for &c in hand {
        let near = |k: u8| k / 4 == c / 4 || (k % 4 == c % 4 && k.abs_diff(c) <= 8);
        let mut value = points(c);
        if value == 50 {
            value -= 200;
        }
        if table.iter().any(|m| immediate_layoff(c, m)) {
            value -= 60;
        }
        if completes_meld(c, pile) {
            value -= 80;
        }
        value -= 12 * hand.iter().filter(|&&k| k != c && near(k)).count() as i32;
        if pile
            .iter()
            .enumerate()
            .any(|(i, &k)| (i == 0 || points(k) == 50) && near(k))
        {
            value -= 25;
        }
        if value > maximum {
            maximum = value;
            best = c;
        }
    }
    best
}

fn list(out: &mut Cards, cards: &[u8]) {
    out.push(cards.len() as u8);
    out.extend_from_slice(cards);
}
fn pack(plan: Plan, pick: Option<(usize, &[u8])>) -> Cards {
    let mut out = vec![1, plan.last];
    if let Some((at, take)) = pick {
        out.push(at as u8);
        list(&mut out, take);
    } else {
        out.push(255);
    }
    out.push(plan.melds.len() as u8);
    for mut m in plan.melds {
        m.sort_unstable();
        list(&mut out, &m);
    }
    out.push(plan.layoffs.len() as u8);
    for (i, group) in plan.layoffs {
        out.push(i as u8);
        list(&mut out, &group);
    }
    out
}

fn play(
    hand: &[u8],
    pile: &[u8],
    table: &mut Table,
    style: u32,
    born: bool,
    meld_before_born: bool,
) -> Cards {
    if let Some(p) = knock(hand, table, &mut 30_000) {
        return pack(p, None);
    }
    if born {
        for (i, m) in table.iter().enumerate() {
            for &c in hand {
                if let Some(group) = extend(c, m, hand) {
                    if hand.len() >= group.len() + 2 {
                        let mut out = vec![2, i as u8];
                        list(&mut out, &group);
                        return out;
                    }
                }
            }
        }
    }
    if born || meld_before_born {
        let mut best = Vec::new();
        let mut maximum = 0;
        for &c in hand {
            for group in melds(c, hand) {
                let value = sum(&group);
                if hand.len() >= group.len() + 2 && value > maximum {
                    maximum = value;
                    best = group;
                }
            }
        }
        if maximum > 0 && !(style == 2 && maximum < 20 && hand.len() > 5) {
            best.sort_unstable();
            let mut out = vec![3];
            list(&mut out, &best);
            return out;
        }
    }
    vec![4, discard(hand, pile, table)]
}

fn pickup(hand: &[u8], pile: &[u8], table: &mut Table, style: u32, last: bool, head: i32) -> Cards {
    let mut budget = 30_000;
    let mut best = vec![if last { 5 } else { 6 }];
    let mut maximum = 0;
    let depth = match style {
        0 => 1,
        1 => 3,
        _ => 6,
    };
    for (extra, at) in (0..pile.len()).rev().take(depth).enumerate() {
        let mut pool = hand.to_vec();
        pool.extend_from_slice(&pile[at + 1..]);
        let target = pile[at];
        for mut m in melds(target, &pool) {
            m.sort_unstable();
            let take = without(&m, &[target]);
            if !take.iter().any(|k| hand.contains(k)) {
                continue;
            }
            let rest = without(&pool, &take);
            if rest.is_empty() {
                continue;
            }
            if budget >= 0 {
                table.push(m.clone());
                let result = knock(&rest, table, &mut budget);
                table.pop();
                if let Some(p) = result {
                    return pack(p, Some((at, &take)));
                }
            }
            let gain = sum(&m) + if at == 0 { head } else { 0 }
                - extra as i32 * if style == 2 { 6 } else { 9 };
            if !last && gain > maximum {
                maximum = gain;
                best = vec![7, at as u8];
                list(&mut best, &take);
            }
        }
    }
    best
}

#[no_mangle]
pub extern "C" fn game_dummy(
    step: u32,
    style: u32,
    born: u32,
    meld_before_born: u32,
    head: u32,
) -> u32 {
    with_buffer(|buf| {
        let mut seen = 0u64;
        let mut pos = 0;
        let input = &buf[..];
        let mut read = || -> Option<&[u8]> {
            let len = input[pos] as usize;
            pos += 1;
            let cards = &input[pos..pos + len];
            for &c in cards {
                if !(8..60).contains(&c) || seen & (1u64 << c) != 0 {
                    return None;
                }
                seen |= 1u64 << c;
            }
            pos += len;
            Some(cards)
        };
        let Some(hand) = read() else {
            return 0;
        };
        let Some(pile) = read() else {
            return 0;
        };
        // A real discard needs only borrowed slices. Avoid building the
        // mutable search table and allocating a response for two flags.
        if step == 4 {
            let [card] = hand else {
                return 0;
            };
            let full = completes_meld(*card, pile);
            let mut mi = false;
            loop {
                let Some(m) = read() else {
                    return 0;
                };
                if m.is_empty() {
                    break;
                }
                if !mi {
                    mi = immediate_layoff(*card, m);
                }
            }
            buf[..pos].fill(0);
            return u32::from(full) | (u32::from(mi) << 1);
        }
        let mut table = Vec::new();
        loop {
            let Some(m) = read() else {
                return 0;
            };
            if m.is_empty() {
                break;
            }
            table.push(m.to_vec());
        }
        let out = if step == 3 && !hand.is_empty() {
            vec![4, discard(hand, pile, &table)]
        } else if step == 0 {
            if hand.is_empty() {
                return 0;
            }
            play(
                hand,
                pile,
                &mut table,
                style,
                born != 0,
                meld_before_born != 0,
            )
        } else {
            pickup(
                hand,
                pile,
                &mut table,
                style,
                step == 2,
                head.min(200) as i32,
            )
        };
        // Do not retain the bot's hand or any unused input in shared scratch.
        buf[..pos].fill(0);
        buf[..out.len()].copy_from_slice(&out);
        out.len() as u32
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn discard_matches_all_melds() {
        for c in 8..60 {
            for a in 8..60 {
                for b in a + 1..60 {
                    if a != c && b != c {
                        let full = completes_meld(c, &[a, b]);
                        assert_eq!(full, !melds(c, &[a, b]).is_empty());
                    }
                }
            }
        }
        for m in [&[20, 24, 28], &[20, 21, 22]] {
            for c in 8..60 {
                if !m.contains(&c) {
                    assert_eq!(immediate_layoff(c, m), extend(c, m, &[]).is_some());
                }
            }
        }
        with_buffer(|buf| buf[..10].copy_from_slice(&[1, 16, 2, 17, 18, 3, 20, 24, 28, 0]));
        assert_eq!(game_dummy(4, 0, 0, 0, 0), 3);
        with_buffer(|buf| assert_eq!(&buf[..10], &[0; 10]));
    }

    #[test]
    fn early_meld_does_not_allow_early_layoff() {
        let mut table = vec![vec![21, 25, 29]]; // 5H, 6H, 7H
        let hand = [17, 44, 45, 46, 8, 30, 39, 57]; // 4H and three jacks
        assert_eq!(play(&hand, &[], &mut table, 2, false, false)[0], 4);
        assert_eq!(
            play(&hand, &[], &mut table, 2, false, true),
            [3, 3, 44, 45, 46]
        );
        assert_eq!(play(&hand, &[], &mut table, 2, true, true), [2, 0, 1, 17]);
    }

    #[test]
    fn dummy_plan_and_bridge() {
        assert_eq!(extend(12, &[20, 24, 28], &[16]), Some(vec![12, 16]));
        assert_eq!(extend(12, &[20, 24, 28], &[]), None);
        assert_eq!(
            cover(&[12, 16, 20], &mut vec![], &mut 0).map(|p| p.last),
            None
        );
        assert_eq!(
            play(&[12, 16, 20, 28], &[], &mut vec![], 1, false, false),
            [1, 28, 255, 1, 3, 12, 16, 20, 0]
        );
        assert_eq!(
            pickup(&[12, 16, 28], &[20], &mut vec![], 0, false, 50),
            [1, 28, 0, 2, 12, 16, 0, 0]
        );
        assert_eq!(pickup(&[12, 16, 28], &[], &mut vec![], 0, true, 0), [5]);
        assert_eq!(discard(&[11, 48, 56], &[], &vec![]), 56);
    }
}
