# Personal Finance Tracker (Static Website)

A lightweight personal finance tracker built with HTML/CSS/JS. Your data is stored locally in your browser (localStorage). No server required.

## How to run
- Double-click `index.html` to open in your browser (Chrome/Edge recommended).
- That’s it. Everything runs locally.

## Features
- Transactions: add, filter, and delete
- Budgets: set monthly budget per category and view Budget vs Actual
- Recurring: track subscriptions/rent/salary with frequency and next due date
- Dashboard: monthly KPIs, trend line, and category donut chart
- Import/Export: CSV import for transactions and one-click CSV export for backup
- Settings: choose display currency (INR/USD/EUR/GBP/JPY)

## Data Storage
- Stored in browser `localStorage` keys: `pft_transactions`, `pft_categories`, `pft_budgets`, `pft_recurring`, `pft_settings`.
- Default categories are pre-seeded on first load.

## Backup / Maintenance
- Use the Import/Export tab to download CSV files regularly.
- If you clear browser storage or switch computers, import your CSV back.

## Notes
- Category list is used across the app. You can export, edit, and re-import categories via CSV by modifying `script.js` if needed.
- For a multi-device experience, consider deploying these static files to Netlify/Vercel/GitHub Pages. Data will still be per-browser unless you integrate a backend.
