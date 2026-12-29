# New Arcadia

New Arcadia models the four Arcadia layers: Operational Analysis, System Analysis, Logical Architecture and Physical Architecture.

## Run locally

Use Node.js 22, pnpm and Docker Compose. Keep the Laravel backend and this frontend in separate directories. The project list and authentication use Laravel/MySQL. The architecture models use the frontend's PostgreSQL database.

1. In the backend, copy `.env.example` to `.env`. If `APP_KEY` is empty, run `docker compose run --build --rm --no-deps app php artisan key:generate --show` and put the printed key in `.env`. Then run `docker compose up -d --build`. The app runs migrations and prepares login on startup. Its default API port is 18080.
2. In this directory, copy `.env.example` to `.env`. Keep `API_BASE_URL` and `DATABASE_URL` aligned with your local ports.
3. Run these commands from this directory:

   ```sh
   pnpm install --frozen-lockfile
   pnpm db:run
   pnpm db:setup
   pnpm dev
   ```

   `db:setup` creates or updates the model schema and installs the PostgreSQL functions used by the bundled example and Capella occurrences. Run it when setting up a database or upgrading to this release. For production, run `pnpm build` and `pnpm start` after setup.

4. Sign in at [http://localhost:3000](http://localhost:3000). Open **In-Flight Entertainment (Capella 7.1)** on the Projects page. The first open installs its model in PostgreSQL in one transaction. Other authenticated users can open the same example.

## What to hand off

Share the updated backend and this repository, including `fixtures/entertainment.json`. The fixture contains project 8's four Arcadia models, all 20 reference Architecture Blank views, the 18 existing supplemental diagrams, their layouts and routes, and the model relationships and traces. Each installation carries its own project and model data. Capella and a database dump are unnecessary for setup.

If you are starting from a backend copy that lacks the bundled example changes, apply the included patch **from the backend directory** before building its container:

```sh
git apply /path/to/new-arcadia/deploy/backend-bundled-ife.patch
```

A fresh backend uses project ID **8**. An existing installation that already uses ID 8 keeps that project and creates the bundled example at a free ID. Look for its name on the Projects page. The bundled copy is read-only. Choose **Pre-populate with IFE example model** when creating a project to get an independent editable copy of all its diagrams, entities, relationships and traces.

On an existing database, `pnpm db:setup` links the original IFE seed activities to their Capella identities. The Explorer then shows one entry per activity and the diagrams keep their individual placements and relationship endpoints.

After pulling an update, run `pnpm install --frozen-lockfile` before `pnpm db:setup` so pnpm applies the repository's Drizzle Kit patch for empty PostgreSQL array defaults.

See the [Capella comparison report](docs/capella-reference-audit.md) for what was verified on the sample.
