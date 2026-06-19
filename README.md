# Invoice Shield — ProcureGuard 3-Way Match Audit

A front-end procurement fraud detection tool that cross-validates **Purchase Orders (PO)**, **Goods Receipt Notes (GRN)**, and **Vendor Invoices (INV)** in real time.

## Features

- **Phantom Item Detection** — flags items invoiced but never on the PO
- **Price Inflation Detection** — catches when invoice prices exceed PO-approved rates
- **Short Shipment Overbilling** — identifies when billed quantities exceed delivered quantities
- Recoverable amount calculation with severity ratings (Critical / High / Medium)
- Clean fintech dark UI inspired by Linear / Vercel / Stripe dashboards

## How to Use

1. Open `index.html` in any modern browser — no build step required
2. Enter line items for your Purchase Order, Delivery Receipt, and Vendor Invoice
3. Click **Run 3-Way Match Audit** to surface discrepancies
4. Use **Load Demo** to see a sample audit with pre-filled data

## Tech Stack

- Vanilla HTML, CSS, JavaScript
- No frameworks, no dependencies, no backend
- Fully client-side

## Project Structure

```
Invoice_Shield/
├── index.html      # Main UI
├── style.css       # Fintech dark theme styles
├── audit.js        # Core 3-way match audit engine
└── _check.js       # Standalone logic verification script
```

## Live Preview

Just open `index.html` in your browser — works offline.
