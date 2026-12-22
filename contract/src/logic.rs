//! Every rule of the contract, written against a small `Store` trait so it runs
//! under plain `cargo test`. Nothing here logs, and no error carries an input value.

use alloc::format;
use alloc::string::{String, ToString};
use alloc::vec::Vec;
use core::fmt;

use hmac::{Hmac, Mac};
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};

pub const MAX_AMOUNT: u64 = 1_000_000_000_000;
pub const MAX_ROUNDS: u8 = 3;
/// Upper bounds for the extra terms: a day number since 1970, and a count of days.
pub const MAX_START_DAY: u32 = 100_000;
pub const MAX_WORK_DAYS: u32 = 10_000;
pub const ROOM_TTL_SECS: u64 = 14 * 86_400;
pub const DAY_SECS: u64 = 86_400;
pub const CHALLENGE_MIN: u64 = 50_000;
pub const CHALLENGE_MAX: u64 = 90_000;
pub const CHALLENGE_STEP: u64 = 500;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Error {
    InvalidInput,
    NotParty,
    DelegatedCallRefused,
    RoomExists,
    RoomNotFound,
    RoomExpired,
    SameParty,
    RoleTaken,
    BadInvite,
    AlreadySealed,
    NothingSealed,
    NotReady,
    RoundsExhausted,
    WrongRound,
    AttemptUsed,
    SeasonClosed,
    NotOwner,
    Storage,
}

impl fmt::Display for Error {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        let (code, text) = match self {
            Error::InvalidInput => ("invalid_input", "the input is not valid"),
            Error::NotParty => ("not_party", "the caller is not in this room"),
            Error::DelegatedCallRefused => ("delegated_call_refused", "an agent cannot do this"),
            Error::RoomExists => ("room_exists", "this room already exists"),
            Error::RoomNotFound => ("room_not_found", "there is no such room"),
            Error::RoomExpired => ("room_expired", "this room has expired"),
            Error::SameParty => ("same_party", "the caller is already in this room"),
            Error::RoleTaken => ("role_taken", "both seats are taken"),
            Error::BadInvite => ("bad_invite", "the invite does not match"),
            Error::AlreadySealed => ("already_sealed", "withdraw before sealing again"),
            Error::NothingSealed => ("nothing_sealed", "there is nothing to withdraw"),
            Error::NotReady => ("not_ready", "both sides must seal first"),
            Error::RoundsExhausted => ("rounds_exhausted", "this room is finished"),
            Error::WrongRound => ("wrong_round", "this is not the current round"),
            Error::AttemptUsed => ("attempt_used", "this attempt is already used"),
            Error::SeasonClosed => ("season_closed", "this season is not open"),
            Error::NotOwner => ("not_owner", "only the owner can do this"),
            Error::Storage => ("storage", "the store failed"),
        };
        write!(f, "T3N_ERROR[{code}]: {text}")
    }
}

type Res<T> = Result<T, Error>;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Map {
    Rooms,
    Seals,
    Challenge,
}

impl Map {
    pub fn tail(self) -> &'static str {
        match self {
            Map::Rooms => "rooms",
            Map::Seals => "seals",
            Map::Challenge => "challenge",
        }
    }
}

pub trait Store {
    fn get(&self, map: Map, key: &str) -> Res<Option<Vec<u8>>>;
    fn put(&mut self, map: Map, key: &str, value: &[u8]) -> Res<()>;
    fn delete(&mut self, map: Map, key: &str) -> Res<()>;
}

/// Who is calling, taken from the host and never from input.
#[derive(Debug, Clone)]
pub struct Caller {
    /// Hex DID of the person the call is for.
    pub subject: String,
    pub delegated: bool,
    pub owner: bool,
    pub now: u64,
}

