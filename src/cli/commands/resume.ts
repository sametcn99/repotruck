import { createInterface } from "node:readline/promises";
import { stripVTControlCharacters } from "node:util";
import type { Command } from "commander";
import { getWorkspaceStatus } from "../../core/inspect.ts";
import { launchAppInDirectory, resolveApp } from "../../services/launcher.ts";
import { resumeLines } from "../../services/resume.ts";
import { requireExistingRoot, runAction } from "../shared.ts";

export function register(program: Command) {
  program
    .command("resume")
    .description(
      "Find recent work, unpublished branches, stashes and dirty checkouts without fetching.",
    )
    .option("-d, --dir <root>", "workspace root")
    .option("--days <count>", "recent commit window in days", "7")
    .option("--open <app>", "pick a checkout and open it in a registered app or editor")
    .option("--json", "print local activity as JSON")
    .action(async (options: { dir?: string; days: string; open?: string; json?: boolean }) => {
      await runAction(
        async () => {
          const days = Number(options.days);
          if (!Number.isSafeInteger(days) || days < 1)
            throw new Error("--days must be a positive integer");
          if (options.json && options.open) throw new Error("Choose either --open or --json");
          const root = await requireExistingRoot(options.dir);
          const since = Date.now() / 1000 - days * 86400;
          const status = await getWorkspaceStatus(root, process.env, {
            resume: true,
            concurrency: 1,
          });
          const repos = status.repos
            .filter(
              ({ resume: r }) =>
                !r ||
                r.lastActivity >= since ||
                r.stashes.length ||
                r.worktrees.some((w) => w.changes !== 0) ||
                r.branches.some((b) => b.ahead !== 0),
            )
            .sort((a, b) => (b.resume?.lastActivity ?? 0) - (a.resume?.lastActivity ?? 0));
          if (options.json) {
            process.stdout.write(`${JSON.stringify({ command: "resume", root, days, repos })}\n`);
            return;
          }
          const choices: string[] = [];
          const print = (s: string) =>
            process.stdout.write(`${stripVTControlCharacters(s).replaceAll("\r", "")}\n`);
          print(`Resume · last ${days} days + outstanding work · local tracking refs only`);
          if (!repos.length) print("No recent or outstanding work.");
          for (const row of repos) {
            if (!row.resume) {
              print(row.line);
              continue;
            }
            print(`\n${row.key}`);
            for (const [i, line] of resumeLines(row.resume, since).entries()) {
              const tree = row.resume.worktrees[i];
              const label =
                options.open && tree && tree.changes !== null
                  ? `[${choices.push(tree.path)}] `
                  : "";
              print(`  ${label}${line}`);
            }
          }
          if (!options.open || !choices.length) return;
          const app = await resolveApp(options.open, { env: process.env });
          if (!app) throw new Error(`Unknown app: ${options.open}`);
          const prompt = createInterface({ input: process.stdin, output: process.stdout });
          let answer: string;
          try {
            answer = (await prompt.question("Open checkout number (Enter cancels): ")).trim();
          } finally {
            prompt.close();
          }
          if (!answer) return;
          const selected = choices[Number(answer) - 1];
          if (!selected) throw new Error("Invalid checkout number");
          if ((await launchAppInDirectory(selected, app)) !== 0)
            throw new Error("Editor launch failed");
        },
        { command: "resume", json: options.json },
      );
    });
}
