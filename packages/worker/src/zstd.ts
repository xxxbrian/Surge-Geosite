// Drives the zstd build shipped by @tootallnate/zstd-wasm directly, so one instance
// compresses every artifact of a build. The package's own helpers instantiate the
// module per call, which would allocate a fresh linear memory for each artifact.

/** Exports of `@tootallnate/zstd-wasm@0.1.0` (`c/wrapper.c`). */
interface ZstdExports {
  memory: WebAssembly.Memory;
  zstd_malloc(size: number): number;
  zstd_free(pointer: number): void;
  cctx_new(): number;
  cctx_free(context: number): number;
  cctx_set_level(context: number, level: number): number;
  compress_stream(context: number, buffers: number, endOp: number): number;
  is_error(code: number): number;
  get_error_name(code: number): number;
}

// struct { void* src; size_t srcSize; size_t srcPos; void* dst; size_t dstSize; size_t dstPos; } on wasm32.
const BUFFERS = { src: 0, srcSize: 4, srcPos: 8, dst: 12, dstSize: 16, dstPos: 20, size: 24 } as const;
const END_FRAME = 2;
const OUTPUT_CHUNK = 128 * 1024;

export class ZstdCompressor {
  readonly #exports: ZstdExports;
  readonly #level: number;

  private constructor(exports: ZstdExports, level: number) {
    this.#exports = exports;
    this.#level = level;
  }

  static async create(module: WebAssembly.Module, level = 3): Promise<ZstdCompressor> {
    const instance = await WebAssembly.instantiate(module, {});
    return new ZstdCompressor(instance.exports as unknown as ZstdExports, level);
  }

  /** Compresses `input` into one complete zstd frame. */
  compress(input: Uint8Array): Uint8Array {
    const wasm = this.#exports;
    const context = wasm.cctx_new();
    const source = wasm.zstd_malloc(Math.max(1, input.length));
    const output = wasm.zstd_malloc(OUTPUT_CHUNK);
    const buffers = wasm.zstd_malloc(BUFFERS.size);
    try {
      if (!context || !source || !output || !buffers) throw new Error("zstd: out of memory");
      this.#check(wasm.cctx_set_level(context, this.#level));
      new Uint8Array(wasm.memory.buffer).set(input, source);

      const chunks: Uint8Array[] = [];
      let consumed = 0;
      for (;;) {
        // Memory may grow during any call, so views are re-created each round.
        const view = new DataView(wasm.memory.buffer, buffers, BUFFERS.size);
        view.setUint32(BUFFERS.src, source, true);
        view.setUint32(BUFFERS.srcSize, input.length, true);
        view.setUint32(BUFFERS.srcPos, consumed, true);
        view.setUint32(BUFFERS.dst, output, true);
        view.setUint32(BUFFERS.dstSize, OUTPUT_CHUNK, true);
        view.setUint32(BUFFERS.dstPos, 0, true);

        const remaining = wasm.compress_stream(context, buffers, END_FRAME);
        this.#check(remaining);
        const after = new DataView(wasm.memory.buffer, buffers, BUFFERS.size);
        const produced = after.getUint32(BUFFERS.dstPos, true);
        consumed = after.getUint32(BUFFERS.srcPos, true);
        if (produced > 0) chunks.push(new Uint8Array(wasm.memory.buffer, output, produced).slice());
        if (remaining === 0) break;
      }
      return concat(chunks);
    } finally {
      if (buffers) wasm.zstd_free(buffers);
      if (output) wasm.zstd_free(output);
      if (source) wasm.zstd_free(source);
      if (context) wasm.cctx_free(context);
    }
  }

  #check(code: number): void {
    if (this.#exports.is_error(code) === 0) return;
    const memory = new Uint8Array(this.#exports.memory.buffer);
    let end = this.#exports.get_error_name(code);
    const start = end;
    while (memory[end] !== 0 && end < memory.length) end += 1;
    throw new Error(`zstd: ${new TextDecoder().decode(memory.subarray(start, end))}`);
  }
}

function concat(parts: readonly Uint8Array[]): Uint8Array {
  if (parts.length === 1 && parts[0]) return parts[0];
  const output = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    output.set(part, offset);
    offset += part.length;
  }
  return output;
}
