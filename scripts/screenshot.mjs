// Captures a small running Obsidian window, notices and status bar included,
// through the DevTools port. See docs/screenshots.md.
//
//   node scripts/screenshot.mjs <port> <file.png> [obsidian|moonstone]
import { writeFileSync } from "node:fs";

const [port, file, theme = "obsidian"] = process.argv.slice(2);
if (!port || !file) {
	console.error("usage: node scripts/screenshot.mjs <port> <file.png> [obsidian|moonstone]");
	process.exit(1);
}
const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
const page = targets.find((target) => target.type === "page" && target.url.startsWith("app://"));
if (!page) throw new Error(`no Obsidian window on port ${port}`);
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve) => socket.addEventListener("open", resolve));
let count = 0;
function call(method, params = {}) {
	const id = ++count;
	return new Promise((resolve, reject) => {
		const listen = (event) => {
			const message = JSON.parse(event.data);
			if (message.id !== id) return;
			socket.removeEventListener("message", listen);
			if (message.error) reject(new Error(message.error.message));
			else resolve(message.result);
		};
		socket.addEventListener("message", listen);
		socket.send(JSON.stringify({ id, method, params }));
	});
}
const run = (expression) => call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });

const width = 900;
const height = 300;
await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: false });
await run(`(async () => {
	window.__before = app.vault.getConfig("theme");
	app.changeTheme(${JSON.stringify(theme)});
	app.workspace.leftSplit.collapse();
	app.workspace.rightSplit.collapse();
	await sleep(800);
})()`);
const shot = await call("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width, height, scale: 1 } });
writeFileSync(file, Buffer.from(shot.data, "base64"));
await run(`app.changeTheme(window.__before); delete window.__before;`);
await call("Emulation.clearDeviceMetricsOverride");
socket.close();
console.log(`wrote ${file}`);
