# Contributing

## Commit And PR Titles

Use Conventional Commits for every commit message and pull request title.

Format:

```txt
<type>(optional-scope): <description>
```

Preferred types:

- `feat`: user-facing feature or substantial product/design change
- `fix`: bug fix
- `style`: visual styling, formatting, or interaction change without behavior changes
- `refactor`: code restructuring without intended behavior changes
- `docs`: documentation-only change
- `test`: test coverage change
- `ci`: GitHub Actions, deployment, or automation change
- `chore`: tooling, maintenance, dependency, or repository housekeeping

Examples:

```txt
feat: simplify public photography IA
style: tune glass hover states
docs: add frontend iteration handoff prompt
ci: add Cloudflare Pages deploy workflow
chore: ignore generated agent artifacts
```

Keep the description imperative, lowercase after the type, and under 72 characters when practical.
