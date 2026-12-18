# Website releases for udiadmin.udiservice.com

The workflow belongs to `realsuraj/promoter_website`. Open a feature or fix branch from `main` and merge through a pull request after **Website CI and deployment / check** passes. To deploy, run the workflow from `main` or set `KIOSK_AUTO_DEPLOY=true` in this repository. This setting is independent of the backend repository.

- Set the repository variables `SERVER_HOST`, `SERVER_USER`, and optionally `SERVER_PORT`. Put `SERVER_SSH_KEY` and `SERVER_KNOWN_HOSTS` in the `production` environment. Restrict it to `main` and configure reviewers if your plan supports approvals. Use a dedicated deployment key and a verified known-hosts entry.
- Keep `/opt/resolvepro/website` under root ownership and install `compose.yaml` there. Create `/opt/resolvepro/website/runtime.env` with `KIOSK_WEB_PORT=18443`. Install `apply-release.sh` as the root-owned executable `/usr/local/sbin/resolvepro-website-release`. Configure the website deployment key with the forced SSH command `sudo -n /usr/local/sbin/resolvepro-website-release` and a sudo rule limited to that command with no arguments. GitHub supplies a short-lived token to pull the release from `ghcr.io/realsuraj/promoter_website`. Connect the backend to the shared `resolvepro-kiosk-edge` network before deploying the website.
- Install the [website Nginx virtual host](host-nginx.conf) to forward `udiadmin.udiservice.com` to `127.0.0.1:18443`. The website serves browser API requests under `/api/v1` and proxies them to `backend:8080` over the Docker network.

After updating its container, the release script checks the website and API proxy on the deployment host. Check public HTTPS separately after any Nginx or DNS change. The image digest and Compose file are stored under `releases/` and `current-release` records the last healthy website release. A previous digest can be redeployed without changing the backend when the API remains compatible.

## Enable both domains on the server

Add these virtual hosts alongside the existing production hosts during the cutover.

1. Verify both A records resolve publicly to the intended production host.
2. If certificates are missing, enable only the port 80 blocks from the website and backend `deploy/host-nginx.conf` files in the host's Nginx configuration. Create `/var/www/resolvepro-acme`, then run `sudo nginx -t` and `sudo systemctl reload nginx`.
3. Issue one certificate for each hostname with Certbot, then enable the port 443 blocks from both files. Run `sudo nginx -t` and `sudo systemctl reload nginx` again.

   ```sh
   sudo certbot certonly --webroot -w /var/www/resolvepro-acme -d udiadmin.udiservice.com
   sudo certbot certonly --webroot -w /var/www/resolvepro-acme -d backenduidadmin.udiservice.com
   ```

4. Verify the website and backend health endpoints. The unauthenticated sales request should return `401`, confirming the website reaches Spring Boot. Then install the updated website release script as `/usr/local/sbin/resolvepro-website-release` so future deployments check the new domain.

   ```sh
   curl -fsS https://udiadmin.udiservice.com/healthz
   curl -fsS https://backenduidadmin.udiservice.com/healthz
   curl -sS -o /dev/null -w '%{http_code}\n' https://udiadmin.udiservice.com/api/v1/admin/sales
   ```
