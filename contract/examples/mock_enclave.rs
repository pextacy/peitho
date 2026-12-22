//! Runs the real contract rules over an in-memory store, one JSON request per
//! line on stdin. For local development and tests only: it is not an enclave.

use std::collections::HashMap;
use std::io::{self, BufRead, Write};

use peitho::logic::{self, Caller, Error, Map, Store};
use serde::Deserialize;
use serde_json::{json, Value};

#[derive(Default)]
struct Memory(HashMap<(&'static str, String), Vec<u8>>);

impl Store for Memory {
    fn get(&self, map: Map, key: &str) -> Result<Option<Vec<u8>>, Error> {
        Ok(self.0.get(&(map.tail(), key.to_string())).cloned())
    }
    fn put(&mut self, map: Map, key: &str, value: &[u8]) -> Result<(), Error> {
        self.0.insert((map.tail(), key.to_string()), value.to_vec());
        Ok(())
    }
    fn delete(&mut self, map: Map, key: &str) -> Result<(), Error> {
        self.0.remove(&(map.tail(), key.to_string()));
        Ok(())
    }
}

#[derive(Deserialize)]
struct Request {
    function: String,
    subject: String,
    delegated: bool,
    owner: bool,
    now: u64,
    input: Value,
}

fn main() -> io::Result<()> {
    let mut store = Memory::default();
    for line in io::stdin().lock().lines() {
        let r: Request = serde_json::from_str(&line?).map_err(io::Error::other)?;
        let caller = Caller { subject: r.subject, delegated: r.delegated, owner: r.owner, now: r.now };
        let input = r.input.to_string().into_bytes();
        let (s, c, i) = (&mut store, &caller, input.as_slice());
        let result = match r.function.as_str() {
            "open-room" => logic::open_room(s, c, i),
            "join-room" => logic::join_room(s, c, i),
            "seal" => logic::seal(s, c, i),
            "withdraw" => logic::withdraw(s, c, i),
            "evaluate" => logic::evaluate(s, c, i),
            "status" => logic::status(s, c, i),
            "set-season" => logic::set_season(s, c, i),
            "challenge-start" => logic::challenge_start(s, c, i),
            "challenge-offer" => logic::challenge_offer(s, c, i),
            _ => Err(Error::InvalidInput),
        };
        let reply = match result {
            Ok(mut value) => {
                // The node removes `custom` before the caller sees a response.
                if let Some(map) = value.as_object_mut() {
                    map.remove("custom");
                }
                json!({ "ok": value })
            }
            Err(e) => json!({ "error": e.to_string() }),
        };
        writeln!(io::stdout(), "{reply}")?;
        io::stdout().flush()?;
    }
    Ok(())
}
