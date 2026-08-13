/**
 * FM Demodulator AudioWorklet Processor
 *
 * Performs quadrature FM demodulation:
 * 1. Mix the incoming FM signal with cos(carrier) and -sin(carrier) to get I/Q
 * 2. Low-pass filter I and Q components
 * 3. Use a phase-difference discriminator to recover the message
 * 4. Scale output by sampleRate / (2π × freqDeviation) for correct amplitude
 */
class FMDemodulatorProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.carrierPhase = 0;

    // IIR low-pass filter state for I and Q channels
    this.iFiltered = 0;
    this.qFiltered = 0;

    // Previous I and Q values for the phase-difference discriminator
    this.prevI = 0;
    this.prevQ = 0;

    // DC removal filter state (very slow)
    this.dcEstimate = 0;

    // Output smoothing
    this.prevOutput = 0;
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
      {
        name: 'lpfCutoff',
        defaultValue: 4000,
        minValue: 500,
        maxValue: 10000,
        automationRate: 'k-rate',
      },
      {
        name: 'outputGain',
        defaultValue: 1.0,
        minValue: 0.1,
        maxValue: 5.0,
        automationRate: 'k-rate',
      },
    ];
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    const output = outputs[0];

    if (!input || !input[0] || input[0].length === 0) {
      if (output[0]) output[0].fill(0);
      return true;
    }

    const inputChannel = input[0];
    const outputChannel = output[0];

    const carrierFreq = parameters.carrierFrequency[0];
    const freqDev = parameters.frequencyDeviation[0];
    const lpfCutoff = parameters.lpfCutoff[0];
    const outputGain = parameters.outputGain[0];
    const twoPi = 2 * Math.PI;

    // Compute LPF coefficient (bilinear transform)
    const dt = 1.0 / sampleRate;
    const rc = 1.0 / (twoPi * lpfCutoff);
    const alpha = dt / (rc + dt);

    // Scaling factor to recover original message amplitude:
    // dPhase per sample = (2π × freqDev × m) / sampleRate
    // So m = dPhase × sampleRate / (2π × freqDev)
    const scaleFactor = sampleRate / (twoPi * freqDev);

    // DC removal time constant (very slow, ~5 Hz)
    const dcAlpha = (twoPi * 5.0) / (twoPi * 5.0 + sampleRate);

    for (let i = 0; i < inputChannel.length; i++) {
      const sample = inputChannel[i];

      // Step 1: Quadrature mixing — multiply by cos and -sin of carrier
      // The factor of 2 compensates for the mixing loss (cos²+sin² averaging)
      const cosCarrier = Math.cos(this.carrierPhase);
      const sinCarrier = Math.sin(this.carrierPhase);

      const iRaw = sample * cosCarrier * 2.0;
      const qRaw = sample * -sinCarrier * 2.0;

      // Advance carrier phase
      this.carrierPhase += (twoPi * carrierFreq) / sampleRate;
      if (this.carrierPhase >= twoPi) {
        this.carrierPhase -= twoPi;
      }

      // Step 2: Low-pass filter I and Q
      this.iFiltered += alpha * (iRaw - this.iFiltered);
      this.qFiltered += alpha * (qRaw - this.qFiltered);

      // Step 3: Phase-difference discriminator
      // Δφ = atan2(Q[n]·I[n-1] − I[n]·Q[n-1], I[n]·I[n-1] + Q[n]·Q[n-1])
      const cross = this.qFiltered * this.prevI - this.iFiltered * this.prevQ;
      const dot = this.iFiltered * this.prevI + this.qFiltered * this.prevQ;
      const dPhase = Math.atan2(cross, dot);

      this.prevI = this.iFiltered;
      this.prevQ = this.qFiltered;

      // Step 4: Scale to recover original message amplitude
      let demodulated = dPhase * scaleFactor;

      // Step 5: Very gentle DC removal
      this.dcEstimate += dcAlpha * (demodulated - this.dcEstimate);
      demodulated -= this.dcEstimate;

      // Step 6: Apply output gain and light smoothing
      demodulated *= outputGain;
      this.prevOutput = 0.15 * this.prevOutput + 0.85 * demodulated;

      // Clamp output to [-1, 1]
      outputChannel[i] = Math.max(-1, Math.min(1, this.prevOutput));
    }

    return true;
  }
}

registerProcessor('fm-demodulator', FMDemodulatorProcessor);
