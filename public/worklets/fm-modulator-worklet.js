/**
 * FM Modulator AudioWorklet Processor
 *
 * Takes an input audio signal (the message) and produces a frequency-modulated
 * carrier wave. The instantaneous frequency of the output is:
 *   f(t) = carrierFreq + freqDeviation * message(t)
 *
 * The output is: cos(phase), where phase accumulates based on f(t).
 */
class FMModulatorProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.phase = 0;
  }

  static get parameterDescriptors() {
    return [
      {
        name: 'carrierFrequency',
        defaultValue: 6000,
        minValue: 2000,
        maxValue: 15000,
        automationRate: 'k-rate',
      },
      {
        name: 'frequencyDeviation',
        defaultValue: 2000,
        minValue: 100,
        maxValue: 5000,
        automationRate: 'k-rate',
      },
    ];
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];

    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }

    const inputChannel = input[0];
    const outputChannel = output[0];

    const carrierFreq = parameters.carrierFrequency[0];
    const freqDev = parameters.frequencyDeviation[0];
    const twoPi = 2 * Math.PI;

    for (let i = 0; i < inputChannel.length; i++) {
      const messageSample = inputChannel[i];

      // Instantaneous frequency = carrier + deviation * message
      const instantFreq = carrierFreq + freqDev * messageSample;

      // Advance the phase accumulator
      this.phase += (twoPi * instantFreq) / sampleRate;

      // Keep phase in [0, 2π) to avoid floating-point overflow
      if (this.phase >= twoPi) {
        this.phase -= twoPi;
      }

      // Output the FM signal
      outputChannel[i] = Math.cos(this.phase);
    }

    return true;
  }
}

registerProcessor('fm-modulator', FMModulatorProcessor);
