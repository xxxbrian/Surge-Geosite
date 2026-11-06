/** Byte transforms the build needs; hosts provide what their runtime lacks. */
export interface Codecs {
  gunzip(data: Uint8Array): Promise<Uint8Array>;
  /** zlib-wrapped deflate, as used by sing-box rule sets. */
  deflate(data: Uint8Array): Promise<Uint8Array>;
  /** A complete zstd frame, as used by mihomo rule sets. */
  zstd(data: Uint8Array): Promise<Uint8Array>;
}

/** gzip and deflate through the Compression Streams API, available in Workers and Node. */
export const webCodecs: Pick<Codecs, "gunzip" | "deflate"> & { gzip(data: Uint8Array): Promise<Uint8Array> } = {
  gzip: (data) => transform(data, new CompressionStream("gzip")),
  gunzip: (data) => transform(data, new DecompressionStream("gzip")),
  deflate: (data) => transform(data, new CompressionStream("deflate"))
};

async function transform(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const output = new Response(new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream));
  return new Uint8Array(await output.arrayBuffer());
}
