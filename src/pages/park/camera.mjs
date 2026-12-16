export const CAMERA_PRESETS = Object.freeze([
  Object.freeze({
    id: 'plaza',
    label: 'Plaza',
    hotkey: '1',
    position: Object.freeze([34, 30, 34]),
    target: Object.freeze([0, 0, 0]),
  }),
  Object.freeze({
    id: 'zoo',
    label: 'Zoo',
    hotkey: '2',
    position: Object.freeze([-26, 20, 28]),
    target: Object.freeze([-12, 0, 12]),
  }),
  Object.freeze({
    id: 'coasters',
    label: 'Coasters',
    hotkey: '3',
    position: Object.freeze([18, 22, -38]),
    target: Object.freeze([0, 2, -24]),
  }),
  Object.freeze({
    id: 'power',
    label: 'Power',
    hotkey: '4',
    position: Object.freeze([14, 14, -6]),
    target: Object.freeze([0, 1, -18]),
  }),
]);

export function getCameraPreset(id) {
  return CAMERA_PRESETS.find((preset) => preset.id === id) ?? null;
}

export function getCameraPresetByHotkey(key) {
  return CAMERA_PRESETS.find((preset) => preset.hotkey === key) ?? null;
}
