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
#[cfg(feature = "worker")]
fn completes_meld(c: u8, pile: &[u8]) -> bool {
    pile.iter().filter(|&&k| k / 4 == c / 4).nth(1).is_some()
        || (pile.contains(&(c - 4)) && (pile.contains(&(c - 8)) || pile.contains(&(c + 4))))
        || (pile.contains(&(c + 4)) && pile.contains(&(c + 8)))
}

// A single discard cannot bridge a gap. Only the missing suit of a set
// or a neighbour at the end of a run qualifies.
#[cfg(feature = "worker")]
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

#[cfg(feature = "worker")]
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

#[cfg(feature = "worker")]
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

#[cfg(feature = "worker")]
fn pickup(hand: &[u8], pile: &[u8], table: &mut Table, style: u32, last: bool, head: i32) -> Cards {
    let depth = match style {
        0 => 1,
        1 => 3,
        _ => 6,
    };
    pickup_search(hand, pile, table, style, last, head, depth)
}

fn pickup_search(
    hand: &[u8],
    pile: &[u8],
    table: &mut Table,
    style: u32,
    last: bool,
    head: i32,
    depth: usize,
) -> Cards {
    let mut budget = 30_000;
    let mut best = vec![if last { 5 } else { 6 }];
    let mut maximum = 0;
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
            if last {
                if budget < 0 {
                    return best;
                }
                continue;
            }
            let gain = sum(&m) + if at == 0 { head } else { 0 }
                - extra as i32 * if style == 2 { 6 } else { 9 };
            if gain > maximum {
                maximum = gain;
                best = vec![7, at as u8];
                list(&mut best, &take);
            }
        }
    }
    best
}

// Input consists only of the current hand, public pile, then public melds.
// Each list is length-prefixed. A no-knock result is distinct from invalid input.
#[cfg(feature = "hint")]
fn hint(input: &[u8], play_step: bool) -> Option<Cards> {
    let mut seen = 0u64;
    let mut rest = input;
    let mut read = || {
        let (&len, tail) = rest.split_first()?;
        let (cards, next) = tail.split_at_checked(len as usize)?;
        rest = next;
        for &card in cards {
            if !(8..60).contains(&card) || seen & (1u64 << card) != 0 {
                return None;
            }
            seen |= 1u64 << card;
        }
        Some(cards)
    };
    let hand = read()?;
    let pile = read()?;
    let mut table = Vec::new();
    loop {
        let m = read()?;
        if m.is_empty() {
            break;
        }
        if !(3..=13).contains(&m.len()) {
            return None;
        }
        table.push(m.to_vec());
    }
    if !rest.is_empty() {
        return None;
    }
    if play_step {
        Some(knock(hand, &mut table, &mut 30_000).map_or_else(|| vec![0], |plan| pack(plan, None)))
    } else {
        // Client hints try eight discards (independent of bot style), always seeking a knock.
        let plan = pickup_search(hand, pile, &mut table, 0, true, 0, 8);
        Some(if plan[0] == 1 { plan } else { vec![0] })
    }
}

#[cfg(feature = "hint")]
#[no_mangle]
pub extern "C" fn dummy_hint(size: usize, play_step: u32) -> usize {
    with_buffer(|buf| {
        let result = (size <= 72 && play_step <= 1)
            .then(|| hint(&buf[..size], play_step == 1))
            .flatten();
        buf[..72].fill(0);
        let Some(out) = result else {
            return 0;
        };
        buf[..out.len()].copy_from_slice(&out);
        out.len()
    })
}

#[cfg(feature = "worker")]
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

// Ordered by ordinal then suit. An ace is high, so there is no wraparound.
#[cfg(feature = "worker")]
fn valid_group(cards: &[u8]) -> bool {
    (3..=13).contains(&cards.len())
        && ((cards.len() <= 4
            && cards[0] / 4 == cards[cards.len() - 1] / 4
            && cards.windows(2).all(|w| w[0] != w[1]))
            || cards.windows(2).all(|w| w[1] == w[0] + 4))
}

