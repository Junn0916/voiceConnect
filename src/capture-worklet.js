// Deliver 20 ms mono frames from exactly one stream. The output is deliberately silent.
class SpeechFrames extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frame = new Float32Array(Math.round(sampleRate / 50));
    this.count = 0;
  }
  process(inputs) {
    const sound = inputs[0][0];
    const size = sound?.length || 128;
    for (let i = 0; i < size; i++) {
      this.frame[this.count++] = sound ? sound[i] : 0;
      if (this.count === this.frame.length) {
        const pcm = this.frame;
        this.port.postMessage({ pcm, at: ((currentFrame + i + 1) * 1000) / sampleRate }, [pcm.buffer]);
        this.frame = new Float32Array(Math.round(sampleRate / 50));
        this.count = 0;
      }
    }
    return true;
  }
}
registerProcessor("speech-frames", SpeechFrames);
