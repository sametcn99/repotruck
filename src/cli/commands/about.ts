import type { Command } from "commander";
import { APP_GITHUB_URL, formatAbout } from "../../services/about.ts";
import { AuthError } from "../../services/auth.ts";
import { DEFAULT_GITHUB_BASE_URL, resolveGithubBaseUrl } from "../../services/settings.ts";
import { type CliContext, runAction } from "../shared.ts";

export function register(program: Command, ctx: CliContext): void {
  const about = program
    .command("about")
    .description("Show a short description and the GitHub project link.")
    .action(() => {
      process.stdout.write(formatAbout());
    });
  about
    .command("star-status")
    .description("Check whether your GitHub account starred repotruck.")
    .option("--json", "Output the account and star status as JSON")
    .action((options: { json?: boolean }) => projectStar(ctx, options));
  about
    .command("star")
    .description("Star the repotruck project using your GitHub account.")
    .requiredOption("--account <login>", "GitHub login returned by star-status")
    .option("--json", "Output the account and star status as JSON")
    .action((options: { account: string; json?: boolean }) => projectStar(ctx, options));

  program.option("--about", "Show a short description and the GitHub project link");
}

async function projectStar(
  ctx: CliContext,
  options: { account?: string; json?: boolean },
): Promise<void> {
  const command = options.account === undefined ? "about star-status" : "about star";
  await runAction(
    async () => {
      const baseUrl = await resolveGithubBaseUrl();
      if (baseUrl !== DEFAULT_GITHUB_BASE_URL) {
        throw new Error("Starring repotruck requires a github.com session.");
      }

      let token: string;
      try {
        ({ token } = await ctx.requireAuth({ interactive: false }));
      } catch (error) {
        if (!(error instanceof AuthError) || !options.json) throw error;
        process.stdout.write(
          `${JSON.stringify({ command, ok: false, reason: "auth-required" })}\n`,
        );
        process.exitCode = 1;
        return;
      }
      const github = ctx.buildGithub(token, baseUrl);
      const report = (account: string, starred: boolean) =>
        process.stdout.write(
          options.json
            ? `${JSON.stringify({ command, ok: true, account, starred })}\n`
            : `${account} ${starred ? "has starred" : "has not starred"} ${APP_GITHUB_URL}\n`,
        );

      const cached = await github.projectStarCache?.read(options.account);
      if (cached) {
        report(cached, true);
        return;
      }

      const signal = AbortSignal.timeout(30_000);
      let account: string;
      try {
        account = await github.getUserLogin(signal);
      } catch (error) {
        if ((error as { status?: number } | null)?.status === 401 && options.json) {
          process.stdout.write(
            `${JSON.stringify({ command, ok: false, reason: "auth-expired" })}\n`,
          );
          process.exitCode = 1;
          return;
        }
        throw new Error("Could not verify your GitHub account. Check your session and connection.");
      }
      if (
        options.account !== undefined &&
        options.account.toLowerCase() !== account.toLowerCase()
      ) {
        throw new Error("GitHub account changed. Check the star status again.");
      }

      let starred = await github.isProjectStarred(signal);
      if (options.account !== undefined && !starred) {
        await github.starProject(signal);
        starred = await github.isProjectStarred(signal);
        if (!starred) throw new Error("GitHub has not confirmed the star. Check the status again.");
      }

      if (starred) await github.projectStarCache?.remember(account);
      report(account, starred);
    },
    { command, json: options.json },
  );
}