// Input is hand, cards above the pickup, requested cards, fixed cards.
// Keep missing cards and bad melds distinct. The host chooses the original
// action-specific error, including the keep-one rule for a normal layoff.
#[cfg(feature = "worker")]
#[no_mangle]
pub extern "C" fn game_dummy_place(hand: u32, above: u32, add: u32, fixed: u32) -> u32 {
    if hand > 52 || above > 52 || hand + above > 52 || add > 13 || fixed > 13 {
        return 0;
    }
    with_buffer(|buf| {
        let available = (hand + above) as usize;
        let group_size = (add + fixed) as usize;
        let n = available + group_size;
        if !buf[..n].iter().all(|c| (8..60).contains(c)) {
            buf[..n].fill(0);
            return 0;
        }
        let (pool, group) = buf[..n].split_at_mut(available);
        let mut used = 0u64;
        let mut present = true;
        let mut contributed = false;
        for card in &group[..add as usize] {
            let found = pool
                .iter()
                .enumerate()
                .position(|(i, c)| c == card && used & (1u64 << i) == 0);
            if let Some(i) = found {
                used |= 1u64 << i;
                contributed |= i < hand as usize;
            } else {
                present = false;
            }
        }
        group.sort_unstable();
        let valid = valid_group(group);
        let mut len = 0;
        for i in 0..available {
            if used & (1u64 << i) == 0 {
                pool[len] = pool[i];
                len += 1;
            }
        }
        // Low byte is remaining length, or 255 if some cards were absent.
        // Next is the valid meld length. The high bit marks a valid payload.
        (if present { len as u32 } else { 255 })
            | ((u32::from(valid) * group_size as u32) << 8)
            | (u32::from(contributed) << 16)
            | (1 << 17)
    })
}

// Validate the entire post-pickup sequence on a private copy. A layoff can
// target a meld created earlier in this same knock. Each length-prefixed row
// contains a target (255 for a new meld) and the cards the player contributes.
// A rejected sequence has no effects. The reducer then uses its single-step
// path to report exactly the original action-specific error.
#[cfg(feature = "worker")]
fn knock_rows(
    input: &[u8],
    output: &mut [u8],
    existing: usize,
    steps: usize,
    last: u8,
) -> Option<usize> {
    let mut cursor = input;
    let mut take = |len: usize| {
        let (head, tail) = cursor.split_at_checked(len)?;
        cursor = tail;
        Some(head)
    };
    let mut hand = [0u8; 52];
    let mut left = take(1)?[0] as usize;
    let cards = |row: &[u8]| row.iter().all(|c| (8..60).contains(c));
    hand.get_mut(..left)?.copy_from_slice(take(left)?);
    if !cards(&hand[..left]) {
        return None;
    }
    let mut groups = [[0u8; 13]; 17];
    let mut sizes = [0usize; 17];
    let mut count = existing;
    for i in 0..existing {
        let n = take(1)?[0] as usize;
        groups[i].get_mut(..n)?.copy_from_slice(take(n)?);
        if !cards(&groups[i][..n]) {
            return None;
        }
        sizes[i] = n;
    }
    let mut out = 0;
    for _ in 0..steps {
        let row = take(2)?;
        let target = if row[0] == 255 {
            if count == groups.len() {
                return None;
            }
            count += 1;
            count - 1
        } else if (row[0] as usize) < count {
            row[0] as usize
        } else {
            return None;
        };
        let n = row[1] as usize;
        if n == 0 || n >= left {
            return None;
        }
        let addition = take(n)?;
        if !cards(addition) {
            return None;
        }
        let base = sizes[target];
        let len = base + n;
        groups[target].get_mut(base..len)?.copy_from_slice(addition);
        let sorted = &mut groups[target][..len];
        sorted.sort_unstable();
        if !valid_group(sorted) {
            return None;
        }
        sizes[target] = len;
        for c in addition {
            let index = hand[..left].iter().position(|x| x == c)?;
            hand.copy_within(index + 1..left, index);
            left -= 1;
        }
        output[out] = left as u8;
        output[out + 1] = len as u8;
        out += 2;
        output[out..out + left].copy_from_slice(&hand[..left]);
        out += left;
        output[out..out + len].copy_from_slice(sorted);
        out += len;
    }
    (cursor.is_empty() && left == 1 && hand[0] == last).then_some(out)
}

