# Website releases for resolvepro.in

The workflow belongs to `realsuraj/promoter_website`. Open a feature or fix branch from `main` and merge through a pull request after **Website CI and deployment / check** passes. To deploy, run the workflow from `main` or set `KIOSK_AUTO_DEPLOY=true` in this repository. This setting is independent of the backend repository.

- Set the repository variables `SERVER_HOST`, `SERVER_USER`, and optionally `SERVER_PORT`. Put `SERVER_SSH_KEY` and `SERVER_KNOWN_HOSTS` in the `production` environment. Restrict it to `main` and configure reviewers if your plan supports approvals. Use a dedicated deployment key and a verified known-hosts entry.
- Provision `/opt/resolvepro/website` for the deployment account with Docker access and pull access to `ghcr.io/realsuraj/promoter_website`. Create `/opt/resolvepro/website/runtime.env` with `KIOSK_WEB_PORT=18443`. Connect the backend to the shared `resolvepro-kiosk-edge` network before deploying the website.
- Configure the Nginx HTTPS virtual host for `resolvepro.in` to forward to `127.0.0.1:18443`. The website proxies `/api/` to the backend over the Docker network.

After updating its container, the workflow checks the public HTTPS health endpoint and confirms the API route reaches the backend. The image digest and Compose file are stored under `releases/` and `current-release` records the last healthy website release. A previous digest can be redeployed without changing the backend when the API remains compatible.
