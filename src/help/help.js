/** help.js — shows the installed version on the "How to use" page. */
const versionLabel = document.getElementById('version');
if (versionLabel && globalThis.chrome && chrome.runtime && chrome.runtime.getManifest) {
  versionLabel.textContent = `Version ${chrome.runtime.getManifest().version}.`;
}
