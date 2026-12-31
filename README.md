# Prime Heat Furnace inventory: frontend

The screens for [prime-heat-be](https://github.com/Beforth/prime-heat-be). React, Vite, Tailwind and
[BefUI](https://befui.vercel.app) components.

## Run it on your machine

Needs Node 22 and the backend on `127.0.0.1:8010`.

```bash
npm install
npm run dev             # http://localhost:5180
npm run build && npm run lint
```

## Put it live on Vercel

1. Set the domain of the backend in `vercel.json`. Now it is `api-prime-heat.encryptedbar.com`.
2. Import this repo in Vercel. The build settings are in `vercel.json`.
3. Add the Vercel address to `CSRF_TRUSTED_ORIGINS` in the `.env` of the backend and restart it.

Vercel passes `/api` on to the backend, so the sign-in cookie belongs to one address and no CORS is needed. The rule is `/api/(.*)`, because `/api/:path*` misses addresses that end in a slash, and all of them do.

## How the screens work

- The menu (`MENU` in `src/App.tsx`) groups the pages under Purchase, Store and Settings, and shrinks to icons. What stands around a page is in `src/frame.tsx`: menu, search, New button and alerts.
- A bill is a GRN with an invoice. `set_invoice`, `record_payment` and `cancel_payment` in `services.py` are the only ways to change it. `GRN.amount_paid` is the sum of its payments that are not cancelled. The windows for it are in `src/payments.tsx`.
- Home (`src/home.tsx`) is put together from what `dashboard/` (`prime-heat-be/inventory/dashboard.py`) sends, and that sends only what the person may see.
- A page that is a form has its main part and a side part (`Columns`) and ends with `PageBar`, which stays in view. `SaveBar` is for windows and boxes.
- Every form uses `useSave` and `Form` from `src/parts.tsx`: messages beside the fields, Ctrl + S, Enter to the next field. `src/guard.ts` asks before unsaved work is left.
- Numbers are typed in `NumberInput` (`src/number-input.tsx`), which shows commas and gives the form the plain number.
- Order, inward, quality check and outward are tables to type into, made with `EntryTable`, `EntryItem` and `EntryNumber` from `src/listing.tsx`.
- Every `Listing` has its own Print (`src/print-list.tsx`): the columns, filters and order of the screen, up to 2,000 rows. A money column is added up on paper only when it has `total`. Ctrl + P presses the Print button of the page (`data-print`).
- Chosen columns and saved filters are kept per person in the browser, not on the server.
- When the session ends (12 hours), the sign-in covers the page and the typed form stays. See `App` in `src/App.tsx`.
- The keys are listed in `KEYS` in `src/frame.tsx`, on the Help page and behind `?`.
- Colours, corners and sizes are set once, in `src/index.css` and `app.css`.
- A page's `note` explains it and can be hidden in the account window. Its `facts` belong to the record and always show.
- Pages open one at a time at `#page:id`, so the browser's back button works.
- Every list is a `Listing` (`src/listing.tsx`): search, filters, sortable headings and pages. The server does the work through `paged()` in `prime-heat-be/inventory/views.py`, 25 rows a page and at most 500. Small lists (items, vendors, projects, users) load whole and are paged in the browser.
- The users get no training: a new page needs a title that says what it is for, and words explained where they stand.
- The figure beside each report on the Reports page comes from `dashboard/` (`headline` in `src/reports.tsx`), so the page does not have to run every report.
