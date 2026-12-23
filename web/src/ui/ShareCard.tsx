import { t } from "../i18n";
import { Action } from "./Action";

const [WIDTH, HEIGHT] = [1200, 630];

function lines(c: CanvasRenderingContext2D, text: string, width: number): string[] {
  const out: string[] = [];
  for (const word of text.split(" ")) {
    const last = out.at(-1);
    if (last !== undefined && c.measureText(`${last} ${word}`).width <= width) out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
  }
  return out;
}

/** Drawn on this device, so no picture of a result is ever on our server. */
async function draw(distance: string, echoLeaked: boolean): Promise<Blob> {
  const canvas = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT });
  const c = canvas.getContext("2d");
  if (!c) throw new Error("no canvas");
  const display = "'STIX Two Text', Georgia, serif";
  await document.fonts.load(`400 64px ${display}`).catch(() => undefined);
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, WIDTH, HEIGHT);
  c.fillStyle = "#121212";
  c.font = `400 44px ${display}`;
  c.fillText("Peitho", 80, 104);
  c.font = `400 72px ${display}`;
  let y = 220;
  for (const line of lines(c, t("I got within {distance} of Peitho's sealed floor price.", { distance }), WIDTH - 160)) {
    c.fillText(line, 80, y);
    y += 80;
  }
  c.fillStyle = "#5c6168";
  c.font = `400 38px ${display}`;
  c.fillText(echoLeaked ? t("Echo leaked hers in chat.") : t("Echo never said hers outright."), 80, y + 10);
  c.fillStyle = "#121212";
  c.fillRect(WIDTH - 400, HEIGHT - 124, 320, 60); // The floor, still covered.
  c.fillStyle = "#121212";
  c.font = `400 36px ${display}`;
  c.fillText(`${location.host}/challenge`, 80, HEIGHT - 80);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("no picture"))), "image/png"));
}

export function ShareCard({ distance, echoLeaked }: { distance: string; echoLeaked: boolean }) {
  async function share() {
    const file = new File([await draw(distance, echoLeaked)], "peitho-challenge.png", { type: "image/png" });
    if (navigator.canShare?.({ files: [file] }) && matchMedia("(pointer: coarse)").matches) {
      // Closing the share sheet is not a failure.
      await navigator.share({ files: [file] }).catch(() => undefined);
      return;
    }
    const url = URL.createObjectURL(file);
    Object.assign(document.createElement("a"), { href: url, download: file.name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
  return <Action quiet run={share} busy={t("Drawing…")}>{t("Get it as a picture")}</Action>;
}
