#![allow(clippy::unwrap_used, clippy::indexing_slicing, clippy::manual_is_multiple_of)]

use std::cell::RefCell;
use std::collections::BTreeMap;

use peitho::logic::*;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

#[derive(Default)]
struct Memory {
    rows: BTreeMap<(&'static str, String), Vec<u8>>,
    reads: RefCell<usize>,
}
impl Store for Memory {
    fn get(&self, map: Map, key: &str) -> Result<Option<Vec<u8>>, Error> {
        *self.reads.borrow_mut() += 1;
        Ok(self.rows.get(&(map.tail(), key.to_string())).cloned())
    }
    fn put(&mut self, map: Map, key: &str, value: &[u8]) -> Result<(), Error> {
        self.rows.insert((map.tail(), key.to_string()), value.to_vec());
        Ok(())
    }
    fn delete(&mut self, map: Map, key: &str) -> Result<(), Error> {
        self.rows.remove(&(map.tail(), key.to_string()));
        Ok(())
    }
}
impl Memory {
    fn seals(&self) -> usize {
        self.rows.keys().filter(|(map, _)| *map == "seals").count()
    }
}

const NOW: u64 = 1_800_000_000;
const ROOM: &str = "000102030405060708090a0b0c0d0e0f";
type Rule = fn(&mut Memory, &Caller, &[u8]) -> Result<Value, Error>;

fn who(name: &str) -> Caller {
    Caller { subject: hex::encode(&Sha256::digest(name)[..20]), delegated: false, owner: false, now: NOW }
}
fn agent_for(name: &str) -> Caller {
    Caller { delegated: true, ..who(name) }
}
fn at(name: &str, now: u64) -> Caller {
    Caller { now, ..who(name) }
}
fn go(rule: Rule, s: &mut Memory, c: &Caller, input: Value) -> Result<Value, Error> {
    rule(s, c, input.to_string().as_bytes())
}
fn status_of(s: &Memory, c: &Caller) -> Result<Value, Error> {
    status(s, c, json!({ "room_id": ROOM }).to_string().as_bytes())
}
fn secret() -> String {
    "ab".repeat(32)
}
fn terms(mode: &str, step: u64) -> Value {
    json!({ "room_id": ROOM, "role": "seller", "currency": "USD", "unit": "total", "step": step, "mode": mode,
            "invite_hash": hex::encode(Sha256::digest([0xab; 32])) })
}
fn joined(mode: &str, step: u64) -> Memory {
    let mut s = Memory::default();
    go(open_room, &mut s, &who("seller"), terms(mode, step)).unwrap();
    let r = go(join_room, &mut s, &who("buyer"), json!({ "room_id": ROOM, "invite_secret": secret() })).unwrap();
    assert_eq!(r["role"], "buyer");
    s
}
fn put(s: &mut Memory, c: &Caller, round: u8, amount: u64) -> Result<Value, Error> {
    let nonce = hex::encode(Sha256::digest(format!("{}{round}", c.subject)));
    go(seal, s, c, json!({ "room_id": ROOM, "round": round, "amount": amount, "nonce": nonce }))
}
fn ask(s: &mut Memory, c: &Caller) -> Result<Value, Error> {
    go(evaluate, s, c, json!({ "room_id": ROOM }))
}
fn play(mode: &str, step: u64, min: u64, max: u64) -> Value {
    let mut s = joined(mode, step);
    put(&mut s, &who("seller"), 1, min).unwrap();
    put(&mut s, &who("buyer"), 1, max).unwrap();
    ask(&mut s, &who("buyer")).unwrap()
}

#[test]
fn overlap_below_equal_above_and_largest() {
    for (min, max, overlap) in [(101, 100, false), (100, 100, true), (99, 100, true), (MAX_AMOUNT, MAX_AMOUNT, true)] {
        let r = play("signal", 1, min, max);
        assert_eq!((&r["overlap"], &r["price"]), (&json!(overlap), &Value::Null));
    }
}

#[test]
fn amounts_outside_the_range_are_refused() {
    let mut s = joined("signal", 1);
    for bad in [0, MAX_AMOUNT + 1, u64::MAX] {
        assert_eq!(put(&mut s, &who("seller"), 1, bad), Err(Error::InvalidInput));
    }
    for bad in [json!(-1), json!(1.5), json!("100")] {
        let input = json!({ "room_id": ROOM, "round": 1, "amount": bad, "nonce": "00".repeat(32) });
        assert_eq!(go(seal, &mut s, &who("seller"), input), Err(Error::InvalidInput));
    }
}

#[test]
fn evaluation_deletes_both_seals_and_repeats_the_same_answer() {
    let mut s = joined("fair_draw", 500);
    put(&mut s, &who("seller"), 1, 8000).unwrap();
    put(&mut s, &who("buyer"), 1, 10000).unwrap();
    assert_eq!(s.seals(), 2);
    let first = ask(&mut s, &agent_for("seller")).unwrap();
    assert_eq!(s.seals(), 0);
    assert_eq!(first["custom"]["first"], "true");
    let again = ask(&mut s, &agent_for("buyer")).unwrap();
    assert_eq!(first["price"], again["price"]);
    assert!(again["custom"].get("first").is_none(), "a repeat must not count as another room");
    assert_eq!(status_of(&s, &who("buyer")).unwrap()["state"], "settled");
    assert_eq!(put(&mut s, &who("seller"), 1, 1), Err(Error::RoundsExhausted));
}

#[test]
fn an_agent_can_only_ask() {
    let mut s = joined("signal", 1);
    let a = agent_for("seller");
    assert_eq!(put(&mut s, &a, 1, 5), Err(Error::DelegatedCallRefused));
    for rule in [open_room as Rule, join_room, seal, withdraw, set_season, challenge_start, challenge_offer] {
        assert_eq!(go(rule, &mut s, &a, json!({})), Err(Error::DelegatedCallRefused));
    }
    assert!(status_of(&s, &a).is_ok());
}

#[test]
fn seats() {
    let mut s = Memory::default();
    go(open_room, &mut s, &who("seller"), terms("signal", 1)).unwrap();
    assert_eq!(go(open_room, &mut s, &who("x"), terms("signal", 1)), Err(Error::RoomExists));
    let join = json!({ "room_id": ROOM, "invite_secret": secret() });
    assert_eq!(go(join_room, &mut s, &who("seller"), join.clone()), Err(Error::SameParty));
    let wrong = json!({ "room_id": ROOM, "invite_secret": "cd".repeat(32) });
    assert_eq!(go(join_room, &mut s, &who("buyer"), wrong), Err(Error::BadInvite));
    go(join_room, &mut s, &who("buyer"), join.clone()).unwrap();
    assert_eq!(go(join_room, &mut s, &who("third"), join), Err(Error::RoleTaken));
    for c in [who("third"), agent_for("third")] {
        assert_eq!(status_of(&s, &c), Err(Error::NotParty));
        assert_eq!(ask(&mut s, &c), Err(Error::NotParty));
        assert_eq!(put(&mut s, &who("third"), 1, 5), Err(Error::NotParty));
    }
}

fn deal_on_all_terms(seller: (u64, u32, u32), buyer: (u64, u32, u32)) -> (Value, Memory) {
    let mut s = Memory::default();
    let mut open = terms("fair_draw", 1);
    open["extras"] = json!(["start_day", "work_days"]);
    go(open_room, &mut s, &who("seller"), open).unwrap();
    go(join_room, &mut s, &who("buyer"), json!({ "room_id": ROOM, "invite_secret": secret() })).unwrap();
    for (name, (amount, start_day, work_days)) in [("seller", seller), ("buyer", buyer)] {
        let input = json!({ "room_id": ROOM, "round": 1, "amount": amount, "start_day": start_day, "work_days": work_days, "nonce": "07".repeat(32) });
        go(seal, &mut s, &who(name), input).unwrap();
    }
    (ask(&mut s, &agent_for("buyer")).unwrap(), s)
}

#[test]
fn extra_terms_give_one_combined_answer() {
    let seller = (100, 20_800, 5);
    for (buyer, overlap) in [
        ((100, 20_800, 5), true),  // equal on everything
        ((200, 20_900, 1), true),
        ((99, 20_900, 1), false),  // price
        ((200, 20_799, 1), false), // start
        ((200, 20_900, 6), false), // days of work
    ] {
        let (r, s) = deal_on_all_terms(seller, buyer);
        assert_eq!(r["overlap"], overlap);
        assert_eq!(r["price"].is_null(), !overlap);
        assert_eq!(s.seals(), 0);
    }
    // Every kind of failure looks the same.
    let fails = [(99, 20_900, 1), (200, 20_799, 1), (200, 20_900, 6), (99, 20_799, 6)].map(|b| {
        let (r, s) = deal_on_all_terms(seller, b);
        (r, status_of(&s, &who("seller")).unwrap())
    });
    assert!(fails.iter().all(|f| f == &fails[0]));
    assert!(!fails[0].1.to_string().contains("20800"));
}

#[test]
fn extra_limits_must_match_the_room() {
    for bad in [json!(["start_day", "start_day"]), json!(["colour"]), json!(["start_day", "work_days", "start_day"])] {
        let mut open = terms("signal", 1);
        open["extras"] = bad;
        assert_eq!(go(open_room, &mut Memory::default(), &who("seller"), open), Err(Error::InvalidInput));
    }
    let base = json!({ "room_id": ROOM, "round": 1, "amount": 5, "nonce": "07".repeat(32) });
    let with = |k: &str, v: Value| {
        let mut b = base.clone();
        b[k] = v;
        b
    };
    let mut plain = joined("signal", 1);
    assert_eq!(go(seal, &mut plain, &who("seller"), with("start_day", json!(1))), Err(Error::InvalidInput));

    let mut s = Memory::default();
    let mut open = terms("signal", 1);
    open["extras"] = json!(["start_day"]);
    go(open_room, &mut s, &who("seller"), open).unwrap();
    assert_eq!(status_of(&s, &who("seller")).unwrap()["extras"], json!(["start_day"]));
    let bad = [base.clone(), with("work_days", json!(1)), with("start_day", json!(0)), with("start_day", json!(MAX_START_DAY + 1)), with("start_day", json!(-1))];
    for input in bad {
        assert_eq!(go(seal, &mut s, &who("seller"), input), Err(Error::InvalidInput));
    }
    assert_eq!(s.seals(), 0);
    go(seal, &mut s, &who("seller"), with("start_day", json!(MAX_START_DAY))).unwrap();
}

#[test]
fn rounds() {
    let mut s = joined("signal", 1);
    for round in 1..=MAX_ROUNDS {
        assert_eq!(put(&mut s, &who("seller"), round + 1, 200), Err(Error::WrongRound));
        put(&mut s, &who("seller"), round, 200).unwrap();
        assert_eq!(put(&mut s, &who("seller"), round, 1), Err(Error::AlreadySealed));
        assert_eq!(ask(&mut s, &who("seller")), Err(Error::NotReady));
        put(&mut s, &who("buyer"), round, 100).unwrap();
        assert_eq!(ask(&mut s, &who("seller")).unwrap()["round"], round);
        assert_eq!(ask(&mut s, &who("buyer")).unwrap()["overlap"], false);
    }
    assert_eq!(status_of(&s, &who("seller")).unwrap()["state"], "closed");
    assert_eq!(put(&mut s, &who("seller"), 4, 1), Err(Error::RoundsExhausted));
    assert_eq!(put(&mut s, &who("seller"), 3, 1), Err(Error::RoundsExhausted));
}

#[test]
fn withdraw_removes_the_seal() {
    let mut s = joined("signal", 1);
    let room = json!({ "room_id": ROOM });
    assert_eq!(go(withdraw, &mut s, &who("seller"), room.clone()), Err(Error::NothingSealed));
    put(&mut s, &who("seller"), 1, 100).unwrap();
    put(&mut s, &who("buyer"), 1, 100).unwrap();
    go(withdraw, &mut s, &who("seller"), room.clone()).unwrap();
    assert_eq!(s.seals(), 1);
    assert_eq!(ask(&mut s, &who("buyer")), Err(Error::NotReady));
    put(&mut s, &who("seller"), 1, 101).unwrap();
    assert_eq!(ask(&mut s, &who("buyer")).unwrap()["overlap"], false);
    assert_eq!(go(withdraw, &mut s, &who("seller"), room), Err(Error::NothingSealed));
}

#[test]
fn expiry_one_second_before_and_after() {
    let end = NOW + ROOM_TTL_SECS;
    let mut s = joined("signal", 1);
    put(&mut s, &at("seller", end - 1), 1, 100).unwrap();
    assert_eq!(put(&mut s, &at("buyer", end), 1, 100), Err(Error::RoomExpired));
    put(&mut s, &at("buyer", end - 1), 1, 100).unwrap();
    assert_eq!(ask(&mut s, &at("buyer", end)), Err(Error::RoomExpired));
    assert_eq!(status_of(&s, &at("buyer", end)).unwrap()["state"], "expired");
    go(withdraw, &mut s, &at("buyer", end), json!({ "room_id": ROOM })).unwrap();
    assert_eq!(s.seals(), 1);
    let mut open = Memory::default();
    go(open_room, &mut open, &who("seller"), terms("signal", 1)).unwrap();
    let join = json!({ "room_id": ROOM, "invite_secret": secret() });
    assert_eq!(go(join_room, &mut open, &at("buyer", end), join), Err(Error::RoomExpired));
}

#[test]
fn strict_input() {
    let mut s = Memory::default();
    let mut extra = terms("signal", 1);
    extra["note"] = json!("x");
    assert_eq!(go(open_room, &mut s, &who("a"), extra), Err(Error::InvalidInput));
    for (field, bad) in [("room_id", "00"), ("room_id", "000102030405060708090A0B0C0D0E0F"), ("currency", "usd"), ("currency", "DOLLAR"), ("mode", "midpoint"), ("invite_hash", "zz")] {
        let mut t = terms("signal", 1);
        t[field] = json!(bad);
        assert_eq!(go(open_room, &mut s, &who("a"), t), Err(Error::InvalidInput), "{field}={bad}");
    }
    assert_eq!(go(open_room, &mut s, &who("a"), terms("signal", 0)), Err(Error::InvalidInput));
    assert_eq!(open_room(&mut s, &who("a"), b"not json"), Err(Error::InvalidInput));
    assert!(s.rows.is_empty());
}

#[test]
fn no_answer_or_error_contains_a_secret() {
    const MIN: u64 = 777_123_451;
    const MAX: u64 = 777_123_452;
    let mut s = joined("signal", 1);
    let mut out = Vec::new();
    let mut keep = |r: Result<Value, Error>| out.push(r.map_or_else(|e| e.to_string(), |v| v.to_string()));
    keep(put(&mut s, &who("seller"), 2, MIN));
    keep(put(&mut s, &who("seller"), 1, MIN));
    keep(put(&mut s, &who("seller"), 1, MIN));
    keep(go(seal, &mut s, &who("buyer"), json!({ "room_id": ROOM, "round": 1, "amount": "777123452", "nonce": "x" })));
    keep(go(join_room, &mut s, &who("third"), json!({ "room_id": ROOM, "invite_secret": secret() })));
    keep(put(&mut s, &who("buyer"), 1, MAX));
    keep(status_of(&s, &who("buyer")));
    keep(ask(&mut s, &who("buyer")));
    keep(status_of(&s, &who("seller")));
    let text = out.join("\n");
    for hidden in ["777123451", "777123452", &secret(), &hex::encode(Sha256::digest(format!("{}1", who("seller").subject)))] {
        assert!(!text.contains(hidden));
    }
    let left: String = s.rows.values().map(|v| String::from_utf8_lossy(v).into_owned()).collect();
    assert!(!left.contains("777123451") && !left.contains("777123452"), "a limit is still stored");
}

// ---- Fair Draw ----

fn nonce(n: u64) -> [u8; 32] {
    Sha256::digest(n.to_be_bytes()).into()
}

#[test]
fn fair_draw_is_inside_both_limits_and_on_the_grid() {
    let mut x: u64 = 0x9e37_79b9_7f4a_7c15;
    let mut next = |limit: u64| {
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        x % limit + 1
    };
    let mut drawn = 0;
    for i in 0..100_000u64 {
        let top = if i % 10 == 0 { MAX_AMOUNT } else { 100_000 };
        let (a, b, step) = (next(top), next(top), next(5_000));
        let (min, max) = (a.min(b), a.max(b));
        match fair_draw(&[7; 16], 1, (min, &nonce(i)), (max, &nonce(!i)), step) {
            Some(p) => {
                assert!(min <= p && p <= max && p % step == 0, "{min} {max} {step} {p}");
                drawn += 1;
            }
            None => assert!(min.div_ceil(step) > max / step, "a price fits {min}..{max} step {step}"),
        }
    }
    assert!(drawn > 50_000);
}

#[test]
fn fair_draw_edges() {
    let draw = |min, max, step| fair_draw(&[0; 16], 1, (min, &[1; 32]), (max, &[2; 32]), step);
    assert_eq!(draw(501, 999, 500), None);
    assert_eq!(draw(500, 999, 500), Some(500));
    assert_eq!(draw(MAX_AMOUNT, MAX_AMOUNT, 1), Some(MAX_AMOUNT));
    assert_eq!(draw(1, MAX_AMOUNT, MAX_AMOUNT), Some(MAX_AMOUNT));
    assert_eq!(draw(10, 9, 1), None);
    assert_eq!(play("fair_draw", 500, 501, 999)["price"], Value::Null);
    assert_eq!(play("fair_draw", 500, 501, 999)["overlap"], true);
}

#[test]
fn fair_draw_is_even_and_uses_every_input() {
    let mut counts = BTreeMap::new();
    for i in 0..50_000 {
        *counts.entry(fair_draw(&[7; 16], 1, (8000, &nonce(i)), (10000, &nonce(!i)), 500)).or_insert(0u32) += 1;
    }
    assert_eq!(counts.len(), 5);
    assert!(counts.values().all(|n| (9_500..10_500).contains(n)), "{counts:?}");
    let wide = |room, round, a: u8, b: u8| fair_draw(&[room; 16], round, (1, &[a; 32]), (MAX_AMOUNT, &[b; 32]), 1);
    let base = wide(1, 1, 1, 2);
    for other in [wide(2, 1, 1, 2), wide(1, 2, 1, 2), wide(1, 1, 3, 2), wide(1, 1, 1, 3), wide(1, 1, 2, 1)] {
        assert_ne!(base, other);
    }
}

// Shared with server/test/rules.test.ts, which computes them in JavaScript.
#[test]
fn shared_vectors() {
    let vectors: Value = serde_json::from_str(include_str!("vectors.json")).unwrap();
    let bytes = |v: &Value| hex::decode(v.as_str().unwrap()).unwrap();
    for v in vectors["draws"].as_array().unwrap() {
        let price = fair_draw(
            &bytes(&v["room_id"]).try_into().unwrap(),
            v["round"].as_u64().unwrap() as u8,
            (v["min"].as_u64().unwrap(), &bytes(&v["seller_nonce"]).try_into().unwrap()),
            (v["max"].as_u64().unwrap(), &bytes(&v["buyer_nonce"]).try_into().unwrap()),
            v["step"].as_u64().unwrap(),
        );
        assert_eq!(price, v["price"].as_u64());
    }
    for v in vectors["floors"].as_array().unwrap() {
        let floor = challenge_floor(
            &bytes(&v["seed"]).try_into().unwrap(),
            v["did"].as_str().unwrap().strip_prefix("did:t3n:").unwrap(),
            &bytes(&v["attempt"]).try_into().unwrap(),
            &bytes(&v["nonce"]).try_into().unwrap(),
        );
        assert_eq!(floor.unwrap(), v["floor"].as_u64().unwrap());
    }
}

// ---- Challenge ----

fn season(n: u32) -> Value {
    json!({ "season": n, "seed": "11".repeat(32) })
}
fn start(id: u8) -> Value {
    json!({ "attempt_id": hex::encode([id; 16]), "nonce": "22".repeat(32) })
}
fn offer(id: u8, amount: u64) -> Value {
    json!({ "attempt_id": hex::encode([id; 16]), "amount": amount })
}

#[test]
fn only_the_owner_opens_a_season_and_no_seed_is_replaced() {
    let mut s = Memory::default();
    let owner = Caller { owner: true, ..who("owner") };
    assert_eq!(go(challenge_start, &mut s, &who("p"), start(1)), Err(Error::SeasonClosed));
    assert_eq!(go(set_season, &mut s, &who("p"), season(1)), Err(Error::NotOwner));
    let r = go(set_season, &mut s, &owner, season(2)).unwrap();
    assert_eq!(r["seed_hash"], hex::encode(Sha256::digest([0x11; 32])));
    assert!(!r.to_string().contains(&"11".repeat(32)));
    for n in [0, 1, 2] {
        assert_eq!(go(set_season, &mut s, &owner, season(n)), Err(Error::SeasonClosed));
    }
    go(set_season, &mut s, &owner, season(3)).unwrap();
}

#[test]
fn one_attempt_a_day_and_one_offer() {
    let mut s = Memory::default();
    go(set_season, &mut s, &Caller { owner: true, ..who("owner") }, season(1)).unwrap();
    let p = who("p");
    assert_eq!(go(challenge_offer, &mut s, &p, offer(1, 60_000)), Err(Error::NotReady));
    let started = go(challenge_start, &mut s, &p, start(1)).unwrap();
    assert!(started.get("floor").is_none());
    assert_eq!(go(challenge_start, &mut s, &p, start(2)), Err(Error::AttemptUsed));
    assert_eq!(go(challenge_offer, &mut s, &who("q"), offer(1, 60_000)), Err(Error::NotReady));
    // An offer made after midnight still counts for the attempt it belongs to.
    let tomorrow = at("p", NOW + DAY_SECS);
    let r = go(challenge_offer, &mut s, &tomorrow, offer(1, 60_000)).unwrap();
    let floor = challenge_floor(&[0x11; 32], &p.subject, &[1; 16], &[0x22; 32]).unwrap();
    assert_eq!(r["floor"], floor);
    assert_eq!(r["accepted"], 60_000 >= floor);
    assert_eq!(r["distance"], floor.abs_diff(60_000));
    assert_eq!(go(challenge_offer, &mut s, &p, offer(1, 1)), Err(Error::AttemptUsed));
    go(challenge_start, &mut s, &tomorrow, start(3)).unwrap();
}

#[test]
fn a_closed_season_takes_no_more_offers() {
    let mut s = Memory::default();
    let owner = Caller { owner: true, ..who("owner") };
    go(set_season, &mut s, &owner, season(1)).unwrap();
    go(challenge_start, &mut s, &who("p"), start(1)).unwrap();
    go(set_season, &mut s, &owner, season(2)).unwrap();
    assert_eq!(go(challenge_offer, &mut s, &who("p"), offer(1, 60_000)), Err(Error::SeasonClosed));
}

#[test]
fn floors_stay_on_the_published_range() {
    for i in 0..5_000 {
        let f = challenge_floor(&[9; 32], "00", &[1; 16], &nonce(i)).unwrap();
        assert!((CHALLENGE_MIN..=CHALLENGE_MAX).contains(&f) && f % CHALLENGE_STEP == 0);
    }
}
