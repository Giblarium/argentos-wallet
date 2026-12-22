import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const charPath = path.resolve(here, "../../character/character.json");
const sheetPath = path.resolve(here, "../sheet-data.js");

const raw = JSON.parse(fs.readFileSync(charPath, "utf8"));
const lss = typeof raw.data === "string" ? JSON.parse(raw.data) : raw.data;
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(sheetPath, "utf8"), sandbox, { filename: "sheet-data.js" });
const root = sandbox.window.ARGENTOS;
const sheet = root && root.levels ? root.levels[String(root.current)] : root;
if (!sheet) {
  console.error("Не удалось получить лист текущего уровня из sheet-data.js");
  process.exit(1);
}

const problems = [];
const ok = [];
function check(label, actual, expected) {
  if (String(actual) === String(expected)) ok.push(label);
  else problems.push(`${label}: в character.json ${actual}, в sheet-data.js ${expected}`);
}

check("редакция", raw.edition, "2014");
check("уровень", lss.info.level.value, sheet.meta.level);
check("бонус мастерства", lss.proficiency, sheet.meta.pb);
check("максимум хитов", lss.vitality["hp-max"].value, sheet.combat.hpMax);
check("кости хитов", lss.vitality["hp-dice-current"].value, sheet.combat.hitDice.total);
check("кость хитов", lss.vitality["hit-die"].value, "d" + sheet.combat.hitDice.die);

for (const ab of sheet.abilities) {
  const ref = lss.stats[ab.key] && lss.stats[ab.key].score;
  check(`характеристика ${ab.name}`, ref, ab.score);
}

for (const key of Object.keys(lss.saves)) {
  check(`спасбросок ${key}`, !!lss.saves[key].isProf, sheet.savesProf.includes(key));
}

for (const sk of sheet.skills) {
  const ref = lss.skills[sk.en];
  if (!ref) {
    problems.push(`навык «${sk.name}»: в character.json нет ключа «${sk.en}»`);
    continue;
  }
  check(`навык ${sk.name}`, ref.isProf || 0, sk.prof);
}

for (const slot of sheet.spells.slots) {
  const ref = lss.spells["slots-" + slot.level];
  check(`ячейки ${slot.level} круга`, ref ? ref.value : 0, slot.max);
}

if (problems.length) {
  console.error("Расхождения sheet-data.js с character.json:");
  for (const p of problems) console.error("  - " + p);
  process.exit(1);
}

console.log(`Сверка пройдена: ${ok.length} проверок. Уровень ${sheet.meta.level}, редакция 2014.`);
