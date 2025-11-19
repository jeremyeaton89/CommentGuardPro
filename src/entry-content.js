// Content script entry - imports from index and runs
import { main } from "./index.js";

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", main);
} else {
  main();
}
