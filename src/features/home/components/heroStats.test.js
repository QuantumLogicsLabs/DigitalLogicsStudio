import fs from "fs";
import HERO_STATS from "./heroStats";
import allProblemsCatalog from "../../problems/data/allProblemsCatalog";

// dld-books is an ES module, which Jest can't import, so count in its source.
const bookSource = fs.readFileSync(require.resolve("dld-books"), "utf8");
const bookProblems = new Set(bookSource.match(/\bid["']?\s*:\s*["'][12]-\d+["']/g));

test("the site has at least as many problems as the homepage says", () => {
  const stat = HERO_STATS.find((s) => s.label === "Practice Problems");
  expect(bookProblems.size).toBe(71); // chapter 1 has 30, chapter 2 has 41
  expect(allProblemsCatalog.length + bookProblems.size).toBeGreaterThanOrEqual(parseInt(stat.value, 10));
});
