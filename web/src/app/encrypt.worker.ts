// Private network mode: Zama's encrypt worker with every way out closed but one, a port to the page, where the mixnet's
// tunnel is. The page hands the port over first; only then is Zama's code loaded.
import { closeOtherWaysOut, type Fetch } from "../../../packages/core/src/route";
import zamaWorker from "@zama-fhe/sdk/encrypt.worker.js?url";

type Answer = { id: number; status: number; headers: Record<string, string>; body: ArrayBuffer; error?: string };

addEventListener("message", ({ data: port }: MessageEvent<MessagePort>) => {
  const waiting = new Map<number, (answer: Answer) => void>();
  let next = 0;
  port.onmessage = ({ data }: MessageEvent<Answer>) => {
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  };
  const own = fetch.bind(self);
  const throughPage: Fetch = async (input, init) => {
    const request = new Request(input as RequestInfo, init);
    if (!/^https?:/.test(request.url)) return own(input, init);
    const id = next++;
    const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.text();
    const answer = await new Promise<Answer>((done) => {
      waiting.set(id, done);
      port.postMessage({ id, url: request.url, init: { method: request.method, headers: Object.fromEntries(request.headers), body } });
    });
    if (answer.error) throw new TypeError(answer.error);
    return new Response([204, 205, 304].includes(answer.status) ? null : answer.body, { status: answer.status, headers: answer.headers });
  };
  closeOtherWaysOut(self, throughPage);
  void import(/* @vite-ignore */ new URL(zamaWorker, import.meta.url).href);
}, { once: true });
