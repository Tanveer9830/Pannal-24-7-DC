const path = require("node:path");
module.exports = {
  apps: [{
    name: "atyro-presence",
    cwd: path.join(__dirname, "backend"),
    script: "dist/server.js",
    instances: 1,
    exec_mode: "fork",
    autorestart: true,
    watch: false,
    max_memory_restart: "350M",
    env: { NODE_ENV: "production", PORT: "3000" }
  }]
};