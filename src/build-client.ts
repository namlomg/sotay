export async function buildClient(): Promise<void> {
  const result = await Bun.build({
    entrypoints: ["src/client/app.ts"],
    outdir: "public",
    target: "browser",
    minify: false,
    sourcemap: "none",
  });

  if (!result.success) {
    const details = result.logs.map((log) => String(log)).join("\n");
    throw new Error(`Client build failed:\n${details}`);
  }

  console.log(`client bundle -> ${result.outputs.map((output) => output.path).join(", ")}`);
}

if (import.meta.main) {
  await buildClient();
}
