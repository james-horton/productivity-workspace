// update-checker.js
const { exec } = require('child_process');
const { config } = require('./config');

// Run everything from the server directory, where package.json lives
const execOptions = { cwd: __dirname };

let updating = false;
// Stays true after a failed update: once git pull has succeeded the hashes match,
// so comparing them alone would never retry a failed install or restart.
let updatePending = false;

function applyUpdate() {
  updating = true;
  updatePending = true;
  // Install dependencies before restarting; only restart if the install succeeds
  const command = `git pull && npm ci && pm2 restart ${config.updater.pm2ProcessName}`;
  exec(command, execOptions, (err, stdout) => {
    updating = false;
    if (err) return console.error('Update error (will retry at next check):', err);
    updatePending = false;
    console.log('Update successful:', stdout);
  });
}

function checkForUpdates() {
  if (updating) return console.log('Update already in progress. Skipping check.');
  exec('git fetch', execOptions, (err) => {
    if (err) return console.error('Git fetch error:', err);
    exec('git rev-parse HEAD', execOptions, (err, localHash) => {
      if (err) return console.error('Git rev-parse HEAD error:', err);
      exec('git rev-parse origin/main', execOptions, (err, remoteHash) => {
        if (err) return console.error('Git rev-parse origin/main error:', err);
        if (updating) return;
        if (updatePending || localHash.trim() !== remoteHash.trim()) {
          console.log(updatePending ? 'Retrying unfinished update...' : 'New version found. Updating...');
          applyUpdate();
        } else {
          console.log('No updates available.');
        }
      });
    });
  });
}

// Check at configured interval (converted from minutes to milliseconds)
const checkIntervalMs = config.updater.checkIntervalMinutes * 60 * 1000;
console.log(`Update checker started. Checking every ${config.updater.checkIntervalMinutes} minutes.`);

setInterval(checkForUpdates, checkIntervalMs);
checkForUpdates();