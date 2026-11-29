# Accessibility

Repotruck aims to make its terminal dashboard, command-line interface, and website usable with a keyboard. We check keyboard navigation and focus behavior as part of the project's test suite.

## Terminal dashboard and CLI

- Press `F10` to open the dashboard menu and `?` or `F1` for shortcuts. Use arrow keys to navigate menus, `Enter` to select, and `Escape` to leave a menu or view.
- The dashboard offers default, light, and contrast themes. Terminal size, font and glyph support, and how a terminal exposes full-screen content to assistive technology can affect the dashboard experience.
- The [headless CLI](README.md#headless-cli) runs without an interactive terminal. Use `repotruck <command> --help` to find available flags, including `--json` on commands that support structured output. See the [runtime requirements](README.md#npm-package-runtime-requirements) for the dashboard and CLI.

## Project website

The [documentation site](https://sametcn99.github.io/repotruck/) has a skip link to the main content, visible keyboard focus, and styles for reduced-motion preferences. Browser tests check keyboard focus in the command builder, keyboard and touch interaction in the screenshot viewer, and the manual copy fallback when browser clipboard access is blocked.

## Report an accessibility barrier

Use the [accessibility issue form](https://github.com/sametcn99/repotruck/issues/new?template=accessibility.yml). Describe what you were trying to do, the steps you took, and where you got stuck. The Repotruck version, terminal or browser version, and any relevant assistive technology help the maintainer reproduce the problem. Share only technical details you are comfortable making public.

The project maintainer reviews reports and uses them to update the documentation and regression tests.
