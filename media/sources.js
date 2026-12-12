export const sampleRate = 16000;

const part = (id, role, label, shade, versions) =>
  ({id, role, label, shade, versions});

export const media = Object.freeze({
  chime: part('chime', 'signal', '铜片试音', '#c27745', [
    {generation: 1, frames: 44800, cues: [
      {frame: 0, label: '第一击'}, {frame: 17600, label: '第二击'}, {frame: 33600, label: '余音'},
    ], shape: 'strike'},
  ]),
  flute: part('flute', 'signal', '笛孔试音', '#d18f55', [
    {generation: 1, frames: 41600, cues: [
      {frame: 960, label: '起音'}, {frame: 13800, label: '换气'}, {frame: 20200, label: '第二短句'},
    ], shape: 'breath'},
  ]),
  wings: part('wings', 'texture', '鸽铃声纹', '#43856d', [
    {generation: 1, frames: 44800, cues: [
      {frame: 2400, label: '短掠'}, {frame: 13200, label: '中段'}, {frame: 31200, label: '回响'},
    ], shape: 'wing'},
    {generation: 2, frames: 44800, cues: [
      {frame: 2600, label: '短掠'}, {frame: 13600, label: '中段'}, {frame: 31600, label: '回响'},
    ], shape: 'wing2'},
  ]),
  paving: part('paving', 'texture', '巷口脚步', '#4b8496', [
    {generation: 1, frames: 43200, cues: [
      {frame: 0, label: '第一步'}, {frame: 9400, label: '近处步声'}, {frame: 27500, label: '离开'},
    ], shape: 'steps'},
  ]),
});

export const scenes = {
  arch: {
    id: 'arch', label: '门楼回声', subtitle: '两声短击落在从近到远的巷口声纹里。',
    allowed: ['chime', 'wings', 'paving'],
    preset: [{id: 'chime', level: 69, pan: -20, delay: 0}, {id: 'wings', level: 48, pan: 30, delay: 100}],
  },
  turn: {
    id: 'turn', label: '转角短句', subtitle: '在换气前后的片刻辨认远处的脚步节奏。',
    allowed: ['flute', 'paving', 'wings'],
    preset: [{id: 'flute', level: 68, pan: 12, delay: 100}, {id: 'paving', level: 47, pan: -32, delay: 0}],
  },
};

export function selectScene(id) {
  return Object.hasOwn(scenes, id) ? scenes[id] : null;
}

export function selectSource(id) {
  return Object.hasOwn(media, id) ? media[id] : null;
}

export function selectVersion(id, generation) {
  const source = selectSource(id);
  if (!source) return null;
  return source.versions.find(version => version.generation === generation) ?? null;
}

export function currentGeneration(id) {
  const source = selectSource(id);
  return source ? source.versions.at(-1).generation : null;
}

export function versionInfo(id, generation) {
  const source = selectSource(id);
  const version = selectVersion(id, generation);
  if (!source || !version) return null;
  const {shape, ...info} = version;
  return {
    id: source.id, role: source.role, label: source.label, shade: source.shade,
    ...info, sampleRate, duration: version.frames / sampleRate,
  };
}

export function sourceInfo(id) {
  const source = selectSource(id);
  if (!source) return null;
  const generation = currentGeneration(id);
  return {
    ...versionInfo(id, generation),
    generations: source.versions.map(version => version.generation),
  };
}

export function catalog(scene) {
  return scene.allowed.map(sourceInfo);
}

export function frameDelay(ms) {
  return ms * (sampleRate / 1000);
}

export function time(frame) {
  return frame / sampleRate;
}
