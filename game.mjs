// Single production composition shared by the browser and Node benchmarks.
import { createSessionManager } from './engine/session-manager.mjs';
import { CPUProfileManager } from './cpu/cpu-profile-manager.mjs';
import { CHARACTERS } from './cpu/cpu-character-catalog.mjs';
export const SessionManager = createSessionManager({
  CPUProfileManager,
  defaultDisplayNames: () => Object.fromEntries(CHARACTERS.map((c) => [c.style, c.name])),
});
