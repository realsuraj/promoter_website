# Kiosk Admin

## Run

Start the Java service in `../java-backend`, then run `npm install` and `npm run dev`. Vite proxies `/api` to `http://localhost:8080`. `npm run build` creates `dist/`.

API mode is the default. Copy `.env.example` to `.env` to configure the API URL. Set `VITE_DEMO_MODE=true` only to use local browser fixtures.

The console signs in through `/api/v1/auth/login` and reads shared sales, products, promoters, and attendance data from the Java API. It allows admin edits to products and promoters. Sales and attendance are read-only. Admin credentials: `admin` / `demo1234`. Newly created promoter accounts use their employee ID and initial password `demo1234`.

Manage kiosks in **Locations** first. Promoters select a location from this master list, and product stock is assigned against the same location IDs. Locations with promoter, stock, or presence history cannot be deleted.

## Issue candidate files

Create products and a candidate profile with an assigned location. In **Promoters**, use **Export login CSV**, select the candidate and assigned products, and set a 4–200 character password. The download is a password-encrypted CSV envelope; give it and the password to the candidate. Candidate files require API mode.

For each promoter, set the kiosk latitude and longitude in the promoter form. The allowed distance defaults to 10 meters and can be changed there. The mobile app displays the assigned coordinates and requires the promoter to be inside that distance to enable location verification and check in.

## Import sales and presence

In **Sales** or **Promoter Presence**, choose **Import sales & presence** and select the returned CSV. Imports accept only existing admin-issued assignments and their products/prices; they never create products or profiles. Repeated sales are skipped. A previously imported open check-in can be updated with its checkout time. Manual records show reported minutes separately from verified minutes. Validation errors roll back the complete import.

After importing sales, export an updated candidate CSV to acknowledge those sales and refresh available stock on the mobile app.
