// A browser with a new profile of its own, driven over the DevTools protocol
// on a pipe. Branded Chrome no longer takes `--load-extension`; the protocol
// can still load an unpacked extension.
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Readable, Writable } from "node:stream";

export type BrowserName = "chrome" | "edge";

const programFiles = [
  process.env.PROGRAMFILES,
  process.env["PROGRAMFILES(X86)"],
].filter((folder) => folder !== undefined);

const locations: Record<BrowserName, string[]> = {
  chrome: [
    ...programFiles.map((folder) =>
      join(folder, "Google/Chrome/Application/chrome.exe"),
    ),
    "/usr/bin/google-chrome",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ],
  edge: [
    ...programFiles.map((folder) =>
      join(folder, "Microsoft/Edge/Application/msedge.exe"),
    ),
    "/usr/bin/microsoft-edge",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  ],
};

export function findBrowser(name: BrowserName): string {
  const found = locations[name].find((path) => existsSync(path));
  if (!found) throw new Error(`${name} is not installed where expected.`);
  return found;
}

type Message = {
  id?: number;
  result?: unknown;
  error?: { message: string };
};

export type Page = {
  targetId: string;
  sessionId: string;
  /** Runs an expression in the page and returns its value. */
  evaluate: <T>(expression: string) => Promise<T>;
};

export type BrowserOptions = {
  headless?: boolean;
  /** A profile folder of the caller's, which `close` leaves in place. */
  profile?: string;
};

export class Browser {
  #process: ChildProcess;
  #profile: string;
  #ownsProfile: boolean;
  #next = 0;
  #waiting = new Map<number, (message: Message) => void>();
  #buffer = "";

  constructor(
    executable: string,
    args: string[],
    { headless = true, profile }: BrowserOptions = {},
  ) {
    this.#ownsProfile = profile === undefined;
    this.#profile = profile ?? mkdtempSync(join(tmpdir(), "rules-load-check-"));
    this.#process = spawn(
      executable,
      [
        ...(headless ? ["--headless=new"] : []),
        `--user-data-dir=${this.#profile}`,
        "--remote-debugging-pipe",
        "--enable-unsafe-extension-debugging",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-sync",
        "--disable-background-networking",
        "--disable-component-update",
        ...args,
        "about:blank",
      ],
      { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] },
    );
    const output = this.#process.stdio[4] as Readable;
    output.setEncoding("utf8");
    output.on("data", (data: string) => this.#receive(data));
    this.#process.on("exit", () => this.#failAll("The browser has closed."));
    this.#process.on("error", (error) => this.#failAll(error.message));
  }

  #failAll(message: string): void {
    for (const answer of this.#waiting.values()) {
      answer({ error: { message } });
    }
    this.#waiting.clear();
  }

  #receive(data: string): void {
    const parts = (this.#buffer + data).split("\0");
    this.#buffer = parts.pop() ?? "";
    for (const part of parts) {
      const message = JSON.parse(part) as Message;
      if (message.id === undefined) continue;
      this.#waiting.get(message.id)?.(message);
      this.#waiting.delete(message.id);
    }
  }

  send<T>(method: string, params: object = {}, sessionId?: string): Promise<T> {
    this.#next += 1;
    const id = this.#next;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#waiting.delete(id);
        reject(
          new Error(
            `${method}: no answer within 60 seconds: ${JSON.stringify(params).slice(0, 300)}`,
          ),
        );
      }, 60_000);
      this.#waiting.set(id, (message) => {
        clearTimeout(timer);
        if (message.error) {
          reject(new Error(`${method}: ${message.error.message}`));
        } else resolve(message.result as T);
      });
      (this.#process.stdio[3] as Writable).write(
        `${JSON.stringify({ id, method, params, sessionId })}\0`,
      );
    });
  }

  /** Talks to a page or a worker that is already there. */
  async attach(targetId: string): Promise<Page> {
    const { sessionId } = await this.send<{ sessionId: string }>(
      "Target.attachToTarget",
      { targetId, flatten: true },
    );
    const evaluate = async <T>(expression: string): Promise<T> => {
      const { result, exceptionDetails } = await this.send<{
        result: { value: T };
        exceptionDetails?: { exception?: { description?: string } };
      }>(
        "Runtime.evaluate",
        { expression, awaitPromise: true, returnByValue: true },
        sessionId,
      );
      if (exceptionDetails) {
        throw new Error(exceptionDetails.exception?.description ?? expression);
      }
      return result.value;
    };
    return { targetId, sessionId, evaluate };
  }

  async open(url: string): Promise<Page> {
    const { targetId } = await this.send<{ targetId: string }>(
      "Target.createTarget",
      { url },
    );
    const page = await this.attach(targetId);
    // A new tab shows an empty page until its address has loaded.
    for (let tries = 0; tries < 200; tries += 1) {
      const loaded = await page
        .evaluate<boolean>(
          "location.href !== 'about:blank' && document.readyState === 'complete'",
        )
        .catch(() => false);
      if (loaded) return page;
      await new Promise((done) => setTimeout(done, 50));
    }
    throw new Error(`${url} did not load.`);
  }

  async close(): Promise<void> {
    const exited = new Promise((done) => {
      if (this.#process.exitCode !== null) done(undefined);
      else this.#process.once("exit", done);
    });
    await this.send("Browser.close").catch(() => undefined);
    const timer = setTimeout(() => {
      const { pid } = this.#process;
      // The whole tree: a browser is more than the process that started it.
      if (process.platform === "win32" && pid) {
        spawnSync("taskkill", ["/pid", `${pid}`, "/t", "/f"]);
      } else this.#process.kill("SIGKILL");
    }, 10_000);
    await exited;
    clearTimeout(timer);
    if (!this.#ownsProfile) return;
    rmSync(this.#profile, {
      recursive: true,
      force: true,
      maxRetries: 20,
      retryDelay: 250,
    });
  }
}
