import fs from "node:fs";
import dotenv from "dotenv";
import webpush from "web-push";

if (!fs.existsSync(".env") || !fs.existsSync("server.js"))
    throw Error("Run inside the server folder containing server.js and .env");
const env = dotenv.parse(fs.readFileSync(".env"));
const fields = ["VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"];
if (fields.some((key) => key in env || process.env[key]))
    throw Error(
        "VAPID settings already exist. Keep and reuse the original keys.",
    );
const email = process.argv[2];
if (!/^[A-Za-z0-9._+-]+@[A-Za-z0-9.-]+\.[a-zA-Z]{2,}$/.test(email ?? ""))
    throw Error("Pass your contact email after the script name.");
const keys = webpush.generateVAPIDKeys();
fs.appendFileSync(
    ".env",
    "\nVAPID_SUBJECT=mailto:" +
    email +
    "\nVAPID_PUBLIC_KEY=" +
    keys.publicKey +
    "\nVAPID_PRIVATE_KEY=" +
    keys.privateKey +
    "\n",
);
console.log(
    "Added VAPID settings to server .env. Keep this file private. Restart both servers.",
);
