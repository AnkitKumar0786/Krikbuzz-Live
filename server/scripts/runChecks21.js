import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
const cases = [
  "testEngine",
  "testModels",
  "testPredictions",
  "testWebSocket",
  "testLeaderboardSocket",
  "testCommunity",
  "testAsk17",
  "testAskHttp17",
  "testStep18",
  "testPush20",
  "testWorker21",
  "testFreeTier",
];
let failures = 0;
for (const name of cases) {
  const file = "scripts/" + name + ".js";
  if (!existsSync(file)) {
    console.warn("Missing", file);
    failures++;
    continue;
  }
  const result = spawnSync(process.execPath, [file], {
    stdio: "inherit",
    timeout: 30000,
  });
  if (result.status !== 0) {
    console.error("FAIL", file);
    failures++;
  }
}
console.log(cases.length - failures, "of", cases.length, "checks passed");
if (failures) process.exitCode = 1;
