# Contributing to LeafLens

These guidelines define how the LeafLens team collaborates, manages code, and integrates changes.

## 1. Branch Structure

We use three types of branches:

- `main` — stable, tested versions of the project.
- `develop` — shared integration branch for ongoing development.
- `feature/*` — individual features and tasks.

### Branch naming convention

Use the following format:

```text
feature/<area>-<task>
```

Examples:

```text
feature/frontend-auth
feature/frontend-feed
feature/backend-auth
feature/backend-posts
feature/database-schema
feature/database-migrations
```

Use lowercase names and hyphens.

## 2. Development Workflow

Every new task should follow this workflow:

1. Switch to the latest `develop` branch.
2. Pull the latest changes.
3. Create a feature branch from `develop`.
4. Work and commit changes on that feature branch.
5. Push the feature branch to GitHub.
6. Open a Pull Request targeting `develop`.
7. Request a teammate to review the changes.
8. Merge after the changes are reviewed and ready.

Example:

```bash
git switch develop
git pull origin develop
git switch -c feature/frontend-auth
```

After completing the work:

```bash
git add .
git commit -m "feat(frontend): implement authentication UI"
git push -u origin feature/frontend-auth
```

Open a Pull Request from `feature/frontend-auth` into `develop`.

## 3. Pull Request Rules

- All feature branches should target `develop`.
- Do not push unfinished or untested work into `develop`.
- Explain what the PR changes and how it was tested.
- Review the changes before merging.
- Resolve review conversations before merging.
- Do not merge your own PR without appropriate team review.

For releases, open a Pull Request from `develop` into `main`.

Only tested and stable code should reach `main`.

## 4. Team Responsibilities

Each developer owns their primary area:

| Developer | Primary responsibility |
|---|---|
| Frontend developer | React UI, pages, components, API integration |
| Backend developer | Express API, authentication, business logic |
| Database developer | PostgreSQL design, Prisma schema, migrations, database constraints |

Coordinate before changing files that affect another developer's work.

In particular:

- The database developer maintains the Prisma schema and migrations.
- The backend developer coordinates with the database developer before changing database-related logic.
- The frontend developer follows the agreed API contract when integrating with the backend.

## 5. Commit Message Convention

Use clear, descriptive commit messages.

Format:

```text
type(scope): description
```

Examples:

```text
feat(frontend): add farmer registration page
feat(backend): implement login endpoint
feat(database): add user schema
fix(frontend): correct navigation issue
fix(backend): handle invalid login credentials
docs: update project setup instructions
refactor(backend): simplify authentication middleware
```

Common types:

- `feat` — new functionality
- `fix` — bug fixes
- `docs` — documentation changes
- `refactor` — code restructuring
- `test` — tests
- `chore` — maintenance and configuration

## 6. Important Git Rules

- Never force-push to `main`.
- Never delete shared branches without team agreement.
- Do not commit directly to `main`.
- Avoid committing directly to `develop`; use feature branches.
- Pull the latest `develop` before starting a new task.
- Do not commit `node_modules`, build output, generated files, or local environment files.
- Never commit passwords, API keys, JWT secrets, or other credentials.
- Do not overwrite another developer's work without discussing it first.

## 7. Before Opening a Pull Request

Check that:

- Your code builds successfully.
- Your changes work as expected.
- You have not committed environment files or secrets.
- You have reviewed your own changes.
- Your branch is reasonably up to date with `develop`.

## 8. Communication

Before making changes that affect another developer's area, discuss them with the team.

Agree on shared interfaces before implementation, especially:

- API endpoints and request/response formats.
- Database entities and relationships.
- Authentication and authorization behavior.

When in doubt, communicate before changing shared code.

---

**The goal is to keep development organized, reduce merge conflicts, and ensure that everyone can work independently without breaking the shared project.**