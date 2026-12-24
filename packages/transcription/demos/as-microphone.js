/**
 * What the playground gives an adapter that asks for the microphone.
 *
 * An adapter hears the way it would in an app, by asking the browser for the
 * microphone with getUserMedia. The playground answers that request itself,
 * with what the person picked: the microphone; a call, their microphone and
 * another tab's sound, each on a channel of its own; or an audio file, played
 * aloud too so they hear what the adapter hears. Test tools give a page a
 * fake microphone the same way.
 */

/**
 * Answer the page's requests for the microphone with what the person picked.
 *
 * @param {() => { microphone: true } | { call: true } | { recording: Blob } | null} picked -
 *   The microphone itself, a call, a file, or null for nothing, which
 *   refuses the request as a browser refuses one the user declined
 */
export function answerMicrophone(picked) {
  const devices = navigator.mediaDevices;
  if (!devices?.getUserMedia) return;
  const browsers = devices.getUserMedia.bind(devices);
  devices.getUserMedia = async (constraints) => {
    if (!constraints?.audio || constraints.video) return browsers(constraints);
    const given = picked();
    if (!given) throw new DOMException('No audio was given', 'NotAllowedError');
    if (given.microphone) return browsers(constraints);
    if (given.call) return onACall(await browsers(constraints), devices);
    return playing(given.recording);
  };
}

/**
 * A call: the microphone on the first channel, the staff member, and the
 * sound of a tab the person shares, such as a video call's, on the second,
 * the person they're helping. Chrome and Edge share a tab's sound; the tab
 * goes on playing as before.
 */
async function onACall(microphone, devices) {
  const shared = await devices.getDisplayMedia({ video: true, audio: true });
  if (!shared.getAudioTracks().length) {
    for (const track of [...shared.getTracks(), ...microphone.getTracks()]) track.stop();
    throw new DOMException('The call\'s tab was shared without its sound', 'NotAllowedError');
  }
  const mixing = new AudioContext();
  const merged = mixing.createChannelMerger(2);
  mixing.createMediaStreamSource(microphone).connect(merged, 0, 0);
  mixing.createMediaStreamSource(new MediaStream(shared.getAudioTracks())).connect(merged, 0, 1);
  const given = mixing.createMediaStreamDestination();
  given.channelCount = 2;
  merged.connect(given);
  // Stopping the stream, as an adapter does when it's done, stops the microphone and the sharing.
  for (const track of given.stream.getTracks()) {
    const stop = track.stop.bind(track);
    track.stop = () => {
      stop();
      for (const each of [...shared.getTracks(), ...microphone.getTracks()]) each.stop();
      mixing.close().catch(() => {});
    };
  }
  return given.stream;
}

/** A stream playing a recording, aloud as well. */
async function playing(recording) {
  const speakers = new AudioContext();
  const source = speakers.createBufferSource();
  source.buffer = await speakers.decodeAudioData(await recording.arrayBuffer());
  // As many channels as the recording has: a mono one stays one speaker, a
  // call recorded with each side on its own channel stays two.
  const given = speakers.createMediaStreamDestination();
  given.channelCount = Math.min(2, source.buffer.numberOfChannels);
  source.connect(speakers.destination);
  source.connect(given);
  // Stopping the stream, as an adapter does when it's done, stops the playing.
  for (const track of given.stream.getTracks()) {
    const stop = track.stop.bind(track);
    track.stop = () => { stop(); source.onended = null; speakers.close().catch(() => {}); };
  }
  source.onended = () => speakers.close().catch(() => {});
  source.start();
  return given.stream;
}
