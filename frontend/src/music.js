export function chordIndex(chords, time) {
  let low = 0;
  let high = chords.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (chords[middle].start <= time) low = middle + 1;
    else high = middle;
  }
  const index = low - 1;
  if (index >= 0 && (time < chords[index].end || (low === chords.length && time === chords[index].end))) {
    return index;
  }
  return -1;
}

export function clock(seconds, precise = false) {
  const ticks = Math.floor(Math.max(0, seconds) * (precise ? 10 : 1));
  const whole = precise ? Math.floor(ticks / 10) : ticks;
  const minutes = Math.floor(whole / 60);
  const remainder = String(whole % 60).padStart(2, '0');
  return `${minutes}:${remainder}${precise ? `.${ticks % 10}` : ''}`;
}

export function chordText(name) {
  return name === 'N' ? 'No chord' : name;
}

export function chordStatus(chord) {
  if (chord.source === 'manual') return 'Corrected';
  if (chord.uncertain) return '? Uncertain';
  if (chord.name === 'N') return 'Rest';
  return chord.confidence == null ? 'Confidence unavailable' : 'Confident estimate';
}

export function validLoop(loop, duration) {
  return loop.start !== '' && loop.end !== '' && Number(loop.start) >= 0
    && Number(loop.end) <= duration && Number(loop.end) - Number(loop.start) >= 0.2 - 1e-8;
}

export function loopTarget(time, loop) {
  if (!loop) return null;
  return time >= Number(loop.end) || time < Number(loop.start) - 0.015 ? Number(loop.start) : null;
}
