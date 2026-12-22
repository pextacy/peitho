import { BROKER_FUNCTIONS, type Extra, type Mode, type Role, type RoomStatus, type RoundResult, type Unit } from "@peitho/shared";
import { getConfig } from "../api";
import { baseUrl, sdk, type Session } from "./session";

const GRANT_SECS = 14 * 86_400;

export const randomHex = (bytes: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");

async function sha256Hex(hexText: string) {
  const bytes = Uint8Array.from(hexText.match(/../g) ?? [], (pair) => parseInt(pair, 16));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function call<T>({ client }: Session, function_name: string, input: object): Promise<T> {
  const { contract } = await getConfig();
  if (!contract) throw new Error("not_configured");
  const { getContractVersion } = await sdk();
  return client.executeAndDecode<T>({
    contract_id: contract,
    contract_version: await getContractVersion(baseUrl(), contract),
    function_name,
    input,
  });
}

export interface NewRoom {
  role: Role;
  currency: string;
  unit: Unit;
  step: number;
  mode: Mode;
  extras: Extra[];
}
export async function openRoom(session: Session, terms: NewRoom): Promise<{ roomId: string; inviteSecret: string }> {
  const roomId = randomHex(16);
  const inviteSecret = randomHex(32);
  await call(session, "open-room", { room_id: roomId, ...terms, invite_hash: await sha256Hex(inviteSecret) });
  return { roomId, inviteSecret };
}
export const joinRoom = (session: Session, roomId: string, inviteSecret: string) =>
  call(session, "join-room", { room_id: roomId, invite_secret: inviteSecret });
export const withdraw = (session: Session, roomId: string) => call(session, "withdraw", { room_id: roomId });
export const readStatus = (session: Session, roomId: string) => call<RoomStatus>(session, "status", { room_id: roomId });
export const evaluate = (session: Session, roomId: string) => call<RoundResult>(session, "evaluate", { room_id: roomId });

/** Lets the broker ask for the answer, for 14 days. It gets no way to seal, withdraw or read a number. */
export async function grantBroker({ client }: Session): Promise<void> {
  const { contract, broker_did } = await getConfig();
  if (!contract || !broker_did) throw new Error("not_configured");
  const { fanOutGrant } = await sdk();
  await client.updateMemberDelegation(
    fanOutGrant(
      {
        grantee: broker_did,
        contract_id: contract,
        scopes: [],
        allowed_hosts: [],
        window: { valid_until_secs: Math.floor(Date.now() / 1000) + GRANT_SECS },
      },
      BROKER_FUNCTIONS,
    ),
  );
}
