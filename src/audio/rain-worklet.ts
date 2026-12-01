// Runs the rain model on the audio thread, in stereo. The main thread sets `rain`, `wind`,
// `roof` and `gain` as AudioParams.
import { RainSynth } from './rain-dsp';

// The AudioWorkletGlobalScope, which TypeScript's DOM library doesn't describe.
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(name: string, processor: new (options: { processorOptions?: { seed?: number } }) => AudioWorkletProcessor): void;

class RainProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rain', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'wind', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'roof', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'gain', defaultValue: 0, minValue: 0, maxValue: 2, automationRate: 'k-rate' },
      { name: 'hail', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'howl', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }

  private readonly synth: RainSynth;
  /** Somewhere for the right ear to go if the output is mono. */
  private spare = new Float32Array(128);

  constructor(options: { processorOptions?: { seed?: number } }) {
    super();
    this.synth = new RainSynth(sampleRate, options.processorOptions?.seed ?? 1);
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>) {
    const channels = outputs[0];
    if (!channels?.length) return true;
    if (this.spare.length !== channels[0].length) this.spare = new Float32Array(channels[0].length);
    const right = channels[1] ?? this.spare;
    this.synth.render(channels[0], right, { rain: parameters.rain[0], wind: parameters.wind[0], roof: parameters.roof[0], gain: parameters.gain[0], hail: parameters.hail[0], howl: parameters.howl[0] });
    return true;
  }
}

registerProcessor('rain', RainProcessor);
