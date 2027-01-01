// Writes a Markdown table of Lighthouse scores for the job summary.
// Reads the manifest that `lhci upload --target=filesystem` writes and uses
// the representative (median) run for each URL.
import { readFileSync } from "node:fs";

const dir = process.argv[2] || ".lighthouseci/reports";
let manifest;
try {
  manifest = JSON.parse(readFileSync(`${dir}/manifest.json`, "utf8"));
} catch {
  console.log("## Lighthouse\n\nNo Lighthouse results were produced. See the job log.");
  process.exit(0);
}
const categories = ["performance", "accessibility", "best-practices", "seo"];
const icon = (s) => (s >= 0.9 ? "🟢" : s >= 0.5 ? "🟠" : "🔴");
const metrics = [
  ["first-contentful-paint", "FCP"],
  ["largest-contentful-paint", "LCP"],
  ["total-blocking-time", "TBT"],
  ["cumulative-layout-shift", "CLS"],
  ["total-byte-weight", "Page weight", (a) => `${Math.round(a.numericValue / 1024)} KiB`],
];

const lines = ["## Lighthouse", ""];
for (const run of manifest.filter((r) => r.isRepresentativeRun)) {
  const path = new URL(run.url).pathname;
  lines.push(`### \`${path}\` (median of ${manifest.filter((r) => r.url === run.url).length} runs, mobile)`, "");
  lines.push(`| ${categories.join(" | ")} |`, `|${categories.map(() => " :-: ").join("|")}|`);
  lines.push(
    `| ${categories
      .map((c) => {
        const s = run.summary[c];
        return s == null ? "–" : `${icon(s)} ${Math.round(s * 100)}`;
      })
      .join(" | ")} |`,
    "",
  );
  const report = JSON.parse(readFileSync(run.jsonPath, "utf8"));
  lines.push(`| ${metrics.map(([, l]) => l).join(" | ")} |`, `|${metrics.map(() => " :-: ").join("|")}|`);
  lines.push(`| ${metrics
      .map(([id, , fmt]) => {
        const a = report.audits[id];
        if (!a) return "–";
        return fmt ? fmt(a) : a.displayValue;
      })
      .join(" | ")} |`, "");
}
lines.push("Full HTML reports are in the `lighthouse-reports` artifact of this run.");
console.log(lines.join("\n"));
