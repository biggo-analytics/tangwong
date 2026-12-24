//! Two or three cards fit in one scalar. The six multipliers on a table
//! are independent of each other, and of the Thai label shown to players.

fn rank(card: u8) -> u8 {
    card >> 2
}

fn value(card: u8) -> u8 {
    let r = rank(card);
    if r >= 10 {
        0
    } else {
        r
    }
}

// The result holds the multiplier, points, category and display-only deng
// (each in four bits, low to high). An optional third card is zero if absent.
#[no_mangle]
pub extern "C" fn game_pok_evaluate(cards: u32, rules: u32) -> u32 {
    let [x, y, z, _] = cards.to_le_bytes();
    let valid = |card| (4..56).contains(&card);
    if !valid(x) || !valid(y) || (z != 0 && !valid(z)) {
        return 0;
    }
    let same_suit = x % 4 == y % 4;
    let points = (value(x) + value(y) + value(z)) % 10;
    let mult = |index: u32| ((rules >> (4 * index)) & 15) as u8;
    let pack = |cat: u8, pts: u8, multiplier: u8, deng: u8| {
        u32::from(multiplier) | u32::from(pts) << 4 | u32::from(cat) << 8 | u32::from(deng) << 12
    };
    if z == 0 {
        let cat = if points >= 8 { 6 } else { 1 };
        return if same_suit || rank(x) == rank(y) {
            pack(cat, points, mult(0), 2)
        } else {
            pack(cat, points, 1, 0)
        };
    }
    let same_suit = same_suit && x % 4 == z % 4;
    let mut ranks = [rank(x), rank(y), rank(z)];
    ranks.sort_unstable();
    let [a, b, c] = ranks;
    if a == c {
        return pack(5, a, mult(2), 0);
    }
    let low = rules & (1 << 24) != 0;
    let high = rules & (1 << 25) != 0;
    let straight = b == a + 1 && c == b + 1 && a != 11 && (a != 1 || low);
    let qka = high && ranks == [1, 12, 13];
    if straight || qka {
        let top = if qka { 14 } else { c };
        return if same_suit {
            pack(4, top, mult(4), 0)
        } else {
            pack(3, top, mult(3), 0)
        };
    }
    if a >= 11 {
        return pack(2, 0, mult(5), 0);
    }
    if same_suit {
        pack(1, points, mult(1), 3)
    } else {
        pack(1, points, 1, 0)
    }
}

// Compare category then points. Only the winning hand sets the payout.
// The reducer applies chip caps sequentially, in clockwise order.
#[no_mangle]
pub extern "C" fn game_pok_payout(player: u32, dealer: u32, bet: f64) -> f64 {
    let key = |hand: u32| (hand >> 4) & 255;
    match key(player).cmp(&key(dealer)) {
        std::cmp::Ordering::Greater => bet * f64::from(player & 15),
        std::cmp::Ordering::Less => -bet * f64::from(dealer & 15),
        std::cmp::Ordering::Equal => 0.,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ace_straights_pictures_and_multipliers() {
        let rules = 0x353532;
        let evaluate = |hand: [u8; 3], flags: u32| {
            game_pok_evaluate(
                u32::from_le_bytes([hand[0], hand[1], hand[2], 0]),
                rules | (flags << 24),
            )
        };
        assert_eq!(evaluate([4, 8, 12], 1), 0x435);
        assert_eq!(evaluate([4, 8, 12], 2), 0x3163);
        assert_eq!(evaluate([5, 48, 52], 2), 0x3e3);
        assert_eq!(evaluate([5, 48, 52], 1), 0x111);
        assert_eq!(evaluate([44, 48, 52], 3), 0x203);
        assert_eq!(evaluate([44, 45, 46], 3), 0x5b5);
        assert_eq!(evaluate([16, 17, 0], 3), 0x2682);
        assert_eq!(evaluate([0, 8, 12], 3), 0);
    }

    #[test]
    fn payout_does_not_compare_suits_or_multipliers() {
        assert_eq!(game_pok_payout(0x2682, 0x5d5, 10.), 20.);
        assert_eq!(game_pok_payout(0x5d5, 0x2682, 10.), -20.);
        assert_eq!(game_pok_payout(0x2682, 0x681, 10.), 0.);
        assert_eq!(game_pok_payout(0x171, 0x3163, 10.), 10.);
    }
}
