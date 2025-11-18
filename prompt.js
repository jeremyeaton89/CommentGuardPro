import { generateText } from "ai";
import { openai } from "@ai-sdk/openai";

import data from "./data.js";

const { text } = await generateText({
  model: openai("gpt-5"),
  prompt:
    "which of these comments seems like it comes from a crypto scam bot? " +
    data,
});

console.log(text);
