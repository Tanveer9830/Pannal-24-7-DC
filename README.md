# ATYRO PRESENCE

**MADE BY TANVEER**

Private personal Discord identity and preferences dashboard for an Ubuntu VPS.

## Discord API limitation
This project uses official Discord OAuth2 identity access only. Presence options and the adaptive night cycle are saved dashboard preferences and previews; they do not change a personal Discord account's presence. No Discord password, personal user token, self-bot, automated account disconnect/reconnect, or detection evasion is implemented.

## Intended stack
- Node.js LTS, Express, TypeScript and SQLite
- React, TypeScript, Vite, Tailwind, Lucide and Framer Motion
- Argon2id administrator passwords, encrypted OAuth tokens, secure sessions, CSRF, rate limits and Helmet
- PM2 and NGINX on Ubuntu 22.04/24.04

## Installer command
After the installer is committed and published, the command will be:
```bash
curl -fsSL https://raw.githubusercontent.com/Tanveer9830/Pannal-24-7-DC/main/scripts/install.sh -o install.sh && sudo bash install.sh
```

## Discord setup
Create an application in Discord Developer Portal, configure OAuth2, and register:
`https://YOUR-DOMAIN/api/v1/auth/discord/callback`
Use only the `identify` scope. Never put the client secret in frontend code.

## Environment
See `.env.example`. Required production values include APP_URL, DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET, DISCORD_REDIRECT_URI, SESSION_SECRET, ENCRYPTION_KEY and DATABASE_URL. Never commit secrets, database files or backups.

## Local development
```bash
npm install
npm run dev
```

## Admin
Create the first master administrator through the installer's interactive terminal setup. Passwords must be strong and stored as Argon2id hashes. No default credentials should be used.

## Project status
This repository README records the intended product requirements and security boundaries. Do not treat the README or a GitHub commit as proof of a working deployment. Build, tests, OAuth callback, database migration and health checks must be executed in the target environment before production use.
