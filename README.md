# Fairmont Shipping Corporation — website

A static website with live shipment tracking and an admin dashboard. There's no server or database to run, so it can be hosted anywhere that serves plain files: GitHub Pages, Netlify, cPanel or shared hosting.

| Page | What it is |
|---|---|
| `index.html` … `contact.html` | The public website |
| `tracking.html` | Customers enter a tracking number to see status, progress and history |
| `admin/` | Admin dashboard for shipments, website settings and publishing |
| `data/` | The website's data (edited by the admin, never by hand) |

## Host it on GitHub Pages

1. Create a new repository on GitHub and upload **everything in this folder** (keep the folder structure).
2. In the repository go to **Settings → Pages**, set **Source** to *Deploy from a branch*, choose `main` and `/ (root)`, and save.
3. After a minute the site is live at `https://<your-username>.github.io/<repository>/`.

The admin is at `https://<your-username>.github.io/<repository>/admin/`.

## Other hosts

Upload the whole folder to your web root. If your host runs PHP, the contact form uses `contact_process.php`. Open it and set `$to` to your inbox.

## First sign-in. Do this straight away

1. Open `/admin/` and sign in with the starter password **`FairmontAdmin2026`**.
2. Go to **Account** and change the password.
3. Go to **Website** and enter your real phone number, emails, address and social links.
4. Open **Shipments** and delete the four `FSCDEMO…` sample shipments.
5. **Publish** (see below).

> There is no "forgot password". The admin data is encrypted with the password, so keep it safe and use **Account → Download backup** from time to time.

## Daily use

- **New shipment**: creates a tracking number (e.g. `FSC7K2M9Q4XPA`). Give that number to the customer, or copy the tracking link (🔗 button).
- **Update**: posts a tracking event (status, location, note). The customer sees it on the tracking page.
- **Publish**: nothing goes live until you publish. Until then, changes are saved privately in your browser.

### Publishing

- **GitHub Pages:** Publish → *Publish to GitHub*. The first time, you need a fine-grained access token. Instructions are on the page: give it access to this repository only, with **Contents: Read and write**. The site updates about a minute later.
- **Any other host:** Publish → *Download data files*, then upload the three files into the site's `data/` folder, replacing the old ones.

## Privacy and security

- Customers can only see a shipment if they know its tracking number. `data/tracking.json` is encrypted per shipment, and phone numbers and addresses are never published. Names show as "Kwame M.".
- The admin database (`data/admin.db.json`) is encrypted with the admin password.
- The admin page and tracking page need **https** (or `localhost`), which every modern host provides.
- To preview locally, run `python3 -m http.server` in this folder and open `http://localhost:8000`. Opening the files directly (file://) won't load the data.

## Contact form

The contact form tries the first option available:

1. A form service URL set in **Admin → Website → Advanced**, e.g. a free [Formspree](https://formspree.io) form. Use this on GitHub Pages.
2. `contact_process.php` on PHP hosting.
3. Opening the visitor's email app, addressed to your main email.

## Licence

The site design is based on a Colorlib template (CC BY 3.0). The footer credit has been removed at the owner's request. Keeping it removed requires an attribution-removal licence from Colorlib.
