# Contributing

Maintainer: Jahid Khan Tuhin.

Use the Node.js version in CI, the pnpm version in `package.json`, and Docker Compose. Follow the [quickstart](./README.md#quickstart). Use a feature branch and open a pull request with a clear summary and verification steps.

- Run `pnpm check` before pushing. Husky and GitHub Actions use the same command.
- Put new tests in the owning workspace package’s `test` script. Update the shared check with any new runner or service.
- Keep fixtures fictional. Report sensitive vulnerabilities privately through the repository’s security reporting channel when available.
- Follow the [tool checklist](./docs/ADDING-A-TOOL.md) for changes to an MCP tool or integration.

Contributions use the [MIT license](./LICENSE).
