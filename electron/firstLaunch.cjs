'use strict';

const fs = require('fs');
const path = require('path');

const FIRST_LAUNCH_MESSAGE =
  'hello thank you for using oninon, your data is safe this is not a virus I am a 8 grade student who is failing class instead of focusing on class I code apps and virus for jokes in class so when I just sai virus dont click off cuz if you do bye to system 32 jk have a great time useing oninon';

const FIRST_LAUNCH_MARKER = 'first-launch.json';

/**
 * Print the welcome message only on the very first launch.
 * A small marker file in the user-data folder remembers later launches.
 * Returns true when this call was the first launch.
 */
function announceFirstLaunch(userDataDir, print = console.log) {
  if (typeof userDataDir !== 'string' || !userDataDir) return false;
  const markerPath = path.join(userDataDir, FIRST_LAUNCH_MARKER);
  try {
    if (fs.existsSync(markerPath)) return false;
  } catch {
    return false;
  }
  try {
    fs.mkdirSync(userDataDir, { recursive: true });
  } catch {
    // Printing the greeting is still safe even if the folder cannot be created yet.
  }
  print(FIRST_LAUNCH_MESSAGE);
  try {
    fs.writeFileSync(
      markerPath,
      JSON.stringify({ firstLaunchAt: new Date().toISOString() }),
      'utf8',
    );
  } catch {
    // If the marker cannot be saved, the greeting prints again on the next launch.
  }
  return true;
}

module.exports = { FIRST_LAUNCH_MESSAGE, FIRST_LAUNCH_MARKER, announceFirstLaunch };
