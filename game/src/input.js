// Keyboard, mouse and touch all feed one small input object. Arrows / WASD
// fly, R/F (or Shift/Ctrl) work the throttle, the mouse steers toward where
// it points, and touch drags do the same. Buttons are reported as actions.

export function createInput(canvas, onAction) {
  const input = { roll: 0, pitch: 0, throttleDelta: 0, keys: new Set(), pointer: null };
  const held = (codes) => codes.some((c) => input.keys.has(c));

  addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.repeat) return;
    input.keys.add(e.code);
    const actions = {
      Enter: 'confirm', Space: 'confirm', KeyP: 'pause', Escape: 'pause',
      KeyM: 'mute', KeyC: 'camera', Digit1: 'mission1', Digit2: 'mission2',
      Digit3: 'mission3', KeyH: 'help',
    };
    if (actions[e.code]) onAction(actions[e.code]);
  });
  addEventListener('keyup', (e) => input.keys.delete(e.code));
  addEventListener('blur', () => { input.keys.clear(); input.pointer = null; });

  const setPointer = (e) => {
    const rect = canvas.getBoundingClientRect();
    input.pointer = {
      x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
      y: ((e.clientY - rect.top) / rect.height) * 2 - 1,
    };
  };
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) setPointer(e); });
  canvas.addEventListener('pointerdown', (e) => { setPointer(e); onAction('pointer'); });
  canvas.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') input.pointer = null; });
  canvas.addEventListener('pointerleave', () => { input.pointer = null; });
  canvas.addEventListener('wheel', (e) => { input.wheel = (input.wheel || 0) - Math.sign(e.deltaY); }, { passive: true });

  // Called once per frame: fold devices into roll / pitch / throttle.
  input.poll = () => {
    let roll = 0, pitch = 0, throttle = 0;
    if (held(['ArrowLeft', 'KeyA'])) roll -= 1;
    if (held(['ArrowRight', 'KeyD'])) roll += 1;
    if (held(['ArrowUp', 'KeyW'])) pitch += 1;
    if (held(['ArrowDown', 'KeyS'])) pitch -= 1;
    if (held(['KeyR', 'ShiftLeft', 'ShiftRight'])) throttle += 1;
    if (held(['KeyF', 'ControlLeft', 'ControlRight'])) throttle -= 1;
    if (input.wheel) { throttle += input.wheel * 2.2; input.wheel = 0; }
    if (roll === 0 && pitch === 0 && input.pointer) {
      const dead = 0.09;
      if (Math.abs(input.pointer.x) > dead) roll = Math.max(-1, Math.min(1, input.pointer.x * 1.5));
      if (Math.abs(input.pointer.y) > dead) pitch = Math.max(-1, Math.min(1, -input.pointer.y * 1.35));
    }
    input.roll = roll; input.pitch = pitch; input.throttleDelta = throttle;
    return input;
  };
  return input;
}
