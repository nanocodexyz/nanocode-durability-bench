// wasm_time.mjs FILE...: compile and instantiate ms per gates module (median of 7), stub imports
import { readFileSync } from "node:fs";
const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
for (const f of process.argv.slice(2)) {
  const bytes = readFileSync(f);
  const comp = [], inst = [];
  let mod;
  for (let i = 0; i < 7; i++) {
    const t0 = performance.now(); mod = await WebAssembly.compile(bytes); comp.push(performance.now() - t0);
  }
  const imports = {};
  for (const im of WebAssembly.Module.imports(mod)) {
    imports[im.module] ??= {};
    imports[im.module][im.name] = im.kind === "function" ? () => 0 : im.kind === "memory" ? new WebAssembly.Memory({ initial: 1 }) : im.kind === "table" ? new WebAssembly.Table({ initial: 0, element: "anyfunc" }) : new WebAssembly.Global({ value: "i32", mutable: true }, 0);
  }
  for (let i = 0; i < 7; i++) {
    const t0 = performance.now(); new WebAssembly.Instance(mod, imports); inst.push(performance.now() - t0);
  }
  const ex = WebAssembly.Module.exports(mod).map((e) => e.name);
  console.log(JSON.stringify({ file: f, bytes: bytes.length, compile_ms: +med(comp).toFixed(2), instantiate_ms: +med(inst).toFixed(3), funcs_exported: ex.length, fast_load: ex.includes("fast_load"), fast_seal: ex.includes("fast_seal") }));
}
