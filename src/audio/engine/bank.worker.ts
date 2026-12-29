/** Renders sounds, drum kits, impulse responses and compositions off the main thread. */
import { runJob, transferables, type Job } from './jobs';
const port = self as unknown as { onmessage: ((e: MessageEvent) => void) | null; postMessage(m: unknown, t: Transferable[]): void };
port.onmessage = e => { const { n, job } = e.data as { n: number; job: Job }; try { const result = runJob(job); port.postMessage({ n, result }, transferables(result)); } catch (err) { port.postMessage({ n, error: String(err) }, []); } };
