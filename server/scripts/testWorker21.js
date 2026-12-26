import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import assert from "node:assert/strict";
const handlers = {},
  shown = [],
  receipts = [];
const self = {
  addEventListener: (name, fn) => (handlers[name] = fn),
  registration: {
    showNotification: async (title, options) => shown.push({ title, options }),
  },
  clients: { matchAll: async () => [{ postMessage: (e) => receipts.push(e) }] },
};
const file = fileURLToPath(
  new URL("../../client/sw-template.js", import.meta.url),
);
vm.runInNewContext(readFileSync(file, "utf8"), {
  self,
  __BUILD__: "fixture",
  __ASSETS__: [],
});
async function send(text) {
  let pending;
  handlers.push({
    data: text === undefined ? null : { json: () => JSON.parse(text) },
    waitUntil: (p) => (pending = p),
  });
  await pending;
}
await send();
await send("Test push message");
await send('{"test":true}');
await send('{"title":"Wicket! IND 40/1","body":"A batter is out","seq":41}');
assert.equal(shown.length, 4);
assert.match(shown[0].title, /Browser push test/);
assert.match(shown[1].title, /Browser push test/);
assert.match(shown[2].title, /Server test/);
assert.equal(shown[3].options.tag, "krikbuzz-demo-41");
assert.equal(receipts.length, 4);
self.registration.showNotification = async () => {
  throw Error("blocked");
};
await send("test");
assert.match(receipts.at(-1).text, /display failed/);
console.log("PASS empty, plain-text, server, wicket and display error cases");
