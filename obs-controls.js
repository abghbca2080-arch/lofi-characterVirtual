'use strict';
const $ = id => document.getElementById(id);
const connection = $('connection');
const controls = [...document.querySelectorAll('button, input')];
const activityButtons = [...document.querySelectorAll('[data-activity]')];
const moveButtons = [...document.querySelectorAll('[data-move]')];
const scheduleActivities = ['Coding', 'Sleeping', 'Walking'];
const scheduleInputs = scheduleActivities.map(name => $(`duration-${name.toLowerCase()}`));
const MOVEMENT_KEYS = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowleft', 'arrowdown', 'arrowright']);
const heldKeys = new Set();
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('rigged-character-obs-control') : null;
let viewerReady = false;
let scheduleTimer = null;
let scheduleDurations = [];
let scheduleIndex = 0;
let scheduleDeadline = 0;

function setEnabled(enabled) {
  viewerReady = enabled;
  for (const control of controls) control.disabled = !enabled;
  syncScheduleControls();
}
function syncScheduleControls() {
  const running = scheduleTimer !== null;
  for (const input of scheduleInputs) input.disabled = !viewerReady || running;
  $('start-schedule').disabled = !viewerReady || running;
  $('stop-schedule').disabled = !viewerReady || !running;
}
function send(message) {
  if (channel) channel.postMessage(message);
}
function formatRemaining(milliseconds) {
  const totalSeconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}
function updateScheduleStatus() {
  const activity = scheduleActivities[scheduleIndex];
  $('schedule-status').textContent = `Automatic cycle: ${activity} · ${formatRemaining(scheduleDeadline - Date.now())} remaining`;
}
function startSchedule() {
  if (!viewerReady || !channel) return;
  const durations = scheduleInputs.map(input => {
    if (!input.reportValidity()) return null;
    const minutes = input.valueAsNumber;
    return Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440 ? minutes * 60_000 : null;
  });
  if (durations.some(duration => duration === null)) return;

  scheduleDurations = durations;
  scheduleIndex = 0;
  const activateScheduledActivity = () => {
    send({ type: 'activity', name: scheduleActivities[scheduleIndex] });
    scheduleDeadline = Date.now() + scheduleDurations[scheduleIndex];
    updateScheduleStatus();
  };
  activateScheduledActivity();
  scheduleTimer = window.setInterval(() => {
    if (Date.now() >= scheduleDeadline) {
      scheduleIndex = (scheduleIndex + 1) % scheduleActivities.length;
      activateScheduledActivity();
    } else {
      updateScheduleStatus();
    }
  }, 1000);
  syncScheduleControls();
}
function stopSchedule(message = 'Automation stopped. Current activity will continue.') {
  if (scheduleTimer !== null) {
    window.clearInterval(scheduleTimer);
    scheduleTimer = null;
  }
  $('schedule-status').textContent = message;
  syncScheduleControls();
}
function releaseKeys() {
  for (const key of heldKeys) send({ type: 'moveKey', key, pressed: false });
  heldKeys.clear();
}
function setMovementKey(key, pressed) {
  if (!MOVEMENT_KEYS.has(key)) return;
  if (pressed) {
    if (heldKeys.has(key)) return;
    heldKeys.add(key);
  } else if (!heldKeys.delete(key)) return;
  send({ type: 'moveKey', key, pressed });
}

if (!channel) {
  connection.textContent = 'BroadcastChannel is unavailable in this OBS browser.';
} else {
  channel.onmessage = event => {
    const state = event.data;
    if (!state || state.type !== 'state') return;
    if (!state.ready && scheduleTimer !== null) stopSchedule('Viewer disconnected; automation stopped.');
    setEnabled(!!state.ready);
    connection.textContent = state.ready
      ? `Connected · ${state.moving ? 'Moving' : 'Standing'}`
      : 'Waiting for the viewer to finish loading…';
    for (const button of activityButtons) button.classList.toggle('active', button.dataset.activity === state.activity);
    $('speed').value = String(state.speed);
    $('speed-value').textContent = `${Number(state.speed).toFixed(2)}×`;
    $('skeleton').checked = !!state.skeleton;
    $('auto-rotate').checked = !!state.autoRotate;
    $('auto-walk').checked = !!state.autoWalk;
    $('night').checked = !!state.night;
    $('rain').checked = !!state.rain;
  };
  channel.postMessage({ type: 'hello' });
}

for (const button of activityButtons) button.addEventListener('click', () => {
  if (scheduleTimer !== null) stopSchedule('Automation stopped; manual activity selected.');
  send({ type: 'activity', name: button.dataset.activity });
});
$('start-schedule').addEventListener('click', startSchedule);
$('stop-schedule').addEventListener('click', () => stopSchedule());
$('speed').addEventListener('input', event => {
  $('speed-value').textContent = `${Number(event.target.value).toFixed(2)}×`;
  send({ type: 'speed', value: event.target.value });
});
$('skeleton').addEventListener('change', event => send({ type: 'skeleton', enabled: event.target.checked }));
$('auto-rotate').addEventListener('change', event => send({ type: 'autoRotate', enabled: event.target.checked }));
$('auto-walk').addEventListener('change', event => send({ type: 'autoWalk', enabled: event.target.checked }));
$('night').addEventListener('change', event => send({ type: 'night', enabled: event.target.checked }));
$('rain').addEventListener('change', event => send({ type: 'rain', enabled: event.target.checked }));

for (const button of moveButtons) {
  const key = button.dataset.move;
  button.addEventListener('pointerdown', event => {
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    setMovementKey(key, true);
  });
  for (const eventName of ['pointerup', 'pointercancel', 'lostpointercapture']) button.addEventListener(eventName, () => setMovementKey(key, false));
}

window.addEventListener('keydown', event => {
  const key = event.key.toLowerCase();
  if (!MOVEMENT_KEYS.has(key) || event.target instanceof HTMLInputElement) return;
  event.preventDefault();
  setMovementKey(key, true);
});
window.addEventListener('keyup', event => {
  const key = event.key.toLowerCase();
  if (MOVEMENT_KEYS.has(key)) {
    event.preventDefault();
    setMovementKey(key, false);
  }
});
window.addEventListener('blur', releaseKeys);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) releaseKeys();
});
