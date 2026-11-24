// Runs the engine model on the audio thread. The main thread sets `rpm`, `load` and `gain` as
// AudioParams and posts an EngineProfile whenever the engine changes.
import { EngineSynth } from './engine-dsp';
import { engines, type EngineProfile } from './mix';

// The AudioWorkletGlobalScope, which TypeScript's DOM library doesn't describe.
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new (options: { processorOptions?: { seed?: number } }) => AudioWorkletProcessor): void;

class EngineProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 900, minValue: 0, maxValue: 20000, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'gain', defaultValue: 0, minValue: 0, maxValue: 2, automationRate: 'k-rate' },
    ];
  }

  private readonly synth: EngineSynth;

  constructor(options: { processorOptions?: { seed?: number } }) {
    super();
    this.synth = new EngineSynth(sampleRate, engines.none, options.processorOptions?.seed ?? 1);
    this.port.onmessage = (e: MessageEvent<EngineProfile>) => this.synth.setProfile(e.data);
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>) {
    const channels = outputs[0];
    if (!channels?.length) return true;
    this.synth.render(channels[0], { rpm: parameters.rpm[0], load: parameters.load[0], gain: parameters.gain[0] });
    for (let c = 1; c < channels.length; c++) channels[c].set(channels[0]);
    return true;
  }
}

registerProcessor('engine', EngineProcessor);
