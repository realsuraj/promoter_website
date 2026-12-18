# UDI Management

See the [website deployment guide](deploy/README.md) for this repository’s GitHub Actions and production configuration.

## Run

For local development, start the Java API with the [shared local environment](../LOCAL-DEVELOPMENT.md), then run `npm run dev` in this directory. Vite uses the workspace `.env.local` for its port and API proxy. `npm run build` creates `dist/`.

For a standalone production build, `VITE_API_BASE_URL` sets the API URL. The default `/api/v1` serves the UI and API from the same origin.

Create locations first. Each promoter needs an assigned location and an initial password of at least 12 characters. The employee ID is the login. The promoter list shows the main assignment and contact fields. Open **View** or **Edit** for shift and geofence settings.

**Inventory** shows stock for physical kiosks only. The unassigned location and its balances have been removed. Editing a balance sets its absolute quantity. A location can be deleted only when it has no stock or sales history. Deletion unlinks promoter assignments and preserves historical names.

Sales can be voided with confirmation, which restores confirmed quantities to the recorded kiosk. Presence records are read-only. After a database reset that cleared issued assignments, export new login files before resuming offline sales.

## Parent and child products

In **Products -> New / Edit**, choose **Parent** or **Child**.

- **Parent:** name, image URL, total price and total quantity. Total quantity is the number of child units in that parent, separate from kiosk inventory stock.
- **Child:** name and image URL, plus a multi-select list of parent products. A child has no separate price or quantity and can belong to multiple parents.
- **Create parent** opens a small product-details popup while preserving the child draft. Saving the parent selects it for the child automatically.
- Each parent's own total price and total quantity are displayed beside its checkbox and in the product table. Changes to a parent are reflected in linked children without copying prices into child records.
- SKUs are generated automatically for new products. Optional category grouping and status controls are under **Category and administrative options**; there is no category-pricing step or hardcoded parent type.

Children may link to zero or more existing parents. Self-links, duplicate links and links to other children are rejected. Parents with active children must stay active. Deleting a parent with linked children first asks to remove those links, then asks for final delete confirmation.

Mobile catalogs include parents and children. The login CSV export lists both kinds with separate checkboxes. Selecting a parent includes its linked children; selecting a child includes its linked parent packs and the children needed by those packs. **Select all** selects every active sale product. The product CSV includes product IDs and parent IDs as well as both product kinds. Existing issued files keep their original catalog snapshots; export and import a fresh file to receive catalog updates.

Mobile sale entry shows parents first. Add opens that parent's children; the selected child count must equal the pack quantity multiplied by the parent's configured total quantity. Only the parent sets the price. Saving deducts inventory for the parent packs and their selected child products, and preserves the mix in sales exports and imports.

### Categories and locations

The optional Category dropdown uses a shared master with **Add new category...** inside the form; it has no sidebar entry. Existing category labels are preserved. Categories group products and do not set their prices.

Promoter assignment and the kiosk-stock editor use the shared Location dropdown with **Add new location...**. Switching stock locations preserves edited quantities. The existing Locations page also has a selector for an existing location or the new-location form.

Restart the Java backend and refresh the admin after updating. Startup applies the additive parent-role and total-quantity columns and preserves existing parent links.

## Bulk deletion

The selected-records Delete button attempts every selected record and reports both the deleted count and each blocked record's reason. Blocked records remain selected. Selected children are removed before their selected parents. Products with sales history and parents still linked to children remain protected.


## Issue candidate files

Create products and a candidate profile with an assigned location. In **Promoters**, use **Export login CSV**, select the candidate and assigned products, and set a 4–200 character password. The download is a password-encrypted CSV envelope; give it and the password to the candidate. Only registered assignments can be imported.

Kiosk latitude and longitude are optional in the promoter form. Set both coordinates to enable geofence-based location verification and check-in; without them, the promoter profile can still be saved, but location verification is unavailable. The allowed distance defaults to 10 meters and can be changed in the form.

## Import sales and presence

In **Sales** or **Promoter Presence**, choose **Import sales & presence** and select the returned CSV. Imports accept only existing admin-issued assignments and their products/prices; they never create products or profiles. Repeated sales are skipped. A previously imported open check-in can be updated with its checkout time. Manual records show reported minutes separately from verified minutes. Validation errors roll back the complete import.

After importing sales, export an updated candidate CSV to acknowledge those sales and refresh available stock on the mobile app.

## Staying signed in

Sign-in persists across page reloads, browser restarts and API restarts through an HttpOnly session cookie. Access tokens stay in memory. Sessions renew during use and expire after 30 days without renewal. Sign out to revoke the session and clear its cookie. A connection error keeps the saved session and provides a retry option. Serve the admin and API on the same site so cookie-based restoration works.

## Managing admins

Suraj has the Super admin role. The **Admins** sidebar entry is visible only to the super admin and contains the account list and **Create admin** form. New accounts require a username, full name and initial password of at least 12 characters. They receive the Admin role. Regular admins retain access to kiosk operations and cannot see or open account management. The API enforces the same restriction.

## Daily promoter presence

Promoter Presence shows one row per promoter and shift date with full-day, half-day or partial status, verified time against the assigned target, and the latest GPS state. **More** expands all 15-minute intervals and their evidence. Missing intervals remain visible. Date and promoter filters, daily CSV export, and a 30-second refresh are available. The shift time zone is shown beside timestamps. Reported punch times appear separately from verified GPS evidence.

Promoter Presence imports mobile return CSVs. Export with intervals downloads a reporting CSV with daily summaries, 15-minute intervals, GPS fixes and reported punches.

## Finance data

A super admin creates a named Finance account under **Admins → Create account → Finance**. Finance accounts land on the Finance dashboard at sign-in. Admins and super admins can open Finance from the sidebar.

Upload standard XLSX workbooks or UTF-8, comma-delimited CSV files. Put the 18 headings on the first populated row of each data sheet or CSV. Column order can vary, and blank sheets are skipped. Use Excel dates or text dates in ISO or day-first format. Supply quantities, rates, and values as plain numbers, and store codes with leading zeroes as text in Excel. Each file can contain up to 10 million rows and be up to 512 MiB. XLSX files can expand to up to 8 GiB. Use sequential CSV batches for large backfills. Import history shows committed row counts and file validation errors. Reuploading an identical file is rejected once it is queued or completed. Use source batches with no overlapping rows.

Dashboard filters also apply to downloads. Compressed CSV is the default for bulk data. Both export formats contain the original 18 columns. Spreadsheet formula-like text is prefixed with an apostrophe for safe opening in Excel.

The backend applies Flyway migrations V34 and V35 on startup. Roll out the backend and admin frontend together and reload the supplied Nginx host configuration to enable 512 MiB uploads through the host proxy. The backend uses the configured state volume for its upload queue. Set `KIOSK_FINANCE_IMPORT_DIR` to a persistent writable directory on installations without that volume. Size the state volume for pending uploads and XLSX scratch files, and PostgreSQL storage for raw data, staging, indexes, and WAL. Use the deployment PostgreSQL dump and restore procedure for large datasets. The web upload restore retains its existing archive size limits.

To run the isolated PostgreSQL finance test, configure the project root `.env.local` with a local role that can create test schemas and run `mvn -o -Dkiosk.finance.postgres.test=true -Dtest=FinanceImportTest test` from `java-backend`.
