const path = require('node:path');
const fs = require('node:fs');

// Only the engineering package opts into this profile scheme. Legacy installs
// retain their existing application data. Never silently fall back in portable mode.
function profilePaths({exePath, appData, portable}) {
  if (!path.isAbsolute(exePath) || !path.isAbsolute(appData) || typeof portable !== 'boolean') throw Error('Invalid profile paths');
  const base = portable ? path.join(path.dirname(exePath), 'data') : path.join(appData, 'ATLAS Engineering');
  return {userData:path.join(base,'profile'), sessionData:path.join(base,'session'), logs:path.join(base,'logs')};
}
function prepareProfile(app) {
  const exePath=app.getPath('exe');
  const portable=fs.existsSync(path.join(path.dirname(exePath),'portable.mode'));
  const dirs=profilePaths({exePath,appData:app.getPath('appData'),portable});
  for(const dir of Object.values(dirs)) {
    fs.mkdirSync(dir,{recursive:true});
    const probe=fs.mkdtempSync(path.join(dir,'.atlas-write-'));
    fs.rmdirSync(probe);
  }
  app.setPath('userData',dirs.userData);
  app.setPath('sessionData',dirs.sessionData);
  app.setAppLogsPath(dirs.logs);
  return {portable,...dirs};
}
module.exports={profilePaths,prepareProfile};
