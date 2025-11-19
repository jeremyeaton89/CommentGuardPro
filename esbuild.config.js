const esbuild = require("esbuild");

const isWatch = process.argv.includes("--watch");

const baseOptions = {
  bundle: true,
  platform: "browser",
  sourcemap: true,
};

const contentScriptOptions = {
  ...baseOptions,
  entryPoints: ["src/entry-content.js"],
  outfile: "src/scripts/ai_start.bundle.js",
  format: "iife",
};

const backgroundScriptOptions = {
  ...baseOptions,
  entryPoints: ["src/entry-background.js"],
  outfile: "src/scripts/background.bundle.js",
  format: "esm",
};

async function build() {
  try {
    if (isWatch) {
      // Use context() for watch mode
      const contentContext = await esbuild.context(contentScriptOptions);
      const backgroundContext = await esbuild.context(backgroundScriptOptions);

      // Initial build
      await contentContext.rebuild();
      await backgroundContext.rebuild();
      console.log("✓ Initial build complete");
      console.log("👀 Watching for changes...");

      // Start watching
      await Promise.all([contentContext.watch(), backgroundContext.watch()]);
    } else {
      // Regular build
      await esbuild.build(contentScriptOptions);
      await esbuild.build(backgroundScriptOptions);
      console.log("✓ Build complete");
      process.exit(0);
    }
  } catch (error) {
    console.error("Build failed:", error);
    process.exit(1);
  }
}

build();
