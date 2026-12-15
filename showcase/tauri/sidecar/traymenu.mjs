// The tray (menu bar) icon's right-click menu, as the items main.rs builds it from. Grouped by what it's opened for:
// asking first, then the panel and the update, then housekeeping (diagnostics, quit) at the bottom where macOS puts it.
// Stop is there only while something is running (a greyed Stop sat in the menu almost all the time).
// look: the look's name (JARVIS…); loggingIn: the provider being signed in to; model: the model's name, or null;
// keys: the hotkeys (null when the system can't register them); mac: show the ⌘, and ⌘Q key equivalents.
export function menuItems({ look, busy = false, loggingIn = null, model = null, snap = false, keys = null, update = {}, diagnosing = false, mac = false }) {
  const status = busy ? `${look} is working…` : loggingIn ? `Signing in to ${loggingIn}…` : model ? `${look} is ready · ${model}` : 'Not signed in';
  const v = update.available;
  const updateLabel = update.page ? `Get Roamies ${v}…` : update.installing ? `Updating to ${v}…` : `Update to ${v} and Restart`;
  return [
    { id: 'status', label: status, enabled: false },
    { sep: true },
    { id: 'ask', label: `Ask ${look}…`, enabled: !busy },
    ...(snap ? [{ id: 'snap', label: 'Ask About an Area…', ...(keys ? { accel: keys.snap } : {}) }] : []),
    { id: 'show', label: `Show ${look}`, ...(keys ? { accel: keys.summon } : {}) },
    ...(busy ? [{ id: 'stop', label: 'Stop' }] : []),
    { sep: true },
    { id: 'panel', label: 'Open Panel…', ...(mac ? { accel: 'CmdOrCtrl+,' } : {}) },
    ...(v ? [{ id: 'install_update', label: updateLabel, enabled: !update.installing }] : []),
    { sep: true },
    { id: 'diagnostics', label: 'Save Diagnostics…', enabled: !diagnosing },
    { id: 'quit', label: 'Quit Roamies', ...(mac ? { accel: 'CmdOrCtrl+Q' } : {}) },
  ];
}
