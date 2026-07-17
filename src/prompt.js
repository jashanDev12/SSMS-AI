import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";

export function createPrompt() {
  return readline.createInterface({ input, output });
}

export async function ask(rl, question, defaultValue) {
  const suffix = defaultValue !== undefined && defaultValue !== "" ? ` [${defaultValue}]` : "";
  const answer = (await rl.question(`${question}${suffix}: `)).trim();
  if (!answer && defaultValue !== undefined) return defaultValue;
  return answer;
}

export async function askRequired(rl, question, defaultValue) {
  while (true) {
    const answer = await ask(rl, question, defaultValue);
    if (answer) return answer;
    console.log("  This field is required.");
  }
}

export async function askYesNo(rl, question, defaultYes = true) {
  const hint = defaultYes ? "Y/n" : "y/N";
  const answer = (await rl.question(`${question} (${hint}): `)).trim().toLowerCase();
  if (!answer) return defaultYes;
  return answer.startsWith("y");
}

export async function askChoice(rl, question, choices) {
  console.log(`\n${question}`);
  choices.forEach((choice, index) => {
    console.log(`  ${index + 1}. ${choice}`);
  });

  while (true) {
    const answer = (await rl.question("Enter number: ")).trim();
    const index = Number.parseInt(answer, 10) - 1;
    if (index >= 0 && index < choices.length) return choices[index];
    console.log("  Invalid choice. Try again.");
  }
}

export async function askMultiSelect(rl, title, items, allowCustom = true) {
  console.log(`\n${title}`);
  items.forEach((item, index) => {
    console.log(`  ${index + 1}. ${item}`);
  });
  if (allowCustom) {
    console.log("  Enter numbers separated by commas (e.g. 1,3,5)");
    console.log("  Or type custom names separated by commas");
  }

  while (true) {
    const answer = (await rl.question("Selection: ")).trim();
    if (!answer) {
      console.log("  Select at least one item.");
      continue;
    }

    const parts = answer.split(",").map((part) => part.trim()).filter(Boolean);
    const selected = [];

    for (const part of parts) {
      if (/^\d+$/.test(part)) {
        const index = Number.parseInt(part, 10) - 1;
        if (index >= 0 && index < items.length) {
          selected.push(items[index]);
          continue;
        }
        console.log(`  Invalid number: ${part}`);
        selected.length = 0;
        break;
      }
      selected.push(part);
    }

    if (selected.length > 0) return [...new Set(selected)];
  }
}

export async function askMultiline(rl, title, hint = "Finish with an empty line") {
  console.log(`\n${title}`);
  console.log(`(${hint})`);
  const lines = [];

  while (true) {
    const line = await rl.question("> ");
    if (!line.trim()) break;
    lines.push(line);
  }

  return lines.join("\n");
}
