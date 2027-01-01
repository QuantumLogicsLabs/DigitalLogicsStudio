import HERO_STATS from "./heroStats";
import allProblemsCatalog from "../../problems/data/allProblemsCatalog";

test("the homepage shows the real number of practice problems", () => {
  const stat = HERO_STATS.find((s) => s.label === "Practice Problems");
  expect(Number(stat.value)).toBe(allProblemsCatalog.length);
});
