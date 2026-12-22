import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

/** Asks for one line in the terminal. With `hide`, what is typed never appears on screen. */
export async function ask(question: string, hide = false): Promise<string> {
  process.stdout.write(question);
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!hide) process.stdout.write(chunk);
      done();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY, historySize: 0 });
  rl.on("SIGINT", () => process.exit(130));
  try {
    return await rl.question("");
  } finally {
    rl.close();
    if (hide) process.stdout.write("\n");
  }
}
