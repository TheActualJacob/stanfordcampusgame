/** Minimal AudioWorkletGlobalScope typings (the DOM lib does not include them). */
declare const sampleRate: number;
declare const currentTime: number;
declare abstract class AudioWorkletProcessor { readonly port: MessagePort; constructor(options?: AudioWorkletNodeOptions); abstract process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>): boolean }
declare function registerProcessor(name: string, ctor: new (options?: AudioWorkletNodeOptions) => AudioWorkletProcessor): void;
