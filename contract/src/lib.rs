//! `z:<tenant>:peitho`: two people each seal one price limit, and the contract
//! says only whether they overlap. The rules are in `logic.rs`; this file
//! connects them to the host.

extern crate alloc;

pub mod logic;

#[cfg(target_arch = "wasm32")]
mod guest {
    use alloc::format;
    use alloc::string::{String, ToString};
    use alloc::vec::Vec;

    use super::logic::{self, Caller, Error, Map, Store};

    wit_bindgen::generate!({
        world: "peitho",
        path: "wit",
        generate_all,
    });

    use exports::z::peitho::contracts::{GenericInput, Guest};
    use host::interfaces::{kv_store, logging};
    use host::tenant::tenant_context;

    struct HostStore;

    fn map_name(map: Map) -> String {
        format!("z:{}:{}", hex::encode(tenant_context::tenant_did()), map.tail())
    }

    // Host messages are dropped: they could name a key.
    impl Store for HostStore {
        fn get(&self, map: Map, key: &str) -> Result<Option<Vec<u8>>, Error> {
            kv_store::get(&map_name(map), key.as_bytes()).map_err(|_| Error::Storage)
        }
        fn put(&mut self, map: Map, key: &str, value: &[u8]) -> Result<(), Error> {
            kv_store::put(&map_name(map), key.as_bytes(), value).map_err(|_| Error::Storage)
        }
        fn delete(&mut self, map: Map, key: &str) -> Result<(), Error> {
            kv_store::delete(&map_name(map), key.as_bytes()).map(|_| ()).map_err(|_| Error::Storage)
        }
    }

    type Rule = fn(&mut HostStore, &Caller, &[u8]) -> Result<serde_json::Value, Error>;

    fn run(name: &str, req: &GenericInput, rule: Rule) -> Result<Vec<u8>, String> {
        let result = (|| {
            let subject = tenant_context::calling_user_did().ok_or(Error::NotParty)?;
            let caller = Caller {
                owner: subject == tenant_context::tenant_did(),
                subject: hex::encode(subject),
                delegated: tenant_context::is_delegated(),
                now: tenant_context::cluster_timestamp_secs(),
            };
            let input = req.input.as_deref().ok_or(Error::InvalidInput)?;
            let value = rule(&mut HostStore, &caller, input)?;
            serde_json::to_vec(&value).map_err(|_| Error::Storage)
        })();
        // Only the function name is logged, never who called or with what.
        if result.is_ok() {
            let _ = logging::info(name);
        }
        result.map_err(|e| e.to_string())
    }

    struct Component;

    impl Guest for Component {
        fn open_room(req: GenericInput) -> Result<Vec<u8>, String> {
            run("open-room", &req, |s, c, i| logic::open_room(s, c, i))
        }
        fn join_room(req: GenericInput) -> Result<Vec<u8>, String> {
            run("join-room", &req, |s, c, i| logic::join_room(s, c, i))
        }
        fn seal(req: GenericInput) -> Result<Vec<u8>, String> {
            run("seal", &req, |s, c, i| logic::seal(s, c, i))
        }
        fn withdraw(req: GenericInput) -> Result<Vec<u8>, String> {
            run("withdraw", &req, |s, c, i| logic::withdraw(s, c, i))
        }
        fn evaluate(req: GenericInput) -> Result<Vec<u8>, String> {
            run("evaluate", &req, |s, c, i| logic::evaluate(s, c, i))
        }
        fn status(req: GenericInput) -> Result<Vec<u8>, String> {
            run("status", &req, |s, c, i| logic::status(s, c, i))
        }
        fn set_season(req: GenericInput) -> Result<Vec<u8>, String> {
            run("set-season", &req, |s, c, i| logic::set_season(s, c, i))
        }
        fn challenge_start(req: GenericInput) -> Result<Vec<u8>, String> {
            run("challenge-start", &req, |s, c, i| logic::challenge_start(s, c, i))
        }
        fn challenge_offer(req: GenericInput) -> Result<Vec<u8>, String> {
            run("challenge-offer", &req, |s, c, i| logic::challenge_offer(s, c, i))
        }
    }

    export!(Component);
}
