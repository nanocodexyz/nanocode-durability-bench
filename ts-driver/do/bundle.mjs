// node do/bundle.mjs DIST OUT VERSION: bundle do/nano.mjs (the DO and its in-memory baseline) into OUT, copying
// DIST/nanocode_wasm_gates.wasm beside it with modules.json and pins.json.
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";
import workerdModule from "workerd";

const HERE = fileURLToPath(new URL(".", import.meta.url));
const [dist, out, version] = process.argv.slice(2);
const workerd = typeof workerdModule === "string" ? workerdModule : workerdModule.default;

async function bundleOne(entryFile, outDir) {
	rmSync(outDir, { recursive: true, force: true });
	mkdirSync(outDir, { recursive: true });
	const build = await rolldown({
		input: join(HERE, entryFile),
		platform: "neutral",
		external: [/^cloudflare:/, /^node:/, /\.wasm$/],
		resolve: { alias: { "nanocode-dist": dist }, conditionNames: ["workerd", "worker", "import", "default"], mainFields: ["module", "main"] },
		logLevel: "silent",
	});
	const { output } = await build.generate({ format: "esm" });
	await build.close();
	const modules = [];
	for (const chunk of output) {
		if (chunk.type !== "chunk") continue;
		writeFileSync(join(outDir, chunk.fileName), chunk.code);
		const line = "(name = " + JSON.stringify(chunk.fileName) + ", esModule = embed " + JSON.stringify(chunk.fileName) + ")";
		if (chunk.isEntry) modules.unshift(line);
		else modules.push(line);
	}
	copyFileSync(join(dist, process.env.GATES_WASM ?? "nanocode_wasm_gates.wasm"), join(outDir, "nanocode_wasm.wasm"));
	modules.push('(name = "nanocode_wasm.wasm", wasm = embed "nanocode_wasm.wasm")');
	copyFileSync(join(dist, process.env.RESUME_WASM ?? "nanocode_resume.wasm"), join(outDir, "nanocode_resume.wasm"));
	modules.push('(name = "nanocode_resume.wasm", wasm = embed "nanocode_resume.wasm")');
	writeFileSync(join(outDir, "modules.json"), JSON.stringify(modules));
	writeFileSync(join(outDir, "pins.json"), JSON.stringify({ version, workerd_bin: workerd }));
	console.error("bundled", modules.length, "modules into", outDir);
}

await bundleOne("nano.mjs", out);
