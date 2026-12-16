# Remote access with Cloudflare Tunnel or Pinggy

ATYRO PRESENCE listens only on 127.0.0.1:3000. A tunnel exposes that local HTTP service through an HTTPS address, without opening inbound VPS ports.

## Cloudflare Quick Tunnel
Start on the VPS:

    sudo bash /opt/atyro-presence/scripts/tunnel.sh cloudflare

Wait for the HTTPS URL ending in trycloudflare.com. Keep the tunnel process running. Quick Tunnel hostnames are temporary. A stable custom hostname requires a Cloudflare account and a domain you control; create a named tunnel in Cloudflare Zero Trust and route the hostname to http://localhost:3000.

## Pinggy
Start on the VPS:

    sudo bash /opt/atyro-presence/scripts/tunnel.sh pinggy

Copy the HTTPS URL that Pinggy prints and keep the SSH tunnel running. Free tunnel hostnames may change when reconnecting. Details: https://pinggy.io/docs/http_tunnels/

## Configure Discord OAuth callback
After obtaining an HTTPS public URL, run:

    sudo bash /opt/atyro-presence/scripts/set-public-url.sh https://YOUR-PUBLIC-HOST

The script changes APP_URL and DISCORD_REDIRECT_URI, preserving the Discord secret. Register the exact callback printed by the script in Discord Developer Portal -> OAuth2 -> Redirects. Ensure the client ID and secret are present in /opt/atyro-presence/.env and restart the service:

    sudo pm2 restart atyro-presence --update-env

If the temporary tunnel hostname changes, repeat this setup and update the Discord redirect URI.

## Production guidance
For stable access use a named Cloudflare Tunnel and a domain you control. Put Cloudflare Access or another authentication gate in front of the site. A random tunnel URL is not an authentication mechanism. Keep port 3000 private.

## Named Cloudflare Tunnel (recommended for 24/7)
For a stable hostname, create a named tunnel in Cloudflare Zero Trust, route a public hostname to http://localhost:3000, and copy its tunnel token. Run:

    sudo bash /opt/atyro-presence/scripts/cloudflare-service.sh

The helper asks for the token without echoing it and installs cloudflared as a systemd service. Official service guidance: https://developers.cloudflare.com/tunnel/features/locally-managed-tunnels/as-a-service/linux/

Then set the exact hostname and OAuth callback:

    sudo bash /opt/atyro-presence/scripts/set-public-url.sh https://presence.example.com
    sudo pm2 restart atyro-presence --update-env

The named tunnel service is configured to start after VPS reboot. Use Cloudflare Access if the site should remain private.