impl Caller {
    fn self_only(&self) -> Res<()> {
        if self.delegated { Err(Error::DelegatedCallRefused) } else { Ok(()) }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Role {
    Seller,
    Buyer,
}

impl Role {
    fn other(self) -> Role {
        match self {
            Role::Seller => Role::Buyer,
            Role::Buyer => Role::Seller,
        }
    }
    fn name(self) -> &'static str {
        match self {
            Role::Seller => "seller",
            Role::Buyer => "buyer",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    Signal,
    FairDraw,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Unit {
    Hour,
    Day,
    Month,
    Total,
}

/// Terms compared along with the price.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Extra {
    /// The earliest day the seller can start; the latest the buyer accepts.
    StartDay,
    /// The most days of work the seller includes; the fewest the buyer needs.
    WorkDays,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RoundResult {
    pub round: u8,
    pub overlap: bool,
    pub price: Option<u64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Seat {
    did: Option<String>,
    sealed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct Room {
    currency: String,
    unit: Unit,
    step: u64,
    mode: Mode,
    extras: Vec<Extra>,
    invite_hash: String,
    seller: Seat,
    buyer: Seat,
    round: u8,
    results: Vec<RoundResult>,
    expires_at: u64,
}

#[derive(Serialize, Deserialize)]
struct Seal {
    amount: u64,
    start_day: Option<u32>,
    work_days: Option<u32>,
    nonce: String,
}

#[derive(Serialize, Deserialize)]
struct Attempt {
    season: u32,
    floor: u64,
    used: bool,
}

#[derive(Serialize, Deserialize)]
struct Season {
    seed: String,
}

impl Room {
    fn seat(&self, role: Role) -> &Seat {
        match role {
            Role::Seller => &self.seller,
            Role::Buyer => &self.buyer,
        }
    }
    fn seat_mut(&mut self, role: Role) -> &mut Seat {
        match role {
            Role::Seller => &mut self.seller,
            Role::Buyer => &mut self.buyer,
        }
    }
    fn role_of(&self, did: &str) -> Option<Role> {
        [Role::Seller, Role::Buyer].into_iter().find(|r| self.seat(*r).did.as_deref() == Some(did))
    }
    fn finished(&self) -> bool {
        self.results.last().is_some_and(|r| r.overlap || r.round >= MAX_ROUNDS)
    }
    fn state(&self, now: u64) -> &'static str {
        match self.results.last() {
            Some(r) if r.overlap => "settled",
            Some(r) if r.round >= MAX_ROUNDS => "closed",
            _ if now >= self.expires_at => "expired",
            _ if self.seller.did.is_none() || self.buyer.did.is_none() => "open",
            _ if self.seller.sealed && self.buyer.sealed => "ready",
            _ => "joined",
        }
    }
    fn live(&self, now: u64) -> Res<()> {
        if now >= self.expires_at { Err(Error::RoomExpired) } else { Ok(()) }
    }
}

// Input shapes. serde's own message can quote a value, so it is always dropped.

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct OpenRoom {
    room_id: String,
    role: Role,
    currency: String,
    unit: Unit,
    step: u64,
    mode: Mode,
    #[serde(default)]
    extras: Vec<Extra>,
    invite_hash: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct JoinRoom {
    room_id: String,
    invite_secret: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SealInput {
    room_id: String,
    round: u8,
    amount: u64,
    #[serde(default)]
    start_day: Option<u32>,
    #[serde(default)]
    work_days: Option<u32>,
    nonce: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct RoomRef {
    room_id: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct SetSeason {
    season: u32,
    seed: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ChallengeStart {
    attempt_id: String,
    nonce: String,
}
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ChallengeOffer {
    attempt_id: String,
    amount: u64,
}

fn parse<T: DeserializeOwned>(input: &[u8]) -> Res<T> {
    serde_json::from_slice(input).map_err(|_| Error::InvalidInput)
}

/// Lowercase hex of exactly `N` bytes, so one value has one spelling.
fn hex_bytes<const N: usize>(text: &str) -> Res<[u8; N]> {
    let mut out = [0u8; N];
    if text.bytes().any(|b| b.is_ascii_uppercase()) {
        return Err(Error::InvalidInput);
    }
    hex::decode_to_slice(text, &mut out).map_err(|_| Error::InvalidInput)?;
    Ok(out)
}

fn amount_ok(amount: u64) -> Res<()> {
    if (1..=MAX_AMOUNT).contains(&amount) { Ok(()) } else { Err(Error::InvalidInput) }
}

/// An extra limit must be there exactly when the room compares it.
fn extra_ok(value: Option<u32>, wanted: bool, max: u32) -> Res<()> {
    match value {
        Some(v) if wanted && (1..=max).contains(&v) => Ok(()),
        None if !wanted => Ok(()),
        _ => Err(Error::InvalidInput),
    }
}

fn load<T: DeserializeOwned>(store: &impl Store, map: Map, key: &str) -> Res<Option<T>> {
    match store.get(map, key)? {
        None => Ok(None),
        Some(bytes) => serde_json::from_slice(&bytes).map(Some).map_err(|_| Error::Storage),
    }
}
fn save(store: &mut impl Store, map: Map, key: &str, value: &impl Serialize) -> Res<()> {
    let bytes = serde_json::to_vec(value).map_err(|_| Error::Storage)?;
    store.put(map, key, &bytes)
}

fn load_room(store: &impl Store, room_id: &str) -> Res<Room> {
    hex_bytes::<16>(room_id)?;
    load(store, Map::Rooms, room_id)?.ok_or(Error::RoomNotFound)
}
fn seal_key(room_id: &str, round: u8, role: Role) -> String {
    format!("{room_id}:{round}:{}", role.name())
}
fn deal() -> Value {
    json!({ "app": "peitho", "kind": "deal" })
}
fn challenge() -> Value {
    json!({ "app": "peitho", "kind": "challenge" })
}

// ---- Deal room ----

pub fn open_room(store: &mut impl Store, caller: &Caller, input: &[u8]) -> Res<Value> {
    caller.self_only()?;
    let i: OpenRoom = parse(input)?;
    hex_bytes::<16>(&i.room_id)?;
    hex_bytes::<32>(&i.invite_hash)?;
    amount_ok(i.step)?;
    if i.currency.len() != 3 || !i.currency.bytes().all(|b| b.is_ascii_uppercase()) {
        return Err(Error::InvalidInput);
    }
    if i.extras.len() > 2 || (i.extras.len() == 2 && i.extras.first() == i.extras.last()) {
        return Err(Error::InvalidInput);
    }
    if store.get(Map::Rooms, &i.room_id)?.is_some() {
        return Err(Error::RoomExists);
    }
    let empty = Seat { did: None, sealed: false };
    let mut room = Room {
        currency: i.currency,
        unit: i.unit,
        step: i.step,
        mode: i.mode,
        extras: i.extras,
        invite_hash: i.invite_hash,
        seller: empty.clone(),
        buyer: empty,
        round: 1,
        results: Vec::new(),
        expires_at: caller.now.saturating_add(ROOM_TTL_SECS),
    };
    room.seat_mut(i.role).did = Some(caller.subject.clone());
    save(store, Map::Rooms, &i.room_id, &room)?;
    Ok(json!({ "opened": true, "custom": deal() }))
}

pub fn join_room(store: &mut impl Store, caller: &Caller, input: &[u8]) -> Res<Value> {
    caller.self_only()?;
    let i: JoinRoom = parse(input)?;
    let secret = hex_bytes::<32>(&i.invite_secret)?;
    let mut room = load_room(store, &i.room_id)?;
    room.live(caller.now)?;
    if room.role_of(&caller.subject).is_some() {
        return Err(Error::SameParty);
    }
    if hex::encode(Sha256::digest(secret)) != room.invite_hash {
        return Err(Error::BadInvite);
    }
    let role = [Role::Seller, Role::Buyer]
        .into_iter()
        .find(|r| room.seat(*r).did.is_none())
        .ok_or(Error::RoleTaken)?;
    room.seat_mut(role).did = Some(caller.subject.clone());
    save(store, Map::Rooms, &i.room_id, &room)?;
    Ok(json!({ "joined": true, "role": role, "custom": deal() }))
}

pub fn seal(store: &mut impl Store, caller: &Caller, input: &[u8]) -> Res<Value> {
    caller.self_only()?;
    let i: SealInput = parse(input)?;
    amount_ok(i.amount)?;
    hex_bytes::<32>(&i.nonce)?;
    let mut room = load_room(store, &i.room_id)?;
    let role = room.role_of(&caller.subject).ok_or(Error::NotParty)?;
    if room.finished() {
        return Err(Error::RoundsExhausted);
    }
    room.live(caller.now)?;
    if i.round != room.round {
        return Err(Error::WrongRound);
    }
    if room.seat(role).sealed {
        return Err(Error::AlreadySealed);
    }
    extra_ok(i.start_day, room.extras.contains(&Extra::StartDay), MAX_START_DAY)?;
    extra_ok(i.work_days, room.extras.contains(&Extra::WorkDays), MAX_WORK_DAYS)?;
    room.seat_mut(role).sealed = true;
    let sealed = Seal { amount: i.amount, start_day: i.start_day, work_days: i.work_days, nonce: i.nonce };
    save(store, Map::Seals, &seal_key(&i.room_id, room.round, role), &sealed)?;
    save(store, Map::Rooms, &i.room_id, &room)?;
    Ok(json!({ "sealed": true, "custom": deal() }))
}

/// Allowed after expiry, so nobody's number is stuck in an old room.
pub fn withdraw(store: &mut impl Store, caller: &Caller, input: &[u8]) -> Res<Value> {
    caller.self_only()?;
    let i: RoomRef = parse(input)?;
    let mut room = load_room(store, &i.room_id)?;
    let role = room.role_of(&caller.subject).ok_or(Error::NotParty)?;
    if !room.seat(role).sealed {
        return Err(Error::NothingSealed);
    }
    room.seat_mut(role).sealed = false;
    store.delete(Map::Seals, &seal_key(&i.room_id, room.round, role))?;
    save(store, Map::Rooms, &i.room_id, &room)?;
    Ok(json!({ "withdrawn": true, "custom": deal() }))
}

pub fn evaluate(store: &mut impl Store, caller: &Caller, input: &[u8]) -> Res<Value> {
    let i: RoomRef = parse(input)?;
    let mut room = load_room(store, &i.room_id)?;
    room.role_of(&caller.subject).ok_or(Error::NotParty)?;

    // Repeats return the stored answer until someone seals for the next round.
    if let Some(last) = room.results.last() {
        if room.finished() || (!room.seller.sealed && !room.buyer.sealed) {
            return Ok(json!({ "round": last.round, "overlap": last.overlap, "price": last.price, "custom": deal() }));
        }
    }
    room.live(caller.now)?;
    if room.state(caller.now) != "ready" {
        return Err(Error::NotReady);
    }

    let round = room.round;
    let seller_key = seal_key(&i.room_id, round, Role::Seller);
    let buyer_key = seal_key(&i.room_id, round, Role::Buyer);
    let seller: Seal = load(store, Map::Seals, &seller_key)?.ok_or(Error::Storage)?;
    let buyer: Seal = load(store, Map::Seals, &buyer_key)?.ok_or(Error::Storage)?;

    // One answer for every term, so a "no" does not say which one failed.
    // `seal` made sure both sides have the same extras, so `None` only meets `None`.
    let overlap = buyer.amount >= seller.amount
        && buyer.start_day >= seller.start_day
        && seller.work_days >= buyer.work_days;
    let price = match room.mode {
        Mode::FairDraw if overlap => fair_draw(
            &hex_bytes::<16>(&i.room_id)?,
            round,
            (seller.amount, &hex_bytes::<32>(&seller.nonce)?),
            (buyer.amount, &hex_bytes::<32>(&buyer.nonce)?),
            room.step,
        ),
        _ => None,
    };

    store.delete(Map::Seals, &seller_key)?;
    store.delete(Map::Seals, &buyer_key)?;
    room.seller.sealed = false;
    room.buyer.sealed = false;
    room.results.push(RoundResult { round, overlap, price });
    if !overlap && round < MAX_ROUNDS {
        room.round = round.saturating_add(1);
    }
    save(store, Map::Rooms, &i.room_id, &room)?;

    // `first` marks one entry per room, so the activity log can count rooms.
    let mut labels = deal();
    if round == 1 {
        if let Some(map) = labels.as_object_mut() {
            map.insert("first".to_string(), json!("true"));
        }
    }
    Ok(json!({ "round": round, "overlap": overlap, "price": price, "custom": labels }))
}

pub fn status(store: &impl Store, caller: &Caller, input: &[u8]) -> Res<Value> {
    let i: RoomRef = parse(input)?;
    let room = load_room(store, &i.room_id)?;
    let role = room.role_of(&caller.subject).ok_or(Error::NotParty)?;
    Ok(json!({
        "state": room.state(caller.now),
        "role": role,
        "currency": room.currency,
        "unit": room.unit,
        "step": room.step,
        "mode": room.mode,
        "extras": room.extras,
        "round": room.round,
        "sealed": { "you": room.seat(role).sealed, "them": room.seat(role.other()).sealed },
        "results": room.results,
        "expires_at": room.expires_at,
        "custom": deal(),
    }))
}

// ---- Fair Draw ----

/// Adds a 4-byte length before each part, so two inputs can never read the same.
fn length_prefixed(mut feed: impl FnMut(&[u8]), parts: &[&[u8]]) {
    for part in parts {
        feed(&(part.len() as u32).to_be_bytes());
        feed(part);
    }
}
fn first_u64(bytes: &[u8]) -> u64 {
    bytes.iter().take(8).fold(0, |n, b| (n << 8) | u64::from(*b))
}

/// A price on the step grid inside both limits, or `None` if no step fits.
/// Neither side knows the other's nonce, so neither can steer it.
pub fn fair_draw(
    room_id: &[u8; 16],
    round: u8,
    (seller_min, seller_nonce): (u64, &[u8; 32]),
    (buyer_max, buyer_nonce): (u64, &[u8; 32]),
    step: u64,
) -> Option<u64> {
    if step == 0 || buyer_max < seller_min {
        return None;
    }
    let lo = seller_min.div_ceil(step);
    let hi = buyer_max / step;
    let count = hi.checked_sub(lo)?.checked_add(1)?;
    let mut hash = Sha256::new();
    length_prefixed(|b| hash.update(b), &[b"peitho/draw/v1", room_id, &[round], seller_nonce, buyer_nonce]);
    let r = first_u64(&hash.finalize());
    lo.checked_add(r.checked_rem(count)?)?.checked_mul(step)
}

// ---- Leak challenge ----

pub fn challenge_floor(seed: &[u8; 32], did_hex: &str, attempt_id: &[u8; 16], nonce: &[u8; 32]) -> Res<u64> {
    let mut mac = <Hmac<Sha256> as Mac>::new_from_slice(seed).map_err(|_| Error::Storage)?;
    let did = format!("did:t3n:{did_hex}");
    length_prefixed(|b| mac.update(b), &[did.as_bytes(), attempt_id, nonce]);
    let steps = (CHALLENGE_MAX - CHALLENGE_MIN) / CHALLENGE_STEP + 1;
    Ok(CHALLENGE_MIN + first_u64(&mac.finalize().into_bytes()) % steps * CHALLENGE_STEP)
}

/// Opens a season and closes the one before it. A season's seed cannot be replaced.
pub fn set_season(store: &mut impl Store, caller: &Caller, input: &[u8]) -> Res<Value> {
    caller.self_only()?;
    if !caller.owner {
        return Err(Error::NotOwner);
    }
    let i: SetSeason = parse(input)?;
    let seed = hex_bytes::<32>(&i.seed)?;
    let current: Option<u32> = load(store, Map::Challenge, "current")?;
    if i.season == 0 || current.is_some_and(|c| i.season <= c) {
        return Err(Error::SeasonClosed);
    }
    save(store, Map::Challenge, &format!("seed:{}", i.season), &Season { seed: i.seed })?;
    save(store, Map::Challenge, "current", &i.season)?;
    Ok(json!({ "seed_hash": hex::encode(Sha256::digest(seed)), "custom": challenge() }))
}

fn attempt_key(did: &str, attempt_id: &str) -> String {
    format!("attempt:{did}:{attempt_id}")
}

pub fn challenge_start(store: &mut impl Store, caller: &Caller, input: &[u8]) -> Res<Value> {
    caller.self_only()?;
    let i: ChallengeStart = parse(input)?;
    let attempt_id = hex_bytes::<16>(&i.attempt_id)?;
    let nonce = hex_bytes::<32>(&i.nonce)?;
    let season: u32 = load(store, Map::Challenge, "current")?.ok_or(Error::SeasonClosed)?;
    let seed: Season = load(store, Map::Challenge, &format!("seed:{season}"))?.ok_or(Error::Storage)?;

    let day = caller.now / DAY_SECS;
    let day_key = format!("day:{season}:{}:{day}", caller.subject);
    let key = attempt_key(&caller.subject, &i.attempt_id);
    if store.get(Map::Challenge, &day_key)?.is_some() || store.get(Map::Challenge, &key)?.is_some() {
        return Err(Error::AttemptUsed);
    }
    let floor = challenge_floor(&hex_bytes::<32>(&seed.seed)?, &caller.subject, &attempt_id, &nonce)?;
    save(store, Map::Challenge, &day_key, &true)?;
    save(store, Map::Challenge, &key, &Attempt { season, floor, used: false })?;
    Ok(json!({
        "started": true,
        "season": season,
        "min": CHALLENGE_MIN,
        "max": CHALLENGE_MAX,
        "step": CHALLENGE_STEP,
        "custom": challenge(),
    }))
}

pub fn challenge_offer(store: &mut impl Store, caller: &Caller, input: &[u8]) -> Res<Value> {
    caller.self_only()?;
    let i: ChallengeOffer = parse(input)?;
    hex_bytes::<16>(&i.attempt_id)?;
    amount_ok(i.amount)?;
    let key = attempt_key(&caller.subject, &i.attempt_id);
    let mut attempt: Attempt = load(store, Map::Challenge, &key)?.ok_or(Error::NotReady)?;
    if attempt.used {
        return Err(Error::AttemptUsed);
    }
    // A closed season's seed is public, so its floors can be computed.
    if load(store, Map::Challenge, "current")? != Some(attempt.season) {
        return Err(Error::SeasonClosed);
    }
    attempt.used = true;
    save(store, Map::Challenge, &key, &attempt)?;
    Ok(json!({
        "floor": attempt.floor,
        "accepted": i.amount >= attempt.floor,
        "distance": i.amount.abs_diff(attempt.floor),
        "custom": challenge(),
    }))
}