#[cfg(feature = "worker")]
#[no_mangle]
pub extern "C" fn game_dummy_knock(bytes: u32, existing: u32, steps: u32, last: u32) -> u32 {
    // At most 30 rows of 2 lengths + 51 remaining cards + 13 sorted cards.
    with_buffer(|buf| {
        let (input, output) = buf.split_at_mut(1024);
        if bytes > 1024 || existing > 17 || !(2..=30).contains(&steps) || !(8..60).contains(&last) {
            input[..(bytes as usize).min(1024)].fill(0);
            return 0;
        }
        let input = &mut input[..bytes as usize];
        let written = knock_rows(
            input,
            &mut output[..2048],
            existing as usize,
            steps as usize,
            last as u8,
        );
        input.fill(0);
        if written.is_none() {
            output[..2048].fill(0);
        }
        written.unwrap_or(0) as u32
    })
}

// Four 9-byte rows (status flags, penalty count as f64), followed by pairs
// of seat tag (bit 2 means unplayed) and encoded card. Retain per-card
// attribution, including points for laying off on another player's group.
#[cfg(feature = "worker")]
#[no_mangle]
pub extern "C" fn game_dummy_score(
    n: u32,
    knocker: i32,
    last: u32,
    head_bonus: u32,
    knock_bonus: u32,
    penalty: u32,
) -> u32 {
    if n > 52
        || !(-1..4).contains(&knocker)
        || last > 59
        || head_bonus > 200
        || knock_bonus > 200
        || penalty > 200
    {
        return 0;
    }
    with_buffer(|buf| {
        let mut table = [0u16; 4];
        let mut dead = [0u16; 4];
        let mut suits = 0u8;
        let end = 36 + n as usize * 2;
        for &[tag, c] in buf[36..end].as_chunks::<2>().0 {
            if tag >= 8 || !(8..60).contains(&c) {
                return 0;
            }
            let seat = (tag & 3) as usize;
            if tag & 4 != 0 {
                dead[seat] += points(c) as u16;
            } else {
                table[seat] += points(c) as u16;
                if seat as i32 == knocker {
                    suits |= 1 << (c & 3);
                }
            }
        }
        let dark = knocker >= 0 && buf[knocker as usize * 9] & 4 != 0;
        let suit = suits.is_power_of_two();
        let mult = (if dark { 2 } else { 1 }) * (if suit { 2 } else { 1 });
        // Iterate backwards so output (14 bytes/seat) never overwrites unread flags.
        for i in (0..4).rev() {
            let flags = buf[i * 9];
            let pen = f64::from_le_bytes(buf[i * 9 + 1..i * 9 + 9].try_into().unwrap());
            let bonus = if flags & 2 != 0 { head_bonus as u16 } else { 0 };
            let base = f64::from(table[i] + bonus);
            let cost = pen * f64::from(penalty);
            let score = if knocker == i as i32 {
                let speto = if matches!(last, 11 | 48) { 50. } else { 0. };
                (base + f64::from(knock_bonus) + speto) * f64::from(mult) - cost
            } else {
                let factor = if knocker >= 0 && flags & 1 == 0 {
                    2.
                } else {
                    1.
                };
                base - cost - f64::from(dead[i]) * factor
            };
            let row = &mut buf[i * 14..i * 14 + 14];
            row[..2].copy_from_slice(&table[i].to_le_bytes());
            row[2..4].copy_from_slice(&bonus.to_le_bytes());
            row[4..6].copy_from_slice(&dead[i].to_le_bytes());
            row[6..14].copy_from_slice(&score.to_le_bytes());
        }
        if end > 56 {
            buf[56..end].fill(0);
        }
        mult | (u32::from(dark) << 3) | (u32::from(suit) << 4)
    })
}

