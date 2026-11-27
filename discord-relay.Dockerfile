FROM node:22-bookworm-slim
WORKDIR /app
RUN npm install --no-audit --no-fund --save-exact discord.js@14.28.1
COPY discord-relay.cjs ./
CMD ["node", "discord-relay.cjs"]

