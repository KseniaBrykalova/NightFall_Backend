# NightFall Backend

Main API for [NightFall Frontend](https://github.com/Sorakiel/NightFall_Frontend) and [NightFall AI](https://github.com/K01y4/NightFall_AI). Django REST Framework + PostgreSQL. AI remains a separate internal service; its output is a draft, not a stored subscription.

## Run all three repositories

Clone the repositories as siblings (`NightFall_Backend`, `NightFall_Frontend`, `NightFall_AI`). From the backend directory, run `python integrate_frontend.py ../NightFall_Frontend` to apply the integration overlay to a clean frontend checkout. Review and commit the resulting frontend changes on a separate branch. Copy `.env.example` to `.env`, set credentials server-side, then `docker compose up --build`. Open http://localhost:5173; backend docs at http://localhost:8000/api/docs/. Never commit `.env` or a GigaChat key.

Without Docker, create a virtual environment, install `requirements.txt`, set `DEBUG=1` and `USE_SQLITE=1` for local development, then `python manage.py migrate`, `python manage.py runserver`. Launch the AI repository with Node 24 and `npm start`, frontend with `npm ci` and `npm run dev`. Set `AI_ORIGIN=http://127.0.0.1:3001` outside Docker. For PostgreSQL, omit `USE_SQLITE` and set `POSTGRES_*` variables.

## API

- `GET /api/auth/csrf/`, `POST /api/auth/register/`, `POST /api/auth/login/`, `POST /api/auth/logout/`, `GET /api/auth/me/`
- `GET /api/ledger/`: subscriptions and payments for current user; refreshes scheduled records.
- CRUD `/api/subscriptions/`, `/api/payments/` and `POST /api/payments/{id}/mark-paid/`.
- `POST /api/subscriptions/parse`: forwards `{text}` to the existing AI HTTP endpoint.
- `GET /health/`, `/api/schema/`, `/api/docs/`.

Requests use same-origin HTTP-only session cookies with CSRF protection. All financial data is scoped by authenticated user. Amounts are stored as decimal. Scheduled payments are bookkeeping entries, not bank charges. A generated future payment is removed when its subscription is deleted; historical payments remain. No demo data is imported into accounts.

The first integration is online-only for data access/editing; the PWA shell is still installable, but persistent offline data and conflict-aware synchronization are not yet implemented. Do not deploy with DEBUG=1 or a sample secret. Use HTTPS, a reverse proxy routing `/api` to backend, a non-public database and AI service, database backups, and a periodic scheduler if generating records while no users are online is required.

## Checks

`DEBUG=1 USE_SQLITE=1 python manage.py test` (set variables separately on Windows). Tests cover data isolation, calendar recurrence, and AI proxy mock. GitHub Actions runs the checks when the workflow is installed.