#[cfg(all(test, feature = "worker"))]
mod tests {
    use super::*;
    #[test]
    fn knock_batch_extends_a_new_meld_and_rejects_reuse_or_truncation() {
        let input = [6, 8, 12, 16, 20, 24, 29, 255, 3, 16, 8, 12, 0, 2, 20, 24];
        with_buffer(|buf| buf[..input.len()].copy_from_slice(&input));
        assert_eq!(game_dummy_knock(input.len() as u32, 0, 2, 29), 16);
        with_buffer(|buf| {
            assert_eq!(
                &buf[1024..1040],
                &[3, 3, 20, 24, 29, 8, 12, 16, 1, 5, 29, 8, 12, 16, 20, 24]
            );
            assert!(buf[..input.len()].iter().all(|&x| x == 0));
        });
        for n in 0..input.len() {
            with_buffer(|buf| buf[..n].copy_from_slice(&input[..n]));
            assert_eq!(game_dummy_knock(n as u32, 0, 2, 29), 0);
        }
        with_buffer(|buf| {
            buf[..input.len()].copy_from_slice(&input);
            buf[15] = 12;
        });
        assert_eq!(game_dummy_knock(16, 0, 2, 29), 0);
        with_buffer(|buf| {
            assert!(buf[..input.len()].iter().all(|&x| x == 0));
            assert!(buf[1024..3072].iter().all(|&x| x == 0));
        });
    }

    #[test]
    fn sorted_placement_and_exact_hand_removal() {
        with_buffer(|b| b[..6].copy_from_slice(&[40, 12, 8, 8, 12, 16]));
        assert_eq!(game_dummy_place(2, 1, 2, 1), 0x30301);
        with_buffer(|b| assert_eq!(&b[..6], &[40, 12, 8, 8, 12, 16]));
        with_buffer(|b| b[..6].copy_from_slice(&[40, 12, 8, 8, 8, 16]));
        assert_eq!(game_dummy_place(2, 1, 2, 1), 0x200ff);
        assert_eq!(game_dummy_place(u32::MAX, 2, 0, 0), 0);
        assert!(valid_group(&[48, 52, 56]));
        assert!(valid_group(&[8, 9, 10, 11]));
        assert!(!valid_group(&[8, 12, 56]));
        assert!(!valid_group(&[8, 8, 9]));
    }

    #[test]
    fn knock_scores_are_attributed_individually() {
        with_buffer(|b| {
            b[..36].fill(0);
            b[0] = 7;
            b[10..18].copy_from_slice(&1f64.to_le_bytes());
            b[36..44].copy_from_slice(&[0, 8, 0, 12, 1, 16, 5, 56]);
        });
        assert_eq!(game_dummy_score(4, 0, 11, 30, 50, 20), 28);
        with_buffer(|b| {
            assert_eq!(f64::from_le_bytes(b[6..14].try_into().unwrap()), 560.);
            assert_eq!(f64::from_le_bytes(b[20..28].try_into().unwrap()), -45.);
        });
        assert_eq!(game_dummy_score(53, 0, 0, 0, 0, 0), 0);
        assert_eq!(game_dummy_score(0, 4, 0, 0, 0, 0), 0);
    }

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

#[cfg(all(test, feature = "hint"))]
#[test]
fn hint_is_bounded_and_clears_the_input() {
    let play = [4, 12, 16, 20, 28, 0, 0];
    assert_eq!(
        hint(&play, true),
        Some(vec![1, 28, 255, 1, 3, 12, 16, 20, 0])
    );
    assert_eq!(
        hint(&[3, 12, 16, 28, 1, 20, 0], false),
        Some(vec![1, 28, 0, 2, 12, 16, 0, 0])
    );
    for frame in [
        &play[..6],
        &[1, 8, 1, 8, 0],
        &[1, 60, 0, 0],
        &[1, 9, 0, 1, 8, 0],
        &[1, 9, 0, 0, 1],
    ] {
        assert!(hint(frame, true).is_none());
    }
    with_buffer(|b| b[..play.len()].copy_from_slice(&play));
    assert_eq!(dummy_hint(play.len(), 0), 1);
    with_buffer(|b| assert_eq!(&b[..play.len()], &[0; 7]));
    assert_eq!(dummy_hint(73, 0), 0);
    assert_eq!(dummy_hint(0, 2), 0);
}
