const esbuild = require("esbuild");
const fs = require("fs");

const isWatch = process.argv.includes("--watch");

// Track changed files for logging (batched per script type)
const changedFiles = {
  content: new Set(),
  background: new Set(),
};

// Plugin to log rebuilds in watch mode
const createWatchLoggerPlugin = (scriptName) => {
  let buildCount = 0;

  return {
    name: `watch-logger-${scriptName.toLowerCase()}`,
    setup(build) {
      build.onStart(() => {
        buildCount++;
        // Don't clear tracked files here - they might have been added by fs.watch
        // We'll preserve them so they show up in logs even if not imported
      });

      // Track which source files are being loaded during rebuild
      build.onLoad({ filter: /.*/ }, (args) => {
        if (buildCount > 1 && args.path) {
          // Only track files from src directory
          const relativePath = args.path.replace(process.cwd() + "/", "");
          if (relativePath.startsWith("src/")) {
            const files =
              scriptName === "Content"
                ? changedFiles.content
                : changedFiles.background;
            files.add(relativePath.replace("src/", ""));
          }
        }
        return null; // Let esbuild handle the load
      });

      build.onEnd((result) => {
        // Skip the first build (initial build is logged separately)
        if (buildCount === 1) {
          return;
        }
        if (result.errors.length > 0) {
          console.error(`❌ ${scriptName} script build errors:`, result.errors);
          // Clear tracked files on error
          const files =
            scriptName === "Content"
              ? changedFiles.content
              : changedFiles.background;
          files.clear();
        } else {
          const time = new Date().toLocaleTimeString();
          const files =
            scriptName === "Content"
              ? changedFiles.content
              : changedFiles.background;

          // Log rebuild with changed files
          if (files.size > 0) {
            const fileList = Array.from(files).join(", ");
            console.log(
              `✓ ${scriptName} script rebuilt at ${time} (${fileList})`
            );
            // Clear tracked files after logging
            files.clear();
          } else {
            // Fallback: log even without tracked files (might be transitive dependency)
            console.log(`✓ ${scriptName} script rebuilt at ${time}`);
          }
        }
      });
    },
  };
};

const baseOptions = {
  bundle: true,
  platform: "browser",
  sourcemap: true,
};

const contentScriptOptions = {
  ...baseOptions,
  entryPoints: ["src/entry-content.js"],
  outfile: "src/scripts/start.bundle.js",
  format: "iife",
  ...(isWatch ? { plugins: [createWatchLoggerPlugin("Content")] } : {}),
};

const backgroundScriptOptions = {
  ...baseOptions,
  entryPoints: ["src/entry-background.js"],
  outfile: "src/scripts/background.bundle.js",
  format: "esm",
  ...(isWatch ? { plugins: [createWatchLoggerPlugin("Background")] } : {}),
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
      console.log("👀 Watching for changes...\n");

      // Watch entire src directory for any file changes
      // This watches all files, not just those in the dependency graph
      fs.watch("src", { recursive: true }, (eventType, filename) => {
        if (!filename) return;

        // Only watch JS/TS files
        if (!filename.endsWith(".js") && !filename.endsWith(".ts")) {
          return;
        }

        // Skip bundle and map files
        if (filename.includes(".bundle.") || filename.includes(".map")) {
          return;
        }

        // Track changed file and trigger rebuild
        if (eventType === "change" || eventType === "rename") {
          // Determine which script should rebuild based on file path
          if (
            filename.includes("background") ||
            filename.startsWith("scripts/background") ||
            filename.includes("entry-background")
          ) {
            changedFiles.background.add(filename);
            backgroundContext.rebuild().catch(() => {});
          } else {
            // Most files affect the content script
            changedFiles.content.add(filename);
            contentContext.rebuild().catch(() => {});
          }
        }
      });

      // Keep process alive
      await new Promise(() => {}); // Never resolve, keep watching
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
