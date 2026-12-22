// Собирает app/items-data.js из официальных магических предметов items/md/.
// Запуск из корня репозитория: node campaigns/chronicles/app/tools/build-items.mjs
import { readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const src = join(here, "..", "..", "..", "..", "items", "md");
const out = join(here, "..", "items-data.js");

const files = (await readdir(src)).filter((f) => f.endsWith(".md"));
const items = [];

for (const file of files) {
  const text = await readFile(join(src, file), "utf8");
  const lines = text.split(/\r?\n/).slice(0, 14);
  const title = lines.find((l) => l.startsWith("# ")) || "";
  const m = title.match(/^#\s+(.+?)\s*\[(.+?)\]\s*$/);
  const ru = (m ? m[1] : title.replace(/^#\s+/, "")).trim();
  const en = (m ? m[2] : "").trim();
  const field = (label) => {
    const line = lines.find((l) => l.startsWith(`**${label}:**`));
    return line ? line.replace(`**${label}:**`, "").trim() : "";
  };
  if (!ru) continue;
  items.push({ id: parseInt(file, 10) || 0, row: [ru, en, field("Редкость"), field("Тип"), field("Ссылка")] });
}

items.sort((a, b) => a.id - b.id);
const data = items.map((i) => i.row);
await writeFile(out, "window.WALLET_ITEMS=" + JSON.stringify(data) + ";\n", "utf8");
console.log(`items-data.js: ${data.length} предметов`);
